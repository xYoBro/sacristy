// A long recording (a session of hours) is finished a piece at a time, never whole: node long.test.js
// Stand-in audio only: a made-up voice in a made-up room. Pieces here are 10 seconds, so the test is quick; in
// Sacristan they're two minutes. What's checked: it sounds like the usual recipe (Finish.chapter) all the way
// through, with no step at a join, at the same loudness, as one MP3.
global.lamejs = (() => { const m = { exports: {} }; new Function("module", "exports", require("fs").readFileSync(require("path").join(__dirname, "..", "vendor", "lame.min.js"), "utf8") + ";if(typeof lamejs!=='undefined')module.exports=lamejs;")(m, m.exports); return m.exports; })();
const F = require("../finish.js");
let fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fail++; };
let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
const SR = F.SR, L = 48, n = L * SR, y = new Float32Array(n), sec = (x) => Math.trunc(x * SR);
for (let i = 0; i < n; i++) y[i] = rnd() * 0.004;
function voice(from, to, f0, amp) {
  for (let i = sec(from); i < Math.min(n, sec(to)); i++) {
    const t = i / SR, syl = 0.55 + 0.45 * Math.sin(2 * Math.PI * 4 * t); let v = 0;
    for (let h = 1; h <= 12; h++) { const fr = f0 * h; v += Math.sin(2 * Math.PI * fr * t) * (fr < 900 ? 1 : 900 / fr) / h ** 0.5; }
    y[i] += amp * syl * v / 4;
  }
}
for (let t = 1.5; t < L - 1.5; ) { const e = Math.min(t + 2 + (rnd() + 0.5) * 2, L - 1.5); voice(t, e, 100 + 40 * (rnd() + 0.5), 0.08 + 0.1 * (rnd() + 0.5)); t = e + 0.4 + (rnd() + 0.5); }
const src = { sampleRate: SR, frames: n, read: async (a, k) => { const o = new Float32Array(k); for (let i = 0; i < k; i++) { const j = a + i; if (j >= 0 && j < n) o[i] = y[j]; } return o; } };

(async () => {
  const parts = [], said = [];
  const r = await F.long(src, { kbps: 64, pieceS: 10, say: (t) => said.push(t), onSound: (x) => parts.push(Float32Array.from(x)) });
  const a = new Float32Array(parts.reduce((t, p) => t + p.length, 0)); let k = 0; for (const p of parts) { a.set(p, k); k += p.length; }
  const c = await F.chapter(y, SR, {}), b = c.pieces[0].buf, cp = c.pieces[0];
  ok(Math.abs(a.length - b.length) <= 2 * 9600, `as long as the usual recipe makes it (${(a.length / SR).toFixed(2)} s and ${(b.length / SR).toFixed(2)} s)`);
  ok(Math.abs(r.loudnessLUFS - cp.loudnessLUFS) <= 0.3 && Math.abs(r.loudnessLUFS + 18) <= 1, `the same loudness (${r.loudnessLUFS} and ${cp.loudnessLUFS} LUFS)`);
  ok(r.truePeakDb <= -1 && Math.abs(r.truePeakDb - cp.truePeakDb) <= 0.6, `peaks as the usual recipe does (${r.truePeakDb} and ${cp.truePeakDb} dB)`);
  const N = Math.min(a.length, b.length);
  let e = 0, sig = 0; for (let i = 0; i < N; i++) { const d = a[i] - b[i]; e += d * d; sig += b[i] * b[i]; }
  const db = 10 * Math.log10(e / sig);
  ok(db < -30, `it sounds the same all the way through (the difference is ${db.toFixed(1)} dB below the sound)`);
  // no click at a join: the sample-to-sample step at each join is no bigger than the usual recipe's there
  let worst = 0;
  for (let j = 10 * SR; j < N - SR; j += 10 * SR) for (let i = j - 4800; i < j + 4800; i++) worst = Math.max(worst, Math.abs((a[i] - a[i - 1]) - (b[i] - b[i - 1])));
  ok(worst < 0.03, `no step at the joins (at most ${worst.toFixed(4)} different from the usual recipe)`);
  const mp3 = Buffer.concat(r.mp3.map((x) => Buffer.from(x)));
  ok(mp3.length > 1000 && mp3[0] === 0xff && (mp3[1] & 0xe0) === 0xe0, `one MP3 (${mp3.length} bytes, starts with an MP3 frame)`);
  ok(r.qc.inPieces === true && said.some((t) => /Finishing/.test(t)), "it says it was finished in pieces, and says how far it has got");
  const short = await F.long({ sampleRate: SR, frames: 5 * SR, read: async (a0, k0) => new Float32Array(k0) }, { pieceS: 10 }).catch((x) => x);
  ok(short instanceof Error, "a recording too short for pieces is left to the usual recipe");
  process.exitCode = fail ? 1 : 0;
})();
