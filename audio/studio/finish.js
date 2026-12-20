/* Finish: turn a recorded day into a finished, tagged MP3, here in the page.
   A line-by-line port of audio/pipeline/process.py (the Mac backup), checked against it by test/parity.
   Nothing here touches the page or the folder: the studio hands it samples and gets samples and bytes back. */
const Finish = (() => {
  "use strict";
  const VERSION = 3;   // the finishing recipe; days finished with an older one are offered again (2: de-esser; 3: taps, room tone, stray sounds)
  const SR = 48000, TARGET = -18, TP_LIMIT = -3, HEAD_S = 0.75, TAIL_S = 2.5, PAD_IN = 0.15, PAD_OUT = 0.30, XF = 0.04;
  const dbOf = (x) => 20 * Math.log10(Math.max(x, 1e-12));
  const rmsOf = (y, a = 0, b = y.length) => { let s = 0; for (let i = a; i < b; i++) s += y[i] * y[i]; return Math.sqrt(s / Math.max(1, b - a)); };
  const pause = () => new Promise((r) => setTimeout(r, 0));

  /* ---------- high-pass: 4th-order Butterworth at 70 Hz, run forward and back (scipy sosfiltfilt) ---------- */
  const HP = [[0.9880993224219236, -1.976198644843847, 0.9880993224219236, 1.0, -1.9831281272543053, 0.983211382060463],
              [1.0, -2.0, 1.0, 1.0, -1.9929278964907595, 0.9930115627064862]];
  const HP_ZI = [[-0.9880993224219236, 0.9880993224219236], [0, 0]];
  function sosfilt(sos, x, zi0, scale) {
    const n = x.length, y = new Float64Array(n), z = zi0.map((r) => [r[0] * scale, r[1] * scale]);
    for (let i = 0; i < n; i++) {
      let v = x[i];
      for (let s = 0; s < sos.length; s++) {
        const c = sos[s], zz = z[s], o = c[0] * v + zz[0];
        zz[0] = c[1] * v - c[4] * o + zz[1]; zz[1] = c[2] * v - c[5] * o; v = o;
      }
      y[i] = v;
    }
    return y;
  }
  function highpass(x) {
    const n = x.length, e = 15;
    if (n <= e) return Float64Array.from(x);
    const ext = new Float64Array(n + 2 * e);
    for (let i = 0; i < e; i++) ext[i] = 2 * x[0] - x[e - i];
    for (let i = 0; i < n; i++) ext[e + i] = x[i];
    for (let i = 0; i < e; i++) ext[e + n + i] = 2 * x[n - 1] - x[n - 2 - i];
    const f = sosfilt(HP, ext, HP_ZI, ext[0]);
    f.reverse();
    const b = sosfilt(HP, f, HP_ZI, f[0]);
    b.reverse();
    return b.subarray(e, e + n);
  }

  /* ---------- FFT, 2048 points ---------- */
  const N = 2048, H = 512, NB = N / 2 + 1;
  const WIN = new Float64Array(N); for (let i = 0; i < N; i++) WIN[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const WSUM = WIN.reduce((a, b) => a + b, 0);
  const REV = new Uint32Array(N); for (let i = 0, j = 0; i < N; i++) { REV[i] = j; let b = N >> 1; while (j & b) { j ^= b; b >>= 1; } j |= b; }
  const COS = new Float64Array(N / 2), SIN = new Float64Array(N / 2);
  for (let i = 0; i < N / 2; i++) { COS[i] = Math.cos((2 * Math.PI * i) / N); SIN[i] = Math.sin((2 * Math.PI * i) / N); }
  function fft(re, im, inv) {
    for (let i = 0; i < N; i++) { const j = REV[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    const sg = inv ? 1 : -1;
    for (let len = 2; len <= N; len <<= 1) {
      const half = len >> 1, step = N / len;
      for (let i = 0; i < N; i += len) {
        for (let k = 0; k < half; k++) {
          const wr = COS[k * step], wi = sg * SIN[k * step], a = i + k, b = a + half;
          const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        }
      }
    }
  }
  // Short-time spectra the way scipy.signal.stft makes them (hann, hop 512, zero boundary, not padded, 'spectrum' scaling).
  function stft(x) {
    const L = x.length, F = Math.floor(L / H) + 1, re = new Float64Array(NB * F), im = new Float64Array(NB * F);
    const at = (i) => (i >= 0 && i < L ? x[i] : 0);
    const zr = new Float64Array(N), zi = new Float64Array(N);
    for (let f = 0; f < F; f += 2) {
      const s1 = f * H - N / 2, s2 = (f + 1) * H - N / 2, two = f + 1 < F;
      for (let i = 0; i < N; i++) { zr[i] = at(s1 + i) * WIN[i]; zi[i] = two ? at(s2 + i) * WIN[i] : 0; }
      fft(zr, zi, false);
      for (let k = 0; k < NB; k++) {
        const j = (N - k) % N, ar = zr[k], ai = zi[k], br = zr[j], bi = zi[j];
        re[k * F + f] = (ar + br) / 2 / WSUM; im[k * F + f] = (ai - bi) / 2 / WSUM;
        if (two) { re[k * F + f + 1] = (ai + bi) / 2 / WSUM; im[k * F + f + 1] = (br - ar) / 2 / WSUM; }
      }
    }
    return { re, im, F };
  }
  // ...and back (scipy.signal.istft): window, overlap-add, divide by the summed squared window, drop the boundary.
  function istft(re, im, F) {
    const len = N + (F - 1) * H, out = new Float64Array(len), norm = new Float64Array(len);
    const zr = new Float64Array(N), zi = new Float64Array(N);
    for (let f = 0; f < F; f += 2) {
      const two = f + 1 < F;
      for (let k = 0; k < NB; k++) {
        let ar = re[k * F + f], ai = im[k * F + f], br = two ? re[k * F + f + 1] : 0, bi = two ? im[k * F + f + 1] : 0;
        if (k === 0 || k === N / 2) { ai = 0; bi = 0; }
        zr[k] = ar - bi; zi[k] = ai + br;
        if (k > 0 && k < N / 2) { zr[N - k] = ar + bi; zi[N - k] = -ai + br; }
      }
      fft(zr, zi, true);
      for (let g = 0; g < (two ? 2 : 1); g++) {
        const s = (f + g) * H, src = g ? zi : zr;
        for (let i = 0; i < N; i++) { out[s + i] += (src[i] / N) * WSUM * WIN[i]; norm[s + i] += WIN[i] * WIN[i]; }
      }
    }
    const res = new Float64Array(len - N);
    for (let i = 0; i < res.length; i++) { const nn = norm[i + N / 2]; res[i] = out[i + N / 2] / (nn > 1e-10 ? nn : 1); }
    return res;
  }

  /* ---------- noise reduction: noisereduce's stationary spectral gate, profiled on the room tone ---------- */
  const EPS = 2.220446049250313e-16, CHUNK = 600000, PADN = 30000;
  function toDb(re, im, F) {   // 20 log10(|X| + eps), floored at each frequency's loudest minus 80 dB
    const d = new Float64Array(NB * F);
    for (let k = 0; k < NB; k++) {
      let mx = -Infinity;
      for (let f = 0; f < F; f++) { const i = k * F + f, v = 20 * Math.log10(Math.hypot(re[i], im[i]) + EPS); d[i] = v; if (v > mx) mx = v; }
      for (let f = 0; f < F; f++) { const i = k * F + f; if (d[i] < mx - 80) d[i] = mx - 80; }
    }
    return d;
  }
  const tri = (n) => { const a = []; for (let i = 1; i <= n + 1; i++) a.push(i / (n + 1)); for (let i = n; i >= 1; i--) a.push(i / (n + 1)); const s = a.reduce((x, y) => x + y, 0); return a.map((v) => v / s); };
  const SMF = tri(Math.trunc(500 / (SR / (N / 2)))), SMT = tri(Math.trunc(50 / ((H / SR) * 1000)));
  function threshold(noise) {
    const nz = noise.length > CHUNK ? noise.subarray(0, CHUNK) : noise;
    const { re, im, F } = stft(nz), d = toDb(re, im, F), th = new Float64Array(NB);
    for (let k = 0; k < NB; k++) {
      let m = 0; for (let f = 0; f < F; f++) m += d[k * F + f]; m /= F;
      let v = 0; for (let f = 0; f < F; f++) { const e = d[k * F + f] - m; v += e * e; }
      th[k] = m + Math.sqrt(v / F) * 1.5;
    }
    return th;
  }
  function gateChunk(x, th, prop) {
    const { re, im, F } = stft(x), m = new Float64Array(NB * F);
    // In amplitude rather than dB (the same test, without a logarithm per bin):
    // max(20 log10(|X|+eps), loudest-80) > th  is  |X|+eps > 10^(th/20)  or  loudest+eps > 10^((th+80)/20)
    for (let k = 0; k < NB; k++) {
      const T = Math.pow(10, th[k] / 20); let mx = 0;
      for (let f = 0; f < F; f++) { const i = k * F + f, a = Math.sqrt(re[i] * re[i] + im[i] * im[i]) + EPS; m[i] = a; if (a > mx) mx = a; }
      const all = mx > T * 1e4;
      for (let f = 0; f < F; f++) { const i = k * F + f; m[i] = (all || m[i] > T ? 1 : 0) * prop + (1 - prop); }
    }
    // smooth the mask: 'same' convolution with a separable triangle, 21 bins by 9 frames
    const t = new Float64Array(NB * F), cf = (SMF.length - 1) / 2, ct = (SMT.length - 1) / 2;
    for (let k = 0; k < NB; k++) for (let f = 0; f < F; f++) {
      let s = 0; for (let j = -cf; j <= cf; j++) { const kk = k + j; if (kk >= 0 && kk < NB) s += m[kk * F + f] * SMF[j + cf]; } t[k * F + f] = s;
    }
    for (let k = 0; k < NB; k++) for (let f = 0; f < F; f++) {
      let s = 0; for (let j = -ct; j <= ct; j++) { const ff = f + j; if (ff >= 0 && ff < F) s += t[k * F + ff] * SMT[j + ct]; }
      const i = k * F + f; re[i] *= s; im[i] *= s;
    }
    const y = istft(re, im, F), out = new Float64Array(x.length);
    out.set(y.subarray(0, Math.min(y.length, x.length)));
    return out;
  }
  async function denoise(y, noise, prop) {
    const th = threshold(noise), n = y.length, out = new Float32Array(n);
    const run = (s, e) => {
      const L = e - s + 2 * PADN, c = new Float64Array(L);
      for (let i = 0; i < L; i++) { const j = s - PADN + i; if (j >= 0 && j < n) c[i] = y[j]; }
      return gateChunk(c, th, prop).subarray(PADN, PADN + (e - s));
    };
    if (n <= CHUNK) { out.set(run(0, n)); return out; }
    for (let ch = 0; ch * CHUNK < n; ch++) {
      const r = run(ch * CHUNK, (ch + 1) * CHUNK), len = Math.min(CHUNK, n - ch * CHUNK);
      out.set(r.subarray(0, len), ch * CHUNK); await pause();
    }
    return out;
  }
  // High-pass, noise reduction profiled on the session's room tone, then the de-esser.
  async function clean(y, room, strength) {
    const h = Float32Array.from(highpass(y));
    return deEss(strength <= 0 ? h : await denoise(h, highpass(room), strength));
  }

  /* ---------- de-esser: softens sharp "s" sounds, and leaves everything else alone ----------
     Frame by frame (2048 points, hop 512): when the 5-10 kHz band carries more than a set share of the voice's energy,
     everything above 4.5 kHz is turned down for that moment, by at most MAX dB, with a fast attack and a slow release.
     Hann in and out at 75% overlap sums to 1.5, so the output is divided by that. */
  function deEss(x, o = {}) {
    const SHARE = o.share ?? 0.3, MAX = o.maxDb ?? 6, REL = Math.exp(-H / (SR * (o.releaseS ?? 0.06)));
    const n = x.length, out = new Float64Array(n + N), re = new Float64Array(N), im = new Float64Array(N);
    const bin = (hz) => Math.round((hz * N) / SR), s0 = bin(5000), s1 = bin(10000), t0 = bin(100), h0 = bin(4000), h1 = bin(4500);
    let red = 0;
    for (let st = -N; st < n; st += H) {
      for (let i = 0; i < N; i++) { const j = st + i; re[i] = (j >= 0 && j < n ? x[j] : 0) * WIN[i]; im[i] = 0; }
      fft(re, im, false);
      let band = 0, tot = 0;
      for (let k = t0; k <= s1; k++) { const e = re[k] * re[k] + im[k] * im[k]; tot += e; if (k >= s0) band += e; }
      const share = tot > 0 ? band / tot : 0, level = 10 * Math.log10(band / (WSUM * WSUM) + 1e-20);
      const want = share > SHARE && level > -70 ? Math.min(MAX, 1.5 * 10 * Math.log10(share / SHARE)) : 0;
      red = want > red ? want : red * REL + want * (1 - REL);
      if (red > 0.05) {
        const g = Math.pow(10, -red / 20);
        for (let k = h0; k <= N / 2; k++) {
          const gk = k >= h1 ? g : 1 + (g - 1) * ((k - h0) / (h1 - h0));
          re[k] *= gk; im[k] *= gk; if (k > 0 && k < N / 2) { re[N - k] *= gk; im[N - k] *= gk; }
        }
      }
      fft(re, im, true);
      for (let i = 0; i < N; i++) { const j = st + i; if (j >= 0 && j < n) out[j] += (re[i] / N) * WIN[i] / 1.5; }
    }
    return Float32Array.from(out.subarray(0, n));
  }

  /* ---------- trim, joins, room-tone bed ---------- */
  /* The voice runs from the first to the last stretch of 80 ms (8 frames) that is all above the gate. A key click,
     a tap or a pop is shorter than that, so it never counts as the start or end of speech. */
  const SUSTAIN = 8;
  function voicedSpan(rd, gate) {
    const n = rd.length; let a = -1, b = -1, run = 0;
    for (let k = 0; k < n; k++) { run = rd[k] > gate ? run + 1 : 0; if (run >= SUSTAIN) { if (a < 0) a = k - SUSTAIN + 1; b = k; } }
    if (a < 0) { for (let k = 0; k < n; k++) if (rd[k] > gate) { if (a < 0) a = k; b = k; } }   // nothing that long: any sound at all
    return [a, b];
  }
  /* A tap (a key, a knock) is a burst of 200 ms or less that peaks in its first 30 ms. Taps at the very start or end of a
     take, with 80 ms or more of quiet between them and the voice, are cut off with everything outside them. */
  function framesDb(y, f) {
    const n = Math.floor(y.length / f), rd = new Float64Array(n);
    for (let k = 0; k < n; k++) { let s = 0; for (let i = k * f; i < (k + 1) * f; i++) s += y[i] * y[i]; rd[k] = 20 * Math.log10(Math.sqrt(s / f + 1e-20)); }
    return rd;
  }
  function bursts(rd, gate, join) {   // runs of frames above the gate, joined across gaps of up to join frames
    const out = []; let s = -1, e = -1;
    for (let k = 0; k < rd.length; k++) if (rd[k] > gate) { if (s >= 0 && k - e - 1 <= join) e = k; else { if (s >= 0) out.push([s, e]); s = k; e = k; } }
    if (s >= 0) out.push([s, e]);
    return out;
  }
  const isTap = (rd, b) => { let pk = b[0]; for (let k = b[0]; k <= b[1]; k++) if (rd[k] > rd[pk]) pk = k; return b[1] - b[0] + 1 <= 20 && pk - b[0] <= 2; };
  function edgeTaps(rd, gate) {   // [first frame, end frame) that may hold the voice
    const bs = bursts(rd, gate, 3); let a = 0, z = rd.length;
    for (let k = 0; k + 1 < bs.length && isTap(rd, bs[k]) && bs[k + 1][0] - bs[k][1] - 1 >= 8; k++) a = Math.min(bs[k][1] + 3, bs[k + 1][0]);
    for (let k = bs.length - 1; k >= 1 && bs[k][0] >= a && isTap(rd, bs[k]) && bs[k][0] - bs[k - 1][1] - 1 >= 8; k--) z = Math.max(bs[k][0] - 2, bs[k - 1][1] + 1);
    return [a, z];
  }
  function trimSpan(y, floorDb) {
    const f = Math.trunc(SR * 0.01), rd = framesDb(y, f), n = rd.length;
    let mx = -Infinity; for (let k = 0; k < n; k++) if (rd[k] > mx) mx = rd[k];
    const gate = Math.max(floorDb + 12, mx - 45), [ta, tz] = edgeTaps(rd, gate);
    const [a0, b0] = voicedSpan(rd.subarray(ta, tz), gate);
    if (a0 < 0) return [0, y.length];
    const lo = ta * f, hi = tz === n ? y.length : tz * f;
    return [Math.max(lo, (a0 + ta) * f - Math.trunc(PAD_IN * SR)), Math.min(hi, (b0 + ta + 1) * f + Math.trunc(PAD_OUT * SR))];
  }
  function trim(y, floorDb) { const [a, b] = trimSpan(y, floorDb); return y.slice(a, b); }
  /* Seconds of actual speaking in a trimmed part: first word to last, minus every pause of 0.3 s or more
     (frames 10 ms; quiet = below the louder of floor + 12 dB and the part's 95th-percentile level - 35 dB). */
  function speakingS(y, floorDb) {
    const f = Math.trunc(SR * 0.01), n = Math.floor(y.length / f), rd = new Float64Array(n);
    for (let k = 0; k < n; k++) { let s = 0; for (let i = k * f; i < (k + 1) * f; i++) s += y[i] * y[i]; rd[k] = 20 * Math.log10(Math.sqrt(s / f + 1e-20)); }
    if (!n) return 0;
    const srt = Float64Array.from(rd).sort(), gate = Math.max(floorDb + 12, srt[Math.floor(0.95 * (n - 1))] - 35);
    const [a, b] = voicedSpan(rd, gate);
    if (a < 0) return 0;
    let quiet = 0, run = 0;
    for (let k = a; k <= b + 1; k++) { if (k <= b && rd[k] <= gate) run++; else { if (run >= 30) quiet += run; run = 0; } }
    return (b - a + 1 - quiet) * 0.01;
  }
  /* Pace: words a minute while speaking. A part is flagged when it is a quarter faster or a fifth slower than
     the day's median (the reader's own pace that day, with three or more parts to compare), or is outside 100-260. */
  function paceWarnings(parts) {
    const ok = parts.filter((p) => p.wpm != null), r = ok.map((p) => p.wpm).sort((x, y) => x - y), out = [];
    const M = r.length >= 3 ? (r.length % 2 ? r[(r.length - 1) / 2] : (r[r.length / 2 - 1] + r[r.length / 2]) / 2) : null;
    for (const p of ok) {
      const w = Math.round(p.wpm);
      if (M != null && p.wpm > 1.25 * M) out.push(`Part ${p.p} is faster than the rest of this recording: ${w} words a minute while speaking, against ${Math.round(M)} across the recording.`);
      else if (M != null && p.wpm < 0.8 * M) out.push(`Part ${p.p} is slower than the rest of this recording: ${w} words a minute while speaking, against ${Math.round(M)} across the recording.`);
      else if (p.wpm > 260 || p.wpm < 100) out.push(`Part ${p.p} is very ${p.wpm > 260 ? "fast" : "slow"}: ${w} words a minute while speaking.`);
    }
    return out;
  }
  function equalPower(n) {
    const i = new Float32Array(n), o = new Float32Array(n), st = Math.PI / 2 / (n - 1);
    for (let k = 0; k < n; k++) { const t = Math.fround(k * st); i[k] = Math.sin(t); o[k] = Math.cos(t); }
    return [i, o];
  }
  function mulberry32(seed) {
    let a = seed | 0;
    return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  /* The quiet stretches of a room recording: 50 ms frames no more than 6 dB over its usual level (its 20th percentile),
     0.3 s or more from any louder moment and 0.5 s from either end, 1.5 s long or more. A stomach, a car or a voice in
     the room tone is left out, so it never repeats in the silences. Returns sample ranges and the louder moments (s). */
  function roomRuns(raw, o = {}) {
    // A room recording: 1.5 s stretches, 0.5 s from the ends and 0.3 s from any louder moment, against its 20th percentile.
    // The pauses of a reading (o from chapter): shorter stretches, closer to the words, against its quietest moments.
    const MIN = o.minFrames || 30, EDGE = o.edgeFrames ?? 10, GUARD = o.guardFrames ?? 6, PCT = o.basePct ?? 0.2, ENOUGH = (o.enoughS ?? 3) * SR;
    const h = highpass(raw), f = Math.trunc(0.05 * SR), n = Math.floor(h.length / f), d = new Float64Array(n);
    if (n < 30) return { runs: [[0, raw.length]], heard: [] };
    for (let k = 0; k < n; k++) { let s = 0; for (let i = k * f; i < (k + 1) * f; i++) s += h[i] * h[i]; d[k] = 10 * Math.log10(s / f + 1e-20); }
    const base = Float64Array.from(d).sort()[Math.floor(PCT * (n - 1))], ok = new Uint8Array(n).fill(1), heard = [];
    for (let k = 0; k < n; k++) {
      if (k < EDGE || k >= n - EDGE) ok[k] = 0;
      if (d[k] > base + 6) {
        if (heard.length && k - heard[heard.length - 1][1] <= 1) heard[heard.length - 1][1] = k; else heard.push([k, k]);
        for (let j = Math.max(0, k - GUARD); j <= Math.min(n - 1, k + GUARD); j++) ok[j] = 0;
      }
    }
    let runs = [], total = 0;
    for (let k = 0; k < n; ) { if (!ok[k]) { k++; continue; } let e = k; while (e + 1 < n && ok[e + 1]) e++; if (e - k + 1 >= MIN) { runs.push([k * f, (e + 1) * f]); total += (e - k + 1) * f; } k = e + 1; }
    if (total < ENOUGH) {   // hardly a quiet moment: the quietest stretch of the shortest length
      let best = 0, bv = Infinity;
      for (let k = 0; k + MIN <= n; k++) { let s = 0; for (let j = k; j < k + MIN; j++) s += d[j]; if (s < bv) { bv = s; best = k; } }
      runs = [[best * f, (best + MIN) * f]];
    }
    return { runs, heard: heard.map((x) => x[0] * 0.05) };
  }
  function makeBed(room, n, rnd, runs = [[0, room.length]]) {
    const segMax = Math.trunc(4 * SR), x0 = Math.trunc(0.5 * SR), out = new Float32Array(n + segMax);
    let pos = 0;
    while (pos < n) {
      const r = runs[Math.floor(rnd() * runs.length)], L = r[1] - r[0], seg = Math.min(segMax, L), s = r[0] + Math.floor(rnd() * Math.max(1, L - seg));
      const x = Math.max(2, Math.min(x0, Math.floor(seg / 3))), [fin, fout] = equalPower(x);
      for (let i = 0; i < seg; i++) {
        let v = room[s + i];
        if (pos > 0 && i < x) { v *= fin[i]; out[pos + i] *= fout[i]; }
        out[pos + i] += v;
      }
      pos += seg - x;
    }
    return out.subarray(0, n);
  }
  // Room tone over y[a, b), easing in and out over 40 ms; taken from the start of a quiet stretch.
  function patch(y, a, b, room, run) {
    const L = run[1] - run[0], x = Math.max(2, Math.min(Math.trunc(XF * SR), Math.floor((b - a) / 2))), [fin, fout] = equalPower(x);
    for (let i = a; i < b; i++) {
      const v = room[run[0] + ((i - a) % L)], k = i - a, j = i - (b - x);
      y[i] = k < x ? y[i] * fout[k] + v * fin[k] : j >= 0 ? v * fout[j] + y[i] * fin[j] : v;
    }
  }

  /* ---------- sounds in the pauses ----------
     A sound in a pause that is much quieter than the voice (15 dB or more below the reading) and 0.3 s or more from
     any spoken word is not the reader: a child calling from another room, a stomach, a car outside. It is taken out and
     the pause filled with room tone. Anything as loud as the voice is left alone, since it could be the reader, and a sound
     under the words can't be told apart or taken out. Returns [[from, to]] in samples. */
  function strays(y, floorDb) {
    const f = Math.trunc(SR * 0.01), rd = framesDb(y, f), n = rd.length, out = [];
    if (n < 2) return out;
    const p95 = Float64Array.from(rd).sort()[Math.floor(0.95 * (n - 1))], gate = Math.max(floorDb + 10, p95 - 40), bs = bursts(rd, gate, 5);
    const peak = ([b0, b1]) => { let m = -Infinity; for (let k = b0; k <= b1; k++) m = Math.max(m, rd[k]); return m; };
    const loud = bs.filter((b) => peak(b) > p95 - 15);
    if (!loud.length) return out;
    for (const b of bs) {
      if (peak(b) > p95 - 15 || b[1] - b[0] + 1 < 3) continue;
      if (loud.some(([l0, l1]) => l1 >= b[0] - 30 && l0 <= b[1] + 30)) continue;
      const a = Math.max(0, b[0] * f - Math.trunc(0.05 * SR)), z = Math.min(y.length, (b[1] + 1) * f + Math.trunc(0.05 * SR));
      if (out.length && a <= out[out.length - 1][1] + Math.trunc(0.3 * SR)) out[out.length - 1][1] = z; else out.push([a, z]);   // one call, one cut
    }
    return out;
  }
  function place(buf, y, at) {
    const n = Math.trunc(XF * SR), [fin, fout] = equalPower(n), end = at + y.length, seg = Float32Array.from(y);
    for (let i = 0; i < n; i++) seg[i] = seg[i] * fin[i] + buf[at + i] * fout[i];
    for (let i = 0; i < n; i++) { const j = seg.length - n + i; seg[j] = seg[j] * fout[i] + buf[end - n + i] * fin[i]; }
    buf.set(seg, at);
  }

  /* ---------- the bell: the same struck bowl as pipeline/bell.py, with its random draws written out ---------- */
  const BELL_PH = [[3.927590651355011, 5.637360571650786], [4.873776931938056, 1.4150185072200883], [1.8860003910648933, 5.488698173149897], [0.033082884284244704, 5.159930332220927]];
  const BELL_TAP = [-0.49220651855132963,-0.6204748998199404,0.4898420501851982,0.35688700816006075,0.10541424899789856,-0.9304680447082047,-0.02925182246327349,0.6953031944582878,-1.344214547285082,-0.45761576104021817,-1.901222739800844,-1.289537739784976,-1.8417350377917323,-0.23509113107468127,-1.2674464814437032,0.2712643588217015,0.15675108662422516,-0.18693094462995438,-2.516759710820513,-0.5386928958466366,-0.048500945401071985,0.11330898600330756,-1.5301357655053935,-0.47775327603393064,-0.9785190780566395,-0.8088372394255993,1.0608986233860787,-0.8075346753318965,-0.0325217049455206,0.8843898673831739,-0.583600432743302,-0.11170194958415963,0.11046414324948059,0.06378177425506196,-1.2250558264176934,0.0761402303770081,1.3588234217415376,-1.5471446781284823,0.8593826880215982,0.11935402569658124,-0.6414703941072214,2.000416546342423,0.7622597120847118,-1.1992889021052233,0.07451622877146342,0.5766895836701853,-0.1887821253507493,0.682910267195206,-0.06651732014941557,0.6672475608343279,1.438522591656152,-0.6756622510056528,0.20313861038960904,-0.46330757653841514,0.12726841122583082,-1.18719452785014,-0.5793015965026732,-0.1961959728044967,0.8987638721004078,1.145222007454132,-1.323527792484255,-0.7946423659870495,0.6469034225734218,-1.9924197841744944,-0.46316986495236695,-0.09728692567008902,1.2570149772868198,0.6894039005707556,-0.32721342022219785,-0.3685758940999591,-0.25019540051792494,1.5235294004561601,-0.4280249425728672,-0.3036803883647294,0.35258906728526535,-0.12077044508645512,-0.19728422796572256,-1.1140671431510563,-0.011521468038548173,-0.4435812229744192,1.1661277761902227,0.6530885027011638,-0.024143613009932233,0.6683810232673438,-0.3398695517131494,1.052126358426947,-0.005399560671626605,0.5833823541804138,-1.2908932453234871,0.34668004887842974,-1.6882041173665416,-2.0353289449399323,-0.3044768777114372,-0.8999276075985952,0.16405279571222256,2.2447566264860495,-0.8317231814120817,-0.6239435864439059,0.2054039460646989,0.49301329141235634,-0.1764060659057582,-0.20593033025321647,0.7024629551205442,0.5199076370338984,-1.0336758320736887,-0.07918131861584184,0.035286848661474135,-1.0544846220491104,0.25983910067436333,-0.8579564771765439,0.9720667079170427,0.1927459126050724,0.08930648576905029,-0.591028352856274,-0.11860982387769403,-1.9977462929070549,-1.1314074705230586,0.3628397991887543,-2.1285670418221447,0.8466085214811634,-1.7460964753739088,0.7567385026642676,-0.8454970328793241,0.7789910843424612,0.1309512075847998,-1.5368349402914887,1.2491487495584548,1.4417071555226115,-0.0658049060002071,-0.27391627217232034,-0.15986696597063635,-0.9751523227787462,1.0985867597569177,-0.5428919317301868,-0.051190412691676575,-0.7932964032030436,-0.6260730997201972,-1.2777251516511705,1.2570693137143927,-0.15408757320601318,0.9659216187288089,0.01332459691325976,-0.6944035277028942,-0.3266852600022522,-0.5602310505028996,0.007959099184913658,-0.3752668396769557,-0.29992171594179834,-1.3785746841359137,-0.8068459276211205,1.65405754880043,-0.6712332162517173,-1.0540937876234928,0.33732633257503086,1.407272199556532,-1.454024302481208,-0.20852184825127065,-0.6320525539349078,-1.7610194743274028,0.7349267092583915,-0.02344391855484465,0.07144184429260535,-0.7523114724455892,0.4547841629969166,-0.539297349487321,-0.1429032084967607,-1.108260792181513,-1.2161027602081953,1.3355318553000226,-0.5071047045384752,0.2916803563558019,-0.03379043476737232,-0.44114520276218416,-0.5079609703372195,0.6300825914455861,-0.3018676045339098,-0.15144364817129202,0.022221557194479512,1.1765083202520015,0.6805109746331383,0.3826002677279928,-0.5635713933532417,-1.3819687200064654,0.949529931735302,0.9664471342208761,-0.1407083991233403,0.541883841603518,0.781443053885405,0.8311844526649818,0.9213834732464707,-0.45561765066113274,1.5149729826647176,-1.2465930582857083,0.861723076993649,0.4939320790307585,0.8736191135245024,1.8790083070967372,1.484445473378649,-1.145176907189325,-1.688671580267857,0.8168890590537966,-1.015012415875923,-0.0124053886475133,0.839727477005194,-1.6437973511855861,-2.1099804543094787,0.259299020337227,0.04438588961329704,-0.24580307138192253,0.03853476377021816,-0.8605156073672797,-1.5134944072721068,-0.1666548508803217,-0.9717086910493917,-1.643481322411107,0.5056810713932767,-0.061398628422175805,0.40652853663281385,-0.9892949414259369,-0.6580587918366578,-0.9990430272201656,-0.8866418670580481,0.19540791774940214,-0.7829746163349458,0.3560662888202746,0.3397559254182162,2.0251609868801026,-1.3927890458668095,0.8879023778350454,-0.0894879618884183,-0.01402973013099694,-1.4498638219066111,-0.4601938127246543,0.743197263443954,-0.08247837201730518,0.08105437041126562,-0.29071668060054134,1.1545697469862868,-0.021472567043494796,-2.200415672482062,-0.6920725504744906,-1.968796607080243,-3.2514384154965383,-0.5301153497723121,1.3335598501027237,0.04711990613059292,-1.1725457074049794,-0.9406998682024224,1.1306132302500087,0.15762662339846478,0.04799924156205696,-0.05346178883805718,0.038400261555346496,0.8054056469437983,0.5525672973560755,0.21570470002449457,-1.0428683575900106,0.511108764909727,-0.6842470779924941,1.0938456759004787,-1.2710508217241274,-0.13762097627558853,-0.007358286291270949,-1.3246455506441366,1.721971643856479,1.4604067672595522,-0.46358376160908316,0.7717211655645232,0.37867606967021183,-2.613559463345258,0.2503980162775905,-0.061344079833248494,0.08321735347453037,-1.0768749198271783,-0.2693470462204049,-0.17825876338229713,1.1880942172123188,0.33442706039101433,-0.005555030202663769,1.5289699979109401,-0.5552479297636472,-0.3894303048753847,-1.8167550113390598,1.5691058462836123,0.9643323681944285,0.9168480445117076,0.6688984464469374,0.110148587663652,0.21548893918232892,-0.2520065902673078,-0.20360042572294623,0.05430361171369427,1.5118295115637772,0.5556879018080786,-0.058460125758861455,-0.5793920504433961,-0.6349984874116595,1.6027050111724899,0.5066873042271038,0.06755055831065467,-0.34618184215272274,-1.1090534117005277,-0.06686155746989603,0.873658034470201,-0.39253724683749003,-0.2272425830005601,-0.22103435143897837,0.10959436799816868,-1.593010878745609,-0.235398351965091,-0.8543955181540714,0.8845850325626053,-0.7705986765648598,0.5770467473006955,1.5244374527267601,-0.3135962612816255,-0.6015762521234661,0.1914322591260928,-0.0020290276090286124,-0.9936163473397114,0.4609194157133795,2.015516053475408,-0.25811199526572426,-0.2028761960646632,-1.0449320235690858,0.3190884516865476,-1.2469762247076281,-1.1069310243514836,1.2796672718437896,-0.9054530593946442,1.0813575693313382,1.524358003782807,0.2593264574767428,0.5533914028508236,1.9522509436867783,-0.19672840206571665,-0.5930057969416156,-1.3532310647829418,0.041707080346346355,1.4791442109183066,0.9595953814008653,-0.9420912414179574,-0.855375383832596,-0.5041712293409636,0.2922680824953417,-0.20531142710368377,0.21445394544308127,0.2967393780454473,-0.2987735866784475,-0.040173941602943734,0.20659237721603418,-0.08396970353317602,0.5035208649940508,1.8708757733280048,0.5919722847708305,0.05581054640855185,-1.6861186233619148,0.38795708601520174,-1.9466784117672074,-1.409034086156122,0.8546392524687652,0.7062350601366643,-0.14993899834888477,-1.7100111061522156,-0.37134851689085024,-0.678738318216024,0.6368407461302101,2.2577305324275314,0.21693048795465586,-0.7793111280321169,-1.1705515303032201,-0.05609428076827262,-0.17679319351358783,-1.1515191595274716,0.1163552356921842,-1.1509135213108617,1.1121072717293008,1.0626506057881553,1.0847512652964209,-0.4740504706085282,0.5145205633180888,-0.13206950521935684,-0.38881206140248165,-0.3391456571420661,-1.2997152730341506,-1.4438636958951212,0.7943147908760457,-0.19123540391952007,0.21642485112762316,1.0017103884541199,-1.7331324950160742,-0.784130073815894,0.17533484346507067,0.39209478666557296,-0.3770744504010968,1.0291792326978486,0.2103949388296369,-1.2133821388278598,-0.9307637759906452,0.8054710604946225,0.4638314564560598,-1.899061239006601,1.3477123038624088,0.5980270310938874,1.3433429876964984,-0.383700881075084,-0.2957062213323259,-1.126457084751319,2.5369295701318877,-0.17545422540714875,1.5875331920819455,-0.6472924513872795,0.16384119233310074,-1.67135248657008,-0.382867148766769,0.9837549084000277,-1.2517438155744967,1.072227544934612,0.3372378158484627,-1.0439509249842558,-0.5015972714256735,-0.4590656767054133,-0.04951933794250218,-0.5361439659430923,-0.8272879008045365,-0.30458770251481737,-1.026889738609049,-1.289526572643077,-0.04817648250735862,0.8828742255545683,-1.529371705117365,0.0035081514639604466,-0.6499561948012956,-0.9771454371346897,0.8534376527146189,-0.5181696890906662,1.4983016830648794,-0.7798393641463933,0.38650199362583243,-0.22728300655720315,-0.7540218091263632,0.5876750425777528,-0.15498257307480726,0.6032105807136467,-0.047291507216996057,-1.0858162553014383,-0.10206924318890695,0.05195516951614051,0.9584629538811972,-0.9062690073351785,-0.03932985326730542,-1.721878730230039,0.6514930603433157,-1.0814829746406458,-1.8063595210836054,-0.0592168342747372,1.1056849586628463,-1.5244469482118754,-1.0880355853884272,-0.7432748910532813,-1.1294966463420033,0.37942788833458474,-0.8073674450444858,-0.7215147364602021,0.5833053986823111,-0.7555146309686842,0.43278009778072224,-0.9713851718820432,-1.2121385142152894,-1.8354492891909227,1.861202786911729,-0.32025903213099666,0.24393336794842915,-0.0310495089807992,0.15996175700726273,0.04968647937437248,1.9082170392026987,-1.0389265909571472,-1.557462106098177,-1.0119596684843548,-1.3347090097585461,0.7469620524819425,0.8203782095377569,-0.9613155451503265,-1.3904357764629918,-0.35479665314109476,1.3911238778763935,-2.819569417798316,0.5266267690158747,-1.0757552274485853,1.0403671465412743,-1.077923940876752,-0.2854158272158405,-1.5062791006395633,-0.9772578504980973,1.3858391630461182,0.8205786858900587,-0.40166815215067564,-0.8701723702042559,-1.893807136511814,-0.3936567119009843,-0.030903252586298,-0.08405435783448403,-0.0937919279761702,-1.121809627226926,-0.06627388536561797,-0.038673379535105926,1.2905620378031775,1.8667334543523622,-0.13698902691779163,-0.7663059511758866,-0.06498212976196366,-0.607621275254437,-0.7424338157462491,-0.05865015192214237,-1.0433044311523152,0.6061067511550176,-0.10391554918407729,0.25000830685995257,-0.18294003597067152,-0.7272544472524123,-0.9479595597488518,-0.23727600432454096,-0.5487603374278119,0.23390133320957562,-0.004431703197639366,-1.3623067479227293,0.06712129942835174,-1.3428604171407572,-0.6164776255192805,-0.2943536092178474,-2.075273277911311,0.09150744785998134,0.15098334971433505,-0.15802419342467286,-0.4243172724715942,-0.37360366010814,-0.9765394686110568,-0.2697003697288119,-0.5526118035148618,0.09168539268739877,-1.2041360895448572,0.235589909011144,0.1432188934776698,-0.1415628321787237,-0.439204823086289,0.5523398924701125,-1.6646017067938645,0.4604533381451202,0.24303746619037217,0.28337629253461555,0.3833125924326753,-0.6536444065928503,-0.25946005830143554,0.6370583312163494,0.4306392440831103,0.20671276544264874,-1.5143202451196276,0.5378871148832081,1.1694709919931063,1.0096714930428576,0.2338780487691054,-1.5576786036041945,0.9425448142280201,-0.1472546367197673,-2.5325196480669656,0.37720740310720396,-1.4921717830795365,-1.296440580195063,-0.6349588923738527,1.272591177882884,-0.37084535417839304,0.2709915877367156,1.7479679637522305,1.5940297626557918,-0.10335341582736501];
  function bell() {
    const len = Math.trunc(SR * 10), y = new Float64Array(len);
    const P = [[1.0, 1.0, 6.5, 0.55], [2.71, 0.42, 4.2, 0.9], [5.02, 0.16, 2.4, 1.4], [7.98, 0.06, 1.4, 1.9]];
    P.forEach(([r, a, d, beat], k) => {
      const f = 233 * r, ph = BELL_PH[k];
      for (let i = 0; i < len; i++) { const t = i / SR; y[i] += a * Math.exp(-t / d) * 0.5 * (Math.sin(2 * Math.PI * (f - beat / 2) * t + ph[0]) + Math.sin(2 * Math.PI * (f + beat / 2) * t + ph[1])); }
    });
    const n = Math.trunc(SR * 0.012), tap = new Float64Array(n);
    for (let i = 0; i < n; i++) tap[i] = BELL_TAP[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * (n + i)) / (2 * n - 1))) * 0.05;
    for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < 24; j++) { const k = i + 11 - j; if (k >= 0 && k < n) s += tap[k] / 24; } y[i] += s; }
    const at = Math.trunc(SR * 0.006); for (let i = 0; i < at; i++) y[i] *= i / (at - 1);
    const fd = Math.trunc(SR * 1.5); for (let i = 0; i < fd; i++) { const g = 1 - i / (fd - 1); y[len - fd + i] *= g * g; }
    let mx = 0; for (const v of y) mx = Math.max(mx, Math.abs(v));
    return Float32Array.from(y, (v) => (v / mx) * 0.5);
  }

  /* ---------- loudness: BS.1770 integrated, gated (pyloudnorm at 48 kHz) ---------- */
  const KW = [[[1.5351828863637502, -2.691804030199196, 1.198426263333146], [1.0, -1.6906995865986896, 0.7325047060963897]],
              [[0.9950442970178917, -1.9900885940357833, 0.9950442970178917], [1.0, -1.990076284018423, 0.9901009040531438]]];
  const roundEven = (x) => { const r = Math.round(x); return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r; };
  function lufs(x) {
    const n = x.length, w = new Float64Array(n);
    for (let i = 0; i < n; i++) w[i] = x[i];
    for (const [b, a] of KW) {   // scipy lfilter, direct form II transposed
      let z0 = 0, z1 = 0;
      for (let i = 0; i < n; i++) { const v = w[i], o = b[0] * v + z0; z0 = b[1] * v - a[1] * o + z1; z1 = b[2] * v - a[2] * o; w[i] = o; }
    }
    const cs = new Float64Array(n + 1); for (let i = 0; i < n; i++) cs[i + 1] = cs[i] + w[i] * w[i];
    const Tg = 0.4, step = 1.0 - 0.75, nb = roundEven((n / SR - Tg) / (Tg * step)) + 1, z = [];
    for (let j = 0; j < nb; j++) {
      const l = Math.min(n, Math.trunc(Tg * (j * step) * SR)), u = Math.min(n, Math.trunc(Tg * (j * step + 1) * SR));
      z.push((1.0 / (Tg * SR)) * (cs[u] - cs[l]));
    }
    const L = z.map((v) => -0.691 + 10 * Math.log10(v));
    const mean = (idx) => idx.reduce((s, j) => s + z[j], 0) / idx.length;
    const ja = z.map((_, j) => j).filter((j) => L[j] >= -70);
    const gr = -0.691 + 10 * Math.log10(mean(ja)) - 10;
    const jr = z.map((_, j) => j).filter((j) => L[j] > gr && L[j] > -70);
    return jr.length ? -0.691 + 10 * Math.log10(mean(jr)) : -Infinity;
  }
  const gainTo = (x, target, lu) => { const g = Math.pow(10, (target - (lu == null ? lufs(x) : lu)) / 20); const y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) y[i] = x[i] * g; return y; };

  /* ---------- light compression: ffmpeg acompressor, threshold 0.063 (-24 dBFS), 3:1, 10/200 ms, knee 6 ---------- */
  function compress(x, o = {}) {
    const thr = o.threshold || 0.063, ratio = o.ratio || 3, knee = o.knee || 6, atk = o.attack || 10, rel = o.release || 200;
    const ac = Math.min(1, 1 / ((atk * SR) / 4000)), rc = Math.min(1, 1 / ((rel * SR) / 4000));
    const thres = Math.log(thr), lks = thr / Math.sqrt(knee), lkst = thr * Math.sqrt(knee);
    const adjStart = lks * lks, kStart = Math.log(lks), kStop = Math.log(lkst);
    const cks = (kStop - thres) / ratio + thres;   // compressed knee stop
    // Hermite curve through the knee, from (kStart, kStart) slope 1 to (kStop, cks) slope 1/ratio
    const kw = kStop - kStart, hm0 = kw, hm1 = kw / ratio, hp0 = kStart, hp1 = cks;
    const c3 = 2 * hp0 + hm0 - 2 * hp1 + hm1, c2 = -3 * hp0 - 2 * hm0 + 3 * hp1 - hm1;
    const y = new Float32Array(x.length); let slope = 0;
    for (let i = 0; i < x.length; i++) {
      let a = Math.abs(x[i]); a *= a;   // rms detection
      slope += (a - slope) * (a > slope ? ac : rc);
      let g = 1;
      if (slope > 0 && slope > adjStart) {
        const s = Math.log(slope) * 0.5;
        let gain = (s - thres) / ratio + thres;
        if (knee > 1 && s < kStop) { const t = (s - kStart) / kw; gain = c3 * t * t * t + c2 * t * t + hm0 * t + hp0; }
        g = Math.exp(gain - s);
      }
      y[i] = x[i] * g;
    }
    return y;
  }

  /* ---------- peak limiter: look ahead, ease into and out of each loud peak, never past the limit ----------
     The gain each sample needs is held over a window, then smoothed by two running averages; every average
     only sees gains at or below what that sample needs, so no sample can pass the limit. */
  const LIMIT = 0.596, LIM_A = Math.trunc(0.025 * SR), LIM_B = Math.trunc(0.025 * SR);
  function limit(x) {
    const n = x.length, P = LIM_A + LIM_B - 2, M = n + 2 * P, g = new Float32Array(M).fill(1);
    for (let i = 0; i < n; i++) { const a = Math.abs(x[i]); if (a > LIMIT) g[P + i] = LIMIT / a; }
    // m[k] = min(g[k-P .. k]), by a monotone queue
    const m = new Float32Array(M), q = new Int32Array(M); let h = 0, t = 0;
    for (let k = 0; k < M; k++) {
      while (t > h && g[q[t - 1]] >= g[k]) t--;
      q[t++] = k; if (q[h] < k - P) h++;
      m[k] = g[q[h]];
    }
    const box = (src, w) => { const o = new Float64Array(src.length - w + 1); let s = 0; for (let i = 0; i < w; i++) s += src[i]; o[0] = s / w; for (let i = w; i < src.length; i++) { s += src[i] - src[i - w]; o[i - w + 1] = s / w; } return o; };
    const b1 = box(m.subarray(P), LIM_A), b2 = box(b1, LIM_B), y = new Float32Array(n);
    for (let i = 0; i < n; i++) y[i] = x[i] * Math.min(1, b2[i]);
    return y;
  }

  /* ---------- true peak: BS.1770 4x oversampling ---------- */
  const TPF = [
    [0.0017089843750, 0.0109863281250, -0.0196533203125, 0.0332031250000, -0.0594482421875, 0.1373291015625, 0.9721679687500, -0.1022949218750, 0.0476074218750, -0.0266113281250, 0.0148925781250, -0.0083007812500],
    [-0.0291748046875, 0.0292968750000, -0.0517578125000, 0.0891113281250, -0.1665039062500, 0.4650878906250, 0.7797851562500, -0.2003173828125, 0.1015625000000, -0.0582275390625, 0.0330810546875, -0.0189208984375],
    [-0.0189208984375, 0.0330810546875, -0.0582275390625, 0.1015625000000, -0.2003173828125, 0.7797851562500, 0.4650878906250, -0.1665039062500, 0.0891113281250, -0.0517578125000, 0.0292968750000, -0.0291748046875],
    [-0.0083007812500, 0.0148925781250, -0.0266113281250, 0.0476074218750, -0.1022949218750, 0.9721679687500, 0.1373291015625, -0.0594482421875, 0.0332031250000, -0.0196533203125, 0.0109863281250, 0.0017089843750]];
  const TP0 = Float64Array.from(TPF[0]), TP1 = Float64Array.from(TPF[1]), TP2 = Float64Array.from(TPF[2]), TP3 = Float64Array.from(TPF[3]);
  function truePeakDb(x) {
    let mx = 0;
    for (let i = 0; i < x.length; i++) {
      let s0 = 0, s1 = 0, s2 = 0, s3 = 0;
      const kk = i < 11 ? i : 11;
      for (let k = 0; k <= kk; k++) { const v = x[i - k]; s0 += TP0[k] * v; s1 += TP1[k] * v; s2 += TP2[k] * v; s3 += TP3[k] * v; }
      const a = Math.max(Math.abs(s0), Math.abs(s1), Math.abs(s2), Math.abs(s3)); if (a > mx) mx = a;
    }
    return dbOf(mx);
  }

  /* ---------- sample-rate change: windowed sinc, used for 44.1 kHz takes and for the MP3 ---------- */
  function resample(x, from, to) {
    if (from === to) return Float32Array.from(x);
    const gcd = (a, b) => (b ? gcd(b, a % b) : a), g = gcd(from, to), L = to / g, M = from / g, HW = 16;
    const cut = 0.5 * Math.min(1, to / from) * 0.94, I0 = (v) => { let s = 1, t = 1; for (let k = 1; k < 30; k++) { t *= (v / (2 * k)) ** 2; s += t; } return s; };
    const beta = 8.6, ib = I0(beta), tab = new Float64Array(L * 2 * HW);
    for (let p = 0; p < L; p++) for (let k = -HW + 1; k <= HW; k++) {
      const t = k - p / L, r = t / HW, w = Math.abs(r) <= 1 ? I0(beta * Math.sqrt(1 - r * r)) / ib : 0;
      tab[p * 2 * HW + k + HW - 1] = 2 * cut * (t === 0 ? 1 : Math.sin(2 * Math.PI * cut * t) / (2 * Math.PI * cut * t)) * w;
    }
    const n = Math.floor((x.length * L) / M), y = new Float32Array(n);
    for (let m = 0; m < n; m++) {
      const num = m * M, i0 = Math.floor(num / L), p = num % L, o = p * 2 * HW + HW - 1; let s = 0;
      for (let k = -HW + 1; k <= HW; k++) { const j = i0 + k; if (j >= 0 && j < x.length) s += x[j] * tab[o + k]; }
      y[m] = s;
    }
    return y;
  }

  /* ---------- MP3 (lamejs, 64 kbps mono at 44.1 kHz) and its ID3v2.3 tag ---------- */
  async function mp3(x48, kbps, onProgress) {
    const x = resample(x48, SR, 44100), enc = new lamejs.Mp3Encoder(1, 44100, kbps), out = [], B = 1152 * 20, pcm = new Int16Array(B);
    for (let i = 0; i < x.length; i += B) {
      const n = Math.min(B, x.length - i);
      for (let k = 0; k < n; k++) { const v = Math.max(-1, Math.min(1, x[i + k])); pcm[k] = Math.round(v < 0 ? v * 32768 : v * 32767); }
      const b = enc.encodeBuffer(n === B ? pcm : pcm.subarray(0, n)); if (b.length) out.push(new Uint8Array(b));
      if ((i / B) % 25 === 0) { if (onProgress) onProgress(i / x.length); await pause(); }
    }
    const e = enc.flush(); if (e.length) out.push(new Uint8Array(e));
    return out;
  }
  function id3(tags) {
    const u16 = (s) => { const b = new Uint8Array(2 + s.length * 2); b[0] = 0xff; b[1] = 0xfe; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); b[2 + 2 * i] = c & 255; b[3 + 2 * i] = c >> 8; } return b; };
    const cat = (...a) => { const n = a.reduce((s, x) => s + x.length, 0), o = new Uint8Array(n); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
    const asc = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
    const z16 = new Uint8Array(2);
    const frame = (id, body) => { const h = new Uint8Array(10); h.set(asc(id)); new DataView(h.buffer).setUint32(4, body.length); return cat(h, body); };
    const text = (id, s) => frame(id, cat([1], u16(s)));
    const frames = [];
    for (const [id, v] of [["TIT2", tags.title], ["TALB", tags.album], ["TPE1", tags.artist], ["TPE2", tags.albumArtist], ["TRCK", tags.track],
      ["TPOS", tags.disc], ["TIT1", tags.grouping], ["TCON", tags.genre], ["TYER", tags.year], ["TLAN", tags.language], ["TLEN", tags.lengthMs],
      ["TSSE", tags.encoder]]) if (v) frames.push(text(id, v));
    if (tags.comment) frames.push(frame("COMM", cat([1], asc(tags.language || "eng"), u16(tags.comment.desc), z16, u16(tags.comment.text))));
    if (tags.lyrics) frames.push(frame("USLT", cat([1], asc(tags.language || "eng"), u16(tags.lyrics.desc), z16, u16(tags.lyrics.text))));
    for (const [k, v] of Object.entries(tags.user || {})) frames.push(frame("TXXX", cat([1], u16(k), z16, u16(v))));
    const body = cat(...frames), pad = 256, size = body.length + pad, h = new Uint8Array(10);
    h.set(asc("ID3")); h[3] = 3; h[4] = 0; h[5] = 0;
    h[6] = (size >> 21) & 127; h[7] = (size >> 14) & 127; h[8] = (size >> 7) & 127; h[9] = size & 127;
    return cat(h, body, new Uint8Array(pad));
  }
  // Where each bell, spoken part and silence falls in the finished recording, in seconds from its start.
  // A player can use it to show the right thing at the right time (a reading during its part, time left in a silence).
  function timelineOf(events, d) {
    const r = (x) => Math.round(x * 100) / 100, bells = d.items.filter((i) => i.t === "bell"); let b = 0;
    return events.map((e) => e.k === "bell" ? { k: "bell", at: r(e.t), s: r(bells[b++].s) }
      : e.k === "part" ? { k: "voice", part: e.p.p, at: r(e.t), s: r(e.p.dur) } : { k: "quiet", at: r(e.t), s: r(e.s) });
  }
  // The first and last day a kept take was recorded (YYYY-MM-DD).
  function recordedSpan(parts, man) {
    const days = parts.map((p) => { const e = man.parts[p.id], t = e && e.takes.find((x) => x.file === e.keep); return t && !t.imported && t.at ? t.at.slice(0, 10) : null; }).filter(Boolean).sort();
    return days.length ? (days[0] === days[days.length - 1] ? days[0] : `${days[0]}/${days[days.length - 1]}`) : null;
  }
  // The finished recording's facts, in the one shape the MP3's tags, the day's manifest and the packed cartridge all carry.
  // process.py's recording_of builds the same (the parity test checks it).
  function recordingOf(qc, events, d, parts, man) {
    return { seconds: qc.durationS, recorded: recordedSpan(parts, man), finished: qc.masteredAt.slice(0, 10), loudnessLUFS: qc.loudnessLUFS, timeline: timelineOf(events, d) };
  }
  // Every tag a library, a car or a catalog could want. cart is the cartridge (DATA.cartridge); qc, the finishing report.
  function tagsFor(d, data, cfg, qc) {
    const cart = data.cartridge || {}, W = cart.words || { group: "Stage" }, steps = data.days.filter((x) => x.n > 0).length;
    const transcript = d.items.filter((i) => i.t === "part").flatMap((i) => i.lines.map((l) => l.text)).join("\n");
    const user = { CARTRIDGE: cart.id || "", STEP_ID: d.id, SCRIPT_VERSION: d.version };
    const t = { title: `${d.title} · ${d.theme}`, album: cfg.album, artist: cfg.narrator, albumArtist: cfg.album, track: `${d.n}/${steps}`,
      disc: `${d.stage}/${data.stages.length}`, grouping: `${W.group} ${d.stage}: ${d.stageName}`, genre: cart.genre || "Spoken Word", year: cfg.year,
      language: LANG3[cart.language] || cart.language || null, encoder: "Sacristan (LAME, " + cfg.kbps + " kbps mono)",
      comment: { desc: "aim", text: d.aim }, lyrics: { desc: "script", text: transcript }, user };
    const r = qc && qc.recording;
    if (r) {
      t.lengthMs = String(Math.round(r.seconds * 1000));
      if (r.imported) user.PROVENANCE = "Includes imported audio";
      if (r.recorded) user.RECORDED = r.recorded;
      user.FINISHED = r.finished;
      user.LOUDNESS_LUFS = String(r.loudnessLUFS);
      // ReplayGain 2.0 is referenced to -18 LUFS, the level every recording is made at.
      user.REPLAYGAIN_TRACK_GAIN = `${(TARGET - r.loudnessLUFS).toFixed(2)} dB`;
      if (qc.truePeakDb != null) user.REPLAYGAIN_TRACK_PEAK = Math.pow(10, qc.truePeakDb / 20).toFixed(6);
      user.TIMELINE = JSON.stringify(r.timeline);
    }
    return t;
  }
  const LANG3 = { en: "eng", es: "spa", fr: "fra", de: "deu", it: "ita", la: "lat", pt: "por" };

  /* ---------- a zip, written in pieces so a large cartridge never sits in memory ---------- */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8, c = 0xffffffff) { for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return c; }
  const crcEnd = (c) => (c ^ 0xffffffff) >>> 0;
  function zipLocal(name, crc, csize, size, method) {
    const nb = new TextEncoder().encode(name), h = new Uint8Array(30 + nb.length), v = new DataView(h.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true); v.setUint16(8, method, true);
    v.setUint16(10, 0, true); v.setUint16(12, 0x21, true); v.setUint32(14, crc, true); v.setUint32(18, csize, true); v.setUint32(22, size, true);
    v.setUint16(26, nb.length, true); h.set(nb, 30); return h;
  }
  function zipCentral(entries, at) {   // entries: {name, crc, csize, size, method, off}
    const parts = [];
    for (const e of entries) {
      const nb = new TextEncoder().encode(e.name), h = new Uint8Array(46 + nb.length), v = new DataView(h.buffer);
      v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); v.setUint16(6, 20, true); v.setUint16(8, 0x0800, true); v.setUint16(10, e.method, true);
      v.setUint16(12, 0, true); v.setUint16(14, 0x21, true); v.setUint32(16, e.crc, true); v.setUint32(20, e.csize, true); v.setUint32(24, e.size, true);
      v.setUint16(28, nb.length, true); v.setUint32(42, e.off, true); h.set(nb, 46); parts.push(h);
    }
    const size = parts.reduce((s, p) => s + p.length, 0), end = new Uint8Array(22), v = new DataView(end.buffer);
    v.setUint32(0, 0x06054b50, true); v.setUint16(8, entries.length, true); v.setUint16(10, entries.length, true); v.setUint32(12, size, true); v.setUint32(16, at, true);
    return [...parts, end];
  }

  /* ---------- a whole day ----------
     get(path) returns a take's samples at any rate ({samples, sr}); paths as in the cartridge folder: takes/<folder>/<file>. */
  async function master(d, man, get, cfg, say = () => {}) {
    const warn = [], redo = [];
    if (man.scriptVersion !== d.version) warn.push("The script changed after this was recorded. Check the takes still match it.");
    const parts = d.items.filter((i) => i.t === "part").map((p) => ({ ...p }));
    const load = async (path) => { const w = await get(path); return w.sr === SR ? Float32Array.from(w.samples) : resample(w.samples, w.sr, SR); };
    const rooms = {}, order = [];
    const cat = (arrs) => { const o = new Float32Array(arrs.reduce((s, a) => s + a.length, 0)); let k = 0; for (const a of arrs) { o.set(a, k); k += a.length; } return o; };
    for (const p of parts) {
      const e = man.parts[p.id];
      if (!e || !e.keep) throw new Error(`Part ${p.p} has no kept take.`);
      const t = e.takes.find((x) => x.file === e.keep), sid = t.imported ? "imported" : t.session;
      // A file has no microphone session. Use digital silence for gaps, never loop speech as room tone.
      if (t.imported && !rooms[sid]) {
        const raw = new Float32Array(4 * SR);
        rooms[sid] = { raw, quiet: raw, runs: [[0, raw.length]], heard: [], floor: -72 };
        order.push(sid);
      }
      if (!rooms[sid]) {
        let raw; try { raw = await load(`takes/_sessions/${sid}/roomtone.wav`); } catch (err) { throw new Error(`The room tone for session ${sid} is missing.`); }
        const { runs, heard } = roomRuns(raw), quiet = cat(runs.map(([a, b]) => raw.subarray(a, b)));
        rooms[sid] = { raw, runs, heard, quiet, floor: dbOf(rmsOf(highpass(quiet))) }; order.push(sid);
      }
      p.sid = sid; p.file = e.keep;
    }
    say(`Checking ${parts.length} parts`);
    for (const p of parts) {
      const raw = await load(`takes/${d.folder}/${p.file}`);
      let clipped = 0; for (const v of raw) if (Math.abs(v) >= 0.989) clipped++;
      if (clipped > 2) { warn.push(`Part ${p.p} clipped (${clipped} samples at full scale). Lower the gain and redo it if it sounds harsh.`); redo.push({ part: p.p, why: "it clipped (too loud for the mic)" }); }
      const y = Float32Array.from(highpass(raw)), e0 = y.length - Math.trunc(0.12 * SR);
      if (p.sid === "imported") {
        if (endCheck(raw,SR).cutOff) warn.push(`Part ${p.p} may be cut off. Preview the ending before sharing.`);
      } else if (y.length > SR && dbOf(rmsOf(y, e0)) > rooms[p.sid].floor + 25) { warn.push(`Part ${p.p} may be cut off: it is still loud when the take ends.`); redo.push({ part: p.p, why: "it may be cut off at the end" }); }
      p.rough = trim(y, rooms[p.sid].floor);
      await pause();
    }
    const v = cat(parts.map((p) => p.rough));
    let est = TARGET - lufs(v);
    est += TARGET - lufs(compress(gainTo(v, TARGET, TARGET - est)));
    for (const sid of order) {
      const r = rooms[sid], need = r.floor + est - -64;
      r.strength = sid === "imported" || need <= 1 ? 0 : Math.round(Math.min(0.9, 1 - Math.pow(10, -need / 20)) * 100) / 100;
      r.clean = await clean(r.raw, r.quiet, r.strength);
      let e = 0, c = 0; for (const [a, b] of r.runs) { for (let i = a; i < b; i++) e += r.clean[i] * r.clean[i]; c += b - a; }
      r.cfloor = sid === "imported" ? r.floor : dbOf(Math.sqrt(e / Math.max(1, c)));
    }
    for (let k = 0; k < parts.length; k++) {
      const p = parts[k], r = rooms[p.sid];
      say(`Cleaning part ${k + 1} of ${parts.length}`);
      const c = await clean(await load(`takes/${d.folder}/${p.file}`), r.quiet, r.strength), cuts = man.review?.keepPauses ? [] : strays(c, r.cfloor);
      for (const [a, b] of cuts) patch(c, a, b, r.clean, r.runs[0]);
      const [a0, z] = trimSpan(c, r.cfloor); p.a = a0;
      p.cuts = cuts.filter(([x, w]) => x >= a0 && w <= z);   // only what's inside the kept part is worth naming
      p.y = c.slice(p.a, z);
      p.dur = p.y.length / SR; delete p.rough;
      p.speak = speakingS(p.y, r.cfloor);
      p.wpm = p.words >= 12 && p.speak >= 2.5 ? p.words / (p.speak / 60) : null;
    }
    const gain = Math.pow(10, (TARGET - lufs(cat(parts.map((p) => p.y)))) / 20);
    for (const p of parts) {
      for (let i = 0; i < p.y.length; i++) p.y[i] *= gain;
      p.lufs = p.dur > 0.5 ? lufs(p.y) : null;
    }
    // the timeline
    const b = bell(), bl = lufs(b), bg = Math.pow(10, ((TARGET - 7) - bl) / 20); for (let i = 0; i < b.length; i++) b[i] *= bg;
    const items = d.items, events = []; let t = HEAD_S, pi = 0;
    items.forEach((it, k) => {
      if (it.t === "bell") { events.push({ k: "bell", t }); t += it.s; }
      else if (it.t === "part") { const p = parts[pi++]; events.push({ k: "part", t, p }); t += p.dur; }
      else {
        let gap = it.s;
        if (k > 0 && items[k - 1].t === "part") gap -= PAD_OUT;
        if (k + 1 < items.length && items[k + 1].t === "part") gap -= PAD_IN;
        events.push({ k: "quiet", t, s: Math.max(0.3, gap) }); t += Math.max(0.3, gap);
      }
    });
    const total = t + TAIL_S, n = Math.trunc(total * SR) + b.length;
    let main = order[0], best = -1;
    for (const sid of order) { const c = parts.filter((p) => p.sid === sid).length; if (c > best) { best = c; main = sid; } }
    const bedSrc = Float32Array.from(rooms[main].clean, (x) => x * gain);
    let buf = makeBed(bedSrc, n, mulberry32(1), rooms[main].runs);
    for (const ev of events) if (ev.k === "part") place(buf, ev.p.y, Math.trunc(ev.t * SR));
    for (const ev of events) if (ev.k === "bell") { const at = Math.trunc(ev.t * SR), m = Math.max(0, Math.min(b.length, n - at)); for (let i = 0; i < m; i++) buf[at + i] += b[i]; }
    buf = Float32Array.from(buf.subarray(0, Math.trunc(total * SR)));
    const fade = Math.trunc(1.5 * SR); for (let i = 0; i < fade; i++) { const g = 1 - i / (fade - 1); buf[buf.length - fade + i] *= g * g; }
    const head = Math.trunc(0.2 * SR); for (let i = 0; i < head; i++) buf[i] *= i / (head - 1);
    say("Leveling");
    await pause();
    buf = gainTo(buf, TARGET); buf = compress(buf);
    for (let k = 0; k < 4; k++) { buf = limit(gainTo(buf, TARGET)); if (Math.abs(TARGET - lufs(buf)) < 0.3) break; await pause(); }
    let tp = truePeakDb(buf);
    if (tp > TP_LIMIT) { const g = Math.pow(10, (TP_LIMIT - 0.2 - tp) / 20); for (let i = 0; i < buf.length; i++) buf[i] *= g; tp = truePeakDb(buf); }
    const finalLufs = lufs(buf);
    // checks: the noise floor in the longest silence, pace, how even the parts are
    let floor = null, longest = null;
    for (const it of items) if (it.t === "sil" && (!longest || it.s > longest.s)) longest = it;
    if (longest) {
      const k = items.indexOf(longest), prev = items[k - 1], ev = events.find((e) => e.k === "part" && e.p.id === prev.id);
      const st = ev.t + ev.p.dur + 2, a = Math.trunc(st * SR), z = Math.min(buf.length, Math.trunc((st + Math.min(20, longest.s - 4)) * SR));
      floor = dbOf(rmsOf(buf, a, z));
    }
    const lu = parts.map((p) => p.lufs).filter((x) => x != null && isFinite(x)).sort((a, c) => a - c);
    const med = lu.length ? (lu.length % 2 ? lu[(lu.length - 1) / 2] : (lu[lu.length / 2 - 1] + lu[lu.length / 2]) / 2) : TARGET;
    for (const p of parts) {
      if (p.lufs != null && isFinite(p.lufs) && Math.abs(p.lufs - med) > 4 && p.dur > 2) warn.push(`Part ${p.p} is ${Math.abs(p.lufs - med).toFixed(0)} dB ${p.lufs > med ? "louder" : "quieter"} than the rest of this recording.`);
    }
    warn.push(...paceWarnings(parts));
    // what was taken out, and where to hear it in the finished recording
    const fixed = [], clock = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`;
    const at = (p, smp) => events.find((e) => e.k === "part" && e.p === p).t + Math.max(0, Math.min(p.y.length, smp - p.a)) / SR;
    for (const sid of order) { const h = rooms[sid].heard; if (h.length) fixed.push(`The room tone from session ${sid} had ${h.length === 1 ? "a sound" : `${h.length} sounds`} in it (at ${h.map(clock).join(", ")} of the 30 seconds). The silences are made without ${h.length === 1 ? "it" : "them"}.`); }
    for (const p of parts) if (p.cuts.length) fixed.push(`Part ${p.p}: ${p.cuts.length === 1 ? "a sound" : `${p.cuts.length} sounds`} in a pause, taken out (at ${p.cuts.map(([a]) => clock(at(p, a))).join(", ")}).`);
    if (floor != null && floor > -60) warn.push(`The silences sit at ${floor.toFixed(0)} dB, above the -60 dB standard. A quieter room next session would help.`);
    for (const sid of order) if (rooms[sid].floor > -50) warn.push(`Session ${sid} had a noisy room (${rooms[sid].floor.toFixed(0)} dB before cleaning).`);
    const qc = { id: d.id, day: d.n, durationS: Math.round((buf.length / SR) * 10) / 10, plannedMin: d.target, loudnessLUFS: Math.round(finalLufs * 10) / 10,
      truePeakDb: Math.round(tp * 10) / 10, silenceFloorDb: floor == null ? null : Math.round(floor * 10) / 10,
      sessions: Object.fromEntries(order.map((s) => [s, { roomFloorDb: Math.round(rooms[s].floor * 10) / 10, noiseReduction: rooms[s].strength }])),
      parts: parts.map((p) => ({ part: p.p, take: p.file, seconds: Math.round(p.dur * 10) / 10, speakingS: Math.round(p.speak * 10) / 10, wpm: p.wpm == null ? null : Math.round(p.wpm) })),
      warnings: warn, redo, fixed, masteredAt: new Date().toISOString(), finishVersion: VERSION };
    qc.recording = recordingOf(qc, events, d, parts, man);
    if (rooms.imported) {
      qc.recording.imported = parts.filter(p => p.sid === "imported").map(p => p.p);
      delete qc.sessions.imported;
    }
    return { buf, qc };
  }

  /* ---------- a recording made before Sacristan: one file, no room tone of its own ----------
     For cartridges built from finished readings (a chapter of Scripture, a chapter of a book). The same recipe as a day:
     the room tone comes from the recording's own pauses, then high-pass, noise reduction as strong as that room needs,
     de-esser, sounds in the pauses taken out, taps at the ends cut, leveled to -18 LUFS with peaks at -3 dB or below,
     and half a second of its own room tone before the voice and a second after, so recordings played one after another
     join like one reading. splits: [{at: 0..1 of the voice, near: 0.03}] cuts it into pieces at the longest pause near
     each point (a chapter the plan reads over two days); pieces[i] comes back for each. */
  const CH_HEAD = 0.5, CH_TAIL = 1.0;
  /* Does the reading run right up to the end of the file (stopped mid-word)? Loud at the very end is not enough: most
     phone recordings end on the tap that stops them. Cut off means sound that keeps going to the last 30 ms and has
     lasted at least 0.3 s with no gap of 80 ms back near the room's level, the way a word does and a tap doesn't. */
  function endsLoud(hp, floor) {
    const d = framesDb(hp, Math.trunc(SR * 0.01)), n = d.length, on = floor + 12;   // "sounding": well above the room
    if (n < 40 || Math.max(d[n - 1], d[n - 2], d[n - 3]) <= on) return false;
    let gap = 0, loud = 0, i = n - 1;
    for (; i >= 0; i--) { if (d[i] > on) { loud++; gap = 0; } else if (++gap >= 8) break; }
    const span = n - 1 - i - gap;
    let top = -Infinity; for (let k = n - span; k < n; k++) top = Math.max(top, d[k]);
    return span >= 30 && loud >= 0.6 * span && top > floor + 25;   // and as loud as a voice somewhere in it
  }
  const CLIP_MIN = 100, NOISY_DB = -40;   // a few full-scale samples can't be heard; a room above -40 dB can
  function clipCount(raw) { let c = 0; for (const v of raw) if (Math.abs(v) >= 0.989) c++; return c; }
  // The end check on its own, for recordings finished before it changed: {cutOff, clipped}.
  function endCheck(raw0, sr) {
    const raw = sr === SR ? raw0 : resample(raw0, sr, SR);
    const { runs } = roomRuns(raw, { minFrames: 8, edgeFrames: 2, guardFrames: 2, basePct: 0.03, enoughS: 1 });
    let e = 0, n = 0; const hp = highpass(raw);
    for (const [a, b] of runs) { for (let i = a; i < b; i++) e += hp[i] * hp[i]; n += b - a; }
    return { cutOff: endsLoud(hp, dbOf(Math.sqrt(e / Math.max(1, n)))), clipped: clipCount(raw) };
  }
  async function chapter(raw0, sr, o = {}) {
    const say = o.say || (() => {}), warn = [], fixed = [];
    const raw = sr === SR ? Float32Array.from(raw0) : resample(raw0, sr, SR);
    if (raw.length < SR) throw new Error("The recording is shorter than a second.");
    const clipped = clipCount(raw);
    if (clipped >= CLIP_MIN) warn.push(`It clipped (${clipped} samples at full scale), so it may sound harsh in places.`);
    say("Listening for the room", 0.05);
    const { runs } = roomRuns(raw, { minFrames: 8, edgeFrames: 2, guardFrames: 2, basePct: 0.03, enoughS: 1 });
    const cat = (arrs) => { const out = new Float32Array(arrs.reduce((t, a) => t + a.length, 0)); let k = 0; for (const a of arrs) { out.set(a, k); k += a.length; } return out; };
    const quiet = cat(runs.map(([a, b]) => raw.subarray(a, b))), floor = dbOf(rmsOf(highpass(quiet)));
    const hp = Float32Array.from(highpass(raw)), e0 = hp.length - Math.trunc(0.12 * SR);
    if (endsLoud(hp, floor)) warn.push("It may be cut off: it is still loud when the recording ends.");
    const rough = trim(hp, floor);
    let est = TARGET - lufs(rough);
    est += TARGET - lufs(compress(gainTo(rough, TARGET, TARGET - est)));
    const need = floor + est - -64, strength = need <= 1 ? 0 : Math.round(Math.min(0.9, 1 - Math.pow(10, -need / 20)) * 100) / 100;
    say("Cleaning", 0.15);
    const c = await clean(raw, quiet, strength);
    let e = 0, n = 0; for (const [a, b] of runs) { for (let i = a; i < b; i++) e += c[i] * c[i]; n += b - a; }
    const cfloor = dbOf(Math.sqrt(e / Math.max(1, n)));
    const cuts = strays(c, cfloor);
    for (const [a, b] of cuts) patch(c, a, b, c, runs[0]);
    const [a0, z0] = trimSpan(c, cfloor);
    const voice = c.slice(a0, z0), kept = cuts.filter(([x, w]) => x >= a0 && w <= z0);
    if (kept.length) fixed.push(`${kept.length === 1 ? "A sound" : `${kept.length} sounds`} in a pause, taken out (at ${kept.map(([x]) => clockOf((x - a0) / SR + CH_HEAD)).join(", ")}).`);
    // where to cut a reading the plan splits: the longest pause within `near` of each point
    const cutsAt = [];
    if (o.splits && o.splits.length) {
      const f = Math.trunc(SR * 0.01), rd = framesDb(voice, f), srt = Float64Array.from(rd).sort();
      const gate = Math.max(cfloor + 10, srt[Math.floor(0.95 * (rd.length - 1))] - 35);
      for (const sp of o.splits) {
        if (sp.manualS != null) { // a time given in Source/splits.tsv, in the original recording: cut there
          const fr = Math.max(1, Math.min(rd.length - 1, Math.round((sp.manualS * SR - a0) / f)));
          fixed.push(`Divided where Source/splits.tsv says (${clockOf(sp.manualS)}).`);
          cutsAt.push({ frame: fr, pauseS: null }); continue;
        }
        const near = sp.near ?? 0.03, lo = Math.max(1, Math.floor(rd.length * (sp.at - near))), hi = Math.min(rd.length - 1, Math.ceil(rd.length * (sp.at + near)));
        let best = null, run = 0;
        for (let k = lo; k <= hi; k++) {
          run = rd[k] <= gate ? run + 1 : 0;
          if (run && (!best || run > best.len || (run === best.len && Math.abs(k - rd.length * sp.at) < Math.abs(best.end - rd.length * sp.at)))) best = { end: k, len: run };
        }
        const mid = best ? best.end - Math.floor(best.len / 2) : Math.round(rd.length * sp.at);
        if (!best || best.len < 25) warn.push(`No clear pause where it divides (${clockOf((mid * f + a0) / SR)} in the recording). Listen that the first part ends where it should.`);
        cutsAt.push({ frame: mid, pauseS: best ? best.len / 100 : 0 });
      }
    }
    const bounds = [0, ...cutsAt.map((x) => x.frame * Math.trunc(SR * 0.01)), voice.length];
    const pieces = [];
    const bedAll = Float32Array.from(c);
    for (let k = 0; k + 1 < bounds.length; k++) {
      say(bounds.length > 2 ? `Leveling part ${k + 1}` : "Leveling", 0.6 + 0.3 * (k / (bounds.length - 1)));
      let y = voice.slice(bounds[k], bounds[k + 1]);
      if (bounds.length > 2) { const [p, q] = trimSpan(y, cfloor); y = y.slice(p, q); }
      const g = Math.pow(10, (TARGET - lufs(y)) / 20);
      for (let i = 0; i < y.length; i++) y[i] *= g;
      const total = CH_HEAD + y.length / SR + CH_TAIL, len = Math.trunc(total * SR);
      const bedSrc = Float32Array.from(bedAll, (x) => x * g);
      let buf = makeBed(bedSrc, len, mulberry32(7 + k), runs);
      buf = Float32Array.from(buf);
      place(buf, y, Math.trunc(CH_HEAD * SR));
      const fi = Math.trunc(0.15 * SR); for (let i = 0; i < fi; i++) buf[i] *= i / (fi - 1);
      const fo = Math.trunc(0.6 * SR); for (let i = 0; i < fo; i++) { const t = 1 - i / (fo - 1); buf[buf.length - fo + i] *= t * t; }
      buf = gainTo(buf, TARGET); buf = compress(buf);
      for (let j = 0; j < 4; j++) { buf = limit(gainTo(buf, TARGET)); if (Math.abs(TARGET - lufs(buf)) < 0.3) break; await pause(); }
      let tp = truePeakDb(buf);
      if (tp > TP_LIMIT) { const gg = Math.pow(10, (TP_LIMIT - 0.2 - tp) / 20); for (let i = 0; i < buf.length; i++) buf[i] *= gg; tp = truePeakDb(buf); }
      pieces.push({ buf, seconds: Math.round((buf.length / SR) * 10) / 10, loudnessLUFS: Math.round(lufs(buf) * 10) / 10, truePeakDb: Math.round(tp * 10) / 10 });
    }
    if (floor > NOISY_DB) warn.push(`The room was noisy (${floor.toFixed(0)} dB before cleaning). Listen for hiss or a watery sound.`);
    const qc = { checks: 2, roomFloorDb: Math.round(floor * 10) / 10, noiseReduction: strength, warnings: warn, fixed, finishVersion: VERSION,
      splitAtS: cutsAt.map((x) => Math.round(((x.frame * Math.trunc(SR * 0.01) + a0) / SR) * 100) / 100), splitPauseS: cutsAt.map((x) => x.pauseS), finishedAt: new Date().toISOString() };
    return { pieces, qc };
  }
  const clockOf = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`;

  /* ---------- a long recording (a game night, a talk of hours): the chapter recipe, a piece at a time ----------
     chapter() holds the whole recording in memory several times over, which hours of audio don't fit. long() reads
     two minutes at a time from src (a Media reader: {sampleRate, frames, read(start, n)}) and never holds more.
     The same steps in the same order: room tone from its own pauses, high-pass, noise reduction as strong as that room
     needs, de-esser, sounds in the pauses taken out, taps at the ends cut, leveled to -18 LUFS with peaks under the
     limit, half a second of its own room tone before the voice and a second after. Each piece is cleaned with three
     seconds of the recording on either side, and the leveling runs on as one stream, so the joins can't be heard;
     the MP3 is made as one stream too. What it can't know in advance (how much the cleaning and the leveling take
     off) it measures first, in two quick passes over the recording, so it lands within a few tenths of a dB of
     -18 LUFS; the loudness it reports is measured on the finished sound. */
  const LONG_PIECE = 120, LONG_CTX = 3, BLK = 9600;   // seconds; seconds; a block of 0.2 s, whole at every common sample rate
  function kMeter() {   // BS.1770 loudness of a stream, 100 ms at a time (the same filter and gating as lufs)
    const z = [[0, 0], [0, 0]], sub = []; let acc = 0, inSub = 0, n = 0;
    return {
      push(x) {
        for (let i = 0; i < x.length; i++) {
          let v = x[i];
          for (let s = 0; s < 2; s++) { const [b, a] = KW[s], zz = z[s], o = b[0] * v + zz[0]; zz[0] = b[1] * v - a[1] * o + zz[1]; zz[1] = b[2] * v - a[2] * o; v = o; }
          acc += v * v; if (++inSub === 4800) { sub.push(acc); acc = 0; inSub = 0; }
        }
        n += x.length;
      },
      lufs() {
        const s = sub.concat(inSub ? [acc] : []), nb = Math.max(0, roundEven((n / SR - 0.4) / 0.1) + 1), zb = [];
        for (let j = 0; j < nb; j++) { let e = 0; for (let k = j; k < j + 4 && k < s.length; k++) e += s[k]; zb.push(e / (0.4 * SR)); }
        const L = zb.map((v) => -0.691 + 10 * Math.log10(v)), mean = (ix) => ix.reduce((t, j) => t + zb[j], 0) / ix.length;
        const ja = zb.map((_, j) => j).filter((j) => L[j] >= -70);
        if (!ja.length) return -Infinity;
        const gr = -0.691 + 10 * Math.log10(mean(ja)) - 10, jr = ja.filter((j) => L[j] > gr);
        return jr.length ? -0.691 + 10 * Math.log10(mean(jr)) : -Infinity;
      },
    };
  }
  function longReader(src) {   // [a, b) of the recording at 48 kHz, a a whole number of blocks; silence past either end
    const sr = src.sampleRate, per = (BLK * sr) / SR;
    return {
      frames: Math.floor((src.frames * SR) / sr),
      async read(a, b) {
        if (sr === SR) return src.read(a, b - a);
        const x = await src.read((a / BLK) * per - per, Math.ceil(((b - a) * sr) / SR) + 2 * per);
        return resample(x, sr, SR).slice(BLK, BLK + (b - a));
      },
    };
  }
  // Runs a stream through f a stretch at a time, as if all at once: each stretch is worked out with `back` samples
  // before it and `ahead` after it. f(all, h, keep) gives the result for all[h, h + keep); emit gets the results in order.
  function streamer(f, back, ahead, emit) {
    let hist = new Float32Array(0), pend = new Float32Array(0);
    const cat = (a, b) => { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
    return {
      async push(x, last) {
        pend = cat(pend, x);
        const keep = last ? pend.length : pend.length - ahead;
        if (keep <= 0) return;
        const all = cat(hist, pend);
        await emit(await f(all, hist.length, keep));
        const done = all.subarray(0, hist.length + keep);
        hist = done.slice(Math.max(0, done.length - back)); pend = pend.slice(keep);
      },
    };
  }
  async function long(src, o = {}) {
    const say = o.say || (() => {}), warn = [], fixed = [], kbps = o.kbps || 64;
    const R = longReader(src), n = R.frames, P = Math.max(1, Math.round(((o.pieceS || LONG_PIECE) * SR) / BLK)) * BLK, C = LONG_CTX * SR;
    if (n < 2 * P) throw new Error("The recording is too short to finish in pieces.");
    const pieces = []; for (let a = 0; a < n; a += P) pieces.push([a, Math.min(n, a + P)]);
    if (pieces.length > 2 && pieces[pieces.length - 1][1] - pieces[pieces.length - 1][0] < P / 4) pieces[pieces.length - 2][1] = pieces.pop()[1];   // no sliver of a last piece
    const piece = async (k, ctx) => {   // the recording around piece k, with ctx samples of it on either side where there are
      const [a, b] = pieces[k], a0 = Math.max(0, a - ctx), b0 = Math.min(n, b + ctx);
      return { x: await R.read(a0, b0), at: a - a0, len: b - a, a, b };
    };
    // 1. Listen: clipping, the room's level, its quiet stretches, how loud the voice is, whether it ends mid-word
    let clipped = 0, qE = 0, qN = 0; const quiet = [], qRuns = [], m1 = kMeter(), mid = Math.floor(pieces.length / 2);
    let qLen = 0, hpMid = null, hpLast = null;
    for (let k = 0; k < pieces.length; k++) {
      say(`Listening for the room: ${Math.round((100 * k) / pieces.length)}%`, 0.1 * (k / pieces.length));
      const p = await piece(k, SR), raw = p.x.subarray(p.at, p.at + p.len), hp = highpass(p.x).subarray(p.at, p.at + p.len);
      clipped += clipCount(raw);
      m1.push(hp);
      const { runs } = roomRuns(raw, { minFrames: 8, edgeFrames: 2, guardFrames: 2, basePct: 0.03, enoughS: 1 });
      for (const [a, b] of runs) {
        for (let i = a; i < b; i++) qE += hp[i] * hp[i];
        qN += b - a;
        if (qLen < 30 * SR) { qRuns.push([qLen, qLen + b - a]); quiet.push(raw.slice(a, b)); qLen += b - a; }
      }
      if (k === mid) hpMid = Float32Array.from(hp);
      if (k === pieces.length - 1) hpLast = Float32Array.from(hp);
      await pause();
    }
    if (clipped >= CLIP_MIN) warn.push(`It clipped (${clipped} samples at full scale), so it may sound harsh in places.`);
    const room = new Float32Array(qLen); { let at = 0; for (const q of quiet) { room.set(q, at); at += q.length; } }
    const floor = dbOf(Math.sqrt(qE / Math.max(1, qN))), Lhp = m1.lufs();
    if (!isFinite(Lhp)) throw new Error("There's no voice in it to finish.");
    if (endsLoud(hpLast, floor)) warn.push("It may be cut off: it is still loud when the recording ends.");
    let est = TARGET - Lhp;
    est += TARGET - lufs(compress(gainTo(hpMid, TARGET, TARGET - est)));
    const need = floor + est - -64, strength = need <= 1 ? 0 : Math.round(Math.min(0.9, 1 - Math.pow(10, -need / 20)) * 100) / 100;
    const cq = await clean(room, room, strength), cfloor = dbOf(rmsOf(cq));
    // what the cleaning takes off, measured on the middle piece
    const pm = await piece(mid, C), cm = (await clean(pm.x, room, strength)).subarray(pm.at, pm.at + pm.len);
    const g1db = TARGET - Lhp + (lufs(hpMid) - lufs(cm)), g1 = Math.pow(10, g1db / 20);
    // 2. What the compressor takes off, over the whole recording at that level
    const m2 = kMeter(), cmp = streamer((x, h, k) => compress(x).subarray(h, h + k), C, 0, (y) => m2.push(y));
    for (let k = 0; k < pieces.length; k++) {
      say(`Measuring: ${Math.round((100 * k) / pieces.length)}%`, 0.1 + 0.1 * (k / pieces.length));
      const p = await piece(k, SR), hp = highpass(p.x).subarray(p.at, p.at + p.len), y = new Float32Array(hp.length);
      const g = Math.pow(10, (TARGET - Lhp) / 20); for (let i = 0; i < y.length; i++) y[i] = hp[i] * g;
      await cmp.push(y, k === pieces.length - 1);
      await pause();
    }
    let g2db = TARGET - m2.lufs();
    { // and what the limiter takes off, on the middle piece
      const y = Float32Array.from(cm, (v) => v * g1), c = compress(y), g = Math.pow(10, g2db / 20); for (let i = 0; i < c.length; i++) c[i] *= g;
      g2db += lufs(c) - lufs(limit(c));
    }
    const g2 = Math.pow(10, g2db / 20);
    // 3. Finish: clean each piece, take out sounds in the pauses, cut the ends, level as one stream, make the MP3
    const out = kMeter(), enc = new lamejs.Mp3Encoder(1, 44100, kbps), mp3 = [], pcm = new Int16Array(1152 * 20);
    let tp = -Infinity, made = 0, tpTail = new Float32Array(0);
    const encode = (x) => {
      for (let i = 0; i < x.length; i += pcm.length) {
        const m = Math.min(pcm.length, x.length - i);
        for (let k = 0; k < m; k++) { const v = Math.max(-1, Math.min(1, x[i + k])); pcm[k] = Math.round(v < 0 ? v * 32768 : v * 32767); }
        const b = enc.encodeBuffer(m === pcm.length ? pcm : pcm.subarray(0, m)); if (b.length) mp3.push(new Uint8Array(b));
      }
    };
    const r44 = (i) => Math.floor((i * 44100) / SR);
    const to44 = streamer((x, h, k) => resample(x, SR, 44100).subarray(r44(h), r44(h + k)), BLK, BLK, (y) => encode(y));
    let carry = new Float32Array(0);   // the resampler takes whole blocks until the end
    const level = streamer((x, h, k) => { const y = compress(x); for (let i = 0; i < y.length; i++) y[i] *= g2; return limit(y).subarray(h, h + k); }, C, Math.trunc(0.5 * SR), async (y) => {
      out.push(y); made += y.length; if (o.onSound) o.onSound(y);
      const w = new Float32Array(tpTail.length + y.length); w.set(tpTail); w.set(y, tpTail.length);
      tp = Math.max(tp, truePeakDb(w)); tpTail = y.slice(Math.max(0, y.length - 12));
      const z = new Float32Array(carry.length + y.length); z.set(carry); z.set(y, carry.length);
      const whole = Math.floor(z.length / BLK) * BLK;
      if (whole) await to44.push(z.subarray(0, whole), false);
      carry = z.slice(whole);
    });
    const H = Math.trunc(CH_HEAD * SR), T = Math.trunc(CH_TAIL * SR), X = Math.trunc(XF * SR), rnd = mulberry32(7);
    const bedRoom = Float32Array.from(cq, (v) => v * g1);
    const head = makeBed(bedRoom, H + X, rnd, qRuns), end = makeBed(bedRoom, X + T, rnd, qRuns), [fin, fout] = equalPower(X);
    let a0 = 0, z0 = n;
    const feed = (y, last) => level.push(y, last);
    const gone = (x, w) => x >= a0 && w <= z0;
    for (let k = 0; k < pieces.length; k++) {
      say(`Finishing: ${Math.round((100 * k) / pieces.length)}%`, 0.2 + 0.8 * (k / pieces.length));
      const p = await piece(k, C), c = await clean(p.x, room, strength);
      for (const [x, w] of strays(c, cfloor)) {
        if (x < p.at || x >= p.at + p.len) continue;   // a sound at the edge belongs to the piece it starts in
        patch(c, x, Math.min(c.length, w), cq, [0, cq.length]);
        const gx = p.a + x - p.at, gw = p.a + Math.min(c.length, w) - p.at;
        if (gone(gx, gw)) fixed.push(gx);
      }
      let r = Float32Array.from(c.subarray(p.at, p.at + p.len));
      let from = 0, to = r.length;
      if (k === 0) { from = trimSpan(r, cfloor)[0]; a0 = from; }
      if (k === pieces.length - 1) { to = Math.max(from + 1, trimSpan(r, cfloor)[1]); z0 = p.a + to; }
      r = r.subarray(from, to);
      for (let i = 0; i < r.length; i++) r[i] *= g1;
      if (k === 0) {   // the room tone before the voice, faded in, the voice eased in over it
        for (let i = 0; i < X && i < r.length; i++) r[i] = r[i] * fin[i] + head[H + i] * fout[i];
        const h = head.slice(0, H), fi = Math.trunc(0.15 * SR); for (let i = 0; i < fi; i++) h[i] *= i / (fi - 1);
        await feed(h, false);
      }
      if (k === pieces.length - 1) {   // the voice eased out into a second of room tone, faded out
        for (let i = 0; i < X && i < r.length; i++) { const j = r.length - X + i; r[j] = r[j] * fout[i] + end[i] * fin[i]; }
        await feed(r, false);
        const t = end.slice(X), fo = Math.trunc(0.6 * SR); for (let i = 0; i < fo; i++) { const v = 1 - i / (fo - 1); t[t.length - fo + i] *= v * v; }
        await feed(t, true);
      } else await feed(r, false);
      await pause();
    }
    await to44.push(carry, true);
    const e = enc.flush(); if (e.length) mp3.push(new Uint8Array(e));
    const L = out.lufs();
    if (Math.abs(L - TARGET) > 1) warn.push(`It came out at ${L.toFixed(1)} LUFS, not ${TARGET}. Listen that it isn't too quiet or too loud.`);
    if (tp > TP_LIMIT) warn.push(`It peaks at ${tp.toFixed(1)} dB, above the ${TP_LIMIT} dB ceiling.`);
    if (fixed.length) fixed.splice(0, fixed.length, `${fixed.length === 1 ? "A sound" : `${fixed.length} sounds`} in a pause, taken out (at ${fixed.slice(0, 40).map((x) => clockOf((x - a0) / SR + CH_HEAD)).join(", ")}${fixed.length > 40 ? ", and more" : ""}).`);
    if (floor > NOISY_DB) warn.push(`The room was noisy (${floor.toFixed(0)} dB before cleaning). Listen for hiss or a watery sound.`);
    const qc = { checks: 2, roomFloorDb: Math.round(floor * 10) / 10, noiseReduction: strength, warnings: warn, fixed, finishVersion: VERSION, inPieces: true, finishedAt: new Date().toISOString() };
    return { mp3, seconds: Math.round((made / SR) * 10) / 10, loudnessLUFS: Math.round(L * 10) / 10, truePeakDb: Math.round(tp * 10) / 10, qc };
  }

  return { VERSION, SR, master, chapter, long, LONG_PIECE, kMeter, endCheck, endsLoud, CLIP_MIN, NOISY_DB, deEss, roomRuns, strays, trimSpan, edgeTaps, framesDb, patch, mp3, id3, tagsFor, timelineOf, crc32, crcEnd, zipLocal, zipCentral, lufs, truePeakDb, compress, limit, highpass, denoise, trim, speakingS, paceWarnings, makeBed, mulberry32, bell, resample };
})();
if (typeof module !== "undefined") module.exports = Finish;
