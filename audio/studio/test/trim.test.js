// A space-bar click before the first word never counts as the start of speech: node trim.test.js
const F = require("../finish.js");
let fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fail++; };
let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
const SR = F.SR, y = new Float32Array(4 * SR);
for (let i = 0; i < y.length; i++) y[i] = rnd() * 0.002;                       // room, about -65 dB
for (const [at, amp] of [[0.05, 0.3], [0.17, 0.15]]) for (let i = 0; i < 0.012 * SR; i++) y[Math.trunc(at * SR) + i] += amp * Math.exp(-i / (0.002 * SR)) * Math.sign(Math.sin(i * 0.9));
for (let i = Math.trunc(1.2 * SR); i < Math.trunc(3.2 * SR); i++) y[i] += 0.2 * Math.sin(2 * Math.PI * 180 * i / SR) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 3 * i / SR));   // a voice from 1.2 s to 3.2 s
const t = F.trim(y, -65), startS = (y.length - t.length) / SR;
ok(t.length < y.length - 1.0 * SR, `the clicks at 0.05 s and 0.17 s are cut (kept ${(t.length / SR).toFixed(2)} s of 4 s)`);
let pk = 0; for (let i = 0; i < Math.trunc(0.1 * SR); i++) pk = Math.max(pk, Math.abs(t[i])); ok(pk < 0.25, `the kept take starts quietly, just before the voice (peak ${pk.toFixed(3)} in its first 0.1 s)`);
const sp = F.speakingS(t, -65); ok(Math.abs(sp - 2.0) < 0.05, `speaking time is the voice alone: ${sp.toFixed(2)} s`);
process.exitCode = fail ? 1 : 0;
