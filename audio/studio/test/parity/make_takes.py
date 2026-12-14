"""Write a studio folder with synthetic takes (voice-like bursts over room noise), laid out exactly as the
page saves them: takes/<stage>/<day>/manifest.json + 24-bit FLAC (and older WAV) takes, takes/_sessions/<id>/roomtone.wav.
    python3 make_takes.py <folder>     (Before you begin clean; Day 1 with part 2 clipped and part 4 cut off;
    Day 10 read with long pauses, part 2 rushed and part 4 dragged, a child calling in part 3, a growl in its room tone)"""
import datetime, json, os, sys
from pathlib import Path
import numpy as np, soundfile as sf
HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
sys.path.insert(0, str(REPO / "audio" / "pipeline")); sys.path.insert(0, str(HERE))
from course_data import build  # noqa: E402
from synth import voice, room, SR  # noqa: E402


def rumble(n, level=0.03):
    """A stomach growl: low, unpitched."""
    from scipy.signal import butter, sosfilt
    w = sosfilt(butter(2, [50, 180], btype="bandpass", fs=SR, output="sos"), np.random.default_rng(5).standard_normal(n))
    return (w / np.max(np.abs(w)) * level * np.hanning(n)).astype(np.float32)


def day(root, d, sid, clip_part=None, cut_part=None, sr=SR, pauses=False, pace=None, child_part=None, end_tap=None, growl=False):
    tdir = root / "takes" / d["folder"]; tdir.mkdir(parents=True, exist_ok=True)
    man = {"id": d["id"], "day": d["n"], "title": d["title"], "theme": d["theme"], "stage": d["stage"], "stageName": d["stageName"],
           "folder": d["folder"], "scriptVersion": d["version"], "parts": {}, "packagedAt": None}
    for p in (i for i in d["items"] if i["t"] == "part"):
        speech = voice(p["words"])
        if pauses:  # a contemplative read: phrases of about 8 words with 2-4 s pauses between them
            wpm, chunks, left, k = (pace or {}).get(p["p"], 150), [], p["words"], 0
            while left > 0:
                w = min(8, left); left -= w; k += 1
                chunks.append(voice(w, wpm))
                if left > 0:
                    chunks.append(np.zeros(int((2 + (k % 3)) * SR), np.float32))
            if p["p"] == child_part:   # a child calls out from another room in the first pause
                k = next(i for i, c in enumerate(chunks) if not np.any(c))
                c = chunks[k].copy(); kid = voice(3, 150, f0=300) * 0.04; c[int(0.8 * SR): int(0.8 * SR) + len(kid)] += kid; chunks[k] = c
            speech = np.concatenate(chunks)
        if p["p"] == clip_part:
            speech = np.clip(speech * 4, -1, 1)
        lead, tail = 0.9, 0.0 if p["p"] == cut_part else 1.2
        if p["p"] == cut_part:
            speech = speech[: int(len(speech) * 0.9)]
        y = room(int((lead + tail) * SR) + len(speech))
        y[int(lead * SR): int(lead * SR) + len(speech)] += speech
        # the space bar that started the take, as the old page kept it: a press click and a release click
        for at, amp in ((0.05, 0.3), (0.17, 0.15)):
            k = int(at * SR); c = np.arange(int(0.012 * SR))
            y[k: k + len(c)] += (amp * np.exp(-c / (0.002 * SR)) * np.sign(np.sin(c * 0.9))).astype(np.float32)
        if p["p"] == end_tap:   # the key that stopped the take, 0.2 s after the last word
            k = int((lead + len(speech) / SR + 0.2) * SR); c = np.arange(int(0.012 * SR))
            y[k: k + len(c)] += (0.3 * np.exp(-c / (0.002 * SR)) * np.sign(np.sin(c * 0.9))).astype(np.float32)
        # takes as the page saves them now (FLAC), with every other part a WAV as the earliest takes were
        f = f"{p['id']}-T01.{'wav' if p['p'] % 2 else 'flac'}"
        sf.write(tdir / f, np.clip(y, -1, 1), SR, subtype="PCM_24", format="WAV" if f.endswith(".wav") else "FLAC")
        man["parts"][p["id"]] = {"takes": [{"n": 1, "file": f, "session": sid, "at": datetime.datetime.now().isoformat(), "durS": len(y) / SR}], "keep": f}
    (tdir / "manifest.json").write_text(json.dumps(man, indent=2))
    s = root / "takes" / "_sessions" / sid; s.mkdir(parents=True, exist_ok=True)
    if not (s / "roomtone.wav").exists():
        rt = room(30 * SR)
        if growl:   # a stomach growl 12 s into the room tone
            g = rumble(int(1.2 * SR)); rt[12 * SR: 12 * SR + len(g)] += g
        sf.write(s / "roomtone.wav", rt, SR, subtype="PCM_24")
        (s / "session.json").write_text(json.dumps({"id": sid, "noiseFloorDb": -58, "sampleRate": SR}))


if __name__ == "__main__":
    root = Path(sys.argv[1]); root.mkdir(parents=True, exist_ok=True)
    data = build(str(Path(os.environ.get("SACRISTY_FIXTURES", REPO / "cartridges")) / "ndc" / "cartridge.json"))
    days = {d["n"]: d for d in data["days"]}
    day(root, days[0], "2026-12-08_2000")
    day(root, days[1], "2026-12-08_2000", clip_part=2, cut_part=4, end_tap=3)
    day(root, days[10], "2026-12-11_2000", pauses=True, pace={2: 260, 4: 95}, child_part=3, growl=True)  # long pauses; part 2 rushed, part 4 dragged; a child in part 3; a growl in the room tone
    print("takes in", root)
