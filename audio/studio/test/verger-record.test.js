// Verger checks a cartridge's made-by-hand record on the phone with its own copy of verify() (verger/index.html,
// "How this was made"). This test runs that copy and madebyhand.js on the same records, good and tampered, and
// checks they always agree, so the two can't drift apart.
// Usage: VERGER=../../../verger node verger-record.test.js   (tools/test.sh sets VERGER)
const fs = require("fs"), path = require("path"), vm = require("vm"), { webcrypto } = require("crypto");
const M = require("../madebyhand.js");
const results = []; const ok = (c, msg) => { results.push((c ? "PASS " : "FAIL ") + msg); if (!c) process.exitCode = 1; };
const vdir = process.env.VERGER || path.join(__dirname, "..", "..", "..", "verger");
const html = fs.readFileSync(path.join(vdir, "index.html"), "utf8");
const m = /const REC = \(\(\) => \{[\s\S]*?\n\}\)\(\);/.exec(html);

(async () => {
  ok(!!m, "Verger carries its own copy of the record check");
  if (!m) { results.forEach((r) => console.log(r)); return; }
  const ctx = { window: { crypto: webcrypto }, TextEncoder, atob };
  vm.createContext(ctx); vm.runInContext(m[0] + "\nthis.REC = REC;", ctx);
  const V = ctx.REC;
  const same = (a, b) => a.ok === b.ok && a.entries.length === b.entries.length && JSON.stringify([...a.keys]) === JSON.stringify(b.keys) &&
    JSON.stringify([...a.problems]) === JSON.stringify(b.problems);

  const k = await M.newKey(), k2 = await M.newKey();
  const lines = []; let prev = "";
  const add = async (body, key = k) => { const l = await M.makeLine(body, prev, key, lines.length + 1); lines.push(l); prev = l; };
  await add(M.keyBody(k));
  await add({ what: "room tone", session: "S1", seconds: 30, sound: "a".repeat(64), mic: "MV7" });
  for (let i = 1; i <= 3; i++) await add({ what: "recorded", step: "d01", part: i, take: 1, seconds: 60, mic: "MV7", sound: String(i).repeat(64) });
  await add({ what: "set aside", step: "d01", part: 2, take: 1 });
  await add({ what: "finished", step: "d01", recipe: "finish-3", from: [], mp3: { sha256: "f".repeat(64) } });
  await add(M.keyBody(k2), k2);
  await add({ what: "packed", files: [] }, k2);
  const good = lines.join("\n") + "\n";

  const cases = {
    "a good record": good,
    "a changed field": lines.map((l, i) => (i === 2 ? l.replace('"seconds":60', '"seconds":61') : l)).join("\n"),
    "a line taken out": lines.filter((_, i) => i !== 3).join("\n"),
    "two lines swapped": [lines[0], lines[1], lines[3], lines[2], ...lines.slice(4)].join("\n"),
    "a line added at the end, unsigned": good + '{"n":10,"what":"recorded"}\n',
    "a line signed by a key never brought in": lines.slice(0, 2).join("\n") + "\n" + await M.makeLine({ what: "recorded" }, lines[1], k2, 3),
    "a key whose number was changed": lines.map((l, i) => (i === 0 ? l.replace(`"by":"${k.id}"`, `"by":"${"0".repeat(16)}"`) : l)).join("\n"),
    "a line that isn't JSON": lines[0] + "\nnot a line\n",
    "an empty record": "",
  };
  for (const [what, text] of Object.entries(cases)) {
    const a = await V.verify(text), b = await M.verify(text);
    ok(same(a, b), `${what}: Verger and Sacristan agree (${b.ok ? "holds" : b.problems[0] || "empty"})`);
  }
  ok((await V.verify(good)).ok, "the good record holds on the phone");
  ok(V.showId(k.id) === M.showId(k.id), "the key's number is shown the same way");
  results.forEach((r) => console.log(r));
})();
