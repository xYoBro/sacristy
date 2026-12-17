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
  // Inside one file: its packets, as the file's own tables give them
  const raw = new Uint8Array(fs.readFileSync(path.join(D, "tone16.m4a"))), I = Media.inside;
  const mv = I.findIn(raw, 0, raw.length, "moov");
  let trak = null; for (const t of Media.boxes(raw, mv.a, mv.b)) if (t.type === "trak") trak = t;
  const stbl = I.down(raw, trak, "mdia", "minf", "stbl"), tab = I.sampleTable(raw, stbl), stsd = I.kid(raw, stbl, "stsd");
  const ck = I.findIn(raw, stsd.a + 8 + 36, stsd.b, "alac"), cfg = Media.alacConfig(raw, ck.b - ck.a >= 28 ? ck.a + 4 : ck.a);
  const blob = new Blob([raw]), pk = await I.packets(blob, tab, 0, tab.n), dec = Media.alacDecoder(cfg);
  // 1. Bits after the sound in a frame are never read as more sound (Apple's decoder stops once every channel is read)
  let same = true;
  for (const junk of [[0x00, 0x00, 0x00, 0x00], [0x2a, 0xff, 0x13, 0x80, 0x01], [0x10, 0x00, 0x08, 0xff, 0xff, 0xff, 0xff]]) {
    for (let k = 0; k < pk.length; k++) {
      const plain = dec.frame(pk[k]), x = new Uint8Array(pk[k].length + junk.length); x.set(pk[k]); x.set(junk, pk[k].length);
      const odd = dec.frame(x); if (odd.n !== plain.n || odd.chans[0].some((v, i) => v !== plain.chans[0][i])) same = false;
    }
  }
  ok(same, "bytes after a frame's sound (padding, or anything else) change nothing");
  // 2. A frame that can't be read is silent, as long as that frame lasts, and the moment is reported; the rest is exact
  const k0 = Math.floor(tab.n / 2), broken = Uint8Array.from(raw); broken.fill(0xff, tab.off[k0], tab.off[k0] + tab.size[k0]);
  const rb = await Media.open(new Blob([broken])), wb = await Media.whole(rb), good = await Media.whole(await open("tone16.m4a"));
  const a0 = Math.round(tab.start[k0]), a1 = Math.round(tab.start[k0 + 1]);
  let rest = 0, hole = 0; for (let i = 0; i < good.length; i++) { if (i >= a0 && i < a1) hole = Math.max(hole, Math.abs(wb[i])); else rest = Math.max(rest, Math.abs(wb[i] - good[i])); }
  const un = rb.unread();
  ok(wb.length === good.length && hole === 0 && rest === 0, `a damaged frame is silent for its own length (${a1 - a0} samples), and everything else is exactly as before`);
  ok(un.length === 1 && Math.abs(un[0] - a0 / rb.sampleRate) < 1e-6, `and it is reported, at ${un[0] && un[0].toFixed(3)} s`);
  ok(/A moment of the file couldn't be read.*at 0:00/.test(Media.unreadNote(un)) && Media.unreadNote([]) === "", "the quality report says where, in plain words");
  // 3. A file that is mostly damaged is an error, with its reason, never a recording of silence
  const ruined = Uint8Array.from(raw); for (let k = 0; k < tab.n; k++) ruined.fill(0xff, tab.off[k], tab.off[k] + tab.size[k]);
  const rr = await Media.open(new Blob([ruined])), er = await Media.whole(rr).catch((e) => e);
  ok(er instanceof Media.Unreadable && /ALAC/.test(er.message), `a file that's mostly damaged says so (${er && er.message})`);
  // a file that isn't sound, and one cut short, are turned away plainly
  const junk = await Media.open(new Blob([new Uint8Array(4000).fill(7)])).catch((e) => e);
  ok(junk === null || junk instanceof Media.Unreadable, "a file that isn't a recording isn't read as one");
  const whole = fs.readFileSync(path.join(D, "tone16.m4a")), moov = whole.indexOf("moov"), mdat = whole.indexOf("mdat");
  const cut = await Media.open(new Blob([whole.subarray(0, Math.max(moov, mdat) - 4)])).catch((e) => e);
  ok(cut instanceof Media.Unreadable, `a recording cut short says why (${cut && cut.why})`);
  process.exitCode = fail ? 1 : 0;
})();
