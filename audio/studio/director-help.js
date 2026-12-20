/* ---------- Help, in the director's view: one page for how the screen works, and answers ----------
   Every director's view (a one-file cartridge's five places, a script cartridge's days, a reading cartridge's
   plan) has a Help row at the foot of its left-hand list. The places themselves say one line each; the rest lives
   here. Core parts first; shaping with an LLM and the questions are folded, marked Optional. */

// The screen, the same three zones on every kind. [label, what it holds]
const HP_SCREEN = {
  whole: [
    ["At the top", "The way here from Sacristan: press a name to go back to it. Under it, whether the phones have your latest changes, and the one button that moves the cartridge on."],
    ["On the left", "This cartridge, Name and pace and Pictures first. Then the three places on the phone, and what's filed in it. At the foot, Organize with AI and Help. A small red line under a place says what to do next."],
    ["This cartridge", "The phone as a listener will see it, drawn from what's here now, beside every piece of the cartridge. Press ▶ to hear one, press a title or a date to fix it, press ⋯ for its own page. A place with nothing in it is one quiet line with the way to start it. The next step is under them."],
    ["On the right", "The place you chose: one line on what it's for, then its parts, Core first. Edit opens a change in place, and nothing is saved until Save."],
  ],
  scripts: [
    ["At the top", "The way here from Sacristan: press a name to go back to it. Under it, where the cartridge stands, and the one button that moves it on."],
    ["On the left", "This cartridge, Name and pace and Pictures first. Then every step, by part, with + Add under each part and + New at the end, each opening a page that asks what kind. Then the library's pages, if it has any. At the foot, Write with AI or import and Help. A dot shows where each step stands; the key under the list says what each dot means."],
    ["This cartridge", "The phone as a listener will see it, beside every step by part. Press ▶ to hear a finished step, press a step's name to rename it, press ⋯ to open it. The next step is under them."],
    ["On the right", "Choose a step to record or import audio. Preview the file and select a part. Change lets you return to an earlier take. Imported audio has no signed live reading proof. Edit opens a change in place, and nothing is saved until Save."],
  ],
  readings: [
    ["At the top", "The way here from Sacristan: press a name to go back to it. Under it, where the cartridge stands, and the one button that moves it on."],
    ["On the left", "Open Every book to add a book, preview or change chapters, or restore Earlier versions. Open Reading plan for the daily schedule, or Edit lists to change a selection."],
    ["This cartridge", "Preview the listener’s screen. Use the top bar to finish recordings or update the cartridge."],
    ["On the right", "The part you chose. What you type is checked against the recordings as you type, and nothing is saved until Save."],
  ],
};

// The five places of a one-file cartridge: what each holds beyond its one line. [key, facts]
const HP_PLACES = {
  what: ["The brief is for you only, never on a phone. Sorting goes by it, so later recordings land in the right cartridge.",
    "Words it uses: what the phone calls a step, a part, the collection's tab and the library's tab. On a written cartridge they can be changed later too, under Name and pace › Words it uses: the headings follow, and nothing needs recording again.",
    "In each MP3 (Optional): who recorded it and the cartridge's short code."],
  path: ["Each step plays one or more recordings, or shows a Done button.",
    "Around a step: an aim, words to read, pages, questions afterwards and, one a day, a line to sit with.",
    "Parts (Optional) group the steps, like weeks. Without them, the path is one line."],
  shelf: ["Sections group the items under a heading, like a year or a campaign. You make them, and the phone shows their headings.",
    "Start here is the first item of the first section. Move another to the top to change it.",
    "A recording filed from the Inbox lands here, in a section for its year.",
    "Folding needs nothing set. A collection with more than 12 items in two or more sections folds on the phone: each section is one row with how many it holds, opened with a tap. A shorter collection shows every item.",
    "Ways in (Optional): a switch at the top of a big collection between two or more ways in, like Birthdays and Every year. Each section belongs to one way in, and a collection with ways in always folds. Add them only when one collection needs two ways in."],
  library: ["A page can show First letters, a switch for learning a poem or a passage by heart.",
    "A step on the path can point to a library page."],
  recordings: ["Copied in from the Inbox, and never changed or removed here.",
    "A recording on neither the path nor the collection isn't packed. Put it in the collection places it in its year."],
};

// Answers. [question, answer, kinds it applies to]
const HP_FAQ = [
  ["How do I get back?", "Press a name in the line at the very top: the cartridge's name goes back to its page, and Sacristan goes home. The browser's Back button takes the same one step. Nothing is lost: a change is saved when you press Save.", "whole scripts readings"],
  ["Will a change break what's on the phones?", "An existing ZIP stays unchanged until packing. Unchanged audio keeps its place across compatible updates. Replacing audio can reset the affected place. The phones get a change once you press Update the cartridge at the top and AirDrop the new .verger.zip.", "whole scripts readings"],
  ["Where's the version from before my change?", "For a reading plan use Earlier versions. For scripts choose Write with AI → Earlier scripts. For collections look under The collection. The files are also in Source › Older versions.", "whole scripts readings"],
  ["Do I need an LLM, or the written-down words?", "No. Every place can be filled in by hand. An LLM only saves typing, and Write down the words in the Inbox only helps an LLM read what was said.", "whole"],
  ["Does a new recording join this cartridge, or start a new one?", "Join only when it's for the same listeners and the same reason, heard the same way through, under the same title. If you're not sure, start a new cartridge.", "whole"],
  ["What's the difference between the path and the collection?", "The path is heard in order, and can open one a day. The collection plays any time, in any order, on its own tab, and is never locked. A cartridge can have either or both.", "whole"],
  ["What's the difference between a shelf and a collection?", "A shelf is where a cartridge sits in the phone's Cartridges list, like Family or Faith: it's shown at the top of the cartridge's page, with Edit beside it. A collection is inside a cartridge: what plays any time, on its own tab.", "whole scripts readings"],
  ["What's the difference between a section, a fold and a way in?", "A section is a heading you make that groups items, like 2026 or one campaign. A fold is how the phone shows a long collection: each section one row with how many it holds, opened with a tap. Verger folds by itself once a collection has more than 12 items in two or more sections. A way in is one side of a switch at the top of the collection, like Selections and Every book; you add ways in only when one collection needs two. Sections group, folds keep a long collection to about one screen, ways in choose where to start.", "whole scripts readings"],
  ["How do I make a new shelf for the phone's Cartridges list?", "Press Edit beside On the shelf, at the top of this cartridge's page, choose New shelf…, and type its name. It's offered on every other cartridge from then on, and goes away when nothing sits on it. Most cartridges fit Family, Stories, Training or Faith, and a phone reads best with a few shelves.", "whole scripts readings"],
  ["Where do odd or bonus recordings go?", "Into the Inbox, inside Studio in your Sacristy folder. From there, file each into the cartridge it belongs to, or keep it there for later.", "whole"],
  ["Can I delete a recording here?", "No. A filed recording is never changed or removed here. Remove from the collection only takes it out of the collection; it stays in Recordings.", "whole"],
  ["Why isn't a recording on the phone?", "It's on neither the path nor in the collection, so it isn't packed. Open Recordings, press Put it in the collection, then Update the cartridge.", "whole"],
  ["Where do the pictures come from?", "From Wikimedia Commons, and only pictures marked public domain (or CC0), free for anyone. Pictures, in the list on the left, gives you a prompt for an LLM: it suggests one picture for each book or part in one artist's style, with a reason for each. Paste its answer back, press Use these, keep or change each one, then press Get the pictures and pack the cartridge again. Each picture's artist, licence and page are kept with it.", "whole scripts readings"],
  ["What gets a picture?", "Each book of a recorded book, each part of a course (every day in it shows that part's picture), each part and shelf item of a cartridge you made here, each workout of a training program, and the cartridge itself. Whatever has none shows the cartridge's own picture.", "whole scripts readings"],
  ["Can I choose the pictures myself?", "Yes. On Pictures, press Change on any one and paste the address of a picture's page on Commons, or choose a picture from this Mac. By hand, at the bottom, walks through it. An LLM only saves the looking.", "whole scripts readings"],
  ["Does a cartridge need pictures?", "No. Without them the phone looks exactly as before. With them, the picture of what's playing shows in the player's circle and on the phone's lock screen, and a book's or shelf item's picture shows at the top of its page.", "whole scripts readings"],
  ["What do Core and Optional mean?", "Core parts are the ones most cartridges need. Optional ones only some do: leave them empty and nothing shows on the phone.", "whole scripts readings"],
  ["Why do some cartridges have a different list here?", "A written course, a book you've already recorded and a training program keep their own files and screens, made before the five places. They read and pack exactly as before. A new cartridge uses the five places.", "whole scripts readings"],
];

const hpKind = () => (state.whole ? "whole" : state.readings ? "readings" : "scripts");
// A folded part, marked Optional: details > summary with its name, the tag and Show/Hide.
function hpFold(sh, name, id) {
  const d = dvEl("details", "opt hp-fold"); if (id) d.id = id;
  const s = dvEl("summary"); s.append(dvEl("span", "name", name), dvEl("span", "tag", "Optional"), dvEl("span", "more"));
  d.append(s); sh.append(d); return d;
}

// The Help page, written into the sheet. anchor: an id on the page to open and scroll to ("place-shelf", "shaping").
function hpSheet(anchor, sh = $("dvSheet")) {
  const kind = hpKind(); sh.innerHTML = "";
  sh.append(dvEl("h1", "", "Help"));
  sh.append(dvEl("p", "guide", kind === "whole" ? "Follow the checklist or open a topic for help." : "How this screen works, and answers to common questions."));
  const screen = dvSection(sh, "The screen", true), sr = dvRows(screen);
  for (const [k, v] of HP_SCREEN[kind]) { const r = dvEl("div", "r"); r.append(dvEl("div", "k", k), dvEl("div", "v", v)); sr.append(r); }
  if (kind === "whole") {
    const ord = dvSection(sh, "The order to make it in", true); ord.id = "hp-order";
    hpChecklist(ord);
    const pl = dvSection(sh, "The five places", true);
    pl.append(dvEl("p", "hp-lead", "Fill in the places a cartridge needs. An empty place stays off the phone."));
    const pr = dvRows(pl);
    for (const [key, name, guide] of Whole.PLACES) {
      const r = dvEl("div", "r"); r.id = "hp-" + key;
      const v = dvEl("div", "v"); v.append(dvEl("div", "hp-guide", guide));
      const ul = dvEl("ul", "hp-facts"); for (const f of HP_PLACES[key]) ul.append(dvEl("li", "", f)); v.append(ul);
      r.append(dvEl("div", "k"), v); r.firstChild.append(whvLink(name, () => shGo(key)));
      pr.append(r);
    }
    const sp = hpFold(sh, "Shaping with an LLM", "hp-shape");
    sp.append(dvEl("p", "", "Organize with AI prepares a prompt that holds how Verger works, the cartridge as it is now and each recording's opening words. Paste it into Claude or any LLM, then paste its whole answer back. You see every change before anything is saved."),
      dvEl("p", "", "The answer sets out the whole path and the whole shelf. A step or item that plays the same recordings as before, or has the same title, keeps its place on the phones. What the answer leaves out around a step (an aim, a page, questions) stays as you wrote it, and so does a brief you've already written and any library page it doesn't name."));
  }
  // this cartridge, piece by piece: what each one is made of, and where each change is made (from its own page)
  const ref = olRef();
  if (ref) for (const [name, rows, why] of [["What each piece is made of", ref.made, "This cartridge"], ["Where each change is made", ref.change, "This cartridge"]]) {
    if (!rows || !rows.length) continue;
    const s = dvSection(sh, name, false, why), rr = dvRows(s);
    for (const [k, v] of rows) { const r = dvEl("div", "r"); r.append(dvEl("div", "k", k), dvEl("div", "v", v)); rr.append(r); }
  }
  const q = hpFold(sh, "Questions", "hp-faq");
  for (const [ask, ans, kinds] of HP_FAQ) {
    if (!kinds.split(" ").includes(kind)) continue;
    const d = dvEl("details", "hp-q"); d.append(dvEl("summary", "", ask), dvEl("p", "", ans)); q.append(d);
  }
  for (const section of sh.querySelectorAll("section.sec")) {
    const name = section.querySelector(".name").textContent;
    olTopic(section, "help-" + name, "", section.id === "hp-order");
  }
  const el = anchor && document.getElementById(anchor);
  if (el) {
    if (el.tagName === "DETAILS") el.open = true;
    const topic = el.closest("section.topic")?.querySelector(".ol-topic");
    if (topic) topic.open = true;
    el.classList.add("hp-here");
    if (el.scrollIntoView) setTimeout(() => el.scrollIntoView({ block: "start" }), 0);
  }
}

// The maker's checklist, on the Help page: six lines in order, one lit, its next step one press away (Shape.checklist).
async function hpChecklist(box) {
  const list = dvEl("div", "sh-list"); box.append(list);
  const paint = (packed) => {
    list.innerHTML = "";
    const L = Shape.checklist(WH.cart, packed), lit = L.find((x) => x.lit), rows = dvEl("div", "rows");
    L.forEach((x, k) => {
      const r = dvEl("div", "r" + (x.lit ? " hp-lit" : ""));
      r.append(dvEl("div", "k", x.done ? "✓" : String(k + 1)));
      const v = dvEl("div", "v"), a = dvEl("a", "sh-step" + (x.done ? " done" : "") + (x.lit ? " lit" : ""), x.label);
      a.onclick = () => (x.place ? shGo(x.place) : shPack());
      v.append(a, dvEl("div", "rdv-says", x.says + (x.note && !x.done ? ` Now: ${x.note}.` : "")));
      r.append(v); rows.append(r);
    });
    list.append(rows);
    if (!lit) { list.append(dvEl("p", "hp-lead", "Made and packed. Change anything, then press Update the cartridge at the top.")); return; }
    const row = dvEl("div", "edrow"), go = (t, fn, cls = "btn") => { const b = dvEl("button", cls, t); b.onclick = fn; row.append(b); };
    const fresh = !(WH.cart.steps || []).length && !L[0].done;
    if (lit.key === "pack") go("Update the cartridge", shPack, "btn primary");
    else if (lit.key === "brief" || fresh) { go("Organize with AI", shOpen, "btn primary"); go(lit.key === "brief" ? "Write the brief yourself" : `Open ${lit.label.toLowerCase()}`, () => shGo(lit.place, lit.key === "brief" ? "brief-for" : null)); }
    else go(lit.key === "check" ? "See what to fix" : lit.key === "shelf" && lit.place === "recordings" ? "Give each a place" : `Open ${lit.label.toLowerCase()}`, () => shGo(lit.place), "btn primary");
    list.append(row);
  };
  paint(false);
  try { const p = await whUpToDate(); if (p && list.isConnected) paint(true); } catch (e) {}
}

// The Help row, the same at the foot of every director's view list.
function hpRow(on, open) {
  const r = dvEl("div", "srow plain hp-row" + (on ? " on" : "")); r.append(dvEl("i"), dvEl("span", "th", "Help"));
  r.onclick = open; return r;
}
