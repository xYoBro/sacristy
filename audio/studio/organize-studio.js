/* ---------- Organize my recordings (organize-studio.js) ----------
   The way in for someone with a pile of recordings and no idea how to begin. One screen, five steps, one main button
   each: bring them in → who it's for → a suggested arrangement to change freely → what will happen → it's done, and
   what comes next. The draft (producer.js) is kept in this browser, so leaving and coming back carries on where it was.
   A helper (producer-ai.js) only suggests: Sacristan alone files anything, and only after the review. Filing is the
   Inbox's own (whFile: copied, read back, then the original moved to Inbox › Filed), so nothing is deleted.
   By hand stays beside it all: "I'll arrange them myself" opens the same editor with nothing suggested, and the
   Inbox still files one recording at a time. */
const OR = { stage: "add", L: null, src: [], intent: { for: "", why: "" }, helper: "local", draft: null, first: null, target: "__new", shelf: "Family",
  busy: false, ctl: null, carts: [], key: "", chrome: "", playing: null, note: null, applied: null };
const OR_STAGES = ["add", "ask", "draft", "review", "done"];
const OR_STAGE_NAMES = { add: "Bring them in", ask: "Who it's for", draft: "Arrange", review: "Check", done: "Done" };

const orEl = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const orBtn = (text, cls, on) => { const b = orEl("button", "btn " + (cls || ""), text); b.type = "button"; b.onclick = on; return b; };
const orSave = () => kv.set("organize", { stage: OR.stage === "done" ? "add" : OR.stage, intent: OR.intent, helper: OR.helper, draft: OR.draft, first: OR.first, target: OR.target, shelf: OR.shelf, applied: OR.applied }).catch(() => {});
const orN = (n, one, many) => `${fmtN(n)} ${n === 1 ? one : many}`;

async function openOrganize() {
  if (OR.busy) { show("organize"); return; }
  const lib = await fdLib(); if (!lib) return;
  OR.lib = lib;
  const kept = await kv.get("organize").catch(() => null);
  if (kept && !OR.draft) Object.assign(OR, { stage: kept.stage || "add", intent: kept.intent || OR.intent, helper: kept.helper || "local", draft: kept.draft || null, first: kept.first || null, target: kept.target || "__new", shelf: kept.shelf || "Family", applied: kept.applied || null });
  OR.key = (await kv.get("helperKey").catch(() => null)) || "";
  OR.chrome = await Helpers.chromeState();
  show("organize");
  await orLoad();
  if (OR.applied) OR.stage = "review";   // stopped while filing: the review offers to carry on
  else if (OR.stage !== "add" && !OR.src.length && !OR.draft) OR.stage = "add";
  orPaint();
}
// What's waiting in the Inbox, as sources (producer.js): its key is its place in the Inbox.
async function orLoad() {
  OR.L = await whInboxList(OR.lib); WH.inbox = OR.L;
  try { OR.carts = await whCartridges(OR.lib); } catch (e) { OR.carts = []; }
  const out = [];
  for (const x of OR.L.recs) {
    const n = Whole.fromName(x.name), s = { key: `Inbox/${x.path}`, name: x.name, batch: x.batch, size: x.size, seconds: OR.secs && OR.secs[x.path] || 0 };
    if (!n.date) { s.date = Whole.isoDay(x.mtime); s.dateFrom = "file"; }
    if (x.words) { try { s.words = Listen.read(new TextDecoder().decode(new Uint8Array(await (await x.words.getFile()).arrayBuffer()))).map((l) => l.text).join(" "); } catch (e) {} }
    out.push(s);
  }
  OR.src = out;
  if (OR.draft && !OR.applied && Producer.stale(OR.draft, OR.src)) {
    const r = Producer.refresh(OR.draft, OR.src); OR.draft = r.draft;
    if (r.gone.length || r.added.length) OR.note = { text: [r.gone.length ? `${orN(r.gone.length, "recording has", "recordings have")} left the Inbox since, so ${r.gone.length === 1 ? "it's" : "they're"} out of the draft: ${r.gone.join(", ")}.` : "",
      r.added.length ? `${orN(r.added.length, "new recording is", "new recordings are")} waiting in Not sure yet: ${r.added.join(", ")}.` : ""].filter(Boolean).join(" "), cls: "warn" };
    orSave();
  }
}
const orRec = (key) => OR.L && OR.L.recs.find((x) => `Inbox/${x.path}` === key);
// Its length, read from the file's header only, for the draft and the listener's preview.
function orLength(x) {
  return new Promise((ok) => { x.handle.getFile().then((f) => {
    if (typeof Audio === "undefined" || !(f instanceof Blob)) return ok(0);
    const a = document.createElement("audio"), url = URL.createObjectURL(f); let done = false;
    const end = (s) => { if (done) return; done = true; a.removeAttribute("src"); URL.revokeObjectURL(url); ok(s); };
    a.preload = "metadata"; a.onloadedmetadata = () => end(isFinite(a.duration) ? a.duration : 0); a.onerror = () => end(0); setTimeout(() => end(0), 6000); a.src = url;
  }).catch(() => ok(0)); });
}
async function orLengths(say) {
  OR.secs = OR.secs || {};
  let i = 0;
  for (const x of OR.L.recs) { if (OR.ctl && OR.ctl.signal.aborted) return; if (!(x.path in OR.secs)) OR.secs[x.path] = await orLength(x); const s = OR.src.find((y) => y.key === `Inbox/${x.path}`); if (s) s.seconds = OR.secs[x.path]; if (say && ++i % 10 === 0) say(`Listening to how long each one is: ${i} of ${OR.L.recs.length}`); }
}
// ▶ on any recording still in the Inbox.
function orPlay(key) {
  const b = orBtn("▶", "small or-play", async () => {
    if (OR.playing && OR.playing.b === b) { OR.playing.a.pause(); OR.playing = null; b.textContent = "▶"; return; }
    if (OR.playing) { OR.playing.a.pause(); OR.playing.b.textContent = "▶"; OR.playing = null; }
    const x = orRec(key); if (!x) return toast("That one isn't in the Inbox any more.");
    const a = new Audio(URL.createObjectURL(await x.handle.getFile())); OR.playing = { a, b }; b.textContent = "■";
    a.onended = () => { OR.playing = null; b.textContent = "▶"; };
    a.play().catch(() => { OR.playing = null; b.textContent = "▶"; toast("Chrome can't play this one here (often Apple Lossless). It's still kept exactly as it is."); });
  });
  b.title = "Hear it"; b.setAttribute("aria-label", "Hear it");
  return b;
}

/* ---------- painting ---------- */
function orPaint() {
  const box = $("orBody"); box.innerHTML = "";
  const steps = $("orSteps"); steps.innerHTML = "";
  OR_STAGES.forEach((s, i) => { const sp = orEl("span", OR_STAGES.indexOf(OR.stage) >= i ? "on" : ""); sp.title = OR_STAGE_NAMES[s]; steps.append(sp); });
  $("orStepName").textContent = `Step ${OR_STAGES.indexOf(OR.stage) + 1} of 5 · ${OR_STAGE_NAMES[OR.stage]}`;
  const res = $("orRes"); res.classList.toggle("hidden", !OR.note); if (OR.note) { res.textContent = OR.note.text; res.className = "result " + (OR.note.cls || ""); }
  ({ add: orAdd, ask: orAsk, draft: orDraft, review: orReview, done: orDone })[OR.stage](box);
}
function orGo(stage) { OR.stage = stage; OR.note = null; orSave(); orPaint(); window.scrollTo(0, 0); }

// 1. Bring them in
function orAdd(box) {
  $("orTitle").textContent = "Organize my recordings";
  $("orSub").textContent = "Bring in your recordings and Sacristan helps you arrange them into something to listen to: a name, sections, an order. You change anything you like. Nothing is deleted, and nothing is filed until you say so.";
  const card = orEl("div", "card or-card");
  const n = OR.src.length;
  card.append(orEl("div", "label", n ? `${orN(n, "recording", "recordings")} waiting` : "Nothing waiting yet"));
  if (n) {
    const list = orEl("div", "or-list");
    for (const s of OR.src.slice(0, 200)) {
      const r = orEl("div", "or-src"); r.append(orPlay(s.key));
      const t = orEl("div", "or-t"); t.append(orEl("b", "", s.name.replace(/\.[^.]+$/, "")), orEl("span", "", [s.batch ? `in ${s.batch}` : "", s.date ? whWhen(s.date) + (s.dateFrom === "file" ? " (the file's date)" : "") : whWhen(Whole.fromName(s.name).date), s.words ? "words written down" : ""].filter(Boolean).join(" · ")));
      r.append(t); list.append(r);
    }
    if (n > 200) list.append(orEl("p", "small faint", `And ${fmtN(n - 200)} more.`));
    card.append(list);
  } else card.append(orEl("p", "muted", "Add the recordings you want to work with: voice memos, family stories, a book you read aloud, talks, anything. Any common audio file works."));
  if (OR.L && OR.L.away.length) card.append(orEl("p", "small warn", `${orN(OR.L.away.length, "recording is", "recordings are")} still only in iCloud. In Finder, right-click ${libName()} › Inbox and choose Download Now.`));
  const acts = orEl("div", "row or-acts");
  const add = orBtn(n ? "Add more recordings…" : "Add recordings…", n ? "" : "primary", orPick);
  acts.append(...(n ? [orBtn("Next", "primary", () => orGo("ask")), add] : [add]));
  card.append(acts);
  card.append(orEl("p", "small faint", `Adding copies them into ${libName()} › Inbox; your originals stay where they are. You can also drag files into that folder yourself, or on an iPhone use Share › Save to Files.`));
  card.append(orTips());
  box.append(card);
  if (OR.draft && n) acts.append(orBtn("Carry on with the arrangement you started", "", () => orGo("draft")));
  const by = orEl("p", "small faint or-byhand"); by.append("Rather file each recording yourself? ", Object.assign(orEl("a", "", "Open the Inbox"), { onclick: () => { WH.back = null; openInbox(); } }), ".");
  box.append(by);
}
// For a first-timer recording on a phone or a laptop before bringing the files in. Folded: nobody has to read it.
function orTips() {
  const d = orEl("details", "or-tips"), sm = orEl("summary", "", "Still to record? Tips for a good recording ");
  sm.append(orEl("span", "tag", "Optional")); d.append(sm);
  const ol = orEl("ol", "rubrics");
  for (const [b, t] of [
    ["A soft, quiet room.", "Curtains, a sofa or a rug sound better than a kitchen or a bare hall. Fans, the TV and the washing machine off."],
    ["The phone close.", "About a hand's width from your mouth, a little to one side. Rest it on a folded towel, not straight on a table."],
    ["No interruptions.", "Do Not Disturb on, so no call or alert cuts in."],
    ["The best quality.", "On an iPhone: Settings › Apps › Voice Memos › Audio Quality › Lossless. Other apps have a similar setting."],
    ["One story or chapter to a recording.", "Name each one for what's in it, if you can. A date in the name, like 2026-12-10, is used."],
    ["Stumbled?", "Pause, then say the sentence again, or record it again. Nothing is lost, and you choose what goes in."]]) {
    const li = orEl("li"); li.append(orEl("b", "", b), " " + t); ol.append(li);
  }
  d.append(ol, orEl("p", "small faint", "Reading from a script at this computer? Sacristan can record you itself, part by part: make a new cartridge from Home."));
  return d;
}
// Copies picked files into the Inbox (loose), each read back. Their own names are kept.
async function orPick() {
  let hs; try { hs = await window.showOpenFilePicker({ id: "sacristan-organize", multiple: true, types: [{ description: "Recordings", accept: { "audio/*": [".m4a", ".mp3", ".wav", ".aif", ".aiff", ".flac", ".ogg", ".opus", ".aac", ".caf", ".webm"] } }] }); } catch (e) { return; }
  if (OR.busy) return; OR.busy = true;
  const ib = OR.L.ib, done = [], bad = [];
  try {
    for (const [i, h] of hs.entries()) {
      $("orSub").textContent = `Copying ${i + 1} of ${hs.length}…`;
      try { const f = await h.getFile(); if (!RD_AUDIO.test(f.name)) { bad.push(`${f.name} (not a recording)`); continue; } await whCopy(f, ib, await whFreeName(ib, f.name)); done.push(f.name); }
      catch (e) { bad.push(`${h.name} (${e.message || e})`); }
    }
  } finally { OR.busy = false; }
  await orLoad();
  OR.note = { text: [done.length ? `Copied ${orN(done.length, "recording", "recordings")} into the Inbox.` : "", bad.length ? `Not copied: ${bad.join(", ")}.` : ""].filter(Boolean).join(" "), cls: bad.length ? "warn" : "good" };
  orPaint();
}

// 2. Who it's for, where it goes, and who helps
function orAsk(box) {
  $("orTitle").textContent = "Who is this for?";
  $("orSub").textContent = "A few words help the suggestion fit. Skip anything you like.";
  const card = orEl("div", "card or-card");
  const f1 = orField("Who will listen", OR.intent.for, "My grandchildren", (v) => { OR.intent.for = v; orSave(); });
  const f2 = orField("What it's for (optional)", OR.intent.why, "So they can hear the family stories", (v) => { OR.intent.why = v; orSave(); });
  card.append(f1, f2);
  const where = orEl("label", "or-f"); where.append(orEl("span", "", "Where it goes"));
  const sel = document.createElement("select"); sel.append(new Option("A new cartridge", "__new"));
  for (const { h, c } of OR.carts) sel.append(new Option(`Add to “${c.title}”`, h.name));
  sel.value = OR.carts.some(({ h }) => h.name === OR.target) ? OR.target : "__new"; OR.target = sel.value;
  sel.onchange = () => { OR.target = sel.value; shelfRow.classList.toggle("hidden", OR.target !== "__new"); orSave(); };
  where.append(sel); card.append(where);
  const shelfRow = orEl("label", "or-f"); shelfRow.append(orEl("span", "", "Shelf on the phone"));
  const sh = document.createElement("select"); for (const s of Whole.SHELVES) sh.append(new Option(s, s)); sh.value = OR.shelf; sh.onchange = () => { OR.shelf = sh.value; orSave(); };
  shelfRow.append(sh); shelfRow.classList.toggle("hidden", OR.target !== "__new"); card.append(shelfRow);
  box.append(card);

  const help = orEl("div", "card or-card");
  help.append(orEl("div", "label", "Who suggests the arrangement"));
  const opts = Helpers.LIST.filter((h) => h.id !== "chrome" || OR.chrome);
  if (!opts.some((h) => h.id === OR.helper)) OR.helper = "local";
  const radios = orEl("div", "or-helpers");
  for (const h of opts) {
    const l = orEl("label", "or-helper" + (h.id === OR.helper ? " on" : "")), r = document.createElement("input");
    r.type = "radio"; r.name = "orHelper"; r.value = h.id; r.checked = h.id === OR.helper;
    r.onchange = () => { OR.helper = h.id; orSave(); orPaint(); };
    const t = orEl("span"); t.append(orEl("b", "", h.name + (h.id === "local" ? " (no AI)" : "")), orEl("span", "", h.line));
    l.append(r, t); radios.append(l);
  }
  help.append(radios);
  help.append(orLeaves(OR.helper));
  if (OR.helper === "claude") help.append(orKeyRow());
  if (OR.helper === "paste") help.append(orPaste());
  box.append(help);

  const acts = orEl("div", "row or-acts");
  const go = orBtn(OR.helper === "claude" ? "Send to Claude and suggest" : "Help me organize this", "primary", () => orSuggest());
  if (OR.helper === "paste") go.classList.add("hidden");
  acts.append(go, orBtn("I'll arrange them myself", "", () => orByHand()), orBtn("Back", "", () => orGo("add")));
  box.append(acts, orEl("div", "small muted or-prog", ""));
}
function orField(label, value, ph, set) {
  const l = orEl("label", "or-f"); l.append(orEl("span", "", label));
  const i = document.createElement("input"); i.className = "nc-in"; i.value = value || ""; i.placeholder = ph; i.oninput = () => set(i.value.trim());
  l.append(i); return l;
}
// Says plainly what stays and what goes, with the exact words for any helper that sends them.
function orLeaves(id, only) {
  const box = orEl("div", "or-leaves");
  if (id === "local" || id === "chrome") { box.append(orEl("p", "small good", "Nothing leaves this computer.")); return box; }
  const text = Producer.prompt(OR.src, OR.intent, { only, budget: Helpers.CLAUDE_BUDGET });
  box.append(orEl("p", "small warn", id === "claude"
    ? "This sends text to Anthropic (api.anthropic.com), using your own key: the titles and dates in your file names, each recording's length, the folder it came in, the first words written down for it, and who it's for. Never the recordings themselves, and never where they're kept. Anthropic's own terms for your key apply."
    : "You copy this text into the AI you choose. It holds the titles and dates in your file names, each recording's length, the folder it came in, the first words written down for it, and who it's for. Never the recordings themselves."));
  const d = orEl("details", "small muted"); d.append(orEl("summary", "", "See exactly what would be sent"));
  const ta = document.createElement("textarea"); ta.className = "or-ta"; ta.rows = 8; ta.readOnly = true; ta.value = text; d.append(ta);
  box.append(d); return box;
}
function orKeyRow() {
  const w = orEl("div", "or-key");
  if (OR.key) {
    w.append(orEl("span", "small muted", `Your key is kept in this browser only (ending …${OR.key.slice(-4)}). `), Object.assign(orEl("a", "small", "Forget it"), { onclick: async () => { OR.key = ""; await kv.set("helperKey", null).catch(() => {}); orPaint(); } }));
    return w;
  }
  const l = orEl("label", "or-f"); l.append(orEl("span", "", "Your Anthropic key"));
  const i = document.createElement("input"); i.className = "nc-in"; i.type = "password"; i.autocomplete = "off"; i.placeholder = "sk-ant-…";
  const keep = orBtn("Keep it here", "small", async () => { const v = i.value.trim(); if (!/^sk-ant-/.test(v)) return toast("A key starts with sk-ant-."); OR.key = v; await kv.set("helperKey", v).catch(() => {}); orPaint(); });
  l.append(i); w.append(l, keep, orEl("p", "small faint", "Make one at console.anthropic.com under API keys. It stays in this browser on this computer and is never put in your folders or cartridges. Using it may cost a little on your Anthropic account."));
  return w;
}
// Copy and paste: the question to copy, a box for the whole answer.
function orPaste(only, section) {
  const w = orEl("div", "or-paste");
  const text = Producer.prompt(OR.src, OR.intent, { only, section });
  const copy = orBtn("Copy the question", "small", async () => { try { await navigator.clipboard.writeText(text); toast("Copied. Paste it into your AI, then paste its whole answer below."); } catch (e) { toast("Couldn't copy. Select the text under “See exactly what would be sent” instead."); } });
  const ta = document.createElement("textarea"); ta.className = "or-ta"; ta.rows = 6; ta.placeholder = "Paste the AI's whole answer here. Sacristan checks every line before using any of it.";
  const use = orBtn("Use this answer", "primary small", () => {
    const r = Producer.readAnswer(ta.value, OR.src, { only, by: "pasted", intent: OR.intent });
    if (!r.draft) { OR.note = { text: "That answer wasn't used:\n" + r.problems.join("\n"), cls: "bad" }; return orPaint(); }
    orTake(r, only);
  });
  w.append(orEl("div", "row", null)); w.firstChild.append(copy, use); w.append(ta);
  return w;
}
// A helper's answer, read: the first draft, or one section asked again (keeping what was changed by hand).
// Adding to a cartridge already made keeps its name unless the maker changes it in the draft.
function orKeepTitle(d) {
  const into = OR.target !== "__new" && (OR.carts.find(({ h }) => h.name === OR.target) || {}).c;
  if (into && d && !(d.pin && d.pin.title)) { d.title = into.title; d.pin = Object.assign({}, d.pin, { title: true }); }
  return d;
}
// Undo: the drafts before each change, kept while this tab is open (the newest last, 40 at most).
function orRemember() { if (!OR.draft) return; (OR.undo = OR.undo || []).push(OR.draft); if (OR.undo.length > 40) OR.undo.shift(); }
function orTake(r, only, sectionId) {
  const clone = (x) => JSON.parse(JSON.stringify(x));
  orRemember();
  if (sectionId) OR.draft = Producer.regenerate(OR.draft, r.draft, sectionId);
  else if (OR.draft) { OR.draft = Producer.regenerate(OR.draft, r.draft); OR.first = clone(r.draft); }
  else { OR.draft = r.draft; OR.first = clone(r.draft); }
  orKeepTitle(OR.draft);
  OR.note = r.warnings && r.warnings.length ? { text: r.warnings.join(" "), cls: "warn" } : null;
  OR.stage = "draft"; orSave(); orPaint(); window.scrollTo(0, 0);
}
async function orSuggest(sectionId) {
  if (OR.busy) return;
  const sec = sectionId && OR.draft.sections.find((s) => s.id === sectionId), only = sec ? sec.items.filter((x) => !(x.pin && x.pin.place)).map((x) => x.src).filter((k) => OR.src.some((s) => s.key === k)) : undefined;
  if (sec && !only.length) return toast("Every recording here was placed by you, so there's nothing to suggest again.");
  if (OR.helper === "claude" && !OR.key) { OR.stage = "ask"; orPaint(); return toast("Enter your Anthropic key first."); }
  const prog = document.querySelector(".or-prog") || $("orRes"), say = (t) => { prog.textContent = t; prog.classList && prog.classList.remove("hidden"); };
  OR.busy = true; OR.ctl = new AbortController();
  const stop = orBtn("Stop", "small", () => OR.ctl.abort()); stop.id = "orStop"; prog.after && prog.after(stop);
  try {
    say("Getting ready…");
    await orLengths(say);
    const r = await Helpers.suggest(OR.helper, OR.src, OR.intent, { key: OR.key, signal: OR.ctl.signal, progress: say, only, section: sec && sec.title });
    if (!r.draft) { OR.note = { text: "The suggestion wasn't used, so nothing changed:\n" + r.problems.join("\n"), cls: "bad" }; orPaint(); return; }
    orTake(r, only, sectionId);
  } catch (e) {
    OR.note = { text: e.stopped ? "Stopped. Nothing changed." : `${e.message || e} Nothing changed. You can try again, choose another helper, or arrange them yourself.`, cls: e.stopped ? "" : "bad" };
    orPaint();
  } finally { OR.busy = false; OR.ctl = null; const s = $("orStop"); if (s) s.remove(); }
}
// By hand: every recording in one section, in the order of their names, nothing suggested.
async function orByHand() {
  const d = { v: 1, by: "hand", made: new Date().toISOString(), title: OR.intent.for ? `For ${OR.intent.for}` : "My recordings", for: OR.intent.for, about: "", view: "browse", browse: true,
    basis: Producer.basisOf(Producer.sources(OR.src)), sections: [{ id: "d-1", title: "Recordings", note: "", pin: {}, items: Producer.sources(OR.src).map((s) => ({ src: s.key, title: s.title, date: s.dateFrom === "name" ? s.date : "", note: "", why: [], pin: {} })) }],
    unsure: [], out: [], flags: [], pin: {} };
  OR.draft = orKeepTitle(d); OR.first = null; orGo("draft");
}

// 3. The draft: change anything, hear anything, see it as a listener will
function orDraft(box) {
  const d = OR.draft; if (!d) return orGo("ask");
  $("orTitle").textContent = d.by === "hand" ? "Arrange your recordings" : "Here's a suggested arrangement";
  $("orSub").textContent = d.by === "hand" ? "Name it, make sections, and put the recordings in the order they should be heard." : "Change anything: names, sections, order, dates. Asking again keeps what you changed.";
  const grid = orEl("div", "or-grid"), main = orEl("div", "or-main"), side = orEl("aside", "or-side");
  const set = (next) => { if (next !== OR.draft) orRemember(); OR.draft = next; orSave(); orPaint(); };
  // typing in a field saves without redrawing the page, so the button pressed next still gets its press
  const keep = (next) => { if (next !== OR.draft) { orRemember(); const u = document.querySelector(".or-undo"); if (u) u.disabled = false; } OR.draft = next; orSave(); const ph = document.querySelector(".or-phone"); if (ph) orPhone(ph, next); };
  const tryset = (f, quiet) => { try { (quiet ? keep : set)(f()); } catch (e) { toast(e.message || String(e)); } };

  // the whole
  const top = orEl("div", "card or-card");
  const tl = orEl("label", "or-f"); tl.append(orEl("span", "", "Its name"));
  const ti = document.createElement("input"); ti.className = "nc-in or-name"; ti.value = d.title; ti.onchange = () => tryset(() => Producer.edit.title(OR.draft, ti.value), true);
  tl.append(ti);
  const al = orEl("label", "or-f"); al.append(orEl("span", "", "What listeners read first"));
  const ai = document.createElement("textarea"); ai.className = "nc-in"; ai.rows = 2; ai.value = d.about; ai.onchange = () => tryset(() => Producer.edit.about(OR.draft, ai.value), true);
  al.append(ai);
  top.append(tl, al, orEl("div", "label", "How it's heard"));
  const views = orEl("div", "or-views");
  for (const v of Producer.VIEWS) {
    const b = orEl("button", "or-view", null); b.type = "button"; b.setAttribute("aria-pressed", String(v === d.view));
    b.append(orEl("b", "", { timeline: "By date", chapters: "Like a book", series: "A guided series", browse: "Browse freely" }[v]), orEl("span", "", Producer.VIEW_WORDS[v].replace(/^[^:]+:\s*/, "").replace(/^./, (x) => x.toUpperCase())));
    b.onclick = () => tryset(() => Producer.edit.view(OR.draft, v)); views.append(b);
  }
  top.append(views);
  if (d.view === "chapters" || d.view === "series") {
    const c = orEl("label", "or-check"), i = document.createElement("input"); i.type = "checkbox"; i.checked = d.browse;
    i.onchange = () => tryset(() => Producer.edit.view(OR.draft, d.view, i.checked));
    c.append(i, " Also let listeners browse every recording freely (the same recordings, not copies)"); top.append(c);
  }
  main.append(top);

  if (d.flags.length) {
    const fl = orEl("div", "card or-card or-flags"); fl.append(orEl("div", "label", "Worth a look"));
    for (const f of d.flags.slice(0, 30)) { const t = f.src ? orTitleOf(f.src) : ""; fl.append(orEl("p", "small", (t ? `${t}: ` : "") + f.text)); }
    main.append(fl);
  }

  // the sections
  const moveSel = (src, cur) => {
    const s = document.createElement("select"); s.className = "or-move"; s.setAttribute("aria-label", "Move to");
    s.append(new Option("Move to…", ""));
    for (const x of OR.draft.sections) if (x.id !== cur) s.append(new Option(x.title || "(untitled section)", x.id));
    if (cur !== "unsure") s.append(new Option("Not sure yet", "unsure"));
    if (cur !== "out") s.append(new Option("Leave out", "out"));
    s.onchange = () => { if (s.value) tryset(() => Producer.edit.move(OR.draft, src, s.value)); };
    return s;
  };
  d.sections.forEach((s, si) => {
    const card = orEl("div", "card or-sec");
    const head = orEl("div", "or-sh");
    const st = document.createElement("input"); st.className = "or-stitle"; st.value = s.title; st.placeholder = "Section name"; st.setAttribute("aria-label", "Section name");
    st.onchange = () => tryset(() => Producer.edit.section(OR.draft, s.id, { title: st.value }), true);
    const tools = orEl("div", "or-tools");
    const up = orBtn("↑", "small", () => tryset(() => Producer.edit.nudgeSection(OR.draft, s.id, -1))); up.disabled = !si; up.title = "Move this section up";
    const dn = orBtn("↓", "small", () => tryset(() => Producer.edit.nudgeSection(OR.draft, s.id, 1))); dn.disabled = si === d.sections.length - 1; dn.title = "Move this section down";
    tools.append(up, dn);
    if (si < d.sections.length - 1) tools.append(orBtn("Join with the next", "small", () => tryset(() => Producer.edit.mergeNext(OR.draft, s.id))));
    if (OR.helper !== "paste" && s.items.length) tools.append(orBtn("Suggest again", "small", () => orAgain(s.id)));
    if (!s.items.length) tools.append(orBtn("Remove", "small", () => tryset(() => Producer.edit.removeSection(OR.draft, s.id))));
    head.append(st, tools); card.append(head);
    const note = document.createElement("input"); note.className = "or-snote"; note.value = s.note; note.placeholder = "A line about this section, for listeners (optional)";
    note.onchange = () => tryset(() => Producer.edit.section(OR.draft, s.id, { note: note.value }), true); card.append(note);
    if (!s.items.length) card.append(orEl("p", "small faint", "Empty. Move recordings here, or remove it."));
    s.items.forEach((it, ii) => card.append(orItem(it, ii, s, moveSel, tryset)));
    main.append(card);
  });
  const addRow = orEl("div", "row or-acts");
  addRow.append(orBtn("+ Add a section", "small", () => { const r = Producer.edit.addSection(OR.draft, "New section"); set(r.draft); }));
  main.append(addRow);
  for (const [k, label, line] of [["unsure", "Not sure yet", "These stay in your Inbox for later unless you move them into a section."], ["out", "Leave out", "These stay in your Inbox, untouched."]]) {
    if (!d[k].length) continue;
    const card = orEl("div", "card or-sec or-aside"); card.append(orEl("div", "label", `${label} · ${d[k].length}`), orEl("p", "small faint", line));
    for (const it of d[k]) {
      const r = orEl("div", "or-item"); r.append(orPlay(it.src));
      const t = orEl("div", "or-t"); t.append(orEl("b", "", it.title), orEl("span", "", it.why || ""));
      r.append(t, moveSel(it.src, k)); card.append(r);
    }
    main.append(card);
  }
  const acts = orEl("div", "row or-acts");
  const n = d.sections.reduce((a, s) => a + s.items.length, 0);
  const next = orBtn("Review the changes", "primary", () => orGo("review")); next.disabled = !n;
  acts.append(next);
  const undo = orBtn("Undo", "", () => { if (!(OR.undo && OR.undo.length)) return; OR.draft = OR.undo.pop(); orSave(); orPaint(); });
  undo.classList.add("or-undo"); undo.disabled = !(OR.undo && OR.undo.length); undo.title = "Put back the arrangement as it was before your last change"; acts.append(undo);
  if (OR.helper !== "paste") acts.append(orBtn(d.by === "hand" ? "Suggest an arrangement" : "Suggest again (keeps your changes)", "", () => (OR.helper === "claude" ? orConfirmSend() : orSuggest())));
  acts.append(orBtn("Start over", "", async () => { if (!confirm("Throw away this arrangement and start again? Your recordings stay where they are.")) return; OR.draft = null; OR.first = null; OR.undo = []; orGo("ask"); }));
  main.append(acts, orEl("div", "small muted or-prog", ""));
  if (!n) main.append(orEl("p", "small faint", "Put at least one recording in a section to go on."));

  side.append(orEl("div", "label", "What a listener sees"));
  const ph = orEl("div", "phone or-phone"); side.append(ph); orPhone(ph, d);
  side.append(orEl("p", "small faint", "A sketch of Verger on a phone. It updates as you change things."));
  grid.append(main, side); box.append(grid);
}
const orTitleOf = (src) => { const d = OR.draft; for (const x of [...d.sections.flatMap((s) => s.items), ...d.unsure, ...d.out]) if (x.src === src) return x.title; return ""; };
function orItem(it, ii, s, moveSel, tryset) {
  const r = orEl("div", "or-item or-placed");
  r.append(orEl("span", "or-n", String(ii + 1)), orPlay(it.src));
  const t = orEl("div", "or-t");
  const ti = document.createElement("input"); ti.className = "or-ititle"; ti.value = it.title; ti.setAttribute("aria-label", "Title");
  ti.onchange = () => tryset(() => Producer.edit.item(OR.draft, it.src, { title: ti.value }), true);
  const src = OR.src.find((x) => x.key === it.src);
  const meta = orEl("span", "or-why", [src && src.name !== it.title ? `file: ${src.name}` : "", src && src.seconds ? Lib.clock(Math.round(src.seconds)) : "", ...(it.why || [])].filter(Boolean).join(" · "));
  t.append(ti, meta);
  const di = document.createElement("input"); di.className = "or-date"; di.value = it.date || ""; di.placeholder = "Date"; di.setAttribute("aria-label", "Date, like 2026-12-10");
  di.onchange = () => tryset(() => Producer.edit.item(OR.draft, it.src, { date: di.value }), true);
  const tools = orEl("div", "or-tools");
  const up = orBtn("↑", "small", () => tryset(() => Producer.edit.nudge(OR.draft, it.src, -1))); up.disabled = !ii; up.title = "Earlier";
  const dn = orBtn("↓", "small", () => tryset(() => Producer.edit.nudge(OR.draft, it.src, 1))); dn.disabled = ii === s.items.length - 1; dn.title = "Later";
  tools.append(up, dn);
  if (ii) { const sp = orBtn("New section from here", "small", () => tryset(() => Producer.edit.splitAt(OR.draft, it.src, ""))); tools.append(sp); }
  tools.append(moveSel(it.src, s.id));
  r.append(t, di, tools);
  return r;
}
// Asking Claude again: the exact words first, every time.
function orConfirmSend(sectionId) {
  const sec = sectionId && OR.draft.sections.find((s) => s.id === sectionId);
  const only = sec ? sec.items.filter((x) => !(x.pin && x.pin.place)).map((x) => x.src) : undefined;
  const dlg = $("orConfirm"), body = $("orConfirmBody"); body.innerHTML = "";
  body.append(orEl("h2", "", "Send this to Claude?"), orLeaves("claude", only));
  body.querySelector("details").open = true;
  const acts = orEl("div", "row or-acts");
  acts.append(orBtn("Send", "primary", () => { orShut(dlg); orSuggest(sectionId); }), orBtn("Don't send", "", () => orShut(dlg)));
  body.append(acts); if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
}
const orShut = (dlg) => (dlg.close ? dlg.close() : dlg.removeAttribute("open"));
function orAgain(sectionId) {
  if (OR.helper === "claude") return orConfirmSend(sectionId);
  return orSuggest(sectionId);
}
// The listener's view, from the draft alone.
function orPhone(box, d) {
  const name = d.title || "Its name", guided = d.view === "chapters" || d.view === "series";
  const secs = d.sections.filter((s) => s.items.length);
  const shortDate = (x) => { const m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(x || ""); return !m ? "" : m[3] ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : m[2] ? new Date(+m[1], +m[2] - 1, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" }) : m[1]; };
  if (guided) {
    const first = secs[0] && secs[0].items[0], word = d.view === "chapters" ? "Chapter" : "Part";
    let rows = "", k = 0; for (const s of secs) { if (secs.length > 1) rows += `<div class="ph-g">${phEsc(s.title)}</div>`; rows += phRows(s.items.slice(0, 6).map((it) => [`${++k}. ${it.title}`, k === 1 ? "Start here" : "", k === 1 ? "on" : ""])); k += Math.max(0, s.items.length - 6); if (k > 18) break; }
    return phoneDraw(box, `<div class="ph-eb">${phEsc(name)}</div><div class="ph-no">${word} 1</div><div class="ph-h">${phEsc(first ? first.title : "")}</div>${d.about ? `<p class="ph-p">${phEsc(d.about)}</p>` : ""}<div class="ph-play"></div>${rows}`,
      d.browse ? ["Today", word + "s", "Browse", "Cartridges"] : ["Today", word + "s", "Cartridges"], "Today");
  }
  let rows = ""; for (const s of secs.slice(0, 6)) rows += `<div class="ph-g">${phEsc(s.title)}</div>` + phRows(s.items.slice(0, 4).map((it) => [it.title, shortDate(it.date)]));
  return phoneDraw(box, `<div class="ph-eb">${phEsc(OR.target === "__new" ? OR.shelf : "Cartridges")}</div><div class="ph-h">${phEsc(name)}</div>${d.about ? `<p class="ph-p">${phEsc(d.about)}</p>` : ""}${rows}`, [name, "Cartridges"], name);
}

// 4. What will happen, then doing it
function orReview(box) {
  const d = OR.draft; if (!d) return orGo("ask");
  const into = OR.target !== "__new" && (OR.carts.find(({ h }) => h.name === OR.target) || {}).c;
  $("orTitle").textContent = OR.applied ? "Carry on filing" : "Before anything changes";
  $("orSub").textContent = OR.applied ? "Filing stopped part way. What's filed is safe; carrying on files the rest." : "This is everything that will happen. Nothing has changed yet.";
  const rv = Producer.review(d, OR.src.length ? OR.src : [], { shelf: into ? "" : OR.shelf, into: into ? into.title : "" });
  const card = orEl("div", "card or-card");
  const ul = orEl("ul", "or-review"); for (const l of rv.lines) ul.append(orEl("li", "", l)); card.append(ul);
  if (rv.renames.length) {
    const det = orEl("details", "small"); det.append(orEl("summary", "", `See the ${orN(rv.renames.length, "new title", "new titles")} beside the old file names`));
    const t = orEl("table", "or-renames"); const hr = orEl("tr"); hr.append(orEl("th", "", "Now"), orEl("th", "", "Becomes")); t.append(hr);
    for (const x of rv.renames) { const tr = orEl("tr"); tr.append(orEl("td", "", x.from), orEl("td", "", x.to)); t.append(tr); }
    det.append(t, orEl("p", "faint", "Each recording keeps its sound exactly. The new title names its copy in the cartridge and is what listeners see. The original keeps its own name in Inbox › Filed.")); card.append(det);
  }
  box.append(card);
  const acts = orEl("div", "row or-acts");
  acts.append(orBtn(OR.applied ? "Carry on" : into ? `Add them to “${into.title}”` : "Make it", "primary", () => orApply()), orBtn("Back to the arrangement", "", () => orGo("draft")));
  box.append(acts, orEl("div", "small muted or-prog", ""), orEl("div", "cbar hidden or-bar"));
}
async function orApply() {
  if (OR.busy) return;
  const d = OR.draft, prog = document.querySelector(".or-prog"), bar = document.querySelector(".or-bar");
  const say = (t) => { prog.textContent = t; };
  OR.busy = true; OR.ctl = new AbortController();
  const stop = orBtn("Stop after this one", "small", () => { OR.ctl.abort(); stop.disabled = true; stop.textContent = "Stopping…"; }); prog.after(stop);
  document.querySelectorAll(".or-acts .btn").forEach((b) => (b.disabled = true));
  let cc, filed = 0, kept = [];
  try {
    // where it goes: made once, then remembered, so stopping and carrying on never makes two
    if (OR.applied && OR.applied.cart) {
      const h = await (await OR.lib.getDirectoryHandle("Sources")).getDirectoryHandle(OR.applied.cart).catch(() => null);
      if (!h) throw new Error(`${libName()} › Sources › ${OR.applied.cart} isn't there any more.`);
      cc = { h, c: JSON.parse(new TextDecoder().decode(new Uint8Array(await (await (await h.getFileHandle("cartridge.json")).getFile()).arrayBuffer()))) };
    } else if (OR.target !== "__new") cc = OR.carts.find(({ h }) => h.name === OR.target);
    else { say("Making the cartridge…"); cc = await whMakeRecordings(OR.lib, { title: d.title, shelf: OR.shelf, brief: { for: d.for || OR.intent.for, why: OR.intent.why || d.about, way: Producer.VIEW_WORDS[d.view] } }); }
    if (!cc) throw new Error("Choose where they go first.");
    OR.applied = { cart: cc.h.name }; orSave();
    const items = d.sections.flatMap((s) => s.items.map((it) => ({ it, s })));
    OR.L = await whInboxList(OR.lib); WH.inbox = OR.L;
    const fromOf = () => new Map((cc.c.recordings || []).map((r) => [r.from, r.id]));
    bar.classList.remove("hidden");
    for (const [i, { it, s }] of items.entries()) {
      if (OR.ctl.signal.aborted) break;
      bar.firstChild ? (bar.firstChild.style.width = `${Math.round((i / items.length) * 100)}%`) : bar.append(Object.assign(document.createElement("i"), { style: `width:${Math.round((i / items.length) * 100)}%` }));
      if (fromOf().has(it.src)) continue;   // filed before a stop: not filed twice
      const x = orRec(it.src);
      if (!x) { kept.push(`${it.title} (not in the Inbox any more)`); continue; }
      say(`Filing ${i + 1} of ${items.length}: ${it.title}`);
      try { const r = await whFile(x, cc, { title: it.title, date: it.date || "", section: s.title }); filed++; if (r.note) kept.push(`${it.title}:${r.note}`); }
      catch (e) { kept.push(`${it.title} (${e.message || e})`); }
    }
    if (OR.ctl.signal.aborted) {
      say(""); OR.note = { text: `Stopped after ${orN(filed, "recording", "recordings")}. What's filed is safe in “${cc.c.title}”. Carry on whenever you like.`, cls: "warn" };
      orSave(); orPaint(); return;
    }
    // the arrangement itself: sections, order, the path, the brief
    say("Arranging the cartridge…");
    const ours = new Set(items.map(({ it }) => it.src)), map = Object.fromEntries([...fromOf()].filter(([k]) => k && ours.has(k))), next = Producer.toCartridge(cc.c, d, map);
    const why = await whWrite(next, cc.h); if (why) throw new Error(why);
    cc.c = next;
    await orRecord(cc.h, Producer.helpRecord(d, OR.first, { provider: OR.first ? OR.first.by : "hand", model: OR.first && OR.first.by === "claude" ? Helpers.CLAUDE_MODEL : "" }));
    const missing = items.filter(({ it }) => !map[it.src]).length;
    OR.result = { h: cc.h, title: next.title, filed: Object.keys(map).length, sections: d.sections.filter((s) => s.items.length).length, waiting: d.unsure.length + d.out.length, problems: kept, missing };
    OR.applied = null; OR.draft = null; OR.first = null; OR.undo = []; OR.note = null; OR.stage = "done"; await kv.set("organize", null).catch(() => {});
    whInboxButtons();
    orPaint(); window.scrollTo(0, 0);
  } catch (e) {
    OR.note = { text: `${e.message || e}${filed ? ` ${orN(filed, "recording was", "recordings were")} filed before this; they're safe. Carry on to file the rest.` : " Nothing was filed."}`, cls: "bad" };
    orSave(); orPaint();
  } finally { OR.busy = false; OR.ctl = null; if (stop.isConnected) stop.remove(); }
}
// The cartridge's own note of how it was arranged: who suggested it and how much was kept or changed. Counts only.
async function orRecord(h, entry) {
  try {
    const src = await h.getDirectoryHandle("Source", { create: true });
    let list = []; try { list = JSON.parse(new TextDecoder().decode(new Uint8Array(await (await (await src.getFileHandle("organized.json")).getFile()).arrayBuffer()))); } catch (e) {}
    if (!Array.isArray(list)) list = [];
    list.push(entry);
    const w = await (await src.getFileHandle("organized.json", { create: true })).createWritable(); await w.write(JSON.stringify(list, null, 2) + "\n"); await w.close();
  } catch (e) { /* the cartridge is fine without it */ }
}

// 5. Done, and what comes next
function orDone(box) {
  const r = OR.result || {};
  $("orTitle").textContent = `“${r.title || "Your cartridge"}” is arranged`;
  $("orSub").textContent = `${orN(r.filed || 0, "recording is", "recordings are")} in it, in ${orN(r.sections || 0, "section", "sections")}. The originals are in ${libName()} › Inbox › Filed.${r.waiting ? ` ${orN(r.waiting, "recording waits", "recordings wait")} in your Inbox for later.` : ""}`;
  if (r.problems && r.problems.length) box.append(Object.assign(orEl("div", "result warn"), { textContent: "Worth a look:\n" + r.problems.join("\n"), style: "white-space:pre-wrap;margin:0 0 18px" }));
  const card = orEl("div", "card or-card");
  card.append(orEl("div", "label", "What's next"));
  const ol = orEl("ol", "or-next");
  const step = (title, line, btn) => { const li = orEl("li"); li.append(orEl("b", "", title), orEl("p", "small muted", line)); if (btn) li.append(btn); ol.append(li); };
  const open = async (then) => { if (state.busy) return; state.busy = true; try { if (await openCartridge(r.h)) { state.busy = false; await then(); } } finally { state.busy = false; } };
  step("Add pictures (optional)", "A picture for the cartridge and for each section or recording. Sacristan can look for public-domain pictures that fit, or use your own.", orBtn("Add pictures", "small", () => open(async () => { await openWholeDirector(); whv.place = "pics"; PIC.edit = null; whvRender(false); })));
  step("Look it over", "The cartridge's own page shows everything in it. Change any name, order or words there, any time.", orBtn("Open it", "small", () => open(openCartPage)));
  step("Prepare for sharing", `Finish and pack levels the sound, makes each recording an MP3 and packs one file: “${r.title}.verger.zip”, in ${state.home ? `${state.home.name} › ` : ""}Cartridges. It records how it was made, too.`, orBtn("Finish and pack", "primary small", () => open(async () => { await showWhole(); })));
  step("Listen in Verger", "AirDrop that file to a phone (or save it to Files), then open Verger and choose Load a cartridge.", null);
  card.append(ol); box.append(card);
  box.append(orBtn("Organize more recordings", "", async () => { OR.result = null; OR.stage = "add"; OR.intent = { for: "", why: "" }; OR.target = "__new"; await orLoad(); orPaint(); }));
}

$("orgBtn").onclick = () => { if (!state.busy) openOrganize(); };
$("orgStart").onclick = () => { if (!state.busy) openOrganize(); };
