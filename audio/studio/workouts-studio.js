/* ---------- workouts: a cartridge of training days made from a lifting program, with no recordings ----------
   cartridge.json "workouts" names the source: a Liftosaur program (Source/<name>.liftoscript) or the plain
   Source/workouts.txt. Sacristan shows the days, lets the source be edited here, and packs the cartridge for Verger.
   While the program is the source, Source/workouts.txt is written again from it each time, so a plain copy is always
   there to edit by hand if the program ever goes away. The logic is in workouts.js (tested in Node). */
const WK = { cart: null, r: null };
const wkText = async (path) => { try { return new TextDecoder().decode(await readFile(path)); } catch (e) { return null; } };
const NEW_EXERCISE = "New exercise";
const wkSay = (text, cls) => { const b = $("wkRes"); b.textContent = text; b.className = "result " + (cls || ""); b.classList.toggle("hidden", !text); };

// Called by openCartridge when cartridge.json has a "workouts" line.
async function openWorkouts(h, cj) {
  if (!cj.code || !/^[A-Z0-9]{2,6}$/.test(cj.code)) throw Object.assign(new Error(`“${h.name}” › cartridge.json needs a short code, like "LIFT".`), { cartridge: true });
  WK.cart = Workouts.settings(cj);
  state.root = h; state.workouts = true;
  DATA = { title: cj.title }; CART = WK.cart; W = WK.cart.words; T = Object.fromEntries(Object.entries(W).map(([k, v]) => [k, v.toLowerCase()]));
  DISC_NAME = cartFile(cj);
  document.title = `Sacristan · ${cj.title}`; $("cartTitle").textContent = cj.title;
  if (state.lib) await kv.set("cart", h.name); else await kv.set("root", h);
  return true;
}

// Read the source, work out the days, and keep the plain copy current.
async function wkBuild() {
  const root = state.root, r = await Workouts.build(WK.cart, wkText); stillIn(root); WK.r = r;
  if (WK.r.plain != null && (await wkText(Workouts.PLAIN)) !== WK.r.plain) await writeFile(Workouts.PLAIN, WK.r.plain);
  return WK.r;
}

async function showWorkouts() {
  $("restChoices")?.remove();
  show("workouts");
  $("wkTitle").textContent = WK.cart.title; $("wkSub").hidden=false;
  $("wkEdit").classList.add("hidden"); $("wkPage").classList.add("hidden"); $("wkMain").classList.remove("hidden"); wkSay(""); navPaint();
  $("wkSettings").onclick=workoutSettings;
  $("wkNewPage").onclick = () => wkPageEdit(null);
  const ready = (on) => { for (const id of ["wkSettings", "wkNewPage", "wkPics", "wkOpenEdit"]) $(id).disabled = !on; };
  ready(false); $("wkPack").disabled = true;   // a form opened now would be drawn over when the days arrive
  $("wkPack").onclick = wkPack; $("wkOpenEdit").onclick = wkOpenEdit; $("wkPics").onclick = wkPictures;
  $("wkSave").onclick = wkSave; $("wkCancel").onclick = showWorkouts;
  try { await wkBuild(); } catch (e) { if (e.moved) return; $("wkSub").textContent = ""; $("wkDays").innerHTML = ""; wkNotes([]); wkSay(sayWhy(e), "bad"); ready(true); wkPagesList(); return; }
  wkPagesList();
  const r = WK.r, m = r.manifest, weeks = new Set(m.steps.map((s) => s.group)).size || 1;
  $("wkSub").textContent = `${m.steps.length} ${m.steps.length === 1 ? T.step : T.steps}${weeks > 1 ? ` over ${weeks} ${T.groups}` : ""}. After each rest: ${WK.cart.advance === "auto" ? "it goes on by itself" : "a tap goes on"}.`;
  wkDaysPaint(r);
  const notes = r.warnings.slice();
  if (r.fellBack) notes.unshift(`${WK.cart.workouts.split("/").pop()} isn't there, so the plain workouts file is used. Edit that one now.`);
  wkNotes(notes);
  $("wkPack").disabled = false; ready(true);
}
// The days, as the cartridge page shows the other kinds (outline.js): the phone beside the list, by week.
function wkDaysPaint(r) {
  const box = $("wkDays"); box.innerHTML = ""; showEdition(box); box.className = "olp";
  box.append(dvEl("p", "olp-about", OL_KINDS.workouts.page));
  const days = Workouts.outline(r.program), weeks = [];
  for (const d of days) { let g = weeks[weeks.length - 1]; if (!g || g.title !== d.week) weeks.push((g = { title: d.week, items: [] })); g.items.push(d); }
  const many = r.program.weeks.length > 1, ex = (d) => (d.exercises.length ? d.exercises.join(", ") : "Rest");
  const groups = weeks.map((g, k) => ({ title: many ? g.title : "", count: `${g.items.length} ${g.items.length === 1 ? T.step : T.steps}`, open: k === 0,
    items: g.items.map((d) => ({ title: d.day, sub: ex(d), open: wkOpenEdit })) }));
  const first = days[0], tabs = ["Today", W.steps, "Cartridges"];
  const draw = (tab) => tab === "Today" ? olPhToday(WK.cart.title, first ? `${W.step} 1` : "", first ? first.day : "No days yet", first ? ex(first) : "")
    : tab === W.steps ? olPhList(WK.cart.title, W.steps, weeks.map((g, k) => ({ t: many ? g.title : "", rows: g.items.map((d, j) => [d.day, k === 0 && j === 0 ? "Today" : "", k === 0 && j === 0 ? "on" : ""]) })))
    : olPhCarts(WK.cart.title);
  const grid = dvEl("div", "olp-grid"), side = dvEl("div", "olp-side"), main = dvEl("div", "olp-main");
  const ph = dvEl("div", "phone olp-phone"), at = { tab: "Today" };
  const paint = () => {
    phoneDraw(ph, draw(at.tab), tabs, at.tab);
    ph.querySelectorAll(".ph-tabs span").forEach((sp, k) => { sp.tabIndex = 0; sp.setAttribute("role", "tab"); sp.onclick = () => { at.tab = tabs[k]; paint(); }; sp.onkeydown = (e) => { if (e.key === "Enter") sp.onclick(); }; });
  };
  paint();
  const cap = dvEl("p", "olp-cap", "What the phone will show, from what's here now. Press a tab to see that screen.");
  side.append(ph, cap);
  // the phone as Verger itself (outline.js olVerger): the workouts as packed, their pictures read only when asked for
  if (r.manifest) olVerger(side, ph, cap, async () => {
    const man = JSON.parse(JSON.stringify(r.manifest)), files = new Map();
    for (const src of r.images || []) files.set(src, () => olFileAt("Source/" + src));
    await picPreview(man, files);
    return { manifest: man, files };
  });
  const card = dvEl("div", "olp-card");
  card.append(olPlace({ key: "path", name: "The path", how: WK.cart.pace==="daily" ? "One per day" : "Any pace", groups, adds: [{ text: "Edit the workouts", go: wkOpenEdit }] }));
  main.append(card, wkShelfRow()); grid.append(side, main); box.append(grid);
}
// Which shelf it sits on among the cartridges on a phone: the one shelf row every kind has (outline.js olShelfRow).
function wkShelfRow() {
  return olShelfRow({ value: WK.cart.shelf || "", done: () => showWorkouts(), save: async (name) => {
    try {
      const cj = await readJSON("cartridge.json", null); if (!cj) return "Couldn't read cartridge.json.";
      if (name) cj.shelf = name; else delete cj.shelf;
      await writeJSON("cartridge.json", cj);
      if (name) WK.cart.shelf = name; else delete WK.cart.shelf;
      toast("Saved. Press Pack for Verger to make the new file.");
    } catch (e) { return `Couldn't save: ${sayWhy(e)}`; }
  } });
}
// Pages shown during rests (Source/pages/*.md), each written in the one page editor (page-editor.js).
async function wkPageFiles() {
  const out = [];
  try { let d = await state.root.getDirectoryHandle("Source"); d = await d.getDirectoryHandle("pages"); for await (const [n, h] of d.entries()) if (h.kind === "file" && /\.(md|markdown)$/i.test(n)) out.push(n); } catch (e) {}
  return out.sort((a, b) => a.localeCompare(b));
}
async function wkPagesList() {
  const box = $("wkPages"); box.innerHTML = "";
  const files = await wkPageFiles(), used = {};
  if (WK.r) for (const wk of WK.r.program.weeks) for (const d of wk.days) for (const ex of d.exercises) if (ex.page) (used[ex.page] = used[ex.page] || new Set()).add(ex.name || ex.title || "");
  if (!files.length) { box.append(dvEl("p", "small muted", "None yet. A page can hold how to do a lift, a breathing pattern, pictures of the form.")); return; }
  for (const f of files) {
    const r = dvEl("div", "wk-pg"), u = used[f] ? [...used[f]].filter(Boolean) : [];
    let title = VergerPages.titleOf(f); try { title = VergerPages.fromFile("pages/" + f, (await wkText("Source/pages/" + f)) || "").title || title; } catch (e) {}
    r.append(dvEl("b", "", title), dvEl("span", "", u.length ? `During the rests of ${u.slice(0, 3).join(", ")}${u.length > 3 ? ` and ${u.length - 3} more` : ""}` : "Not shown yet: no exercise names it"));
    const e = dvEl("a", "", "Edit"); e.onclick = () => wkPageEdit(f); r.append(e); box.append(r);
  }
}
async function wkPageEdit(file,version,back) {
  let name = "", blocks = [{ t: "p", text: "" }];
  if (file) { const raw = version ?? await wkText("Source/pages/" + file); const g = VergerPages.fromFile("pages/" + file, raw || ""); name = g.title || VergerPages.titleOf(file); blocks = g.blocks; }
  $("wkMain").classList.add("hidden"); const box = $("wkPage"); box.classList.remove("hidden"); box.innerHTML = ""; wkSay("");
  const ed = dvEl("div", "card"); box.append(ed);
  pageEditor(ed, { name, blocks,
    extra:file?[priorTextButton("Earlier page versions",n=>n.startsWith(file.replace(/\.[^.]+$/,"")+" ") && n.endsWith("."+file.split(".").pop()),f=>wkPageEdit(file,f.text))]:[], nameLabel: "Its name. The file in Source › pages is named after it",
    cancel: () => back?back():showWorkouts(),
    save: async ({ name: title, blocks: bl }) => {
      const f = file || `${plainName(title) || "Page"}.md`;
      if (!file && (await wkPageFiles()).includes(f)) return `There's already a page called ${title}.`;
      const old = file ? await wkText("Source/pages/" + file) : null;
      if (old != null) await writeFile(`Source/Older versions/${f.replace(/(\.[^.]+)$/, ` ${dvStamp()}$1`)}`, old);
      await writeFile("Source/pages/" + f, `# ${title}\n\n${peMarkdown(bl)}\n`);
      if(back){await back(f,title);wkSay("Page saved. Save the workout to keep the assignment.");return "";}
      toast(file ? "Saved." : `Page saved. Choose it in Edit the workouts › Pages during rests.`);
      showWorkouts(); return "";
    } });
  window.scrollTo(0, 0); navPaint();
}
function wkNotes(list) {
  $("wkNoteList").innerHTML = "";
  for (const n of list) { const li = document.createElement("li"); li.textContent = n; $("wkNoteList").append(li); }
  $("wkNotes").classList.toggle("hidden", !list.length);
}

// Edit the source by hand: the program while there is one, otherwise the plain file.
async function wkOpenEdit() {
  $("toast").classList.remove("on");
  const path = WK.r ? WK.r.from : WK.cart.workouts;
  const text = (await wkText(path)) ?? (await wkText(Workouts.PLAIN)) ?? "# Week 1\n## Day 1\n";
  $("wkSub").hidden=true;
  $("wkEditName").textContent = path.split("/").pop();
  $("wkArea").value = text; $("wkArea").dataset.path = path;
  $("wkMain").classList.add("hidden"); $("wkEdit").classList.remove("hidden"); wkSay("");
  $("wkPrevious")?.remove();
  const previous=priorTextButton("Earlier workouts",n=>/^workouts .*\.txt$/.test(n),f=>{
    $("wkArea").value=f.text;$("wkArea").dispatchEvent(new Event("input"));wkSay("Review the earlier version. Save to restore or Cancel to keep the current draft.");
  });
  previous.id="wkPrevious";$("wkEdit").querySelector(".card").prepend(previous);
  const old=$("wkArea").closest("details");
  if(old){old.before($("wkArea"),$("wkEditName"));old.remove();}
  navPaint();
  $("restChoices")?.remove(); $("wkArea").oninput = null;
  const root=state.root;
  const pages = [];
  for (const file of await wkPageFiles()) {
    const page = VergerPages.fromFile("pages/" + file,await wkText("Source/pages/" + file));
    pages.push([file,page.title || VergerPages.titleOf(file)]);
  }
  if(root!==state.root||$("wkEdit").classList.contains("hidden"))return;
  const area=$("wkArea"), box=dvEl("div"),advanced=dvEl("details"),summary=dvEl("summary","","Advanced · edit source");
  box.id="restChoices";area.before(box,advanced);advanced.append(summary,$("wkEditName"),area);
  function validForm(){
    const invalid=box.querySelector("input:invalid");
    if(invalid){invalid.reportValidity();return false;}
    return true;
  }
  box.addEventListener("click",e=>{if(e.target.closest("button")&&!validForm())e.stopPropagation();},true);
  summary.onclick=e=>{if(!advanced.open&&!validForm())e.preventDefault();};
  advanced.ontoggle=()=>{box.hidden=advanced.open;};
  function paint(focus){
    const lines=area.value.split("\n");
    box.replaceChildren();
    function change(at,amount,values,next){
      lines.splice(at,amount,...values);
      area.value=lines.join("\n");paint(next);
    }
    function field(parent,title,value,changeValue,type="text"){
      const label=dvEl("label","",title),input=dvEl("input","dv-input");
      input.type=type;input.value=value;input.setAttribute("aria-label",title);
      input.style.width="100%";input.oninput=()=>{
        const ok=input.value.trim()&&!/^\s*#|\//.test(input.value);
        input.setCustomValidity("");
        if(!input.value.trim() || (type==="number"?!input.validity.valid:!ok)){input.setCustomValidity("Enter a valid "+title.toLowerCase()+".");return;}
        changeValue(type==="number"?String(input.valueAsNumber):input.value);area.value=lines.join("\n");
      };
      label.append(input);parent.append(label);return input;
    }
    const rows=[];
    let day=-1,start=0,at=-1;
    lines.forEach((raw,i)=>{
      const line=raw.trim();
      if(!line||line.startsWith("#")){
        if(line.startsWith("#")){
          day=i;
          const prefix=line.match(/^#+/)[0]+" ";
          const h=dvEl("div");h.dataset.head=i;h.style.margin="20px 0 10px";box.append(h);
          field(h,line.startsWith("##")?"Day":"Week",line.replace(/^#+\s*/,""),v=>lines[i]=prefix+v);
        }
        start=i+1;at=-1;return;
      }
      if(line.startsWith("//")){if(/^\/\/\/\s*page:/i.test(line))at=i;return;}
      rows.push({i,start,at,day});start=i+1;at=-1;
    });
    rows.forEach(({i,start,at,day},j)=>{
      const wrap=dvEl("div"),grid=dvEl("div");
      wrap.style.cssText="padding:18px 0;border-bottom:1px solid currentColor";
      grid.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,135px),1fr));gap:12px";

      wrap.dataset.line=i;wrap.append(grid);
      const target=box.querySelector('[data-head="'+day+'"]');
      if(target){target.append(wrap);}else box.append(wrap);
      const line=lines[i].trim(),m=line.replace(/\s+\/\s+(?=\d+(?:\.\d+)?(?:kg|lb|%|s)\b)/gi," ").match(/^([^/]+?)\s*\/\s*(\d+)x(\d+)(\+?)(\s+\d+(?:\.\d+)?(?:kg|lb|%))?(?:\s+(\d+)s)?$/i);
      if(m){
        const update=()=>{lines[i]=m[1]+" / "+m[2]+"x"+m[3]+m[4]+(m[5]||"")+(m[6]?" "+m[6]+"s":"");};
        const name=field(grid,"Exercise",m[1],v=>{m[1]=v;update();label.firstChild.textContent=v+" · Rest page";});
        if(m[1]===NEW_EXERCISE){name.value="";name.placeholder="Its name, like Squat";name.setCustomValidity("Give this exercise a name.");}
        for(const [index,label] of [[2,"Sets"],[3,m[4]?"Minimum reps":"Reps"],[6,"Rest (seconds)"]]){
          const el=field(grid,label,m[index]??WK.cart.rest??120,v=>{m[index]=v;update();},"number");
          el.min=index===6?0:1;el.max=index===6?86400:1000;
        }
        if(m[5])wrap.append(dvEl("p","meta","Load "+m[5].trim()+" · Edit in Advanced"));
      }else grid.append(dvEl("strong","",line.split("/")[0]+" · Advanced exercise"));
      const label=dvEl("label","",line.split("/")[0].trim()+" · Rest page"),select=dvEl("select","dv-input");
      label.style.cssText="display:block;margin:12px 0";select.style.width="100%";
      select.add(new Option("No page",""));
      for(const [file,title] of pages)select.add(new Option(title,file));
      const current=at<0?"":lines[at].split(":").slice(1).join(":").trim();
      if(current&&!pages.some(([f])=>f===current))select.add(new Option("Missing page · "+current,current));
      select.value=current;
      function assign(file){
        change(at<0?i:at,at<0?0:1,file?["/// page: "+file]:[],i+(file?1:0)-(at>=0?1:0));
      }
      select.onchange=()=>{if(validForm())assign(select.value);else select.value=current;};
      label.append(select);wrap.append(label);
      const actions=dvEl("div","row");wrap.append(actions);
      actions.append(bookButton("+ New rest page",()=>{
        $("wkEdit").classList.add("hidden");
        wkPageEdit(null,null,async(file,title)=>{
          $("wkPage").classList.add("hidden");$("wkEdit").classList.remove("hidden");
          if(file){pages.push([file,title]);assign(file);}else select.focus();
        });
      }));
      for(const [delta,name] of [[-1,"Earlier"],[1,"Later"]]){
        const other=rows[j+delta];if(!other||other.day!==day)continue;
        actions.append(bookButton(name,()=>{
          const block=lines.splice(start,i-start+1);
          const pos=delta<0?other.start:other.i+1-block.length;
          change(pos,0,block,pos+block.length-1);
        }));
      }
      actions.append(bookButton("Remove exercise",()=>change(start,i-start+1,[],start)));
    });
    for(const h of box.querySelectorAll("[data-head]")){
      const head=+h.dataset.head;if(!lines[head].trim().startsWith("##"))continue;
      const last=rows.filter(r=>r.day===head).pop(),at=last?last.i+1:head+1;
      const add=bookButton("+ Add exercise",()=>change(at,0,[NEW_EXERCISE+" / 3x8 60s"],at));add.style.marginTop="16px";h.append(add);
    }
    box.append(bookButton("+ Add day",()=>change(lines.length,0,["## "+W.step+" "+(lines.filter(l=>/^##\s/.test(l)).length+1),NEW_EXERCISE+" / 3x8 60s"],lines.length+1)));
    if(typeof focus==="number")(box.querySelector('[data-line="'+focus+'"] input')||box.querySelector("button"))?.focus();
  }
  area.oninput=()=>paint();paint();
  box.querySelector("input")?.focus();
}
async function wkSave() {
  const invalid=$("restChoices")?.querySelector("input:invalid");
  if(invalid){$("wkArea").closest("details").open=false;invalid.reportValidity();return;}
  const path = $("wkArea").dataset.path;
  let text = $("wkArea").value.replace(/\r\n?/g, "\n");
  if (path === Workouts.PLAIN) text = text.replace(/^\/\/\/ Made from .*\n/, "");   // edited by hand: it is the source now
  const before = await wkText(path);
  if (before === text) { await showWorkouts(); toast("Nothing changed."); return; }   // nothing written, so the packed copy is still up to date
  if (before) await writeFile("Source/Older versions/workouts " + dvStamp() + ".txt",before);
  await writeFile(path, text);
  try { await Workouts.build(Object.assign({}, WK.cart, { workouts: path }), wkText); }
  catch (e) { wkSay(`Saved, but it needs a fix before it can be packed: ${e.message}`, "bad"); return; }
  if (path === Workouts.PLAIN && WK.cart.workouts !== path) {   // the program went away: the plain file is the source from now on
    const cj = await readJSON("cartridge.json", null);
    if (cj) { cj.workouts = path; await writeJSON("cartridge.json", cj); WK.cart.workouts = path; }
  }
  await showWorkouts();
  toast("Saved. Press Pack for Verger to make the new file.");
}

/* ---------- Pictures: one for each workout, shown on every day that does it, and one for the cartridge ----------
   The same page as every other cartridge's (pictures-studio.js), on the director's screen with a short list beside it. */
function wkPicCtx() {
  return { title: WK.cart.title, unit: "workout", units: "workouts", what: "a training program", page: false,
    cover: "The cartridge's own picture shows wherever a workout has none.",
    names: () => (WK.r ? Pictures.names(WK.r.manifest, { steps: true }) : []), render: () => wkPicRender(), saved: () => {}, busy: () => {} };
}
async function wkPictures() {
  if (!WK.r) { try { await wkBuild(); } catch (e) { wkSay(sayWhy(e), "bad"); return; } }
  if (!PIC.loaded) { try { await picLoad(); } catch (e) {} }
  PIC.edit = null; show("director"); wkPicRender(); window.scrollTo(0, 0);
}
function wkPicRender() {
  const st = $("dvState"); st.innerHTML = "";
  st.append(dvEl("span", "", "Pack for Verger to put the pictures in the cartridge"));
  const b = dvEl("button", "btn primary", "Pack for Verger");
  b.onclick = async () => { if (PIC.busy) return; await showWorkouts(); wkPack(); };
  st.append(b);
  const rail = $("dvRail"); rail.innerHTML = "";
  const box = dvEl("div", "grp"); box.style.marginTop = "0"; box.append(dvEl("h4", "", "The cartridge"));
  const back = dvEl("div", "srow plain"); back.append(dvEl("i"), dvEl("span", "th", "The workouts")); back.onclick = () => navCart();
  const here = dvEl("div", "srow plain on"); here.append(dvEl("i"), dvEl("span", "th", "Pictures"));
  box.append(back, here); rail.append(box);
  picSheet(wkPicCtx());
}

// One zip: verger.json and the pictures its pages show, then the cartridge's own pictures (pictures-studio.js).
async function wkPack() {
  if (state.busy) return;
  state.busy = true; $("wkPack").disabled = true; wkSay("Packing…");
  try {
    const r = await wkBuild(), man = JSON.parse(JSON.stringify(r.manifest)), pics = await picPack(man);
    const fin = (await fdFin()) || await dir("Finished");
    if(WK.cart.renamedInStudio)await protectRenamedCopy(fin,WK.cart);
    man.exportedAt = new Date().toISOString();
    const details = {count:man.steps.length,unit:man.steps.length === 1 ? T.step : T.steps}, w = await beginEdition(fin,details), entries = [];
    let off = 0;
    const put = async (bytes) => { await w.write(bytes); off += bytes.length; };
    const add = async (name, data, size, crc, meth) => { entries.push({ name, crc, csize: data.length, size, method: meth, off }); await put(Finish.zipLocal(name, crc, data.length, size, meth)); await put(data); };
    const missing = [];
    try {
      const json = new TextEncoder().encode(JSON.stringify(man));
      let body = json, method = 0;
      if (window.CompressionStream) { body = new Uint8Array(await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer()); method = 8; }
      await add("verger.json", body, json.length, Finish.crcEnd(Finish.crc32(json)), method);
      for (const src of r.images) {
        let data; try { data = await readFile("Source/" + src); } catch (e) { details.waiting = missing.push(src); continue; }
        await add(src, data, data.length, Finish.crcEnd(Finish.crc32(data)), 0);
      }
      for (const f of pics.files) await add(f.src, f.data, f.data.length, Finish.crcEnd(Finish.crc32(f.data)), 0);
      for (const part of Finish.zipCentral(entries, off)) await w.write(part);
      await w.close();
    } catch (e) { try { await w.abort(); } catch (e2) {} throw e; }
    try { DISC_TIDIED = await tidyCartridges(fin, WK.cart, DISC_NAME); } catch (e) {}
    const where = state.lib ? outName() : "the cartridge's Finished folder";
    wkSay(`Packed “${DISC_NAME}” in ${where}: ${man.steps.length} ${man.steps.length === 1 ? T.step : T.steps}${(man.pictures || []).length ? `, with ${man.pictures.length} ${man.pictures.length === 1 ? "picture" : "pictures"}` : ""}.` +
      (missing.length ? `\nThese pictures weren't in Source, so their pages show without them: ${missing.join(", ")}.` : "") +
      "\nKeep this ZIP to share or listen later.", missing.length ? "bad" : "good");
  } catch (e) { wkSay(sayWhy(e), "bad"); }
  state.busy = false; $("wkPack").disabled = false;
  showEdition($("wkDays"));
  const result=$("wkRes");
  if(result.classList.contains("good")||result.textContent.startsWith("Packed")){
    const root=state.root,copy=await editionInfo(root);
    if(root===state.root && result.textContent.startsWith("Packed"))offerVerger(result,root,copy);
  }
}
