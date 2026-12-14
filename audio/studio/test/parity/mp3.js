// node mp3.js <master.f32> <out.mp3>: encode and tag a finished day the way the page does.
const fs = require("fs"), path = require("path");
global.lamejs = require(path.join(__dirname, "..", "..", "vendor", "lame-node.js"));
const Finish = require(path.join(__dirname, "..", "..", "finish.js"));
const [inp, out] = process.argv.slice(2);
const x = new Float32Array(new Uint8Array(fs.readFileSync(inp)).buffer);
const d = { title: "Before Day 1", theme: "Before you begin", n: 0, stage: 1, stageName: "Arriving", aim: "Know what this is.", id: "EX-D00", version: "abc",
  items: [{ t: "part", lines: [{ text: "This is the beginning, with ‘quotes’ ✝" }, { text: "Line two." }] }] };
(async () => {
  const t0 = Date.now();
  const chunks = await Finish.mp3(x, 64);
  const tag = Finish.id3(Finish.tagsFor(d, {}, { album: "An Example Course", narrator: "A Narrator", year: "2026" }));
  fs.writeFileSync(out, Buffer.concat([tag, ...chunks].map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength))));
  console.log("mp3", ((Date.now() - t0) / 1000).toFixed(1), "s");
})();
