// Pictures (pictures.js): reading the file and an LLM's answer, the licence rule, and what goes into verger.json.
const P = require("../pictures.js"), check = require(process.env.VERGER ? require("path").join(process.env.VERGER, "tools", "check.js") : "../../../verger/tools/check.js");
let fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fail++; };

// names from whatever is pasted
ok(P.commonsName("File:001.The Creation of Light.jpg") === "001.The Creation of Light.jpg", "a File: name");
ok(P.commonsName("https://commons.wikimedia.org/wiki/File:131.Daniel_in_the_Lions%27_Den.jpg") === "131.Daniel in the Lions' Den.jpg", "a link to its page");
ok(P.commonsName("https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/021.Jacob%27s_Dream.jpg/960px-021.Jacob%27s_Dream.jpg") === "021.Jacob's Dream.jpg", "a link to the picture itself");
ok(P.commonsName("https://example.com/x.jpg") === "" && P.commonsName("Genesis") === "", "anything else isn't a Commons name");
ok(P.freeLicence("Public domain") && P.freeLicence("PD-old-100") && P.freeLicence("CC0") && !P.freeLicence("CC BY-SA 4.0") && !P.freeLicence(""), "only public domain and CC0 are free to use");
ok(P.slug("1 Samuel") === "1-samuel" && P.slug("Song of Songs") === "song-of-songs" && P.idOf({ for: "Cartridge" }) === "cartridge", "ids");

// the LLM's answer, as it might come back
const names = ["Genesis", "Exodus", "Psalms", "Daniel"];
const raw = "Here you go:\n```\nfor\tpicture\tfile\twhy\tartist\tyear\n" +
  "Genesis\tThe Creation of Light\tFile:001.The Creation of Light.jpg\t“Let there be light”: the first words.\tGustave Doré\t1866\n" +
  "| Exodus | The Giving of the Law | 038.The Giving of the Law on Mount Sinai.jpg | The covenant at Sinai. | Gustave Doré | 1866 |\n" +
  "Psalms\tDavid\tnot a file\tDavid sings.\n" +
  "Hebrews\tAbraham\tFile:016.The Testing of Abraham's Faith.jpg\tFaith.\n" +
  "Cartridge\tEzra Reads the Law\tFile:109.Ezra Reads the Law to the People.jpg\tThe word read aloud to the people.\tGustave Doré\t1866\n```";
const a = P.readAnswer(raw, names);
ok(a.rows.length === 3 && a.rows.map((r) => r.for).join() === "Genesis,Exodus,Cartridge", `three rows read, tabs or pipes: ${a.rows.map((r) => r.for)}`);
ok(a.problems.some((p) => p.includes("Psalms")) && a.problems.some((p) => p.includes("Hebrews")), "a bad file and a name not asked for are named");
ok(a.missing.join() === "Psalms,Daniel", "what's still missing");
ok(P.readAnswer(raw.replace("Gustave Doré\t1866\n|", "Rembrandt\t1650\n|"), names).problems.some((p) => /artists/.test(p)), "two artists are noticed");
ok(P.readAnswer("Genesis\tA\tFile:a.jpg\tx\nExodus\tB\tFile:a.jpg\ty", names).problems.some((p) => /same picture/.test(p)), "a picture twice is noticed");

// the file, written and read back
const rows = P.order(P.merge([], a.rows), names);
ok(rows[0].for === "Cartridge", "the cartridge's own picture comes first");
const tsv = P.text(rows), back = P.parse(tsv);
ok(back.rows.length === 3 && back.rows[1].why.startsWith("“Let there be light”") && !back.problems.length, "written and read back the same");
const kept = P.merge(back.rows.map((r) => Object.assign(r, { licence: "Public domain", source: "https://commons…" })), [{ for: "Genesis", file: "File:001.The Creation of Light.jpg", why: "New why" }, { for: "Exodus", file: "File:039.Moses Comes Down from Mount Sinai.jpg", why: "Other" }]);
ok(kept.find((r) => r.for === "Genesis").licence === "Public domain" && kept.find((r) => r.for === "Genesis").why === "New why", "the same file keeps what was fetched");
ok(kept.find((r) => r.for === "Exodus").licence === undefined || kept.find((r) => r.for === "Exodus").licence === "", "a new file starts over");

// the prompt
const pr = P.prompt({ title: "The Bible", unit: "book", units: "books", names, artist: "Gustave Doré", rows });
ok(pr.includes("Gustave Doré") && pr.includes("public domain") && pr.includes("Daniel") && /Cartridge/.test(pr) && pr.includes("001.The Creation of Light.jpg"), "the prompt names the artist, the rule, the books, the cover and what's used");
const one = P.prompt({ title: "The Bible", unit: "book", units: "books", names, rows, only: ["Daniel"] });
ok(one.includes("Choose a picture for") && !one.includes("Genesis\n") && !/one more row/.test(one), "a prompt for one book");

// into verger.json
const man = { verger: 1, id: "bible", title: "The Bible", tracks: [{ id: "BIB-1", src: "audio/BIB-1.mp3", title: "Genesis 1" }, { id: "BIB-2", src: "audio/BIB-2.mp3", title: "Exodus 1" }, { id: "BIB-3", src: "audio/BIB-3.mp3", title: "Psalm 1" }],
  groups: [{ id: "p01", title: "Early World" }], steps: [{ id: "BIB-D001", label: "Day 1", title: "Genesis 1 · Psalm 1", tracks: ["BIB-1", "BIB-3"], group: "p01" }],
  collection: { word: "Books", sections: [{ title: "Selections", door: "lists", items: [{ id: "L1", title: "Psalms for a hard day", tracks: ["BIB-3"] }] },
    { title: "The Law", door: "books", items: [{ id: "BIB-B01", title: "Genesis", tracks: ["BIB-1"] }, { id: "BIB-B02", title: "Exodus", tracks: ["BIB-2"] }] }] } };
const before = JSON.stringify(man);
const none = P.attach(JSON.parse(before), [], () => true);
ok(JSON.stringify(none.manifest) === before && none.count === 0, "no pictures: verger.json exactly as before");
const r1 = P.attach(JSON.parse(before), rows.concat([{ for: "Leviticus", file: "File:x.jpg" }]), (id) => id !== "exodus");
const m = r1.manifest;
ok(m.cover === "cartridge" && m.pictures.length === 2 && m.pictures.every((p) => p.src === `pictures/${p.id}.jpg` && p.square === `pictures/${p.id}-square.jpg`), "the cover and Genesis go in; Exodus isn't fetched yet");
ok(m.collection.sections[1].items[0].picture === "genesis" && m.tracks[0].picture === "genesis" && !m.tracks[1].picture, "a book's picture goes on the book and its chapters");
ok(r1.problems.some((p) => p.includes("Leviticus")), "a picture for nothing in the cartridge is named");
// what Verger's check says of it: the files must be in the zip, with a licence and a source
const files = { "verger.json": 1, "audio/BIB-1.mp3": 1, "audio/BIB-2.mp3": 1, "audio/BIB-3.mp3": 1 };
for (const p of m.pictures) { files[p.src] = 1; files[p.square] = 1; p.licence = p.licence || "Public domain"; p.source = p.source || "https://commons.wikimedia.org/wiki/File:x.jpg"; }
if (typeof check.check === "function") {
  const res = check.check(m, new Set(Object.keys(files)));
  ok(res && !(res.errors || []).some((e) => /picture/i.test(e)), `Verger's check finds nothing wrong: ${res && (res.errors || []).filter((e) => /picture/i.test(e)).join(" | ")}`);
} else console.log("SKIP Verger's check isn't callable from here");

// every other kind of cartridge: a course's stages, a workout on every day it's done, a made cartridge's parts and shelf
const course = { verger: 1, id: "c", title: "A Course", groups: [{ id: "1", title: "Arriving" }, { id: "2", title: "Staying" }],
  steps: [{ id: "c-1", label: "Day 1", title: "Day 1", group: "1" }, { id: "c-2", label: "Day 2", title: "Day 2", group: "2" }] };
ok(P.names(course).join() === "Arriving,Staying", "a course's pictures are for its stages: " + P.names(course));
const cm = P.attach(JSON.parse(JSON.stringify(course)), [{ for: "Cartridge", file: "File:a.jpg" }, { for: "Staying", file: "File:b.jpg" }]).manifest;
ok(cm.cover === "cartridge" && cm.groups[1].picture === "staying" && !cm.groups[0].picture && !cm.steps.some((x) => x.picture), "a stage's picture goes on its stage, so every day in it shows it");
const lift = { verger: 1, id: "w", title: "Lift", groups: [{ id: "w1", title: "Week 1" }, { id: "w2", title: "Week 2" }],
  steps: [{ id: "a", label: "Day 1", title: "Push", group: "w1" }, { id: "b", label: "Day 2", title: "Pull", group: "w1" }, { id: "c", label: "Day 3", title: "Push", group: "w2" }] };
ok(P.names(lift, { steps: true }).join() === "Push,Pull", "a workout cartridge's pictures are for each workout, once: " + P.names(lift, { steps: true }));
const lm = P.attach(JSON.parse(JSON.stringify(lift)), [{ for: "Push", file: "File:p.jpg" }]).manifest;
ok(lm.steps[0].picture === "push" && lm.steps[2].picture === "push" && !lm.steps[1].picture, "a workout's picture goes on every day that does it");
const made = { verger: 1, id: "h", title: "Home", groups: [], steps: [], collection: { sections: [{ title: "2024", items: [{ id: "i1", title: "Christmas morning", tracks: ["t1"] }] }] }, tracks: [{ id: "t1", src: "audio/t1.mp3", title: "x" }] };
ok(P.names(made).join() === "Christmas morning", "a shelf's pictures are for its items");
const mm = P.attach(JSON.parse(JSON.stringify(made)), [{ for: "Christmas morning", file: "File:c.jpg" }]).manifest;
ok(mm.collection.sections[0].items[0].picture === "christmas-morning" && mm.tracks[0].picture === "christmas-morning", "an item's picture goes on it and its recording");
ok(P.names({ steps: [{ title: "One" }, { title: "Two" }] }).join() === "One,Two", "with no parts and no shelf, each step");
const gp = P.prompt({ title: "A Course", unit: "stage", units: "stages", what: "a course of recordings", page: false, names: ["Arriving", "Staying"] });
ok(/a course of recordings to listen to/.test(gp) && /one stage at a time/.test(gp) && !/top of its page/.test(gp) && /The stages, in order:\nArriving\nStaying$/.test(gp), "the prompt speaks of stages, and of no page when there is none");
ok(!/my children/.test(gp) && !/my children/.test(pr), "the prompt says nothing about who made the cartridge");

if (fail) { console.log(`${fail} failed`); process.exit(1); }
