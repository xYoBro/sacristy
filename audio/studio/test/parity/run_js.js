// node run_js.js <folder> <dayN> <out.f32>: finish one day with the page's code, write the master as raw float32 and its QC as JSON.
const fs = require("fs"), path = require("path"), vm = require("vm");
const here = path.join(__dirname, "..", "..");
const Lib = new Function(fs.readFileSync(path.join(here, "lib.js"), "utf8") + "\nreturn Lib;")();
const Finish = require(path.join(here, "finish.js"));
const [root, n, out] = process.argv.slice(2);
const data = JSON.parse(require("child_process").execFileSync("python3", ["-c",
  "import json,sys; sys.path.insert(0,sys.argv[1]); from course_data import build; print(json.dumps(build(sys.argv[2])))",
  path.join(here, "..", "pipeline"), path.join(process.env.SACRISTY_FIXTURES || path.join(here, "..", "..", "cartridges"), "ndc", "cartridge.json")], { maxBuffer: 1 << 28 }));
const d = data.days.find((x) => x.n === +n);
const man = JSON.parse(fs.readFileSync(path.join(root, "takes", d.folder, "manifest.json")));
const get = async (p) => Lib.decodeAudio(new Uint8Array(fs.readFileSync(path.join(root, p))));
(async () => {
  const t0 = Date.now();
  const r = await Finish.master(d, man, get, {}, (m) => process.stderr.write(m + "\n"));
  fs.writeFileSync(out, Buffer.from(r.buf.buffer, r.buf.byteOffset, r.buf.byteLength));
  fs.writeFileSync(out + ".json", JSON.stringify(r.qc, null, 2));
  console.log(`${d.id}: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
})();
