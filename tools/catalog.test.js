// Independent of the UI and of any private plan or filenames.
const R = require("../audio/studio/readings"),
  assert = require("node:assert/strict");
const text = {
  books: "1\tRiver\tRiver\tRiver\tNorth\t1\n",
  plan: "1\tDawn\tRiver\n",
  lists: "Favourites\tOne\tRiver\n",
};
const original = { path: "Chapters/River.wav", name: "River.wav" };
const cart = { code: "RD", id: "demo", title: "Stream", words: { step: "Day" }, readings: {} };
const resolve = (files = [original]) => R.resolve(cart, text, files);
const before = resolve(),
  old = before.days[0].tracks;
const next = { key: "1|2|", path: "Source/_imports/2.wav", book: 1, ch: 2, part: "", name: "untitled.wav" };
const catalog = (cart.readings.catalog = {
  books: { 1: { title: "Waters", order: ["1|2|", "1|1|"], titles: { "1|2|": "Sunset" } } },
  audio: [next],
});
const changed = resolve([original, next]);
assert.deepEqual(changed.errors, []);
assert.deepEqual(changed.days[0].tracks, old);
assert.deepEqual(changed.lists[0].tracks, before.lists[0].tracks);
assert.deepEqual(changed.place(["Waters 2"]).ids, ["RD-01-002"]);
console.log("PASS single-file references and selection survive adding a second chapter");
const book = R.bookSections(cart, changed)[0].items[0];
assert.equal(book.title, "Waters");
assert.deepEqual(book.tracks, ["RD-01-002", ...old]);
catalog.books[1].hidden = true;
assert.deepEqual(R.bookSections(cart, changed, new Set(book.tracks)), []);
assert.equal(R.bookSections(cart, changed)[0].items[0].id, book.id);
console.log("PASS shelf-only reorder and reversible removal leave chapter keys intact");
assert.match(resolve().errors.join(" "), /Restore .*2.wav/);
const replacement = { ...next, path: "Source/_imports/1.wav", key: "1|1|", ch: 1 };
catalog.audio.push(replacement);
assert.equal(resolve([original, next, replacement]).recordings[0].file.path, replacement.path);
assert.match(resolve([original, next]).errors.join(" "), /Restore/);
console.log("PASS lost replacement never falls back to the original silently");
const large = { ...cart, readings: {} },
  files = [],
  defs = [];
for (let n = 1; n <= 73; n++) {
  defs.push([n, "Volume " + n, "Volume " + n, "Volume " + n, "Series", 21].join("\t"));
  for (let ch = 1; ch <= 21; ch++)
    files.push({ path: n + "/" + ch, name: "Volume " + n + " " + ch + ".wav" });
}
const big = R.resolve(
  large,
  {
    books: defs.join("\n"),
    plan: Array.from({ length: 365 }, (_, i) =>
      [i + 1, "Part", "Volume " + (1 + (i % 73)) + " " + (1 + (i % 21))].join("\t"),
    ).join("\n"),
  },
  files,
);
assert.deepEqual(big.errors, []);
assert.equal(big.tracks.length, 1533);
assert.equal(big.days.length, 365);
assert.equal(R.bookSections(large, big)[0].items.length, 73);
console.log("PASS fictional 73-book 365-day plan resolves 1,533 chapter references");
