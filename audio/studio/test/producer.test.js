// node producer.test.js: Organize my recordings, without a page: drafts on this computer, a helper's answer checked
// line by line, the person's changes kept when asking again, the review in plain words, and the cartridge it becomes.
const P = require("../producer.js");
const W = require("../whole.js");
const path = require("path");
const VERGER = process.env.VERGER || path.join(__dirname, "..", "..", "..", "verger");
const VC = require(path.join(VERGER, "tools", "check.js"));
let fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fail++; };
const throws = (f, re) => { try { f(); } catch (e) { return re.test(e.message); } return false; };
const all = (d) => d.sections.flatMap((s) => s.items);
const placedOnce = (d, src) => { const keys = [...all(d), ...d.unsure, ...d.out].map((x) => x.src); return keys.length === src.length && new Set(keys).size === src.length && src.every((s) => keys.includes(s.key)); };

// ---------- a family's recordings: dates, a duplicate, a nameless memo, a file-only date ----------
const fam = [
  { key: "Inbox/Grandpa/2019-05-02 The farm.m4a", name: "2019-05-02 The farm.m4a", seconds: 300, size: 4000, batch: "Grandpa" },
  { key: "Inbox/Grandpa/2019-05-02 The farm copy.m4a", name: "2019-05-02 The farm.m4a", seconds: 300, size: 4000, batch: "Grandpa" },
  { key: "Inbox/Grandpa/2021-07-04 Fourth of July.m4a", name: "2021-07-04 Fourth of July.m4a", seconds: 610, size: 9000, batch: "Grandpa" },
  { key: "Inbox/Grandpa/2020-01-12 Snow day.m4a", name: "2020-01-12 Snow day.m4a", seconds: 95, size: 1500, batch: "Grandpa" },
  { key: "Inbox/Grandpa/New Recording 3.m4a", name: "New Recording 3.m4a", seconds: 61, size: 1000, batch: "Grandpa", words: "When I was a boy we lived by the river. It was cold every winter." },
  { key: "Inbox/Grandpa/Wedding toast.m4a", name: "Wedding toast.m4a", seconds: 140, size: 2100, batch: "Grandpa", date: "2024-03-01", dateFrom: "file" },
];
const d = P.local(fam, { for: "the grandkids" });
ok(d.view === "timeline" && d.browse, "dated names: arranged by date, with browsing kept: " + d.view);
ok(d.sections.map((s) => s.title).join(",") === "2019,2020,2021", "a section a year, oldest first: " + d.sections.map((s) => s.title).join(","));
ok(placedOnce(d, fam), "every recording is in exactly one place, nothing dropped");
ok(d.unsure.some((u) => u.src.endsWith("farm copy.m4a") && /second copy of “The farm”/.test(u.why)), "the second copy waits, named as a likely copy, not removed");
ok(d.unsure.some((u) => u.src.endsWith("New Recording 3.m4a")) && d.flags.some((f) => /first words/.test(f.text)), "the nameless memo is titled from its words, flagged, and waits for a date");
ok(d.unsure.find((u) => u.src.endsWith("New Recording 3.m4a")).title === "When I was a boy we lived", "a title from its first words: " + d.unsure.find((u) => u.src.endsWith("New Recording 3.m4a")).title);
ok(d.unsure.some((u) => u.src.endsWith("Wedding toast.m4a") && /may be when it was copied/.test(u.why)), "a date only the file gives isn't trusted for a timeline");
ok(d.title === "Grandpa" && d.for === "the grandkids" && !d.out.length, "titled from the folder they came in; who it's for kept; nothing left out on its own");
ok(all(d).every((it) => it.why.length), "every placed recording says why it's there");
ok(!P.stale(d, fam), "the draft matches what's in the Inbox");

// ---------- an audiobook: numbers, a prologue, an epilogue, one without a number ----------
const book = ["03 The storm.mp3", "Prologue.mp3", "Chapter 1 - Arrival.mp3", "chapter two.mp3", "Epilogue.mp3", "Map notes.mp3", "Chapter 10 - Home.mp3"]
  .map((n, i) => ({ key: `Inbox/Book/${n}`, name: n, seconds: 600 + i, size: 1e5 + i, batch: "The Long Road" }));
const b = P.local(book);
ok(b.view === "chapters", "numbered names: in order, like a book");
ok(all(b).map((x) => x.title).join(" | ") === "Prologue | Chapter 1 - Arrival | chapter two | 03 The storm | Chapter 10 - Home | Epilogue", "prologue first, numbers in order (10 after 3), epilogue last: " + all(b).map((x) => x.title).join(" | "));
ok(b.unsure.length === 1 && /Map notes/.test(b.unsure[0].title) && /no number/.test(b.unsure[0].why), "the one without a number waits instead of being guessed into place");
ok(b.title === "The Long Road" && b.sections[0].title === "The Long Road", "the book keeps the folder's name");
ok(P.numberOf("Part three") === 3 && P.numberOf("Ep. 12 The end") === 12 && P.numberOf("A walk") === null, "numbers read from words, short forms and leading digits");

// ---------- nothing to go on: a shelf to browse ----------
const loose = [{ key: "Inbox/a.m4a", name: "Grace.m4a", seconds: 30 }, { key: "Inbox/b.m4a", name: "The dog.m4a", seconds: 40 }];
const l = P.local(loose, { for: "Mia" });
ok(l.view === "browse" && l.sections.length === 1 && l.sections[0].title === "Recordings" && l.title === "For Mia", "no dates or numbers: one section to browse, titled for who it's for");
ok(throws(() => P.local([{ key: "x" }, { key: "x" }]), /share the key/), "two recordings with one key are refused");

// ---------- what a helper is shown: short ids, no paths ----------
const pr = P.prompt(fam, { for: "the grandkids", why: "so they know where they came from" });
ok(/S1 \| name: "The farm"/.test(pr) && /S5 .*its first words: "When I was a boy/.test(pr), "a helper sees short ids, titles and first words");
ok(!/Inbox\//.test(pr) && !/\.m4a/.test(pr), "a helper never sees a file path or file name");
ok(/the file's date, may be when it was copied/.test(pr), "a file-only date is marked as doubtful to the helper too");
ok(/Never invent a name, a person, a place, a speaker or a date/.test(pr), "the helper is told never to invent a person or date");
const one = P.what(fam, {}, [fam[2].key, fam[3].key]);
ok(one.lines.length === 2 && one.ids.S3 === fam[2].key, "asking about one section shows only its recordings, with ids that still match");
ok(P.SCHEMA.required.includes("leave_out") && P.SCHEMA.additionalProperties === false, "the answer's shape is fixed (used to constrain helpers that can)");

// ---------- reading a helper's answer ----------
const good = JSON.stringify({ title: "Grandpa's stories", about: "Stories Grandpa told, by year.", view: "timeline", browse: true,
  sections: [{ title: "The farm years", note: "", items: [{ id: "S1", title: "The farm", date: "2019-05-02", why: "date in its name" }, { id: "S5", title: "By the river", date: "", why: "talks about childhood" }] },
             { title: "Holidays", note: "", items: [{ id: "S3", title: "Fourth of July", date: "2021-07-04", why: "" }, { id: "S4", title: "Snow day", date: "2020", why: "" }] }],
  unsure: [{ id: "S6", why: "date may be when copied" }], leave_out: [{ id: "S2", why: "same as S1" }] });
let a = P.readAnswer("Here you go:\n```json\n" + good + "\n```", fam, { by: "claude", intent: { for: "the grandkids" } });
ok(a.draft && !a.problems.length, "a sound answer is read, even wrapped in other words: " + a.problems.join(" "));
ok(a.draft.title === "Grandpa's stories" && a.draft.by === "claude" && a.draft.sections.length === 2 && placedOnce(a.draft, fam), "every recording placed once from the helper's ids");
ok(a.draft.out.length === 1 && a.draft.out[0].src === fam[1].key, "what it suggests leaving out is only a suggestion the person sees");
const bad = (patch, re, m) => { const x = JSON.parse(good); patch(x); const r = P.readAnswer(JSON.stringify(x), fam); ok(!r.draft && r.problems.some((p) => re.test(p)), m + ": " + r.problems.join(" ")); };
bad((x) => { x.sections[0].items[0].id = "S9"; }, /wasn't asked about/, "an id that isn't one of the recordings is refused");
bad((x) => { x.sections[1].items.push({ id: "S1", title: "again", date: "", why: "" }); }, /two places/, "the same recording twice is refused");
bad((x) => { x.view = "shuffle"; }, /isn't one of the four/, "a way through that doesn't exist is refused");
bad((x) => { x.sections[0].title = "  "; }, /no title/, "a section with no title is refused");
bad((x) => { x.sections[0].items[0].id = "../../etc/passwd"; }, /wasn't asked about/, "a path where an id belongs is refused");
ok(!P.readAnswer("I can't help with that.", fam).draft && !P.readAnswer('{"title": "x", "sections": [', fam).draft, "no JSON, or broken JSON: nothing is used");
const odd = JSON.parse(good); odd.sections[0].items[0].title = "Bad/../name\u0007 " + "x".repeat(200); odd.sections[1].items[0].date = "July 4th"; odd.sections[0].items[0].date = "2018-01-01"; odd.extra = 1;
a = P.readAnswer(JSON.stringify(odd), fam);
const farm = all(a.draft).find((x) => x.src === fam[0].key);
ok(farm.title.length <= 90 && !/[\\/]|\u0007|\.\./.test(farm.title), "titles are cleaned of slashes, dots and control characters and cut to length: " + farm.title.slice(0, 30));
ok(all(a.draft).find((x) => x.src === fam[2].key).date === "2021-07-04" && a.warnings.some((w) => /July 4th/.test(w)), "a date it wrote another way keeps the name's date, with a note");
ok(a.draft.flags.some((f) => f.src === fam[0].key && /2018-01-01.*name says 2019-05-02/.test(f.text)), "a date that disagrees with the name is flagged for the person, not trusted");
ok(a.warnings.some((w) => /extra/.test(w)), "unknown parts of an answer are named and ignored");
const partial = JSON.parse(good); partial.sections[1].items = []; partial.unsure = []; partial.leave_out = [];
a = P.readAnswer(JSON.stringify(partial), fam);
ok(a.draft && placedOnce(a.draft, fam) && a.draft.unsure.filter((u) => /didn't place/.test(u.why)).length === 4, "what a helper leaves unplaced waits in Not sure yet");

// ---------- the person's changes ----------
let e = P.edit.title(d, "Grandpa's stories");
e = P.edit.item(e, fam[3].key, { title: "The big snow" });
e = P.edit.move(e, fam[4].key, "d-1", 0);
const added = P.edit.addSection(e, "Holidays"); e = added.draft;
e = P.edit.move(e, fam[2].key, added.id);
ok(e.title === "Grandpa's stories" && e.pin.title && all(e).find((x) => x.src === fam[3].key).title === "The big snow", "renaming the whole and a recording");
ok(e.sections[0].items[0].src === fam[4].key && e.sections.find((s) => s.title === "Holidays").items[0].src === fam[2].key, "moving a recording into a section and to a place in it");
ok(placedOnce(e, fam), "changes never lose or double a recording");
ok(throws(() => P.edit.item(e, fam[0].key, { date: "May 2" }), /2026-12-10/), "a date written another way is refused with an example");
ok(throws(() => P.edit.removeSection(e, "d-1"), /Move its recordings first/), "a section with recordings in it isn't removed");
e = P.edit.nudge(e, fam[0].key, -1);
ok(e.sections[0].items[0].src === fam[0].key, "nudging a recording up");
const split = P.edit.splitAt(e, fam[0].key, "x"); ok(split === undefined || split.sections.length === e.sections.length, "splitting at the first recording changes nothing");
e = P.edit.splitAt(e, fam[4].key, "Childhood");
ok(e.sections[1].title === "Childhood" && e.sections[1].items[0].src === fam[4].key, "splitting a section at a recording");
e = P.edit.mergeNext(e, e.sections[0].id);
ok(e.sections[0].items.length === 2 && placedOnce(e, fam), "merging a section with the next one");
e = P.edit.move(e, fam[5].key, "out");
ok(e.out.some((x) => x.src === fam[5].key && /You chose/.test(x.why)), "leaving one out is the person's choice, said in their words");
e = P.edit.view(e, "series");
ok(e.view === "series" && e.pin.view, "switching the way through");

// ---------- asking again keeps what the person changed ----------
const fresh = P.readAnswer(good, fam, { by: "claude" }).draft;
const r2 = P.regenerate(e, fresh);
ok(r2.title === "Grandpa's stories" && r2.view === "series", "asking again keeps the name and way through the person chose");
ok(all(r2).find((x) => x.src === fam[3].key).title === "The big snow", "a title changed by hand stays");
ok(r2.sections.some((s) => s.title === "Holidays" && s.items.some((x) => x.src === fam[2].key)), "a recording placed by hand stays in its section");
ok(r2.out.some((x) => x.src === fam[5].key), "one the person left out stays out");
ok(placedOnce(r2, fam), "asking again never loses or doubles a recording");
// one section asked again: only its free recordings change
const base = P.readAnswer(good, fam).draft;
let s1 = P.edit.item(base, fam[0].key, { title: "Mine" });
const only = s1.sections[0].items.map((x) => x.src);
const ans1 = P.readAnswer(JSON.stringify({ title: "", about: "", view: "browse", browse: true, sections: [{ title: "Early days", note: "", items: [{ id: "S5", title: "The river", date: "", why: "words" }, { id: "S1", title: "Farm life", date: "", why: "" }] }], unsure: [], leave_out: [] }), fam, { only });
ok(ans1.draft && !ans1.problems.length, "an answer about one section is read: " + ans1.problems.join(" "));
const re1 = P.regenerate(s1, ans1.draft, s1.sections[0].id);
ok(re1.sections[0].title === "Early days" && re1.sections[0].items.map((x) => x.title).join(",") === "Mine,The river", "one section asked again: new title and wording, a title changed by hand kept: " + re1.sections[0].items.map((x) => x.title).join(","));
ok(JSON.stringify(re1.sections[1]) === JSON.stringify(s1.sections[1]) && re1.title === s1.title, "the rest of the draft is untouched");
const leak = P.readAnswer(JSON.stringify({ title: "", about: "", view: "browse", browse: true, sections: [{ title: "x", note: "", items: [{ id: "S3", title: "y", date: "", why: "" }] }], unsure: [], leave_out: [] }), fam, { only });
ok(!leak.draft && /wasn't part of this question/.test(leak.problems.join(" ")), "an answer about one section can't reach into another");

// ---------- the Inbox changes after the draft was made ----------
const later = fam.filter((s) => s.key !== fam[3].key).concat([{ key: "Inbox/Grandpa/2022-02-02 Ice.m4a", name: "2022-02-02 Ice.m4a", seconds: 10, size: 9 }]);
ok(P.stale(d, later), "a recording leaving or arriving makes the draft out of date");
const rf = P.refresh(d, later);
ok(rf.gone.join() === "Snow day" && rf.added.join() === "Ice" && rf.draft.unsure.some((u) => /New since/.test(u.why)) && !P.stale(rf.draft, later), "bringing it up to date: the gone one leaves, the new one waits");

// ---------- the review, in plain words ----------
const rv = P.review(e, fam, { shelf: "Family" });
ok(/new cartridge called “Grandpa's stories” on the Family shelf/.test(rv.lines[0]), "it says what it makes: " + rv.lines[0]);
ok(rv.renames.some((x) => x.from === "2020-01-12 Snow day.m4a" && x.to === "The big snow"), "every new title is shown beside the old file name");
ok(/Nothing is deleted/.test(rv.lines.join(" ")) && /Leaves out 1 recording.*untouched/.test(rv.lines.join(" ")), "it says nothing is deleted and what stays behind");

// ---------- the cartridge it becomes ----------
let c = W.blank({ title: "Grandpa's stories", shelf: "Family" }); const map = {};
for (const s of e.sections) for (const it of s.items) { const f = W.file(c, { title: it.title, date: it.date, section: s.title, ext: "m4a", from: it.src }); c = f.cart; map[it.src] = f.rec.id; }
const ids = c.collection.sections.flatMap((s) => s.items.map((i) => i.id)).sort().join();
const cc = P.toCartridge(c, e, map);
ok(cc.collection.sections.map((s) => s.title).join() === e.sections.filter((s) => s.items.length).map((s) => s.title).join(), "the shelf follows the draft's sections in its order: " + cc.collection.sections.map((s) => s.title + ":" + s.items.length).join() + " vs " + e.sections.map((s) => s.title + ":" + s.items.length).join());
ok(cc.collection.sections.flatMap((s) => s.items.map((i) => i.id)).sort().join() === ids, "items made while filing keep their ids");
ok(cc.steps.length === all(e).length && cc.steps.map((s) => s.tracks[0]).join() === all(e).map((it) => map[it.src]).join() && cc.groups.length === e.sections.filter((s) => s.items.length).length, "a guided series: one step per recording, in order, grouped by section: " + cc.steps.length + "/" + all(e).length + " groups " + cc.groups.length);
ok(cc.brief.for === "the grandkids" && /guided series/.test(cc.brief.way), "who it's for and the way through go into the brief");
ok(!W.check(cc).errors.length, "the cartridge checks clean: " + W.check(cc).errors.join(" "));
const done = Object.fromEntries(Object.values(map).map((id) => [id, { seconds: 60 }]));
const m = W.manifest(cc, done, "t").manifest;
const vc = VC.check(m, new Set(m.tracks.map((t) => t.src)));
ok(!vc.errors.length, "Verger's own check passes what it becomes: " + vc.errors.join(" "));
ok(!P.toCartridge(c, Object.assign({}, e, { view: "chapters", browse: false }), map).collection.sections.length, "a book without browsing has no shelf of its own, only the path");
// adding to a cartridge that already holds recordings: what's there stays
let old = W.file(W.blank({ title: "Home" }), { title: "Old one", date: "2010-01-01", ext: "m4a" }).cart;
const m2 = {}; for (const it of all(b)) { const f = W.file(old, { title: it.title, section: "x", ext: "mp3" }); old = f.cart; m2[it.src] = f.rec.id; }
const ob = P.toCartridge(old, b, m2);
ok(ob.title === "Home" && ob.collection.sections.some((s) => s.items.some((i) => i.title === "Old one")) && ob.steps.length === all(b).length, "adding to a cartridge keeps its name and what it already held");
ok(ob.words.step === "Chapter" && !W.check(ob).errors.length, "a book's steps are called chapters");

// ---------- the record of help: counts, never words ----------
const rec = P.helpRecord(r2, fresh, { provider: "claude", model: "claude-opus-5-5" });
ok(rec.helper === "claude" && rec.suggested === fam.length - 2 && rec.accepted + rec.edited === rec.suggested - (fam.length - 2 - all(r2).filter((x) => fresh.sections.flatMap((s) => s.items).some((y) => y.src === x.src)).length), "the record counts what was suggested, kept and changed");
ok(!JSON.stringify(rec).includes("Inbox") && !JSON.stringify(rec).includes("river"), "the record holds no file names or words");
ok(P.helpRecord(e, null).helper === "local" || P.helpRecord(e, null).helper === "hand", "arranged by hand is recorded as such");


// ---------- the helpers, with stand-ins for Claude and Chrome (nothing real is ever called in tests) ----------
global.Producer = P; const H = require("../producer-ai.js");
(async () => {
  const calls = []; let script = [];
  const fetchFn = async (url, o) => { calls.push({ url, o }); const s = script.shift(); if (s === "net") throw new Error("offline"); return { ok: s.status === 200, status: s.status, json: async () => s.body }; };
  const reply = (text, stop = "end_turn") => ({ status: 200, body: { stop_reason: stop, content: [{ type: "thinking", thinking: "" }, { type: "text", text }] } });
  script = [{ status: 429, body: {} }, "net", reply(good)];
  let r = await H.suggest("claude", fam, { for: "the grandkids" }, { key: "sk-ant-test", fetchFn });
  ok(r.draft && placedOnce(r.draft, fam) && calls.length === 3, "Claude busy, then the network drops, then it answers: tried three times and read");
  const sent = JSON.parse(calls[2].o.body);
  ok(calls[2].url === "https://api.anthropic.com/v1/messages" && sent.model === "claude-opus-5-5" && sent.output_config.format.type === "json_schema" && sent.fallbacks === "default", "it goes to Anthropic's own address, asking for the fixed answer shape");
  ok(sent.messages.length === 1 && sent.messages[0].content === r.text && !/Inbox\/|\.m4a/.test(calls[2].o.body), "what's sent is exactly the question shown to the person, no file paths");
  ok(calls[2].o.headers["x-api-key"] === "sk-ant-test" && !calls[2].o.body.includes("sk-ant-test"), "the key goes only in its header, never in the words");
  const fails = async (sc, re, m, extra = {}) => { script = sc.slice(); let msg = ""; try { await H.suggest("claude", fam, {}, Object.assign({ key: "sk-ant-x", fetchFn }, extra)); } catch (e) { msg = e.message; } ok(re.test(msg), m + ": " + msg); };
  await fails([{ status: 401, body: {} }], /didn't accept that key/, "a wrong key is said plainly");
  await fails([reply("", "refusal")], /declined/, "a refusal is said plainly and nothing changes");
  await fails([reply("{", "max_tokens")], /cut off/, "a cut-off answer is refused");
  await fails([{ status: 529, body: {} }, { status: 529, body: {} }, { status: 529, body: {} }], /busy|problem/, "busy three times: it stops and says so");
  await fails([], /starts with sk-ant-/, "no key, no request", { key: "" });
  const ac = new AbortController(); ac.abort();
  await fails([reply(good)], /Stopped\. Nothing was changed/, "stopping before it answers changes nothing", { signal: ac.signal });
  script = [reply('{"title":"x","about":"","view":"browse","browse":true,"sections":[{"title":"a","note":"","items":[{"id":"S42","title":"x","date":"","why":""}]}],"unsure":[],"leave_out":[]}')];
  r = await H.suggest("claude", fam, {}, { key: "sk-ant-x", fetchFn });
  ok(!r.draft && /wasn't asked about/.test(r.problems.join(" ")), "a helper's answer naming an unknown recording is refused whole");
  // Chrome's own model
  let made = 0, destroyed = 0, asked = "";
  global.LanguageModel = { availability: async () => "available", create: async (o) => { made++; return { prompt: async (t, opt) => { asked = t; if (!opt.responseConstraint) throw new Error("no shape"); return good; }, destroy: () => destroyed++ }; } };
  ok(await H.chromeState() === "available", "Chrome's built-in AI is found when this Chrome has it");
  r = await H.suggest("chrome", fam, {}, {});
  ok(r.draft && made === 1 && destroyed === 1 && asked.length < H.CHROME_BUDGET + 4000, "Chrome's model answers on this computer, with a shorter question, and is closed after");
  global.LanguageModel = { availability: async () => "available", create: async () => ({ prompt: async () => { throw Object.assign(new Error("input too large"), { name: "QuotaExceededError" }); }, destroy() {} }) };
  let cm = ""; try { await H.suggest("chrome", fam, {}, {}); } catch (e) { cm = e.message; } ok(/one section at a time/.test(cm), "too much for Chrome's model: it says what to do instead");
  delete global.LanguageModel; ok(await H.chromeState() === "", "no built-in AI in this Chrome: not offered");
  r = await H.suggest("local", fam, { for: "x" }, {});
  ok(r.draft && r.draft.by === "local" && placedOnce(r.draft, fam), "on this computer: no network, every recording placed");
  r = await H.suggest("local", fam, {}, { only: [fam[0].key, fam[2].key], section: "Old" });
  ok(r.draft.sections.length === 1 && r.draft.sections[0].items.length + r.draft.unsure.length === 2, "one section asked again on this computer");
  // a very long list: words shrink so the question stays a sensible size
  const many = Array.from({ length: 400 }, (_, i) => ({ key: `Inbox/m/${i}.m4a`, name: `${i} Talk.m4a`, words: "word ".repeat(400), seconds: 60 }));
  ok(P.prompt(many, {}, { budget: H.CLAUDE_BUDGET }).length < 200000 && P.prompt(many.slice(0, 3)).includes("its first words"), "with many recordings each one's words are cut so the question stays small");
  console.log(fail ? `\n${fail} FAILED` : "\nALL PASS");
  process.exit(fail ? 1 : 0);
})();
