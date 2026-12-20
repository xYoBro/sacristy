"""Finish recorded days: takes in, seamless masters and tagged MP3s out.

    python3 process.py CODE-D01_takes.zip [more.zip ...]
    python3 process.py --day 1            (re-master from takes already filed)
    python3 process.py --cartridge cartridges/<name>/cartridge.json --day 1   (or set CARTRIDGE; default the example)

How a day is built, and why it can't sound stitched:
  * Every take is one whole part, so every join sits inside a silence.
  * Each silence is filled with that session's own room tone, cleaned the same
    way as the voice and raised by the same gain, so the background never changes.
  * Joins are 40 ms equal-power crossfades, room tone into room tone.
  * One gain for the whole day keeps the voice's natural rise and fall; light
    compression and a limiter only catch the peaks.

Standards (audiobook practice, adapted for phone listening):
  voice -18 LUFS integrated, true peak at or below -3 dBTP, noise floor at or
  below -60 dB, 0.75 s of room tone before the first bell and 2.5 s after the last.
"""
import argparse, datetime, json, os, shutil, subprocess, sys, tempfile, zipfile
import numpy as np, soundfile as sf, pyloudnorm as pyln
from scipy.signal import butter, sosfiltfilt

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from course_data import build  # noqa: E402
from bell import bell as make_bell  # noqa: E402

REPO = os.path.dirname(os.path.dirname(HERE))
AUDIO = os.environ.get("SACRISTY_AUDIO", os.path.join(os.getcwd(), "audio"))
CARTRIDGE = os.environ.get("CARTRIDGE", os.path.join(REPO, "cartridges", "example", "cartridge.json"))
FFMPEG = os.environ.get("SACRISTY_FFMPEG", "ffmpeg")
SR = 48000
TARGET_LUFS = -18.0
TP_LIMIT = -3.0
HEAD_S, TAIL_S = 0.75, 2.5
PAD_IN, PAD_OUT = 0.15, 0.30        # kept around each part, so soft word endings survive
XF = 0.04                            # crossfade at every join


def status(msg):
    """Progress for whoever runs this (the Sacristan app shows it under its progress bar)."""
    path = os.environ.get("SACRISTY_STATUS")
    if path:
        with open(path, "a") as f:
            f.write(msg + "\n")


def db(x):
    return 20 * np.log10(max(float(x), 1e-12))


def load_cfg(data):
    """Everything about the cartridge comes from its cartridge.json: the one place it is said."""
    cart = data["cartridge"]
    return {"narrator": cart["narrator"], "album": data["title"], "year": str(datetime.date.today().year), "bitrate": f"{cart['kbps']}k"}


def read(path):
    y, sr = sf.read(path, dtype="float32", always_2d=True)
    y = y[:, 0]
    if sr != SR:
        from scipy.signal import resample_poly
        y = resample_poly(y, SR, sr).astype(np.float32)
    return y


FINISH_VERSION = 3   # the finishing recipe, as in finish.js (2: de-esser; 3: taps, room tone, stray sounds)
HP = butter(4, 70, btype="highpass", fs=SR, output="sos")


def clean(y, room, strength):
    """High-pass, gentle noise reduction profiled on the session's room tone, then the de-esser."""
    y = sosfiltfilt(HP, y).astype(np.float32)
    if strength > 0:
        import noisereduce as nr
        y = nr.reduce_noise(y=y, sr=SR, y_noise=sosfiltfilt(HP, room), stationary=True,
                            prop_decrease=strength, n_fft=2048).astype(np.float32)
    return de_ess(y)


DE_N, DE_H = 2048, 512
DE_WIN = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(DE_N) / DE_N)   # periodic Hann, as in finish.js


def de_ess(x, share=0.3, max_db=6.0, release_s=0.06):
    """Soften sharp "s" sounds (finish.js deEss, frame for frame). When the 5-10 kHz band carries more than `share`
    of the 100 Hz-10 kHz energy, everything above 4.5 kHz is turned down for that moment, by at most max_db,
    with a fast attack and a 60 ms release. Hann in and out at 75% overlap sums to 1.5."""
    n = len(x)
    b = lambda hz: int(np.floor(hz * DE_N / SR + 0.5))
    s0, s1, t0, h0, h1 = b(5000), b(10000), b(100), b(4000), b(4500)
    rel = np.exp(-DE_H / (SR * release_s))
    starts = np.arange(-DE_N, n, DE_H)
    xp = np.concatenate([np.zeros(DE_N), np.asarray(x, np.float64), np.zeros(DE_N)])
    gk = np.ones(DE_N // 2 + 1)
    ramp = np.arange(h0, DE_N // 2 + 1)
    out = np.zeros(n + 3 * DE_N)
    wsum2 = DE_WIN.sum() ** 2
    red = 0.0
    for c in range(0, len(starts), 2048):   # in blocks of frames, to keep memory small
        st = starts[c:c + 2048]
        fr = xp[(st + DE_N)[:, None] + np.arange(DE_N)] * DE_WIN
        X = np.fft.rfft(fr, axis=1)
        e = X.real ** 2 + X.imag ** 2
        tot = e[:, t0:s1 + 1].sum(axis=1)
        band = e[:, s0:s1 + 1].sum(axis=1)
        for i in range(len(st)):
            sh = band[i] / tot[i] if tot[i] > 0 else 0.0
            level = 10 * np.log10(band[i] / wsum2 + 1e-20)
            want = min(max_db, 1.5 * 10 * np.log10(sh / share)) if sh > share and level > -70 else 0.0
            red = want if want > red else red * rel + want * (1 - rel)
            if red > 0.05:
                g = 10 ** (-red / 20)
                gk[:] = 1.0
                gk[ramp] = np.where(ramp >= h1, g, 1 + (g - 1) * ((ramp - h0) / (h1 - h0)))
                X[i] *= gk
        y = np.fft.irfft(X, n=DE_N, axis=1) * DE_WIN / 1.5
        for i, s in enumerate(st):
            out[s + DE_N: s + 2 * DE_N] += y[i]
    return out[DE_N: DE_N + n].astype(np.float32)


def rms_frames(y, win=0.01):
    f = int(SR * win)
    n = len(y) // f
    return np.sqrt(np.mean(y[: n * f].astype(np.float64).reshape(n, f) ** 2, axis=1) + 1e-20), f


SUSTAIN = 8  # 80 ms: a key click, tap or pop is shorter, so it never counts as the start or end of speech


def voiced_span(rd, gate):
    """First and last frame of the voice: the outer stretches of SUSTAIN frames all above the gate."""
    a = b = -1
    run = 0
    for k in range(len(rd)):
        run = run + 1 if rd[k] > gate else 0
        if run >= SUSTAIN:
            if a < 0:
                a = k - SUSTAIN + 1
            b = k
    if a < 0:
        on = np.where(rd > gate)[0]
        if len(on):
            a, b = int(on[0]), int(on[-1])
    return a, b


def frames_db(y, f):
    n = len(y) // f
    return 20 * np.log10(np.sqrt(np.mean(y[: n * f].astype(np.float64).reshape(n, f) ** 2, axis=1) + 1e-20))


def bursts(rd, gate, join):
    """Runs of frames above the gate, joined across gaps of up to join frames."""
    out, s, e = [], -1, -1
    for k in range(len(rd)):
        if rd[k] > gate:
            if s >= 0 and k - e - 1 <= join:
                e = k
            else:
                if s >= 0:
                    out.append([s, e])
                s = e = k
    if s >= 0:
        out.append([s, e])
    return out


def is_tap(rd, b):
    """A key or a knock: 200 ms or less, loudest in its first 30 ms."""
    pk = b[0]
    for k in range(b[0], b[1] + 1):
        if rd[k] > rd[pk]:
            pk = k
    return b[1] - b[0] + 1 <= 20 and pk - b[0] <= 2


def edge_taps(rd, gate):
    """[first frame, end frame) that may hold the voice: taps at either edge, 80 ms or more from the voice, are left out."""
    bs = bursts(rd, gate, 3)
    a, z = 0, len(rd)
    k = 0
    while k + 1 < len(bs) and is_tap(rd, bs[k]) and bs[k + 1][0] - bs[k][1] - 1 >= 8:
        a = min(bs[k][1] + 3, bs[k + 1][0]); k += 1
    k = len(bs) - 1
    while k >= 1 and bs[k][0] >= a and is_tap(rd, bs[k]) and bs[k][0] - bs[k - 1][1] - 1 >= 8:
        z = max(bs[k][0] - 2, bs[k - 1][1] + 1); k -= 1
    return a, z


def trim(y, floor_db):
    f = int(SR * 0.01)
    rd = frames_db(y, f)
    n = len(rd)
    gate = max(floor_db + 12, rd.max() - 45)
    ta, tz = edge_taps(rd, gate)
    a0, b0 = voiced_span(rd[ta:tz], gate)
    if a0 < 0:
        return y, 0, len(y)
    lo, hi = ta * f, (len(y) if tz == n else tz * f)
    a = max(lo, (a0 + ta) * f - int(PAD_IN * SR))
    b = min(hi, (b0 + ta + 1) * f + int(PAD_OUT * SR))
    return y[a:b], a, b


def speaking_s(y, floor_db):
    """Seconds of actual speaking in a trimmed part: first word to last, minus every pause of 0.3 s or more."""
    r, f = rms_frames(y)
    rd = 20 * np.log10(r)
    if not len(rd):
        return 0.0
    gate = max(floor_db + 12, np.sort(rd)[int(np.floor(0.95 * (len(rd) - 1)))] - 35)
    a, b = voiced_span(rd, gate)
    if a < 0:
        return 0.0
    quiet, run = 0, 0
    for k in range(a, b + 2):
        if k <= b and rd[k] <= gate:
            run += 1
        else:
            if run >= 30:
                quiet += run
            run = 0
    return (b - a + 1 - quiet) * 0.01


def pace_warnings(parts):
    """Words a minute while speaking. Flag a part a quarter faster or a fifth slower than the day's median
    (with three or more parts to compare), or outside 100-260."""
    ok = [p for p in parts if p["_wpm"] is not None]
    r = sorted(p["_wpm"] for p in ok)
    M = (r[(len(r) - 1) // 2] if len(r) % 2 else (r[len(r) // 2 - 1] + r[len(r) // 2]) / 2) if len(r) >= 3 else None
    out = []
    for p in ok:
        w = int(np.floor(p["_wpm"] + 0.5))
        if M is not None and p["_wpm"] > 1.25 * M:
            out.append(f"Part {p['p']} is faster than the rest of this recording: {w} words a minute while speaking, against {int(np.floor(M + 0.5))} across the recording.")
        elif M is not None and p["_wpm"] < 0.8 * M:
            out.append(f"Part {p['p']} is slower than the rest of this recording: {w} words a minute while speaking, against {int(np.floor(M + 0.5))} across the recording.")
        elif p["_wpm"] > 260 or p["_wpm"] < 100:
            out.append(f"Part {p['p']} is very {'fast' if p['_wpm'] > 260 else 'slow'}: {w} words a minute while speaking.")
    return out


def equal_power(n):
    t = np.linspace(0, np.pi / 2, n, dtype=np.float32)
    return np.sin(t), np.cos(t)


def mulberry32(seed):
    """A tiny seeded random source, the same one the studio page uses, so both build the same bed."""
    a = seed & 0xFFFFFFFF
    def nxt():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        t = ((a ^ (a >> 15)) * (a | 1)) & 0xFFFFFFFF
        t = ((t + (((t ^ (t >> 7)) * (t | 61)) & 0xFFFFFFFF)) & 0xFFFFFFFF) ^ t
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296
    return nxt


def room_runs(raw):
    """The quiet stretches of a room recording (finish.js roomRuns): 50 ms frames no more than 6 dB over its 20th
    percentile, 0.3 s or more from any louder moment and 0.5 s from either end, 1.5 s long or more."""
    h = sosfiltfilt(HP, raw)
    f = int(0.05 * SR)
    n = len(h) // f
    if n < 30:
        return [[0, len(raw)]], []
    d = 10 * np.log10(np.mean(h[: n * f].astype(np.float64).reshape(n, f) ** 2, axis=1) + 1e-20)
    base = np.sort(d)[int(np.floor(0.2 * (n - 1)))]
    ok = np.ones(n, bool)
    heard = []
    for k in range(n):
        if k < 10 or k >= n - 10:
            ok[k] = False
        if d[k] > base + 6:
            if heard and k - heard[-1][1] <= 1:
                heard[-1][1] = k
            else:
                heard.append([k, k])
            ok[max(0, k - 6): min(n - 1, k + 6) + 1] = False
    runs, total, k = [], 0, 0
    while k < n:
        if not ok[k]:
            k += 1; continue
        e = k
        while e + 1 < n and ok[e + 1]:
            e += 1
        if e - k + 1 >= 30:
            runs.append([k * f, (e + 1) * f]); total += (e - k + 1) * f
        k = e + 1
    if total < 3 * SR:
        best, bv = 0, np.inf
        for k in range(0, n - 29):
            sm = float(np.sum(d[k: k + 30]))
            if sm < bv:
                bv, best = sm, k
        runs = [[best * f, (best + 30) * f]]
    return runs, [x[0] * 0.05 for x in heard]


def make_bed(room, n, rng, runs=None):
    """A seamless room-tone bed of n samples, drawn only from the room's quiet stretches."""
    runs = runs or [[0, len(room)]]
    seg_max, x0 = int(4 * SR), int(0.5 * SR)
    out = np.zeros(n + seg_max, dtype=np.float32)
    pos = 0
    while pos < n:
        r = runs[int(np.floor(rng() * len(runs)))]
        L = r[1] - r[0]
        seg = min(seg_max, L)
        s = r[0] + int(np.floor(rng() * max(1, L - seg)))
        x = max(2, min(x0, seg // 3))
        fin, fout = equal_power(x)
        piece = room[s: s + seg].copy()
        if pos > 0:
            piece[:x] *= fin
            out[pos: pos + x] *= fout
        out[pos: pos + seg] += piece
        pos += seg - x
    return out[:n]


def patch(y, a, b, room, run):
    """Room tone over y[a:b], easing in and out over 40 ms, from the start of a quiet stretch."""
    L = run[1] - run[0]
    x = max(2, min(int(XF * SR), (b - a) // 2))
    fin, fout = equal_power(x)
    v = room[run[0] + (np.arange(a, b) - a) % L]
    seg = v.copy()
    seg[:x] = y[a: a + x] * fout + v[:x] * fin
    seg[-x:] = v[-x:] * fout + y[b - x: b] * fin
    y[a:b] = seg


def strays(y, floor_db):
    """Sounds in pauses that aren't the reader, to take out: 15 dB or more below the reading and 0.3 s or more from any words (finish.js strays)."""
    f = int(SR * 0.01)
    rd = frames_db(y, f)
    n = len(rd)
    out = []
    if n < 2:
        return out
    p95 = np.sort(rd)[int(np.floor(0.95 * (n - 1)))]
    bs = bursts(rd, max(floor_db + 10, p95 - 40), 5)
    peak = lambda b: float(np.max(rd[b[0]: b[1] + 1]))
    loud = [b for b in bs if peak(b) > p95 - 15]
    if not loud:
        return out
    for b in bs:
        if peak(b) > p95 - 15 or b[1] - b[0] + 1 < 3:
            continue
        if any(l1 >= b[0] - 30 and l0 <= b[1] + 30 for l0, l1 in loud):
            continue
        a, z = max(0, b[0] * f - int(0.05 * SR)), min(len(y), (b[1] + 1) * f + int(0.05 * SR))
        if out and a <= out[-1][1] + int(0.3 * SR):
            out[-1][1] = z
        else:
            out.append([a, z])
    return out


def place(buf, y, at):
    """Replace buf[at:at+len(y)] with y, crossfading both edges."""
    n = int(XF * SR)
    fin, fout = equal_power(n)
    end = at + len(y)
    seg = y.copy()
    seg[:n] = seg[:n] * fin + buf[at: at + n] * fout
    seg[-n:] = seg[-n:] * fout + buf[end - n: end] * fin
    buf[at:end] = seg


# BS.1770 true peak: 4x oversampling with the standard's 48-tap interpolator (as the studio page does)
TPF = np.array([
    [0.0017089843750, 0.0109863281250, -0.0196533203125, 0.0332031250000, -0.0594482421875, 0.1373291015625, 0.9721679687500, -0.1022949218750, 0.0476074218750, -0.0266113281250, 0.0148925781250, -0.0083007812500],
    [-0.0291748046875, 0.0292968750000, -0.0517578125000, 0.0891113281250, -0.1665039062500, 0.4650878906250, 0.7797851562500, -0.2003173828125, 0.1015625000000, -0.0582275390625, 0.0330810546875, -0.0189208984375],
    [-0.0189208984375, 0.0330810546875, -0.0582275390625, 0.1015625000000, -0.2003173828125, 0.7797851562500, 0.4650878906250, -0.1665039062500, 0.0891113281250, -0.0517578125000, 0.0292968750000, -0.0291748046875],
    [-0.0083007812500, 0.0148925781250, -0.0266113281250, 0.0476074218750, -0.1022949218750, 0.9721679687500, 0.1373291015625, -0.0594482421875, 0.0332031250000, -0.0196533203125, 0.0109863281250, 0.0017089843750]])


def true_peak(x):
    from scipy.signal import lfilter
    x = np.asarray(x, np.float64)
    return db(max(np.max(np.abs(lfilter(h, [1.0], x))) for h in TPF))


def true_peak_db(path):
    r = subprocess.run([FFMPEG, "-hide_banner", "-nostats", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"],
                       capture_output=True, text=True)
    tp = [l for l in r.stderr.splitlines() if l.strip().startswith("Peak:")]
    return float(tp[-1].split()[1]) if tp else None


def ffx(x, af):
    with tempfile.TemporaryDirectory() as td:
        a, b = os.path.join(td, "a.wav"), os.path.join(td, "b.wav")
        sf.write(a, x, SR, subtype="FLOAT")
        subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-i", a, "-af", af,
                        "-c:a", "pcm_f32le", b], check=True)
        return read(b)


COMP = "acompressor=threshold=0.063:ratio=3:attack=10:release=200:knee=6"   # from -24 dBFS, gently
LIMIT, LIM_A, LIM_B = 0.596, int(0.025 * SR), int(0.025 * SR)               # -4.5 dBFS, true peak lands near -4


def limit(x):
    """Peak limiter that looks ahead and eases into and out of each loud peak, never past the limit.
    The gain each sample needs is held over a window, then smoothed by two running averages; every
    average only sees gains at or below what that sample needs. The studio page runs the same steps."""
    from scipy.ndimage import minimum_filter1d
    x = np.asarray(x, np.float32)
    n, P = len(x), LIM_A + LIM_B - 2
    g = np.ones(n + 2 * P, np.float32)
    a = np.abs(x).astype(np.float64)
    over = a > LIMIT
    g[P:P + n][over] = (LIMIT / a[over]).astype(np.float32)
    m = minimum_filter1d(g, size=P + 1, origin=P // 2, mode="nearest")   # m[k] = min(g[k-P .. k])
    def box(s, w):
        c = np.concatenate(([0.0], np.cumsum(s, dtype=np.float64)))
        return (c[w:] - c[:-w]) / w
    gain = box(box(m[P:], LIM_A), LIM_B)
    return (x.astype(np.float64) * np.minimum(1.0, gain)).astype(np.float32)


def finish(x, meter):
    """Level the day to the target, smooth the odd loud word, and hold every peak under the ceiling."""
    lufs = lambda v: meter.integrated_loudness(v.astype(np.float64))
    x = (x * 10 ** ((TARGET_LUFS - lufs(x)) / 20)).astype(np.float32)
    x = ffx(x, COMP)
    for _ in range(4):
        x = limit((x * 10 ** ((TARGET_LUFS - lufs(x)) / 20)).astype(np.float32))
        if abs(TARGET_LUFS - lufs(x)) < 0.3:
            break
    return x


def ingest(zpath):
    """File a package from the studio into takes/. Returns the day numbers it held.
    Checks it first: every kept take and its session's room tone must be in the zip."""
    days = []
    with zipfile.ZipFile(zpath) as z:
        names = set(z.namelist())
        for name in names:
            if name.startswith("/") or ".." in name.split("/") or "/" not in name:
                raise SystemExit(f"{os.path.basename(zpath)}: unexpected file {name!r}; not from the studio?")
        for top in {n.split("/", 1)[0] for n in names} - {"_sessions"}:
            if f"{top}/manifest.json" not in names:
                raise SystemExit(f"{os.path.basename(zpath)}: {top} has no manifest")
            m = json.loads(z.read(f"{top}/manifest.json"))
            for pid, e in m.get("parts", {}).items():
                if not e.get("keep"):
                    continue
                if f"{top}/{e['keep']}" not in names:
                    raise SystemExit(f"{os.path.basename(zpath)}: kept take {e['keep']} is missing; package the day again in the studio")
                t = next((t for t in e.get("takes", []) if t.get("file") == e["keep"]), None)
                sid = t and t.get("session")
                if sid and f"_sessions/{sid}/roomtone.wav" not in names and not os.path.exists(os.path.join(AUDIO, "takes", "_sessions", sid, "roomtone.wav")):
                    raise SystemExit(f"{os.path.basename(zpath)}: room tone for session {sid} is missing")
        # A day packaged again (after a re-record or a fresh start) carries a higher version.
        # The newer one replaces the day's folder whole, so old and new takes never mix;
        # the older folder moves to takes/_old/ in case. An older zip than the one on file is refused.
        for top in {n.split("/", 1)[0] for n in names} - {"_sessions"}:
            m = json.loads(z.read(f"{top}/manifest.json"))
            tdir = os.path.join(AUDIO, "takes", m["folder"])
            mp = os.path.join(tdir, "manifest.json")
            if not os.path.exists(mp):
                continue
            have, new = json.load(open(mp)).get("packs") or 1, m.get("packs") or 1
            if new < have:
                raise SystemExit(f"{os.path.basename(zpath)}: this is version {new} of {top}, but version {have} is already filed; use the newer zip")
            if new > have:
                old = os.path.join(AUDIO, "takes", "_old", m["folder"], f"v{have}")
                if os.path.exists(old):
                    shutil.rmtree(old)
                os.makedirs(os.path.dirname(old), exist_ok=True)
                shutil.move(tdir, old)
        for name in z.namelist():
            if name.endswith("/"):
                continue
            top, rest = name.split("/", 1)
            if top == "_sessions":
                dest = os.path.join(AUDIO, "takes", "_sessions", rest)
            else:
                m = json.loads(z.read(f"{top}/manifest.json"))
                dest = os.path.join(AUDIO, "takes", m["folder"], rest)
                if m["day"] not in days:
                    days.append(m["day"])
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            with open(dest, "wb") as f:
                f.write(z.read(name))
    return days


def master(day, data, cfg, rng_seed=1):
    d = next(x for x in data["days"] if x["n"] == day)
    tdir = os.path.join(AUDIO, "takes", d["folder"])
    man = json.load(open(os.path.join(tdir, "manifest.json")))
    warn, redo = [], []
    if man.get("scriptVersion") != d["version"]:
        warn.append("The script changed after this was recorded. Check the takes still match it.")
    parts = [i for i in d["items"] if i["t"] == "part"]

    # sessions used; each room tone is measured after the high-pass
    rooms = {}
    for p in parts:
        e = man["parts"].get(p["id"])
        if not e or not e.get("keep"):
            raise SystemExit(f"{d['id']}: {p['id']} has no kept take")
        t = next(t for t in e["takes"] if t["file"] == e["keep"])
        sid = "imported" if t.get("imported") else t["session"]
        if sid == "imported" and sid not in rooms:
            raw = np.zeros(4 * SR, dtype=np.float32)
            rooms[sid] = dict(raw=raw, runs=[(0, len(raw))], heard=[], quiet=raw, floor=-72)
        if sid not in rooms:
            room = read(os.path.join(AUDIO, "takes", "_sessions", sid, "roomtone.wav"))
            runs, heard = room_runs(room)
            quiet = np.concatenate([room[a:b] for a, b in runs])
            rooms[sid] = dict(raw=room, runs=runs, heard=heard, quiet=quiet, floor=db(np.sqrt(np.mean(sosfiltfilt(HP, quiet) ** 2))))
        p["_sid"] = sid

    # rough day gain from the untouched voice, so noise reduction is only as strong
    # as this day needs: enough to put the silences at or below -64 dB, never more than 20 dB
    meter = pyln.Meter(SR)
    label = d["title"]
    status(f"{label}: checking {len(parts)} parts")
    for p in parts:
        raw = read(os.path.join(tdir, man["parts"][p["id"]]["keep"]))
        # damage no cleaning can undo: clipped peaks, and a last word cut off by stopping too soon
        clipped = int(np.sum(np.abs(raw) >= 0.989))
        if clipped > 2:
            warn.append(f"Part {p['p']} clipped ({clipped} samples at full scale). Lower the gain and redo it if it sounds harsh.")
            redo.append({"part": p["p"], "why": "it clipped (too loud for the mic)"})
        y = sosfiltfilt(HP, raw).astype(np.float32)
        end = y[-int(0.12 * SR):]
        if len(y) > SR and db(np.sqrt(np.mean(end ** 2))) > rooms[p["_sid"]]["floor"] + 25:
            warn.append(f"Part {p['p']} may be cut off: it is still loud when the take ends.")
            redo.append({"part": p["p"], "why": "it may be cut off at the end"})
        p["_raw"] = trim(y, rooms[p["_sid"]]["floor"])[0]
    v = np.concatenate([p["_raw"] for p in parts])
    est = TARGET_LUFS - meter.integrated_loudness(v.astype(np.float64))
    est += TARGET_LUFS - meter.integrated_loudness(ffx(v * 10 ** (est / 20), COMP).astype(np.float64))  # compression makeup
    for r in rooms.values():
        need = r["floor"] + est - (-64)
        r["strength"] = 0.0 if r is rooms.get("imported") or need <= 1 else round(min(0.9, 1 - 10 ** (-need / 20)), 2)
        r["clean"] = clean(r["raw"], r["quiet"], r["strength"])
        e = sum(float(np.sum(r["clean"][a:b].astype(np.float64) ** 2)) for a, b in r["runs"])
        r["cfloor"] = r["floor"] if r is rooms.get("imported") else db(np.sqrt(e / max(1, sum(b - a for a, b in r["runs"]))))

    # clean and trim each kept take
    for k, p in enumerate(parts, 1):
        status(f"{label}: cleaning part {k} of {len(parts)}")
        e = man["parts"][p["id"]]
        r = rooms[p["_sid"]]
        y = clean(read(os.path.join(tdir, e["keep"])), r["quiet"], r["strength"])
        cuts = strays(y, r["cfloor"])
        for a, b in cuts:
            patch(y, a, b, r["clean"], r["runs"][0])
        y, a, b = trim(y, r["cfloor"])
        p["_a"] = a
        p["_cuts"] = [c for c in cuts if c[0] >= a and c[1] <= b]  # only what's inside the kept part is worth naming
        p["_y"] = y
        p["_dur"] = len(y) / SR
        p["_speak"] = speaking_s(y, r["cfloor"])
        p["_wpm"] = p["words"] / (p["_speak"] / 60) if p["words"] >= 12 and p["_speak"] >= 2.5 else None

    # one gain for the whole day, measured on the voice alone
    voice = np.concatenate([p["_y"] for p in parts])
    lufs = meter.integrated_loudness(voice.astype(np.float64))
    gain = 10 ** ((TARGET_LUFS - lufs) / 20)
    for p in parts:
        p["_y"] = p["_y"] * gain
        pl = meter.integrated_loudness(p["_y"].astype(np.float64)) if p["_dur"] > 0.5 else None
        p["_lufs"] = pl

    # timeline
    bell = make_bell()
    bl = meter.integrated_loudness(bell.astype(np.float64))
    bell *= 10 ** (((TARGET_LUFS - 7) - bl) / 20)
    events, t = [], HEAD_S
    items = d["items"]
    for k, it in enumerate(items):
        if it["t"] == "bell":
            events.append(("bell", t)); t += it["s"]
        elif it["t"] == "part":
            events.append(("part", t, it)); t += it["_dur"]
        else:
            gap = it["s"]
            if k > 0 and items[k - 1]["t"] == "part":
                gap -= PAD_OUT
            if k + 1 < len(items) and items[k + 1]["t"] == "part":
                gap -= PAD_IN
            events.append(("quiet", t, max(0.3, gap))); t += max(0.3, gap)
    total = t + TAIL_S
    n = int(total * SR) + len(bell)
    main_sid = max(rooms, key=lambda s: sum(1 for p in parts if p["_sid"] == s))
    buf = make_bed((rooms[main_sid]["clean"] * gain).astype(np.float32), n, mulberry32(rng_seed), rooms[main_sid]["runs"])
    for ev in events:
        at = int(ev[1] * SR)
        if ev[0] == "part":
            place(buf, ev[2]["_y"], at)
    for ev in events:
        if ev[0] == "bell":
            at = int(ev[1] * SR)
            buf[at: at + len(bell)] += bell[: max(0, min(len(bell), n - at))]
    buf = buf[: int(total * SR)]
    fade = int(1.5 * SR)
    buf[-fade:] *= np.linspace(1, 0, fade, dtype=np.float32) ** 2
    head = int(0.2 * SR)
    buf[:head] *= np.linspace(0, 1, head, dtype=np.float32)

    status(f"{label}: leveling")
    buf = finish(buf, meter)
    stage_dir = d["folder"].split("/")[0]
    mdir = os.path.join(AUDIO, "masters", stage_dir)
    rdir = os.path.join(AUDIO, "release", stage_dir)
    os.makedirs(mdir, exist_ok=True); os.makedirs(rdir, exist_ok=True)
    wav = os.path.join(mdir, d["name"] + ".wav")
    mp3 = os.path.join(rdir, d["name"] + ".mp3")
    tp = true_peak(buf)
    if tp > TP_LIMIT:
        buf = (buf * 10 ** ((TP_LIMIT - 0.2 - tp) / 20)).astype(np.float32)
        tp = true_peak(buf)
    tp = round(tp, 1)
    sf.write(wav, buf, SR, subtype="PCM_24")
    status(f"{label}: making the MP3")
    subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-i", wav, "-ac", "1", "-ar", "44100",
                    "-map_metadata", "-1", "-fflags", "+bitexact",
                    "-c:a", "libmp3lame", "-b:a", cfg["bitrate"], mp3], check=True)
    tp_mp3 = true_peak_db(mp3)
    final_lufs = meter.integrated_loudness(buf.astype(np.float64))

    # QC: noise floor in the longest silence, pace, part consistency
    longest = max((it for it in items if it["t"] == "sil"), key=lambda i: i["s"], default=None)
    floor = None
    if longest is not None:
        k = items.index(longest)
        st = next(ev[1] for ev in events if ev[0] == "part" and ev[2] is items[k - 1]) + items[k - 1]["_dur"] + 2
        seg = buf[int(st * SR): int((st + min(20, longest["s"] - 4)) * SR)]
        floor = db(np.sqrt(np.mean(seg ** 2)))
    lu = [p["_lufs"] for p in parts if p["_lufs"] is not None and np.isfinite(p["_lufs"])]
    med = float(np.median(lu)) if lu else TARGET_LUFS
    for p in parts:
        if p["_lufs"] is not None and np.isfinite(p["_lufs"]) and abs(p["_lufs"] - med) > 4 and p["_dur"] > 2:
            warn.append(f"Part {p['p']} is {abs(p['_lufs'] - med):.0f} dB {'louder' if p['_lufs'] > med else 'quieter'} than the rest of this recording.")
    warn += pace_warnings(parts)
    # what was taken out, and where to hear it in the finished recording
    fixed = []
    clock = lambda x: f"{int(np.floor(x / 60))}:{int(np.floor(x % 60)):02d}"
    def at(p, smp):
        t0 = next(ev[1] for ev in events if ev[0] == "part" and ev[2] is p)
        return t0 + max(0, min(len(p["_y"]), smp - p["_a"])) / SR
    for sid, r in rooms.items():
        h = r["heard"]
        if h:
            fixed.append(f"The room tone from session {sid} had {'a sound' if len(h) == 1 else f'{len(h)} sounds'} in it (at {', '.join(clock(x) for x in h)} of the 30 seconds). The silences are made without {'it' if len(h) == 1 else 'them'}.")
    for p in parts:
        c = p["_cuts"]
        if c:
            fixed.append(f"Part {p['p']}: {'a sound' if len(c) == 1 else f'{len(c)} sounds'} in a pause, taken out (at {', '.join(clock(at(p, a)) for a, _ in c)}).")
    if tp_mp3 is not None and tp_mp3 > TP_LIMIT:
        warn.append(f"The MP3 peaks at {tp_mp3} dB, above the {TP_LIMIT} dB ceiling.")
    if floor is not None and floor > -60:
        warn.append(f"The silences sit at {floor:.0f} dB, above the -60 dB standard. A quieter room next session would help.")
    for sid, r in rooms.items():
        if r["floor"] > -50:
            warn.append(f"Session {sid} had a noisy room ({r['floor']:.0f} dB before cleaning).")
    qc = {"id": d["id"], "day": d["n"], "durationS": round(len(buf) / SR, 1), "plannedMin": d["target"],
          "loudnessLUFS": round(final_lufs, 1), "truePeakDb": tp, "truePeakMp3Db": tp_mp3, "silenceFloorDb": None if floor is None else round(floor, 1),
          "sessions": {k: {"roomFloorDb": round(v["floor"], 1), "noiseReduction": v["strength"]} for k, v in rooms.items()},
          "parts": [{"part": p["p"], "take": man["parts"][p["id"]]["keep"], "seconds": round(p["_dur"], 1),
                     "speakingS": round(p["_speak"], 1), "wpm": None if p["_wpm"] is None else int(np.floor(p["_wpm"] + 0.5))} for p in parts],
          "warnings": warn, "redo": redo, "fixed": fixed, "masteredAt": datetime.datetime.now().isoformat(timespec="seconds"),
          "finishVersion": FINISH_VERSION}
    qc["recording"] = recording_of(qc, events, items, parts, man)
    if "imported" in rooms:
        qc["recording"]["imported"] = [p["p"] for p in parts if p["_sid"] == "imported"]
        qc["sessions"].pop("imported", None)
    tag(mp3, d, data, cfg, qc)
    os.makedirs(os.path.join(AUDIO, "qc"), exist_ok=True)
    json.dump(qc, open(os.path.join(AUDIO, "qc", d["id"] + ".json"), "w"), indent=2)
    return d, qc, wav, mp3


def recording_of(qc, events, items, parts, man):
    """The finished recording's facts, in the one shape the tags, the QC report and the packed cartridge carry (finish.js recordingOf)."""
    return {"seconds": qc["durationS"], "recorded": recorded_span(parts, man), "finished": qc["masteredAt"][:10],
            "loudnessLUFS": qc["loudnessLUFS"], "timeline": timeline_of(events, items)}


def timeline_of(events, items):
    """Where each bell, spoken part and silence falls in the finished recording, in seconds (same as finish.js)."""
    bells = iter(i for i in items if i["t"] == "bell")
    out = []
    for ev in events:
        if ev[0] == "bell":
            out.append({"k": "bell", "at": round(ev[1], 2), "s": round(next(bells)["s"], 2)})
        elif ev[0] == "part":
            out.append({"k": "voice", "part": ev[2]["p"], "at": round(ev[1], 2), "s": round(ev[2]["_dur"], 2)})
        else:
            out.append({"k": "quiet", "at": round(ev[1], 2), "s": round(ev[2], 2)})
    return out


def recorded_span(parts, man):
    """The first and last day a kept take was recorded (YYYY-MM-DD, or a range)."""
    days = []
    for p in parts:
        e = man["parts"].get(p["id"]) or {}
        t = next((t for t in e.get("takes", []) if t.get("file") == e.get("keep")), None)
        if t and not t.get("imported") and t.get("at"):
            days.append(t["at"][:10])
    days.sort()
    return None if not days else days[0] if days[0] == days[-1] else f"{days[0]}/{days[-1]}"


LANG3 = {"en": "eng", "es": "spa", "fr": "fra", "de": "deu", "it": "ita", "la": "lat", "pt": "por"}


def tag(mp3, d, data, cfg, qc=None):
    """The same tags Sacristan's Finish writes (finish.js tagsFor)."""
    from mutagen.id3 import ID3, TIT2, TALB, TPE1, TPE2, TRCK, TPOS, TCON, TIT1, COMM, USLT, TDRC, TXXX, TLAN, TLEN, TSSE, ID3NoHeaderError
    try:
        t = ID3(mp3)
    except ID3NoHeaderError:
        t = ID3()
    cart = data.get("cartridge") or {}
    W = cart.get("words") or {"group": "Stage"}
    lang = LANG3.get(cart.get("language"), cart.get("language") or "eng")
    steps = sum(1 for x in data["days"] if x["n"] > 0)
    transcript = "\n".join(l["text"] for it in d["items"] if it["t"] == "part" for l in it["lines"])
    t.add(TIT2(encoding=3, text=d["title"] + " · " + d["theme"]))
    t.add(TALB(encoding=3, text=cfg["album"]))
    t.add(TPE1(encoding=3, text=cfg["narrator"]))
    t.add(TPE2(encoding=3, text=cfg["album"]))
    t.add(TRCK(encoding=3, text=f"{d['n']}/{steps}"))
    t.add(TPOS(encoding=3, text=f"{d['stage']}/{len(data['stages'])}"))
    t.add(TIT1(encoding=3, text=f"{W['group']} {d['stage']}: {d['stageName']}"))
    t.add(TCON(encoding=3, text=cart.get("genre", "Spoken Word")))
    t.add(TDRC(encoding=3, text=cfg["year"]))
    t.add(TLAN(encoding=3, text=lang))
    t.add(TSSE(encoding=3, text=f"process.py (LAME, {cfg['bitrate']} mono)"))
    t.add(COMM(encoding=3, lang=lang, desc="aim", text=d["aim"]))
    t.add(USLT(encoding=3, lang=lang, desc="script", text=transcript))
    user = {"CARTRIDGE": cart.get("id", ""), "STEP_ID": d["id"], "SCRIPT_VERSION": d["version"]}
    r = (qc or {}).get("recording")
    if r:
        t.add(TLEN(encoding=3, text=str(round(r["seconds"] * 1000))))
        if r.get("imported"):
            user["PROVENANCE"] = "Includes imported audio"
        if r.get("recorded"):
            user["RECORDED"] = r["recorded"]
        user["FINISHED"] = r["finished"]
        user["LOUDNESS_LUFS"] = str(r["loudnessLUFS"])
        user["REPLAYGAIN_TRACK_GAIN"] = f"{TARGET_LUFS - r['loudnessLUFS']:.2f} dB"
        if qc.get("truePeakDb") is not None:
            user["REPLAYGAIN_TRACK_PEAK"] = f"{10 ** (qc['truePeakDb'] / 20):.6f}"
        user["TIMELINE"] = json.dumps(r["timeline"], separators=(",", ":"))
    for k, v in user.items():
        t.add(TXXX(encoding=3, desc=k, text=v))
    t.save(mp3, v2_version=3)


def update_catalog(data, results):
    path = os.path.join(AUDIO, "catalog.json")
    cat = json.load(open(path)) if os.path.exists(path) else {"course": data["course"], "title": data["title"], "days": {}}
    for d in data["days"]:
        e = cat["days"].setdefault(d["id"], {})
        e.update({k: d[k] for k in ("n", "title", "theme", "stage", "stageName", "target", "aim", "reflect", "lectio", "sources", "guide")})
        e.setdefault("status", "scripted")
        e["scriptVersion"] = d["version"]
    for d, qc, wav, mp3 in results:
        e = cat["days"][d["id"]]
        e.update({"status": "mastered", "durationS": qc["durationS"], "master": os.path.relpath(wav, AUDIO),
                  "mp3": os.path.relpath(mp3, AUDIO), "masteredAt": qc["masteredAt"], "warnings": len(qc["warnings"])})
    cat["updatedAt"] = datetime.datetime.now().isoformat(timespec="seconds")
    json.dump(cat, open(path, "w"), indent=2, ensure_ascii=False)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("zips", nargs="*")
    ap.add_argument("--day", type=int, action="append", default=[])
    ap.add_argument("--cartridge", default=CARTRIDGE)
    a = ap.parse_args()
    data = build(a.cartridge)
    cfg = load_cfg(data)
    days = list(a.day)
    for z in a.zips:
        days += ingest(z)
    results = []
    for n in sorted(set(days)):
        d, qc, wav, mp3 = master(n, data, cfg)
        results.append((d, qc, wav, mp3))
        print(f"{d['id']} {d['theme']}: {qc['durationS'] // 60:.0f}:{qc['durationS'] % 60:04.1f}  "
              f"{qc['loudnessLUFS']} LUFS  TP {qc['truePeakDb']}/{qc['truePeakMp3Db']} dB  silences {qc['silenceFloorDb']} dB  warnings {len(qc['warnings'])}")
        for w in qc["warnings"]:
            print("   -", w)
    update_catalog(data, results)


if __name__ == "__main__":
    main()
