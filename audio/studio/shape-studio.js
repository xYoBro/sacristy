/* ---------- Shape, in the director's view: an LLM's first shape ----------
   "Shape it with an LLM" copies a prompt (shape.js: how Verger works, the patterns, the cartridge now, each recording's
   opening words), takes the LLM's whole answer back and shows what would change. Nothing changes until Use it, which
   saves it like any edit (checked, the earlier file kept in Source › Older versions). Every part can then be changed
   by hand. The maker's checklist (Shape.checklist) lives on the Help page (director-help.js), and its next step shows
   as one red line in the rail (whvNext). */
const shapeUndo=new WeakMap();
const SH = { answer: {}, res: null, prompt: "" };
const shKey = () => `shape:answer:${WH.cart.id}`;

function shGo(place, edit) { whv.place = place; whv.edit = edit || null; whv.ask = null; whvRender(false); window.scrollTo(0, 0); }
async function shPack() { if (whv.busy || WH.running) return; await whvLeave(); whStart(); }

/* ---------- the shape panel ---------- */
function shOpen() { whv.place = "shape"; whv.edit = null; whv.ask = null; whvRender(false); window.scrollTo(0, 0); }
// Each filed recording, for the prompt: its id, date, length if known, and its opening words from the .txt beside it.
async function shRecs() {
  const recs = WH.cart.recordings || [], each = Math.max(25, Math.min(160, Math.floor(9000 / Math.max(1, recs.length))));
  const out = [];
  for (const r of recs) {
    let lines = [];
    try { lines = Listen.read(new TextDecoder().decode(await readFile(String(r.file).replace(/\.[^./]+$/, ".txt")))); } catch (e) {}
    const words = lines.map((l) => l.text).join(" ").split(/\s+/).filter(Boolean);
    const e = WH.log && WH.log.recordings && WH.log.recordings[r.id], last = lines.filter((l) => l.t != null).pop();
    const seconds = e && !e.error && e.pieces ? e.pieces[0].seconds : last ? last.t : null;
    out.push({ id: r.id, title: r.title, date: r.date || "", seconds, words: words.slice(0, each).join(" ") + (words.length > each ? " …" : "") });
  }
  return out;
}
async function whvShape(sh) {
  const c = WH.cart, have = (c.recordings || []).length;
  whvGuide(sh, have ? "Paste the LLM’s answer below. Review changes before saving." : "File recordings into it first: the LLM shapes the cartridge around them.", "shape");
  if (!have) return;
  const s1 = dvSection(sh, "1 · The prompt", true);
  const goal=dvEl("input","dv-input");goal.placeholder="For instance, group the walks by location and start at the park";
  goal.setAttribute("aria-label","How should it be organized?");
  s1.append(dvEl("p","edlabel","How should it be organized?"),goal,dvEl("p","muted","The brief includes titles, dates, the current plan and any opening transcript words. Review before copying. No audio is sent."));
  const prepare=dvEl("button","btn","Preview organization brief");s1.append(prepare);
  const copy = dvEl("button", "btn primary", "Copy the prompt"), seeIt = dvEl("details", "small muted"), pre = dvEl("textarea", "dv-input");
  pre.rows = 8; pre.readOnly = true; pre.setAttribute("aria-label","Organization prompt"); seeIt.append(dvEl("summary", "", "See the prompt"), pre);
  const previewBrief=async(focus)=>{
    pre.value="Preparing prompt…";
    copy.disabled=true;
    const intent=goal.value.trim();
    let recs;
    try { recs=await shRecs(); }
    catch { pre.value="Could not read the recordings. Try Preview organization brief again."; seeIt.open=true; return; }
    if(!prepare.isConnected||WH.cart!==c)return;
    if(intent!==goal.value.trim())return;
    pre.value=(intent?"Organizing request: "+intent+"\n":"")+Shape.prompt(c,recs);
    if(focus){seeIt.open=true;pre.focus();}copy.disabled=false;
  };
  prepare.onclick=()=>previewBrief(true);
  seeIt.ontoggle=()=>{if(seeIt.open && !pre.value)previewBrief(false);};
  copy.disabled=true;goal.oninput=()=>{copy.disabled=true;pre.value="";seeIt.open=false};
  copy.onclick = async () => {
    copy.disabled = true; copy.textContent = "Writing it…";
    try { SH.prompt=pre.value;
      try { await navigator.clipboard.writeText(SH.prompt); toast("Copied. Paste it into the LLM, then paste its whole answer below."); } catch (e) { seeIt.open = true; pre.select(); toast("Couldn't copy by itself: the prompt is open below. Select it all and copy."); } }
    finally { copy.disabled = false; copy.textContent = "Copy the prompt"; }
  };
  const r1 = dvEl("div", "edrow"); r1.append(copy); s1.append(r1, seeIt);
  const s2 = dvSection(sh, "2 · Its answer", true);
  const ta = dvEl("textarea", "dv-input sh-answer"); ta.rows = 8; ta.placeholder = "Paste the LLM's whole answer here. Sacristan checks every line before anything changes.";
  if (SH.answer[c.id] == null) SH.answer[c.id] = (await kv.get(shKey()).catch(() => "")) || "";
  ta.setAttribute("aria-label","Organization proposal");
  ta.value = SH.answer[c.id];
  s2.append(ta);
  const out = dvEl("div", "sh-out"); s2.append(out);
  const paint = () => {
    out.innerHTML = "";
    const t = ta.value; SH.answer[c.id] = t;
    if (!t.trim()) { ta.removeAttribute("aria-invalid"); ta.removeAttribute("aria-describedby"); SH.res = null; return; }
    const r = SH.res = Shape.check(t, WH.cart);
    if(r.next){
      const items=x=>(x.collection?.sections||[]).flatMap(s=>s.items||[]);
      const changesAudio=(old,next)=>old.some(o=>{const n=next.find(x=>x.id===o.id);return !n||JSON.stringify(n.tracks||[])!==JSON.stringify(o.tracks||[])});
      if(changesAudio(c.steps||[],r.next.steps||[])||changesAudio(items(c),items(r.next))){
        r.warnings.push("Existing readings or items would be removed or their audio sequence would change. Listener places may no longer match.");
        r.risky=true;
      }
    }
    const list = (title, items, cls) => { if (!items.length) return; out.append(dvEl("div", "edlabel " + (cls || ""), title)); const ul = dvEl("ul", "sh-ul " + (cls || "")); for (const x of items) ul.append(dvEl("li", "", x)); out.append(ul); };
    list(r.next ? "What changes" : "What it would change", r.changes);
    list("Can't be used yet", r.problems, "bad");
    ta.setAttribute("aria-invalid", String(!!r.problems.length));
    if (r.problems.length) {
      const errors = out.querySelector("ul.bad");
      errors.id = "shapeErrors"; errors.setAttribute("role","alert");
      ta.setAttribute("aria-describedby", errors.id);
    } else ta.removeAttribute("aria-describedby");
    if (r.next) {
      for (const rec of r.next.recordings) {
        if (Whole.usedBy(r.next,rec.id).length) continue;
        const included=r.next.recordings.filter(x=>x.title===rec.title && Whole.usedBy(r.next,x.id).length);
        if (included.length) list("Same title, separate recordings",[
          rec.title+" · "+included.map(x=>x.id).join(", ")+" included · "+rec.id+" left out"
        ]);
      }
      const placed = (c.recordings || []).filter(x => !Whole.usedBy(c,x.id).length && Whole.usedBy(r.next,x.id).length);
      if (placed.length) list("Currently off the shelf and path · included in this proposal",placed.map(x=>x.title+" · "+x.id));
    }
    // Independent corrections can be declined without losing the proposed structure.
    // Edit the draft itself, so the normal validator and Undo see precisely what was approved.
    const corrections = ta.value.split("\n");
    corrections.forEach((line,i)=>{
      const [k,v] = Shape.lines(line).out[0] || [];
      if(k!=="NAME" && k!=="START HERE")return;
      const [id,title] = v.split("|").map(t=>t.trim());
      const old = k==="NAME" && c.recordings.find(x=>x.id===id.toLowerCase().replace(/^r-(\d+)$/,(_,n)=>"r-"+n.padStart(4,"0")));
      const label = k==="NAME" ? (old?.title || id)+" ("+id+") → "+(title||"No title") : "Start with "+(v||"no item");
      const lineRow=dvEl("div","edrow"), skip=dvEl("button","btn small","Remove suggestion");
      skip.setAttribute("aria-label","Remove suggestion · "+label);
      skip.onclick=()=>{
        corrections.splice(i,1);ta.value=corrections.join("\n");
        clearTimeout(ta._t);paint();kv.set(draftKey,ta.value).catch(()=>{});
        (out.querySelector("button")||ta).focus();
      };
      lineRow.append(dvEl("span","",label),skip);out.append(lineRow);
    });
    list("In the proposed cartridge", r.warnings, "warn");
    if (r.next) {
      const d = dvEl("details", "small muted"), pre2 = dvEl("textarea", "dv-input"); pre2.rows = 10; pre2.readOnly = true; pre2.setAttribute("aria-label","Proposed organization"); pre2.value = Shape.asLines(r.next,true).join("\n");
      d.append(dvEl("summary", "", "See the whole new shape"), pre2); out.append(d);
    } else out.append(dvEl("p", "muted small", "Ask the LLM again with what's wrong above, or change the answer here."));
    const row = dvEl("div", "edrow"), use = dvEl("button", "btn primary", "Use it"), clear = dvEl("button", "btn", "Start over");
    use.disabled = !r.next||!!r.risky;
    if(r.risky){const confirm=dvEl("label","edlabel"),ack=dvEl("input");ack.type="checkbox";ack.onchange=()=>use.disabled=!ack.checked;
      confirm.append(ack,document.createTextNode(" I reviewed the changes to existing listening places"));out.append(confirm);}
    if(r.next){
      const order=dvEl("div","guide");
      for(const s of r.next.collection?.sections||[])order.append(dvEl("p","",s.title+" · "+s.items.map(i=>i.title).join(" → ")));
      out.append(order);
    }
    use.onclick = async () => {
      if (WH.cart!==c || !out.isConnected || !r.next || t!==ta.value || SH.res!==r) return;
      const before=whvCopy();
      use.disabled = true; use.textContent = "Saving…";
      const why = await whvSave(r.next);
      if (why) { toast(why); use.disabled = false; use.textContent = "Use it"; return; }
      shapeUndo.set(state.root,{before,after:WH.cart});
      clearTimeout(ta._t);SH.answer[c.id] = ""; await kv.set(shKey(), "").catch(() => {});
      whv.place = "what"; whvRender(false); window.scrollTo(0, 0);
      toast("Shaped. Change anything by hand; the earlier version is kept in Source › Older versions.");
    };
    clear.onclick = async () => { ta.value = ""; SH.answer[c.id] = ""; await kv.set(shKey(), "").catch(() => {}); paint(); };
    row.append(use, clear); out.append(row);
  };
  const draftKey = shKey();
  ta.oninput = () => {
    out.replaceChildren(); SH.res = null; SH.answer[c.id] = ta.value;
    clearTimeout(ta._t);
    ta._t = setTimeout(() => {
      if (WH.cart !== c || !ta.isConnected) return;
      paint(); kv.set(draftKey, ta.value).catch(() => {});
    }, 250);
  };
  paint();
}
