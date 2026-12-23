// Keep the expected outcomes independent of the links and controls present in the app.
// A suite that silently skips a journey, exits early or prints a failed assertion fails the release.
const { spawn } = require("node:child_process");
const path = require("node:path"), fs = require("node:fs"), os = require("node:os"),
  assert = require("node:assert/strict");
const required = {
  "browser-smoke": [
    "Chrome take collision protection",
    "live crop",
    "isolated step preview",
    "studio navigation",
    "Chrome import rollback",
  ],
  "organize-smoke": [
    "Organize my recordings files three",
    "the shelf's ways in",
    "Organize fits a narrow window",
    "no page errors",
  ],
  loops: [
    "recovery cancel",
    "artwork layout",
    "renamed book",
    "create workout",
    "Inbox import",
    "collection focus",
    "cancel staged update",
    "guided workout edit",
    "Inbox changed source",
    "selectively declined conflicts",
    "proposal rejected",
    "public provenance checker",
    "recovery, new chapter",
    "long-shelf search",
    "workout settings",
    "changed label",
    "menu Escape",
    "cross-label guard",
    "direct partial",
    "manual partial",
    "partial to complete",
    "near-end resume",
    "guide section and focus return",
    "Guide → native book",
  ],
  "voice-journey": [
    "a new recording is planned, read in parts",
    "recording it again keeps the first recording",
    "a new title only rewrites the MP3's tag",
    "a full disk loses nothing",
    "Verger plays it, and the update keeps the same track",
    "the cartridge carries its signed record",
  ],
  "desk-import-journey": [
    "a missing take stops it",
    "every take and picture comes across byte for byte",
    "on the phone it updates the cartridge in place",
    "brought in once",
  ],
  "update-journey": ["scripts:", "readings:", "recordings:", "workouts:"],
  // Verger's own: what happens to a listener's place when a newer copy is loaded, and when storage goes wrong
  "verger/test/update.test.js": [
    "every day done stays done",
    "and tomorrow's day stays locked",
    "a day added in the middle",
    "a finished day moved to the end",
    "no page errors",
  ],
  "verger/test/storage.test.js": ["other tab retained", "synthetic storage, recovery and progress"],
  "failure-journey": [
    "a full disk",
    "a take read with no room left",
    "takes whose list was lost",
    "every recorded day is finished",
    "files brought in carry on",
    "a folder Chrome may no longer write to",
    "a tab closed while finishing or packing",
    "ZIPs cut short",
    "two cartridges with one title",
    "3,000 recordings",
  ],
};
function verify(name, log) {
  const lines = log.split(/\r?\n/);
  assert(!lines.some((line) => /^(FAIL|SKIP)\b/.test(line)), name + " skipped or failed a journey");
  for (const key of required[name])
    assert(
      lines.some((line) => line.startsWith("PASS " + key)),
      name + " did not prove " + key,
    );
}
// Several at once, each in its own Chrome with its own storage; told in order, so a log reads the same every time.
const run = (name) => new Promise((done) => {
  const child = spawn(process.execPath, name.endsWith(".js") ? [path.join(__dirname, "..", name), fs.mkdtempSync(path.join(os.tmpdir(), "journey-"))] : [path.join(__dirname, name + ".js")]), out = [], err = [];
  const timer = setTimeout(() => child.kill("SIGKILL"), 300000);
  child.stdout.on("data", (d) => out.push(d)); child.stderr.on("data", (d) => err.push(d));
  child.on("close", (status) => { clearTimeout(timer); done({ name, status, stdout: Buffer.concat(out).toString(), stderr: Buffer.concat(err).toString() }); });
});
if (require.main === module) (async () => {
  const names = Object.keys(required), results = {}, lanes = Math.max(1, Math.min(4, os.cpus().length - 1));
  let next = 0;
  await Promise.all(Array.from({ length: lanes }, async () => { while (next < names.length) { const name = names[next++]; results[name] = await run(name); } }));
  let bad = 0;
  for (const name of names) {
    const r = results[name];
    process.stdout.write(`== ${name}\n${r.stdout}`); process.stderr.write(r.stderr);
    try { assert.equal(r.status, 0, name + " failed"); verify(name, r.stdout); } catch (e) { bad++; console.error("FAIL " + e.message); }
  }
  if (bad) process.exit(1);
  console.log("PASS all " + Object.values(required).flat().length + " required browser outcomes");
})();
module.exports = { verify, required };
