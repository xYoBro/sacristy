// A recording made before Sacristan (a Bible chapter): node chapter.test.js
// Stand-in audio only: a made-up voice in a made-up room.
const F = require("../finish.js");
let fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fail++; };
let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
const SR = F.SR, sec = (x) => Math.trunc(x * SR);
const room = (n, amp = 0.004) => { const y = new Float32Array(n); for (let i = 0; i < n; i++) y[i] = rnd() * amp; return y; };
function voice(y, from, to, f0, amp = 0.15) {
  for (let i = sec(from); i < sec(to); i++) {
    const t = i / SR, syl = 0.55 + 0.45 * Math.sin(2 * Math.PI * 4 * t); let v = 0;
    for (let h = 1; h <= 12; h++) { const fr = f0 * h; v += Math.sin(2 * Math.PI * fr * t) * (fr < 900 ? 1 : 900 / fr) / h ** 0.5; }
    y[i] += amp * syl * v / 4;
  }
}
function tap(y, at, amp = 0.3) { for (let i = 0; i < sec(0.15); i++) y[sec(at) + i] += amp * Math.exp(-i / (0.002 * SR)) * Math.sign(Math.sin(i * 0.9)); }
const dbAt = (y, a, b) => { let e = 0; for (let i = sec(a); i < sec(b); i++) e += y[i] * y[i]; return 10 * Math.log10(e / (sec(b) - sec(a)) + 1e-20); };

(async () => {
  // 40 s at 44.1 kHz: a tap on the phone, 1.5 s of room, sentences with short pauses, one long pause at 20 s, a quiet
  // voice from another room in a pause at 30 s, 1 s of room, a tap to stop.
  const L = 40, y48 = room(sec(L));
  tap(y48, 0.3);
  const said = [];
  for (let t = 1.8; t < 38; ) {
    const end = Math.min(t + 3 + (rnd() + 0.5) * 2, 38.2);
    if (t < 20 && end > 19.2) { voice(y48, t, 19.2, 115); said.push([t, 19.2]); t = 20.4; continue; }   // the long pause: 19.2 - 20.4
    voice(y48, t, end, 115); said.push([t, end]); t = end + 0.5;
  }
  // a pause for the stray: clear 29.0 - 31.0 and put a quiet voice at 29.8
  for (let i = sec(28.6); i < sec(31.4); i++) y48[i] = rnd() * 0.004;
  voice(y48, 29.8, 30.2, 300, 0.01);
  tap(y48, 39.6);
  const raw = F.resample(y48, SR, 44100);
  const t0 = Date.now();
  const { pieces, qc } = await F.chapter(raw, 44100, {});
  const b = pieces[0].buf, secs = (Date.now() - t0) / 1000;
  ok(pieces.length === 1, "one piece");
  ok(Math.abs(pieces[0].loudnessLUFS + 18) <= 0.5, `leveled to ${pieces[0].loudnessLUFS} LUFS`);
  ok(pieces[0].truePeakDb <= -3, `peaks at ${pieces[0].truePeakDb} dB`);
  const voiceLen = 38.2 - 1.8 - 2.8;   // roughly: first to last word, less the cleared stretch it doesn't matter
  ok(pieces[0].seconds > 35 && pieces[0].seconds < 39.5, `the taps and the dead air at the ends are gone (${pieces[0].seconds} s from 40)`);
  ok(dbAt(b, 0.05, 0.4) < -50, `it opens in room tone (${dbAt(b, 0.05, 0.4).toFixed(1)} dB)`);
  ok(dbAt(b, b.length / SR - 0.9, b.length / SR - 0.7) < -50, `it closes in room tone (${dbAt(b, b.length / SR - 0.9, b.length / SR - 0.7).toFixed(1)} dB)`);
  ok(qc.fixed.some((x) => /sound/.test(x)), `the voice from the other room is taken out: ${qc.fixed.join(" ")}`);
  ok(qc.noiseReduction > 0, `noise reduction ${qc.noiseReduction} for a ${qc.roomFloorDb} dB room`);
  console.log(`  (${secs.toFixed(1)} s to finish 40 s of audio)`);

  // the same recording, cut where a plan reads it over two days: the long pause at 19.2 - 20.4 is near half way
  const r2 = await F.chapter(raw, 44100, { splits: [{ at: 0.48, near: 0.05 }] });
  ok(r2.pieces.length === 2, "two pieces");
  const at = r2.qc.splitAtS[0];
  ok(at > 19.2 && at < 20.4, `cut inside the long pause at 19.2 - 20.4 s of the recording (${at} s)`);
  ok(r2.pieces.every((p) => Math.abs(p.loudnessLUFS + 18) <= 0.5 && p.truePeakDb <= -3), "both pieces leveled, peaks under -3 dB");
  ok(Math.abs(r2.pieces[0].seconds + r2.pieces[1].seconds - pieces[0].seconds - 1.5) < 2.5, `the two add up to the whole (${r2.pieces.map((p) => p.seconds).join(" + ")})`);
  // a cut time given by hand (Source/splits.tsv), in the original recording's time
  const r4 = await F.chapter(raw, 44100, { splits: [{ at: 0.48, near: 0.05, manualS: 12.5 }] });
  ok(r4.pieces.length === 2 && Math.abs(r4.qc.splitAtS[0] - 12.5) < 0.02 && r4.qc.fixed.some((x) => /splits.tsv/.test(x)), `a hand-given cut is kept (${r4.qc.splitAtS[0]} s)`);
  // a clean recording in a quiet room: no reduction needed
  const q = room(sec(12), 0.0002); voice(q, 1, 11, 120);
  const r3 = await F.chapter(q, SR, {});
  ok(r3.qc.noiseReduction <= 0.3, `a quiet room gets little or no reduction (${r3.qc.noiseReduction})`);
  ok(r3.qc.warnings.length === 0, `no warnings: ${r3.qc.warnings.join(" ")}`);
  // the end: a phone recording stops on a tap, which is not a cut-off reading; a word running into the end is
  const L2 = 12, mkEnd = (fn) => { const y = room(sec(L2)); voice(y, 1, 9.5, 118); fn(y); return y; };
  const tapEnd = mkEnd((y) => tap(y, L2 - 0.1));                      // reading ends, 2.4 s of room, the stop tap at the very end
  const tapNear = mkEnd((y) => tap(y, L2 - 0.16));
  const wordEnd = mkEnd((y) => voice(y, 10.5, L2, 118));              // a word that runs to the last sample
  const quietEnd = mkEnd(() => {});
  ok(!F.endCheck(tapEnd, SR).cutOff && !F.endCheck(tapNear, SR).cutOff, "a stop tap at the end is not \"cut off\"");
  ok(F.endCheck(wordEnd, SR).cutOff, "a word running into the end is \"cut off\"");
  ok(!F.endCheck(quietEnd, SR).cutOff, "room tone at the end is not \"cut off\"");
  ok(!(await F.chapter(tapEnd, SR, {})).qc.warnings.some((x) => /cut off/.test(x)) && (await F.chapter(wordEnd, SR, {})).qc.warnings.some((x) => /cut off/.test(x)), "the chapter's own warning follows the same check");
  const clip3 = Float32Array.from(quietEnd); clip3[sec(3)] = 1; clip3[sec(4)] = -1; clip3[sec(5)] = 1;
  ok(F.endCheck(clip3, SR).clipped === 3 && !(await F.chapter(clip3, SR, {})).qc.warnings.some((x) => /clipped/.test(x)), "three full-scale samples aren't worth a listen");
  process.exit(fail ? 1 : 0);
})();
