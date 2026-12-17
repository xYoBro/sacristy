// The checker page (check/index.html): it reads a cartridge's Made by hand record and says plainly what it shows.
// Usage: node check.test.js <built check.html>
const fs = require("fs"), crypto = require("crypto"), { JSDOM } = require("jsdom");
const M = require("../madebyhand.js");
let failed = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failed++; };
const html = fs.readFileSync(process.argv[2], "utf8");
const crc32 = (u) => { let c = ~0; for (const b of u) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return ~c >>> 0; };
function zip(files) {   // stored, the way Sacristan packs
  const enc = new TextEncoder(), parts = [], cd = []; let off = 0;
  for (const [name, d] of Object.entries(files)) {
    const data = typeof d === "string" ? enc.encode(d) : d, nm = enc.encode(name), crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nm.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
    parts.push(lh, nm, data); cd.push(ch, nm); off += 30 + nm.length + data.length;
  }
  const cdb = Buffer.concat(cd), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Object.keys(files).length, 8); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(cdb.length, 12); e.writeUInt32LE(off, 16);
  return new Blob([Buffer.concat([...parts, cdb, e])]);
}
(async () => {
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://xyobro.github.io/sacristy/check/", beforeParse(w) {
    Object.defineProperty(w.crypto, "subtle", { value: crypto.webcrypto.subtle, configurable: true }); w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder; } });
  const w = dom.window, $ = (id) => w.document.getElementById(id);
  ok(!!w.checkCartridge && $("verdict") && /Choose a cartridge/.test($("pick").textContent) && /Nothing leaves this computer/.test($("pick").textContent), "the page opens with one thing to do");
  // a cartridge with a record: one take, room tone, Finish, packed
  const k = await M.newKey(), lines = []; let last = "";
  const add = async (b) => { last = await M.makeLine(b, last, k, lines.length + 1); lines.push(last); };
  const mp3 = crypto.randomBytes(4000), mp3sha = crypto.createHash("sha256").update(mp3).digest("hex");
  const take = "a".repeat(64), room = "b".repeat(64);
  await add(M.keyBody(k));
  await add({ what: "room tone", sound: room, seconds: 10, mic: "Shure MV7", started: "2026-12-17T10:00:00Z", stopped: "2026-12-17T10:00:10Z" });
  await add({ what: "recorded", step: "S1", part: "S1-P1", take: 1, sound: take, seconds: 30, mic: "Shure MV7", words: "c".repeat(64), started: "2026-12-17T10:01:00Z", stopped: "2026-12-17T10:01:30Z" });
  await add({ what: "finished", step: "S1", recipe: "finish-3", from: [{ file: "x.flac", sound: take }, { file: "roomtone.wav", sound: room }], mp3: { file: "S1.mp3", sha256: mp3sha, bytes: mp3.length } });
  await add({ what: "packed", cartridge: "Test", files: [{ name: "audio/S1.mp3", sha256: mp3sha }] });
  const log = lines.join("\n") + "\n", vj = JSON.stringify({ verger: 1, id: "t", title: "Test", steps: [{ id: "S1" }] });
  const good = zip({ "verger.json": vj, "audio/S1.mp3": mp3, "Made by hand/log.jsonl": log, "Made by hand/key.txt": M.keyText(lines.map((l) => JSON.parse(l))) });
  let r = await w.checkCartridge(good);
  ok(r.state === "all" && $("verdict").textContent === "Every recording was read live" && !$("out").hidden, "a cartridge with a good record: " + $("verdict").textContent);
  ok($("keyid").textContent === M.showId(k.id) && !$("keybox").hidden, "the studio key's number is shown to compare: " + $("keyid").textContent);
  ok(/1 take was read aloud live, through Shure MV7/.test($("facts").textContent) && /can't prove whose voice/.test($("sum").textContent), "it says what was read and through what, and what it can't prove");
  // a recording swapped in after packing
  r = await w.checkCartridge(zip({ "verger.json": vj, "audio/S1.mp3": crypto.randomBytes(4000), "Made by hand/log.jsonl": log }));
  ok(r.state === "some" && r.counts.unknown === 1 && /aren't in the record|isn't in the record/.test($("facts").textContent), "a recording changed after packing isn't vouched for: " + $("verdict").textContent);
  // a changed line
  r = await w.checkCartridge(zip({ "verger.json": vj, "audio/S1.mp3": mp3, "Made by hand/log.jsonl": log.replace("Shure MV7", "Something else") }));
  ok(r.state === "changed" && $("mark").textContent === "Changed" && /changed after it was signed/.test($("facts").textContent) && $("keybox").hidden, "a changed record is caught: " + $("facts").textContent.slice(0, 90));
  // no record
  r = await w.checkCartridge(zip({ "verger.json": vj, "audio/S1.mp3": mp3 }));
  ok(r.state === "none" && /doesn't mean a machine made it/.test($("why").textContent), "no record: said plainly, without blame");
  // not a cartridge
  await w.eval("take")(zip({ "notes.txt": "hello" })); await new Promise((s) => setTimeout(s, 20));
  ok(/isn't a cartridge/.test($("busy").textContent) && $("out").hidden, "a file that isn't a cartridge: " + $("busy").textContent);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error("ERROR", e); process.exit(1); });
