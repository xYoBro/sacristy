// Keep the expected outcomes independent of the links and controls present in the app.
// A suite that silently skips a journey, exits early or prints a failed assertion fails the release.
const { spawnSync } = require("node:child_process");
const path = require("node:path"),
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
    "Classic Studio guide section and focus return",
    "Guide → native book",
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
if (require.main === module) {
  for (const name of Object.keys(required)) {
    const result = spawnSync(process.execPath, [path.join(__dirname, name + ".js")], {
      encoding: "utf8",
      timeout: 300000,
    });
    process.stdout.write(result.stdout || "");
    process.stderr.write(result.stderr || "");
    if (result.error) throw result.error;
    assert.equal(result.status, 0, name + " failed");
    verify(name, result.stdout);
  }
  console.log("PASS all " + Object.values(required).flat().length + " required browser outcomes");
}
module.exports = { verify, required };
