// node cartridge_dump.js <cartridge folder> [date]: what Sacristan's cartridge.js reads from a folder, as JSON.
const fs = require("fs"), path = require("path");
const Cartridge = require(path.join(__dirname, "..", "cartridge.js"));
const [dirPath, today] = process.argv.slice(2);
const read = async (p) => fs.readFileSync(path.join(dirPath, p), "utf8");
(async () => {
  try {
    const cart = Cartridge.settings(JSON.parse(await read("cartridge.json")));
    const r = await Cartridge.load(await read("cartridge.json"), read);
    if (r.disc && today) r.disc.version = today;
    process.stdout.write(JSON.stringify({ data: r.data, disc: r.disc, report: r.report }));
  } catch (e) { process.stdout.write(JSON.stringify({ error: e.message })); }
})();
