// Taps, room-tone sounds and stray sounds in pauses: node stray.test.js
const F = require("../finish.js");
let fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fail++; };
let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5;
const SR = F.SR, sec = (x) => Math.trunc(x * SR);
const room = (n, amp = 0.002) => { const y = new Float32Array(n); for (let i = 0; i < n; i++) y[i] = rnd() * amp; return y; };
// a voice: harmonics of f0 shaped like a vowel, in syllables
function voice(y, from, to, f0, amp = 0.2) {
  for (let i = sec(from); i < sec(to); i++) {
    const t = i / SR, syl = 0.55 + 0.45 * Math.sin(2 * Math.PI * 4 * t); let v = 0;
    for (let h = 1; h <= 12; h++) { const fr = f0 * h; v += Math.sin(2 * Math.PI * fr * t) * (fr < 900 ? 1 : 900 / fr) / h ** 0.5; }
    y[i] += amp * syl * v / 4;
  }
}
function tap(y, at, amp = 0.3, ring = 0.002) { for (let i = 0; i < sec(0.15); i++) y[sec(at) + i] += amp * Math.exp(-i / (ring * SR)) * Math.sign(Math.sin(i * 0.9)); }
function rumble(y, from, to, amp = 0.05) { let a = 0, b = 0; const k = Math.exp(-2 * Math.PI * 90 / SR); for (let i = sec(from); i < sec(to); i++) { a = (1 - k) * rnd() * 40 + k * a; b = (1 - k) * a + k * b; y[i] += amp * b; } }

// 1. a tap after the last word, inside the old 0.3 s pad, and a desk thump that rings 120 ms before the first word
{
  const y = room(sec(5)); tap(y, 0.4, 0.3, 0.03); voice(y, 1.2, 3.2, 110); tap(y, 3.4);
  const [a, b] = F.trimSpan(y, -65);
  ok(a > sec(0.55), `the desk thump before the voice is cut (take starts at ${(a / SR).toFixed(2)} s)`);
  ok(b < sec(3.4), `the key after the last word is cut (take ends at ${(b / SR).toFixed(2)} s)`);
  ok(a <= sec(1.2) && b >= sec(3.2), "every word is kept");
}
// 2. a short word right after a key: a plosive close to its vowel is a word, never a tap
{
  const y = room(sec(3)); tap(y, 1.0, 0.2); voice(y, 1.04, 2.0, 110);
  const [a] = F.trimSpan(y, -65);
  ok(a <= sec(1.0), `a sharp start joined to the voice stays (take starts at ${(a / SR).toFixed(2)} s)`);
}
// 3. room tone with a stomach growl at 12 s: left out of the quiet stretches
{
  const y = room(sec(30)); rumble(y, 12, 13.2, 0.08);
  const r = F.roomRuns(y);
  ok(r.heard.length === 1 && Math.abs(r.heard[0] - 12) < 0.3, `the growl is heard at ${r.heard.map((x) => x.toFixed(2)).join(", ")} s`);
  ok(r.runs.every(([a, b]) => b <= sec(11.7) || a >= sec(13.5)), "no quiet stretch touches it");
  const bed = F.makeBed(y, sec(120), F.mulberry32(1), r.runs);
  let mx = 0; for (let i = 0; i < bed.length; i += sec(0.05)) { let e = 0; for (let j = i; j < Math.min(bed.length, i + sec(0.05)); j++) e += bed[j] * bed[j]; mx = Math.max(mx, Math.sqrt(e / sec(0.05))); }
  ok(20 * Math.log10(mx) < -60, `two minutes of silence made from it stay quiet (loudest 50 ms at ${(20 * Math.log10(mx)).toFixed(1)} dB)`);
  const clean = room(sec(30)), rc = F.roomRuns(clean);
  ok(rc.heard.length === 0 && rc.runs.length === 1, "a quiet room tone is used whole");
}
// 4. a child calls twice from another room in a pause; a growl in another; a breath just before a phrase; the reader's own words stay
{
  const y = room(sec(16));
  voice(y, 0.5, 3.0, 110); voice(y, 3.8, 4.2, 300, 0.02); voice(y, 4.45, 4.85, 300, 0.02); voice(y, 5.7, 7.5, 112);
  for (let i = sec(8.6); i < sec(8.9); i++) y[i] += rnd() * 0.01 * Math.sin(Math.PI * (i - sec(8.6)) / sec(0.3));   // a breath, 0.1 s before the words
  voice(y, 9.0, 11.0, 108); rumble(y, 11.8, 12.4, 0.004); voice(y, 13.0, 13.8, 110);
  voice(y, 14.6, 15.2, 110, 0.1);   // a soft "Amen", alone, 6 dB under the rest
  const cut = F.strays(y, -65), said = cut.map(([a, b]) => `${(a / SR).toFixed(1)}-${(b / SR).toFixed(1)} s`).join("; ");
  ok(cut.some(([a, b]) => a <= sec(3.8) && b >= sec(4.85)), `both calls taken out, as one (${said})`);
  ok(cut.some(([a, b]) => a <= sec(11.8) && b >= sec(12.4)), "the growl taken out");
  ok(!cut.some(([a, b]) => (a < sec(3.0) && b > sec(0.5)) || (a < sec(7.5) && b > sec(5.7)) || (a < sec(11) && b > sec(9)) || (a < sec(13.8) && b > sec(13))), "none of the reader's words");
  ok(!cut.some(([a, b]) => a < sec(15.2) && b > sec(14.6)), "a soft Amen stays");
  ok(!cut.some(([a, b]) => a < sec(8.9) && b > sec(8.6)), "the breath before the words stays");
  const c = Float32Array.from(y); for (const [a, b] of cut) F.patch(c, a, b, room(sec(30)), [0, sec(30)]);
  let e = 0; for (let i = sec(3.8); i < sec(4.85); i++) e += c[i] * c[i];
  ok(20 * Math.log10(Math.sqrt(e / sec(1.05))) < -60, "the pause is room tone again");
}
// 5. what it can't do: a call as loud as the reader in a pause, or one under the voice, is left in
{
  const y = room(sec(8)); voice(y, 0.5, 3, 110); voice(y, 3.8, 4.4, 300, 0.2); voice(y, 5.2, 7.5, 110); voice(y, 6.0, 6.8, 290, 0.05);
  ok(F.strays(y, -65).length === 0, "left alone: it could be the reader");
}
// 6. just the reader, with pauses and a short word alone: nothing touched
{
  const y = room(sec(10)); voice(y, 0.5, 2.5, 105); voice(y, 3.4, 3.9, 125); voice(y, 4.8, 7, 100); voice(y, 8, 9.5, 140);
  ok(F.strays(y, -65).length === 0, "nothing taken out of the reader's own reading");
}
process.exitCode = fail ? 1 : 0;
