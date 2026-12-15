// Sort's rules, on their own (sort.js): the prompt an LLM gets, how its answer is read and checked, where a cut falls,
// and that split pieces make the original sample for sample (FLAC, mono and stereo).
// Usage: cp ../lib.js . && node sort.test.js
const Sort = require("../sort.js");
const Lib = (() => { const src = require("fs").readFileSync(__dirname + "/lib.js", "utf8"); const m = { exports: {} }; new Function("module", src)(m); return m.exports; })();
const results = []; const ok = (c, msg) => { results.push((c ? "PASS " : "FAIL ") + msg); if (!c) process.exitCode = 1; };

const recs = [
  { id: "a", name: "2026-12-10 First snow.m4a", path: "2026-12-10 First snow.m4a", date: "2026-12-10", seconds: 300 },
  { id: "b", name: "Game night.m4a", path: "Fall/Game night.m4a", date: "2026-11-02", seconds: 5600 },
  { id: "c", name: "Mystery.m4a", path: "Mystery.m4a", date: "", seconds: 60 },
  { id: "d", name: "Long talk.m4a", path: "Long talk.m4a", date: "2026-10-01", seconds: 4000 },
];
const carts = [
  { title: "Home life", made: "recordings", shelf: "Family", brief: { for: "The kids", why: "To hear home again", way: "An open shelf" }, way: "an open shelf, any order", sections: [{ title: "2026", latest: ["Leaves"] }] },
  { title: "Bedtime", made: "recordings", shelf: "Stories", brief: {}, way: "an open shelf, any order", sections: [] },
  { title: "Ninety Days of Contemplation", made: "other" },
];

// the prompt
const lines = [{ t: 0, text: "It snowed this morning." }, { t: 30, text: "We made a snowman." }];
const P = Sort.prompt({ recs: recs.map((r, i) => Object.assign({}, r, { name: r.path, lines: i === 0 ? lines : [] })), carts });
ok(/A recording joins one of my cartridges only if all three are true/.test(P) && /When unsure, a new one/.test(P), "the prompt carries the join rule");
ok(/CARTRIDGE Home life\n  Shelf: Family\. Way through: an open shelf, any order\.\n  Brief: The kids \| To hear home again \| An open shelf/.test(P), "each cartridge with its shelf, way through and brief");
ok(/CARTRIDGE Bedtime[\s\S]*Brief: none yet\. Write one/.test(P), "a cartridge with no brief is asked for one");
ok(/Made another way, and not open to new recordings: Ninety Days of Contemplation/.test(P), "the old kinds are named, not open");
ok(/RECORDING 2026-12-10 First snow\.m4a[\s\S]*\[0:00:30\] We made a snowman\./.test(P) && /RECORDING Fall\/Game night\.m4a[\s\S]*No words written down/.test(P), "each recording with its words, or a note that it has none");
ok(!/content/i.test(P) && !/Andy|Knott/.test(P), "plain wording, nothing personal");
const many = []; for (let t = 0; t < 3600; t += 5) many.push({ t, text: "word ".repeat(12).trim() });
const W = Sort.wordsFor(many);
ok(!W.all && /…/.test(W.text) && /\[0:20:00\]/.test(W.text) && W.text.split(/\s+/).length < 1500, "a long recording's words: the opening, then lines every ten minutes");
const SP = Sort.splitPrompt({ rec: Object.assign({}, recs[1], { lines: many }), carts, what: "a game, then dinner" });
ok(/a game, then dinner/.test(SP) && /\[0:59:55\]/.test(SP) && /FILE Game night\.m4a/.test(SP), "the split prompt carries every word");

// reading an answer
const ans = `Here you go:
\`\`\`
CARTRIDGE Game nights
SHELF Stories
BRIEF The kids and friends | To hear their games again | An open shelf, by campaign

CARTRIDGE Bedtime
BRIEF The kids | Stories at night | An open shelf

**FILE** 2026-12-10 First snow.m4a
TO Home life › 2026
TITLE First snow
WHY Same family, same shelf.

FILE Fall/Game night.m4a
PART 0:00:00 1:18:40 | Game nights › Bug Hunt | Session 4: The derelict
PART 1:18:41 1:31:05 | Home life > 2026 | Stories at dinner
PART 1:31:05 end | leave out
WHY Two things.

FILE Mystery.m4a
KEEP Can't tell what it is.

FILE Gone.m4a
TO Home life › 2026
TITLE Gone

FILE Long talk.m4a
MIXED a talk, then music
\`\`\``;
const R = Sort.check(ans, { recs, carts });
const card = (id) => R.cards.find((c) => c.rec.id === id);
ok(card("a").kind === "whole" && card("a").to.cart === "Home life" && card("a").to.section === "2026" && !card("a").to.isNew && card("a").title === "First snow", "a whole one: cartridge, section, title (bold and fences ignored)");
const g = card("b");
ok(g.kind === "split" && g.parts.length === 3 && g.parts[0].isNew && g.parts[0].cart === "Game nights" && g.parts[1].from === g.parts[0].to && g.parts[2].leave && g.parts[2].to === Infinity, "a split: parts in order, a one-second gap closed, the last left out to the end");
ok(card("c").kind === "keep" && /Can't tell/.test(card("c").why), "KEEP leaves it");
ok(card("d").kind === "mixed" && card("d").what === "a talk, then music", "MIXED asks for its whole words");
ok(R.carts.new.length === 1 && R.carts.new[0].title === "Game nights" && R.carts.new[0].shelf === "Stories" && R.carts.new[0].brief.way === "An open shelf, by campaign", "the new cartridge, with its shelf and brief");
ok(R.carts.briefs.length === 1 && R.carts.briefs[0].title === "Bedtime", "a brief for the cartridge that had none, and none over one that had");
ok(R.notes.some((n) => /Gone\.m4a/.test(n) && /isn't in the Inbox/.test(n)), "a name that isn't in the Inbox is skipped, said so");

// what's refused
const bad = Sort.check(`FILE 2026-12-10 First snow.m4a\nTO Ninety Days of Contemplation › Day 1\nTITLE Snow\n\nFILE Fall/Game night.m4a\nPART 0:00:00 1:00:00 | Home life › 2026 | One\nPART 1:10:00 end | Home life › 2026 | Two\n\nFILE Mystery.m4a\nTO Somewhere new › 2026\nTITLE Odd\n\nFILE Long talk.m4a\nTO Home life\nDATE last fall\nTITLE Talk`, { recs, carts });
const bc = (id) => bad.cards.find((c) => c.rec.id === id);
ok(bc("a").kind === "bad" && /made another way/.test(bc("a").problems[0]), "an old-kind cartridge takes no recordings");
ok(bc("b").kind === "bad" && bc("b").problems.some((p) => /Nothing covers 1:00:00 to 1:10:00/.test(p)), "a gap between parts is refused");
ok(bc("c").kind === "bad" && /isn't one of your cartridges/.test(bc("c").problems[0]), "a cartridge that doesn't exist and isn't described is refused");
ok(bc("d").kind === "whole" && bc("d").to.section === "2026" && bc("d").date === "2026-10-01" && /isn't written like/.test(bc("d").problems[0]), "no section: the year; a bad date: the file's kept, said so");
const ov = Sort.check(`FILE Fall/Game night.m4a\nPART 0:00:00 1:00:00 | Home life › 2026 | One\nPART 0:50:00 end | Home life › 2026 | Two`, { recs, carts }).cards.find((c) => c.rec.id === "b");
ok(ov.kind === "bad" && ov.problems.some((p) => /overlap/.test(p)), "overlapping parts are refused");
const allOut = Sort.check(`FILE Fall/Game night.m4a\nPART 0:00:00 1:00:00 | leave out\nPART 1:00:00 end | leave out`, { recs, carts }).cards.find((c) => c.rec.id === "b");
ok(allOut.kind === "bad" && /Every part is left out/.test(allOut.problems[0]), "all left out is refused");
const one = Sort.check(`FILE Fall/Game night.m4a\nPART 0:00:00 end | Home life › 2026 | Whole night`, { recs, carts }).cards.find((c) => c.rec.id === "b");
ok(one.kind === "whole" && one.title === "Whole night", "one part covering it all is just filing it whole");
ok(Sort.check("", { recs, carts }).cards.every((c) => c.kind === "none"), "an empty answer proposes nothing");
const unused = Sort.check(`CARTRIDGE Never used\nSHELF Faith\nBRIEF a | b | c\n`, { recs, carts });
ok(!unused.carts.new.length, "a new cartridge nothing goes into isn't made");
ok(Sort.time("1:18:40") === 4720 && Sort.time("18:40") === 1120 && Sort.time("end") === Infinity && Sort.time("soon") === null, "times read");

// where a cut falls: in the longest pause near the time asked
const SR = 16000; let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
const y = new Float32Array(SR * 30);
for (let i = 0; i < y.length; i++) { const t = i / SR; const quiet = (t > 12.2 && t < 13.4) || (t > 15 && t < 15.3); y[i] = quiet ? rnd() * 0.002 : 0.2 * Math.sin(2 * Math.PI * 140 * t) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * t)) + rnd() * 0.002; }
const L = Sort.levels(y, SR), s = Sort.snap(L, SR, 14);
ok(s.found && s.at > 12.4 && s.at < 13.2 && s.pause > 1, `the cut moves to the long pause: ${s.at.toFixed(2)} s, a ${s.pause.toFixed(2)} s pause`);
const s2 = Sort.snap(L, SR, 25);
ok(!s2.found && s2.at === 25, "no pause near it: the cut stays, said so");

// lossless pieces: mono and stereo, FLAC round trip
for (const nc of [1, 2]) {
  const n = 48000 * 3 + 17, ch = []; for (let c = 0; c < nc; c++) { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = 0.4 * Math.sin(i * (0.01 + c * 0.003)) + rnd() * 0.1; ch.push(a); }
  const cuts = [48000, 100001], P2 = Sort.pieces(ch, cuts);
  const back = P2.map((p) => { const d = Lib.decodeFlac(Lib.encodeFlac(nc === 1 ? p[0] : p, 48000)); return d.channels.map((x) => { const f = new Float32Array(x.length); for (let i = 0; i < x.length; i++) f[i] = x[i]; return f; }); });
  ok(P2.length === 3 && Sort.same(ch, cuts, back) === "", `${nc === 1 ? "mono" : "stereo"}: three pieces, read back, make the original sample for sample`);
  back[1][nc - 1][5] += 3 / 8388608;
  ok(/Piece 2 differs/.test(Sort.same(ch, cuts, back)), `${nc === 1 ? "mono" : "stereo"}: one sample off is caught`);
}
ok(Sort.rateOf(new Uint8Array(Lib.encodeWav(new Float32Array(100), 44100, 16))) === 44100 && Sort.rateOf(Lib.encodeFlac(new Float32Array(4096), 32000)) === 32000, "the rate it was made at, from WAV and FLAC");
const ws = Sort.wordsOf([{ t: null, text: "header" }, { t: 5, text: "a" }, { t: 70, text: "b" }, { t: 130, text: "c" }], 60, 120, false);
ok(ws.length === 1 && ws[0].t === 10 && ws[0].text === "b", "a piece's words, timed from its own start");

console.log(results.join("\n"));
console.log(results.filter((r) => r.startsWith("FAIL")).length ? "SOME FAILED" : "ALL PASS");
