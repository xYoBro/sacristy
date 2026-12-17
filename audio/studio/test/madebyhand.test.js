// The made-by-hand record (madebyhand.js): lines sign and chain, any change to the record shows, a take's sound
// print survives being kept as WAV and then as FLAC, and every Finish version has its recipe in plain words.
// Usage: node madebyhand.test.js   (from audio/studio/test; tools/test.sh copies lib.js here first)
const M = require("../madebyhand.js"), Lib = require("./lib.js"), Finish = require("../finish.js");
const results = []; const ok = (c, msg) => { results.push((c ? "PASS " : "FAIL ") + msg); if (!c) process.exitCode = 1; };

(async () => {
  ok(M.can(), "this runtime can sign");
  const k = await M.newKey(), other = await M.newKey();
  ok(/^[0-9a-f]{16}$/.test(k.id) && k.id !== other.id && /^[0-9A-F]{4} [0-9A-F]{4} [0-9A-F]{4} [0-9A-F]{4}$/.test(M.showId(k.id)), "a studio key has a 16-digit number, shown in fours: " + M.showId(k.id));
  ok(k.jwk && !("d" in k.jwk), "only the public half of the key is written down");

  // sound prints: the same sound gives the same print, kept as WAV or as FLAC
  const sr = 48000, s = new Float32Array(sr); for (let i = 0; i < s.length; i++) s[i] = 0.3 * Math.sin(i / 7) + (i % 97) / 9700;
  const flac = Lib.decodeAudio(Lib.encodeFlac(s, sr)).samples, wav = Lib.decodeAudio(Lib.encodeWav(s, sr, 24)).samples;
  const wavThenFlac = Lib.decodeAudio(Lib.encodeFlac(Lib.toInt24(wav), sr)).samples;
  const pf = await M.soundPrint(flac), pw = await M.soundPrint(wav), pwf = await M.soundPrint(wavThenFlac);
  ok(pw === pwf, "a take kept as WAV and then as FLAC keeps its sound print");
  ok(pf === await M.soundPrint(Lib.toInt24(s)) && /^[0-9a-f]{64}$/.test(pf), "the print is of the samples as 24-bit numbers");
  const s2 = Float32Array.from(s); s2[1000] += 0.001;
  ok(await M.soundPrint(s2) !== await M.soundPrint(s), "one changed sample changes the print");

  // a record: key, room tone, a take set aside, a take kept, finished, packed
  const bodies = [M.keyBody(k),
    { what: "room tone", session: "S1", file: "takes/_sessions/S1/roomtone.wav", seconds: 30, sound: "a".repeat(64) },
    { what: "recorded", step: "X-D01", part: "X-D01-P01", take: 1, seconds: 12.5, mic: "Shure MV7", sound: "b".repeat(64), started: "2026-12-18T10:00:00Z", stopped: "2026-12-18T10:00:13Z" },
    { what: "set aside", step: "X-D01", part: "X-D01-P01", take: 1 },
    { what: "recorded", step: "X-D01", part: "X-D01-P01", take: 2, seconds: 12.1, mic: "Shure MV7", sound: "c".repeat(64), started: "2026-12-18T10:01:00Z", stopped: "2026-12-18T10:01:13Z" },
    { what: "finished", step: "X-D01", recipe: "Finish 3", does: M.RECIPE[3], from: [{ file: "r", sound: "a".repeat(64) }, { file: "t", sound: "c".repeat(64) }], mp3: { file: "Finished/1/x.mp3", sha256: "d".repeat(64), bytes: 9 } },
    { what: "packed", cartridge: "X", files: [{ name: "audio/X-D01.mp3", sha256: "d".repeat(64) }, { name: "audio/X-D02.mp3", sha256: "e".repeat(64) }] }];
  const lines = []; let last = "";
  for (const b of bodies) { last = await M.makeLine(b, last, k, lines.length + 1); lines.push(last); }
  const text = lines.join("\n") + "\n";
  const v = await M.verify(text);
  ok(v.ok && v.entries.length === 7 && v.keys.join() === k.id, "a record checks clean: " + v.problems.join(" "));
  ok(v.entries[1].action === "c2pa.created" && v.entries[1].source === "digitalCapture" && v.entries[5].action === "c2pa.edited" && v.entries[6].action === "c2pa.published",
    "each line names what C2PA calls it");
  ok(lines.every((l) => /,"sig":"[A-Za-z0-9_-]+"\}$/.test(l)) && JSON.parse(lines[2]).prev.length === 64, "every line ends signed and chained");

  // anything changed shows
  const bad = async (t) => (await M.verify(t)).problems.join(" ");
  ok(/signature doesn't match/.test(await bad(text.replace('"take":2', '"take":3'))), "a changed take number is caught");
  ok(/signature doesn't match/.test(await bad(text.replace("c".repeat(64), "f".repeat(64)))), "a swapped sound print is caught");
  ok(/missing or out of order|doesn't follow/.test(await bad(lines.filter((x, i) => i !== 3).join("\n"))), "a dropped line is caught");
  ok(/doesn't follow/.test(await bad([lines[0], lines[2], lines[1], ...lines.slice(3)].join("\n"))), "lines out of order are caught");
  const forged = await M.makeLine({ what: "recorded", step: "X-D02", take: 1, sound: "9".repeat(64) }, lines[6], other, 8);
  ok(/never brought in/.test(await bad(text + forged + "\n")), "a line signed by another key, with no key line, is caught");
  ok(/no signature/.test(await bad(text + '{"n":8,"what":"recorded"}\n')), "an unsigned line is caught");
  ok(!(await M.verify("")).ok, "an empty record isn't a clean one");

  // what the cartridge's files say, and the summary in plain words
  const acc = M.account(v.entries, [{ name: "audio/X-D01.mp3", sha256: "d".repeat(64) }, { name: "audio/X-D02.mp3", sha256: "e".repeat(64) }]);
  ok(acc.made.join() === "audio/X-D01.mp3" && acc.unknown.join() === "audio/X-D02.mp3", "a packed file is matched to the take it came from, or said not to be made here");
  const sum = M.summary(v.entries, "The Example", [{ name: "audio/X-D01.mp3", sha256: "d".repeat(64) }], "https://example.test/check/");
  ok(/2 takes were read aloud live through a microphone \(Shure MV7\)/.test(sum) && /1 take was set aside/.test(sum) && /can't prove whose voice/.test(sum) && sum.includes(M.showId(k.id)),
    "the summary says what happened, and what it can't show:\n" + sum.split("\n").slice(0, 8).join("\n"));
  ok(!/Andy|Knott|xYoBro/i.test(sum.replace("https://example.test/check/", "")), "the summary names no one");
  ok(/Studio key [0-9A-F ]{19}/.test(M.keyText(v.entries)) && !/"d":/.test(M.keyText(v.entries)), "key.txt holds the public key only");
  ok(Array.isArray(M.RECIPE[Finish.VERSION]) && M.RECIPE[Finish.VERSION].length > 0, `Finish version ${Finish.VERSION} has its recipe in plain words (madebyhand.js RECIPE)`);

  console.log(results.join("\n"));
})().catch((e) => { console.log(results.join("\n")); console.error("ERROR", e); process.exit(1); });
