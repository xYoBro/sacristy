// Reading recordings a piece at a time, and Apple Lossless (as Voice Memos saves): node media.test.js
// The fixtures in fixtures/media are made-up tones and noise: each .m4a is Apple Lossless made from the .wav beside it,
// so a right decoder gives exactly the same samples.
const Media = require("../media.js"), fs = require("fs"), path = require("path");
let fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fail++; };
const D = path.join(__dirname, "fixtures", "media"), open = (n) => Media.open(new Blob([fs.readFileSync(path.join(D, n))]));
const most = (a, b) => { let m = 0; for (let i = 0; i < Math.max(a.length, b.length); i++) m = Math.max(m, Math.abs((a[i] || 0) - (b[i] || 0))); return m; };

(async () => {
  for (const [name, rate, chans, bits] of [["tone16", 8000, 1, 16], ["st24", 11025, 2, 24]]) {
    const w = await open(`${name}.wav`), a = await open(`${name}.m4a`);
    ok(w.kind === "wav" && a.kind === "m4a-alac", `${name}: read as WAV and as Apple Lossless`);
    ok(a.sampleRate === rate && a.channels === chans && a.frames === w.frames, `${name}: ${rate} Hz, ${chans} channel${chans > 1 ? "s" : ""}, ${a.frames} samples, as the WAV`);
    const ww = await Media.whole(w), aa = await Media.whole(a);
    ok(most(ww, aa) === 0, `${name}: Apple Lossless ${bits}-bit gives exactly the WAV's samples`);
    let mp = 0;
    for (let s = -50; s < a.frames + 50; s += 997) { const p = await a.read(s, 1201); for (let i = 0; i < p.length; i++) { const j = s + i; mp = Math.max(mp, Math.abs(p[i] - (j >= 0 && j < aa.length ? aa[j] : 0))); } }
    ok(mp === 0, `${name}: read in odd pieces (some past either end), it's the same as read whole`);
    const every = await a.everyChannel(), ref = [];
    for (let c = 0; c < chans; c++) ref.push(every[c]);
    const mix = new Float32Array(a.frames); for (const ch of every) for (let i = 0; i < mix.length; i++) mix[i] += ch[i] / chans;
    ok(every.length === chans && every[0].length === a.frames && most(mix, aa) < 1e-6, `${name}: every channel kept apart for splitting, and they mix to the same`);
  }
  // a file that isn't sound, and one cut short, are turned away plainly
  const junk = await Media.open(new Blob([new Uint8Array(4000).fill(7)])).catch((e) => e);
  ok(junk === null || junk instanceof Media.Unreadable, "a file that isn't a recording isn't read as one");
  const whole = fs.readFileSync(path.join(D, "tone16.m4a")), moov = whole.indexOf("moov"), mdat = whole.indexOf("mdat");
  const cut = await Media.open(new Blob([whole.subarray(0, Math.max(moov, mdat) - 4)])).catch((e) => e);
  ok(cut instanceof Media.Unreadable, `a recording cut short says why (${cut && cut.why})`);
  process.exitCode = fail ? 1 : 0;
})();
