// Shape's rules, on their own (shape.js): the prompt, how an answer becomes the cartridge's shape, that places on a
// phone are kept, that nothing hand-written is lost, and the maker's checklist.
// Usage: node shape.test.js
const Whole = require("../whole.js"); global.Whole = Whole;
const Shape = require("../shape.js");
const results = []; const ok = (c, msg) => { results.push((c ? "PASS " : "FAIL ") + msg); if (!c) process.exitCode = 1; };

// a recordings cartridge with four filed: three in 2026, one in 2025
let c = Whole.blank({ title: "Game nights", shelf: "Stories" });
for (const [t, d] of [["Bug Hunt one", "2026-11-02"], ["Bug Hunt two", "2026-11-09"], ["Bug Hunt three", "2026-11-16"], ["Christmas stories", "2025-12-24"]]) c = Whole.file(c, { title: t, date: d, ext: "m4a" }).cart;
c.brief = { for: "The kids and friends", why: "", way: "" };
c.library.push({ id: Whole.newId(c, "p"), title: "House rules", blocks: Whole.textBlocks("Be kind.\n\nRoll in the open.") });
const recs = c.recordings.map((r) => ({ id: r.id, title: r.title, date: r.date, seconds: 3600, words: r.id === "r-0001" ? "Welcome to the derelict, everyone." : "" }));
const oldItem = c.collection.sections[0].items.find((i) => i.tracks[0] === "r-0001").id;

/* the prompt */
const p = Shape.prompt(c, recs);
ok(/RECORDING r-0001 \| 2026-11-02 \| 1 h 00 min \| Bug Hunt one/.test(p), "each recording is listed by its id, date, length and title");
ok(/Welcome to the derelict/.test(p) && /No words written down/.test(p), "its opening words, or a line saying there are none");
ok(/CARTRIDGE Game nights/.test(p) && /BRIEF The kids and friends \| \? \| \?/.test(p) && /SECTION 2026/.test(p) && /ITEM Bug Hunt one \| r-0001 \| 2026-11-02/.test(p), "the cartridge now, in the same lines an answer uses");
ok(/LIBRARY House rules/.test(p) && /TEXT Be kind\./.test(p), "its library pages too");
ok(/Archive/.test(p) && /Series/.test(p) && /Daily course/.test(p), "the usual patterns");
ok(!/content/i.test(p), "the prompt never says content");

/* an answer: a series path, the shelf by campaign, a new page, a renamed recording */
const answer = `Here's a shape:

CARTRIDGE Game nights
SHELF Stories
BRIEF Someone else | To hear the campaigns again | In order, then any time
PACE free
MOVING anywhere
WORDS Session | Sessions | Campaign | Recordings | Rules
END That's the campaign. | Every session is still here.

PART Bug Hunt
STEP Arrival | r-0001
AIM Hear how the campaign began.
ASK Who would you have trusted?
PAGE Before you listen | 2 moves
TEXT The crew wakes on a ship that shouldn't be there.
MOVE Read | Once, slowly.
MOVE Rest | Let it sit.
LINK House rules
STEP The derelict | r-2 r-0003
**STEP** Done for the night | Done

SECTION Bug Hunt
ITEM Arrival | r-0001 | 2026-11-02 | The first night
ITEM The derelict | r-0002 r-0003 | none
SECTION Holidays
ITEM Christmas stories | r-0004
START HERE Christmas stories

LIBRARY How to play
TEXT - Roll two dice.
TEXT - Add your skill.
TEXT Highest wins.
NAME r-0004 | Christmas Eve stories
Hope that helps!`;
const r = Shape.check(answer, c), n = r.next;
ok(n && !r.problems.length, "a good answer can be used" + (r.problems.length ? `: ${r.problems.join(" / ")}` : ""));
ok(n.brief.for === "The kids and friends" && n.brief.why === "To hear the campaigns again", "a brief already written stays; the empty parts are filled in");
ok(n.words.step === "Session" && n.words.groups === "Campaigns" && n.collection.word === "Recordings" && n.words.library === "Rules", "the words it uses");
ok(n.steps.length === 3 && n.groups.length === 1 && n.steps.every((s) => s.group === n.groups[0].id), "the path, in its part");
ok(JSON.stringify(n.steps[1].tracks) === '["r-0002","r-0003"]' && !n.steps[2].tracks, "a step plays its recordings in order (r-2 read as r-0002); Done plays nothing");
const s0 = n.steps[0];
ok(s0.aim && Whole.questionsOf(s0)[0] === "Who would you have trusted?", "aim and questions afterwards");
const pg = s0.panels.find((x) => !x.after);
ok(pg && pg.title === "Before you listen" && pg.hint === "2 moves" && pg.guided.moves.length === 2 && pg.blocks[0].t === "p", "a page on the step with guided moves");
ok(s0.links && s0.links[0].to === "library:" + c.library[0].id, "a link to a library page");
ok(n.collection.sections[0].title === "Holidays" && n.collection.sections[0].items[0].title === "Christmas stories", "Start here moves its item to the top of the first section");
const arr = n.collection.sections[1].items[0];
ok(arr.id === oldItem && arr.note === "The first night", "an item that plays the same recording keeps its id (and a phone its place)");
ok(!n.collection.sections[1].items[1].date && n.collection.sections[1].items[1].tracks.length === 2, "none clears a date; an item can play several");
const lib = n.library.find((x) => x.title === "How to play");
ok(lib && lib.blocks[0].t === "ul" && lib.blocks[0].items.length === 2 && lib.blocks[1].t === "p", "a new library page, its list lines kept together");
ok(n.library.some((x) => x.title === "House rules"), "a library page the answer doesn't name stays");
ok(n.recordings.find((x) => x.id === "r-0004").title === "Christmas Eve stories" && r.changes.some((x) => /finished again/.test(x)), "a recording's own title can be corrected, and it says it's finished again");
ok(n.id === c.id && n.code === c.code, "the cartridge's id and code are kept");
ok(r.warnings.some((w) => /2 lines that aren't part/.test(w)), "lines that aren't the shape are skipped, and counted");
ok(!Whole.check(n).errors.length, "the result checks clean");
ok(r.changes.some((x) => /^The path: 3 sessions in 1 campaign/.test(x)) && r.changes.some((x) => /Start here: Christmas stories/.test(x)), "the changes, in words");

/* the same again keeps every id; a hand-written aim that isn't mentioned stays */
const n2 = JSON.parse(JSON.stringify(n)); n2.steps[1].aim = "My own aim.";
const again = Shape.check(Shape.asLines(n2).join("\n"), n2);
ok(again.next && JSON.stringify(again.next.steps.map((s) => s.id)) === JSON.stringify(n2.steps.map((s) => s.id)), "the cartridge's own lines read back with the same ids");
ok(again.next.steps[1].aim === "My own aim." && JSON.stringify(again.next.collection) === JSON.stringify(n2.collection), "and change nothing");
const noAim = Shape.check(Shape.asLines(n2).filter((l) => l !== "AIM My own aim.").join("\n"), n2);
ok(noAim.next.steps[1].aim === "My own aim.", "an aim the answer leaves out is kept");

const partial = Shape.check("BRIEF ? | Listen together | ?\nSECTION Walks\nITEM Why now? | r-0001",c);
ok(partial.next && partial.next.brief.for === c.brief.for && partial.next.brief.why === "Listen together" && !partial.next.brief.way, "optional brief fields preserve existing text and leave gaps empty");
ok(!partial.changes.join(" ").includes(" | ?") && !Shape.asLines(partial.next,true).some(x => x.includes("| ?") || x.endsWith("· ?")), "review hides empty optional brief fields");
ok(!Shape.check("SECTION Walks\nITEM ? | r-0001",c).next, "a placeholder item cannot be saved");
ok(!Shape.check("SECTION <heading>\nITEM Why now? | r-0001",c).next, "a template section cannot be saved");

/* what can't be used */
const bad = Shape.check("STEP One | r-0099\nPACE weekly\nSECTION 2026\nITEM Empty | none", c);
ok(!bad.next && bad.problems.some((x) => /r-0099/.test(x)) && bad.problems.some((x) => /weekly/.test(x)) && bad.problems.some((x) => /Empty plays nothing/.test(x)), "unknown recordings, a wrong pace and an item with nothing are refused, in words");
ok(!Shape.check("Sounds great, here you go!", c).next, "an answer with none of the lines is refused");
const gone = Shape.check("SECTION 2026\nITEM Bug Hunt one | r-0001", c);
ok(gone.next && gone.warnings.some((w) => /3 collection items aren't in the answer/.test(w)) && gone.warnings.some((w) => /aren't on the path or in the collection/.test(w)), "taking items off says so, and that recordings are left without a place");
const shelfOnly = Shape.check("STEP A | r-0001", n);
ok(shelfOnly.next && !shelfOnly.next.collection.sections.length && shelfOnly.warnings.some((w) => /collection's 3 items come off/.test(w)), "leaving the shelf out makes a path alone, and says what comes off");

/* the checklist */
let L = Shape.checklist(Whole.blank({ title: "New one" }), false);
ok(L.map((x) => x.label).join(" › ") === "Brief › Path › Around each step › Collection › Check › Finish and pack" && L[0].lit && L.filter((x) => x.lit).length === 1, "six lines, one lit: the brief first");
L = Shape.checklist(n, false);
ok(L.find((x) => x.lit).key === "around" && /without an aim/.test(L[2].note), "with the brief written and a path, the next lit line is the steps without an aim");
const n3 = JSON.parse(JSON.stringify(n)); for (const s of n3.steps) s.aim = s.aim || "An aim.";
L = Shape.checklist(n3, false);
ok(L.find((x) => x.lit).key === "pack", "everything set out: Finish and pack is lit");
ok(Shape.checklist(n3, true).every((x) => x.done && !x.lit), "packed: every line done");
const shelf = Whole.file(Object.assign(Whole.blank({ title: "Home" }), { brief: { for: "a", why: "b", way: "c" } }), { title: "Snow", date: "2026-12-10" }).cart;
L = Shape.checklist(shelf, false);
ok(L[1].done && /collection alone/.test(L[1].note) && L[2].done, "a shelf alone needs no path and nothing around steps");

for (const [text,reason] of [["START HERE One\nSTART HERE Two",/appears twice/],["NAME r-1 | A\nNAME r-0001 | B",/appears twice/],["NAME r-0001 | ",/needs a recording/]]) {
  const r=Shape.check(text,c);
  ok(!r.next && r.problems.some(p=>reason.test(p)),"reject conflicting or empty instruction "+text);
}
console.log(results.join("\n"));
console.log(`\n${results.filter((x) => x.startsWith("PASS")).length}/${results.length} passed`);
