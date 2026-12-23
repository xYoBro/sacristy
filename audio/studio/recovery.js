// Finished editions retain their Verger manifest and original player assets alongside a v2 Studio projection.
// The reader below follows Verger's ZIP and manifest rules, one media entry at a time.
const Recovery = (() => {
async function readZip(file) {
  const size = file.size, tailLen = Math.min(size, 65557);
  const tail = new DataView(await file.slice(size - tailLen).arrayBuffer());
  let eocd = -1;
  for (let i = tailLen - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("That file isn't a cartridge.");
  const n = tail.getUint16(eocd + 10, true), cdSize = tail.getUint32(eocd + 12, true), cdOff = tail.getUint32(eocd + 16, true);
  if (cdOff === 0xffffffff || n === 0xffff) throw new Error("That cartridge is too large. Keep it under 4 GB.");
  if (cdSize > 33554432 || cdOff + cdSize > size) throw Error("Invalid or oversized ZIP directory.");
  const cd = new DataView(await file.slice(cdOff, cdOff + cdSize).arrayBuffer());
  const dec = new TextDecoder(), out = Object.create(null);
  for (let i = 0, p = 0; i < n; i++) {
    if (cd.getUint32(p, true) !== 0x02014b50) throw new Error("That cartridge is damaged.");
    const method = cd.getUint16(p + 10, true), csize = cd.getUint32(p + 20, true);
    const nlen = cd.getUint16(p + 28, true), elen = cd.getUint16(p + 30, true), clen = cd.getUint16(p + 32, true), lho = cd.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(cd.buffer, p + 46, nlen));
    if (out[name]) throw Error("Duplicate file in cartridge: " + name);
    if (!name.endsWith("/")) out[name] = { method, csize, lho, crc: cd.getUint32(p + 16, true), size: cd.getUint32(p + 24, true) };
    p += 46 + nlen + elen + clen;
  }
  return out;
}
const TYPES = { mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf", txt: "text/plain" };
const typeOf = (name) => TYPES[(name.split(".").pop() || "").toLowerCase()] || "application/octet-stream";
const zipTable = Uint32Array.from({ length: 256 }, (_, v) => {
  for (let i = 0; i < 8; i++) v = (v >>> 1) ^ (v & 1 ? 0xedb88320 : 0);
  return v;
});
async function entryBlob(file, name, e) {
  const lh = new DataView(await file.slice(e.lho, e.lho + 30).arrayBuffer());
  const start = e.lho + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
  const raw = file.slice(start, start + e.csize);
  if (![0, 8].includes(e.method)) throw Error("Unsupported compression");
  const bytes = new Uint8Array(await (e.method === 0 ? raw : new Response(raw.stream().pipeThrough(new DecompressionStream("deflate-raw")))).arrayBuffer());
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = zipTable[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  if (bytes.length !== e.size || ((crc ^ 0xffffffff) >>> 0) !== e.crc) throw Error("Damaged file: " + name);
  return new Blob([bytes], { type: typeOf(name) });
}
function checkManifest(m) {
  if (!m || m.verger !== 1) throw new Error("That file isn't a Verger cartridge.");
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(m.id || "")) throw new Error("That cartridge has no id.");
  // A shelf alone (no steps, a collection with items) is a cartridge too: it opens on its shelf.
  const shelfItems = m.collection && Array.isArray(m.collection.sections) && m.collection.sections.some((sec) => (sec.items || []).length);
  if (m.steps == null && shelfItems) m.steps = [];
  if (!Array.isArray(m.steps) || (!m.steps.length && !shelfItems)) throw new Error("That cartridge has no steps.");
  const ids = new Set();
  for (const s of m.steps) { if (!s.id || ids.has(s.id)) throw new Error("Two steps share an id: " + s.id); ids.add(s.id); }
  m.words = Object.assign({ step: "Step", steps: "Steps", group: "Part", library: "Library", libraryTitle: "" }, m.words || {});
  m.groups = m.groups || []; m.library = m.library || []; m.pace = m.pace || "free";
  if (!["anywhere", "shelf", "nowhere"].includes(m.seek)) m.seek = m.pace === "daily" ? "shelf" : "anywhere"; // who may drag the ring and skip ahead
  if (typeof m.shelf !== "string" || !m.shelf.trim()) delete m.shelf; else m.shelf = m.shelf.trim();   // the shelf it sits on among many
  // Tracks: recordings that a step plays in a row, and that a collection lays out on a free shelf.
  m.tracks = m.tracks || [];
  const tids = new Set();
  for (const t of m.tracks) { if (!t.id || !t.src || tids.has(t.id)) throw new Error("A track needs its own id and a file: " + (t.id || "?")); tids.add(t.id); }
  const known = (list, who) => { for (const id of list || []) if (!tids.has(id)) throw new Error(`${who} plays a track that isn't there: ${id}`); };
  for (const s of m.steps) known(s.tracks, s.id);
  for (const s of m.steps) for (const pn of s.panels || []) { // guided moves: [name, line] or { name, line, note, seconds, page, advance }
    if (pn.start && !(pn.guided && Array.isArray(pn.guided.moves) && pn.guided.moves.length)) throw new Error(`${s.id}: a start panel needs guided moves`);
    for (const mv of (pn.guided && pn.guided.moves) || []) {
      if (Array.isArray(mv)) continue;
      if (!mv || !mv.name) throw new Error(`${s.id}: every move needs a name`);
      if (mv.seconds != null && !(mv.seconds > 0)) throw new Error(`${s.id}: ${mv.name} has a time that isn't a number of seconds`);
      if (mv.page && !(s.panels || []).some((x) => x.id === mv.page)) throw new Error(`${s.id}: ${mv.name} shows a page that isn't there: ${mv.page}`);
    }
  }
  // Pictures: art the cartridge carries, named by id from a step, group, track or shelf item ("picture") or the whole
  // cartridge ("cover"). One that is malformed, or a name that points at none, is left out: a picture never stops a cartridge.
  m.pictures = (Array.isArray(m.pictures) ? m.pictures : []).filter((p) => p && p.id && p.src && typeof p.src === "string");
  const pids = new Set(m.pictures.map((p) => p.id)), pic = (o) => { if (o && o.picture != null && !pids.has(o.picture)) delete o.picture; };
  if (m.cover != null && !pids.has(m.cover)) delete m.cover;
  for (const x of [...m.steps, ...m.groups, ...m.tracks]) pic(x);
  if (m.collection) {
    m.collection = Object.assign({ word: "Collection", title: "", unit: "track", units: "tracks", sections: [] }, m.collection);
    const iids = new Set();
    for (const sec of m.collection.sections) for (const it of sec.items || []) {
      if (!it.id || iids.has(it.id) || !Array.isArray(it.tracks) || !it.tracks.length) throw new Error("A collection item needs its own id and tracks: " + (it.id || "?"));
      iids.add(it.id); known(it.tracks, it.id); pic(it);
    }
  }
  return m;
}
const box = $("recover"), make = (tag,text) => dvEl(tag,"",text);
let busy = false, cancel = false, urls = [], ticket = 0;
function release() {
  ticket++;
  for (const u of urls) URL.revokeObjectURL(u);
  urls = [];
}
function screen(title) {
  box.classList.remove("copying"); release(); box.replaceChildren();
  const h = make("h2",title); h.id="recoverLabel";
  box.append(h);
  if (!box.open) box.showModal();
  box.scrollTop=0;
}
const note = text => box.append(make("p",text));
function status(text) {
  let p = box.querySelector(".rc-status");
  if (!p) { p=dvEl("p","rc-status"); p.role="status"; box.append(p); }
  p.textContent=text;
}
function button(title,action,primary=false) {
  const b = dvEl("button","btn"+(primary?" primary":""),title);
  b.onclick=async()=>{
    if (busy && !b.dataset.cancel) return;
    try { await action(); }
    catch(e) { if(e.name !== "AbortError") status(sayWhy(e)); }
  };
  box.append(b);return b;
}
function field(label,control) {
  const l=make("label",label); control.setAttribute("aria-label",label); l.append(control);box.append(l);return control;
}
function option(select,text,value) { select.add(new Option(text,value)); }
function stopped() { if(cancel) throw Error("Copy cancelled. The original is unchanged."); }
box.oncancel=e=>{if(busy){e.preventDefault();cancel=true;}};
box.onclose=()=>{box.classList.remove("copying");release();};
async function write(root,name,data) {
  const w=await (await root.getFileHandle(name,{create:true})).createWritable();
  try { await w.write(data);await w.close(); }
  catch(e) { await w.abort().catch(()=>{});throw e; }
}
async function folderProjects(root,why) {
  const choices=[];
  async function inspect(h,label,depth) {
    if(await hasFile(h,"cartridge.json")){
      const c=JSON.parse(await sourceText(h,"cartridge.json"));
      if(c.recovery)return;
      if(c.cartridge===2 || c.readings || c.workouts || await hasFile(h,c.scripts||"scripts.txt") ||
         (await sourceText(h,c.scripts||"Source/scripts.txt",""))) choices.push({h,c,label});
      return;
    }
    if(depth>2)return;
    for await(const [n,d] of h.entries())if(d.kind==="directory"&&!n.startsWith(".")){
      if(h.name==="Sources"||["Sources","Studio","Cartridges"].includes(n)||await hasFile(d,"cartridge.json"))
        await inspect(d,label+" › "+n,depth+1);
    }
  }
  await inspect(root,root.name,0);
  const desk=[];
  if(!choices.length)for await(const [n,d] of root.entries())if(d.kind==="directory"&&await DeskImport.isDesk(d))desk.push([n,d]);
  if(desk.length){
    screen("Made in the earlier Desk");
    note("Each is copied into your studio with all its takes. The old folder stays as it is.");
    for(const [n,d] of desk)button(n,async()=>{await DeskImport.take(d);box.close();});
    button("Back",start);return;
  }
  if(!choices.length)throw Error(why||"There’s no cartridge in this folder.");
  screen("An older folder");
  const pick=field("Cartridge",make("select"));
  choices.forEach(({c,label},i)=>option(pick,(c.title||c.id)+" · "+label,i));
  note((why?why+" ":"")+"Or copy one cartridge out of it, to a place you choose. The folder itself isn’t changed.");
  button("Choose where, and copy it",()=>copy(null,choices[pick.value]),true);
  button("Back",start);
}
async function start() {
  screen("Open what you have");
  const input=make("input");input.style.display="none";input.type="file";input.accept=".zip,application/zip";input.hidden=true;box.append(input);
  input.onchange=async()=>{
    const f=input.files[0];input.value="";
    if(!f)return;
    try { busy=true;status("Checking the file…");await preview(f); }
    catch(e){status("Couldn’t open this file. "+sayWhy(e)+" Nothing was changed.");}
    finally{busy=false;}
  };
  button("Open my folder",async()=>{
    const root=await showDirectoryPicker({id:"sacristan-library",mode:"readwrite"});
    // Sacristy, or one cartridge's own folder: opened where it is, nothing copied
    if(!await hasFile(root,"cartridge.json")){
      if(await DeskImport.isDesk(root)){await DeskImport.take(root);box.close();return;}
      const f=await fdFromPicked(root);
      if(f.why){await folderProjects(root,f.why);return;}
    }else if(JSON.parse(await sourceText(root,"cartridge.json")).recovery)throw Error("This folder only holds a list of titles. Choose the finished file instead.");
    state.busy=true;
    try{box.close();await begin(root);}finally{state.busy=false;}
  },true);
  note("Pick Sacristy, the folder with Studio and Cartridges in it. Everything is as you left it. A folder with one cartridge, or one made in Desk, works too.");
  button("I only have the finished file",()=>input.click());
  note("Makes a new cartridge to edit from a .verger.zip. It has the finished sound, words and pictures. Your takes aren’t in that file, and people listening to the first one keep it.");
  if(!input.isConnected)return;
  button("Bring back a safe copy",()=>{box.close();return SafeCopy.back();});
  note("From the drive you made one on, on this computer or a new one.");
  button("Close",()=>box.close());
}
// Studio v2 owns all editable content. Keep the original player IDs on recordings
// and retain only additional player fields, never a second editable manifest.
function project(m,original,files){
  const {id,title,words,steps,groups,library,collection,pace,seek,end,shelf,tracks,pictures,cover,
    verger,version,exportedAt,...extra}=m;
  const c=Whole.blank({title,shelf:shelf||""});
  Object.assign(c,{id,code:"RC",words,steps,groups,library,collection:collection||c.collection,pace,seek,end,pictures,cover,
    importedEdition:{original,files,extra,hadCollection:!!collection}});
  const assets=new Map(files.map(f=>[f.name,f])),ids=new Map();
  for(const [i,t] of tracks.entries()){
    const id="r-"+String(i+1).padStart(4,"0");ids.set(t.id,id);
    const {title,date,picture,...track}=t;
    const f=assets.get(t.src);
    if(!f?.size)throw Error("Missing or empty audio for "+(title||t.id));
    c.recordings.push({id,file:f.file,title:title||String(t.id),date,picture,track,imported:true});
  }
  for(const row of [...steps,...c.collection.sections.flatMap(s=>s.items||[])])
    if(row.tracks)row.tracks=row.tracks.map(id=>ids.get(id));
  c.next.r=tracks.length+1;
  validate(c,true);
  return c;
}
function validate(c,initial=false){
  if(c.id===c.importedEdition.original)throw Error("The Studio copy must keep its separate edition ID.");
  const errors=Whole.check(c).errors;
  if(errors.length)throw Error("Sacristan can’t hold everything in it, so it left it alone. "+errors[0]);
  const m=manifest(c);
  const paths=new Set(c.importedEdition.files.map(f=>f.name));
  const need=src=>{if(src&&!paths.has(src))throw Error("Missing media: "+src);};
  for(const t of m.tracks)need(t.src);
  for(const p of m.pictures){need(p.src);need(p.square);}
  for(const s of m.steps)need(s.audio);
  for(const p of [...m.library,...m.steps,...m.steps.flatMap(x=>x.panels||[])])
    for(const b of p.blocks||[])if(initial&&["image","file"].includes(b.t)&&b.src?.startsWith("pages/"))need(b.src);
  checkManifest(m);
}
function manifest(c){
  const {id,title,words,steps,groups,library,collection,pace,seek,end,shelf,pictures,cover}=c;
  const m=structuredClone({...c.importedEdition.extra,verger:1,id,title,words,steps,groups,library,collection,pace,seek,end,shelf,pictures,cover});
  if(!c.importedEdition.hadCollection&&!collection.sections.length)delete m.collection;
  const ids=new Map();
  m.tracks=c.recordings.map(r=>{
    if(!r.track?.src)throw Error("A track has no imported media: "+r.title);
    ids.set(r.id,r.track.id);
    return {...r.track,title:r.title,date:r.date,picture:r.picture};
  });
  for(const row of [...m.steps,...(m.collection?.sections||[]).flatMap(s=>s.items||[])])
    if(row.tracks)row.tracks=row.tracks.map(id=>ids.get(id));
  return m;
}
function phone(c){
  const root=state.root;
  const files=new Map(c.importedEdition.files.map(f=>[f.name,()=>olFileAt(f.file,root)]));
  pagePreview(manifest(c),files);
  return {manifest:manifest(c),files};
}
async function preview(file) {
  const entries=await readZip(file),v=entries["verger.json"];
  if(!v||v.size>33554432)throw Error("That file isn't a cartridge.");
  const raw=JSON.parse(await (await entryBlob(file,"verger.json",v)).text());
  if(raw.verger!==1)throw Error("It was made for a newer Verger than this Sacristan knows. Reload Sacristan and try again.");
  const ids=new Set();
  for(const p of raw.pictures||[]){
    if(!p?.id||!p.src||ids.has(p.id))throw Error("One of its pictures is damaged.");
    ids.add(p.id);
  }
  for(const ref of [raw.cover,...[...(raw.steps||[]),...(raw.groups||[]),...(raw.tracks||[]),...(raw.collection?.sections||[]).flatMap(s=>s.items||[])].map(o=>o.picture)])
    if(ref && !ids.has(ref))throw Error("One of its pictures is missing: "+ref+".");
  if(raw.seek&&!["shelf","anywhere","nowhere"].includes(raw.seek))throw Error("It has a setting this Sacristan doesn’t know. Reload Sacristan and try again.");
  const m=checkManifest(raw);
  if(!m.title||!m.tracks.length||m.steps.some(s=>s.workout||s.audio))throw Error("It’s a written script or a training program. Those can only be changed from the Studio folder they were made in.");
  const original=m.id,token=crypto.randomUUID();
  const missingCredits=m.pictures.filter(p=>!p.licence||!p.source).length;
  m.id="copy-"+token;
  const files=[],audio=new Set(m.tracks.map(t=>t.src)),pageNames=new Set();
  for(const [name,e] of Object.entries(entries)){
    if(name==="verger.json"||/^(Made by hand|__MACOSX)\//i.test(name))continue;
    if(/(^|\/)\.\.?(\/|$)|^\/|[\\\x00]/.test(name)||![0,8].includes(e.method))throw Error("It holds a file that can’t be opened safely.");
    const ext=name.match(/\.[a-z0-9]{1,8}$/i)?.[0]||".bin";
    let file=(audio.has(name)?"Recordings":"Source")+"/Recovered/"+files.length+ext;
    if(name.startsWith("pages/")){
      const key=name.normalize("NFC").toLowerCase();
      if(name.split("/").length!==2||pageNames.has(key))throw Error("Two of its page files share a name: "+name+".");
      pageNames.add(key);file="Source/"+name;
    }
    files.push({name,file,crc:e.crc,size:e.size});
  }
  const available=new Set(files.map(x=>x.name));
  for(const path of [...audio,...m.steps.map(s=>s.audio),...m.pictures.flatMap(p=>[p.src,p.square])].filter(Boolean))if(!available.has(path))throw Error("It’s incomplete: "+path+" is missing. Find a complete copy of the file.");
  const c=project(m,original,files);
  screen(m.title);
  note([m.tracks.length+" tracks",m.steps.length+" readings",m.pictures.length+" pictures",files.length+" files",Math.ceil(files.reduce((n,f)=>n+f.size,0)/1048576)+" MB",m.pace].join(" · "));
  note("It comes in as a new cartridge, apart from the first: the sound just as it is, the words, the order, the shelf and the pictures. Your takes and anyone’s place aren’t in a finished file.");
  if(missingCredits)note(missingCredits+(missingCredits===1?" picture doesn’t":" pictures don’t")+" say where it’s from. Check before you share it widely.");
  note(state.lib?"It goes in your studio, beside the others. The file itself isn’t changed.":"Next, choose where to keep it, like Documents. The file itself isn’t changed.");
  button("Make it a cartridge I can edit",()=>copy({file,entries,c}),true);
  button("Cancel",start);
}
async function copy(zip,legacy) {
  const inside=zip&&state.lib&&await fdOk(state.lib,false)?state.lib:null;   // the studio that's open takes it in
  const parent=inside?await inside.getDirectoryHandle("Sources"):await showDirectoryPicker({mode:"readwrite"});
  if(legacy && await legacy.h.resolve(parent)!==null)throw Error("Choose a place outside that folder.");
  const base=(Whole.safe(zip?.c.title||legacy.c.title||"")||"Cartridge").slice(0,60)+" (from its file)";
  let name=base;for(let k=2;await hasDir(parent,name);k++)name=base+" "+k;
  const home=await parent.getDirectoryHandle(name,{create:true});
  let root=home,studio,out;
  let committed=false;
  busy=true;cancel=false;screen("Copying “"+(zip?.c.title||legacy.c.title)+"”");
  box.classList.add("copying");
  note("Going into "+(inside?libName()+" › Sources › ":parent.name+" › ")+name+".");
  button("Cancel copy",()=>{cancel=true;}).dataset.cancel="1";
  box.querySelector("[data-cancel]").focus();
  try{
    if(zip){
      if(!inside){
        studio=await home.getDirectoryHandle(FD.studio,{create:true});
        out=await home.getDirectoryHandle(FD.out,{create:true});
        await fdWrite(studio,"READ ME FIRST.txt",STUDIO_README);
        await whInboxDir(studio);
        root=await (await studio.getDirectoryHandle("Sources",{create:true})).getDirectoryHandle(name,{create:true});
      }
      const dirs=new Map();
      for(const [i,f] of zip.c.importedEdition.files.entries()){
        stopped();status("Copying "+(i+1)+" of "+zip.c.importedEdition.files.length+"…");
        const [base,sub,file]=f.file.split("/");
        if(!dirs.has(base+sub))dirs.set(base+sub,await (await root.getDirectoryHandle(base,{create:true})).getDirectoryHandle(sub,{create:true}));
        await write(dirs.get(base+sub),file,await entryBlob(zip.file,f.name,zip.entries[f.name]));
      }
    }else{
      async function clone(src,dst){
        for await(const [n,h] of src.entries()){
          stopped();if(src===legacy.h&&n==="cartridge.json")continue;
          status("Copying "+n);
          if(h.kind==="directory")await clone(h,await dst.getDirectoryHandle(n,{create:true}));
          else await write(dst,n,await h.getFile());
        }
      }
      await clone(legacy.h,root);
    }
    if(zip){
      validate(zip.c);
      for(const f of zip.c.importedEdition.files){
        stopped();
        if((await sourceFile(root,f.file)).size!==f.size)throw Error("Incomplete copy: "+f.name);
      }
    }
    stopped();box.querySelector("button").disabled=true;
    await write(root,"cartridge.json",JSON.stringify(zip?.c||legacy.c,null,2));
    committed=true;
    if(zip){
      validate(JSON.parse(await sourceText(root,"cartridge.json")));
      status("Opening “"+zip.c.title+"”…");
      ++olCardsAt;
      $("cartPick").classList.add("hidden");
      $("hmDetail").replaceChildren();
      $("resumeBtn").classList.add("hidden");
      if(!inside)await fdUseHome({home,lib:studio,out});
      if(!await openCartridge(root))throw Error($("cartErr").textContent);
      await openCartPage();
      box.close();
      const heading=$("dvSheet").querySelector("h1")||$("dvSheet");
      heading.tabIndex=-1; heading.focus({preventScroll:true});
    }else {box.close();await begin(root);}
  }catch(e){
    if(!committed)await parent.removeEntry(name,{recursive:true}).catch(()=>{});
    busy=false;await start();status((committed?"Copy saved in "+name+". ":"")+sayWhy(e));
  }finally{busy=false;}
}
async function pack(){
  if(whv.busy||state.busy)return;
  whv.busy=state.busy=true;
  const c=WH.cart, root=state.root;
  let w;
  const report=t=>{$("dvState").textContent=t;};
  try{
    report("Checking the saved reading plan…");
    validate(c);
    const m=manifest(c), assets=c.importedEdition.files.slice();
    if(JSON.stringify(JSON.parse(await sourceText(root,"cartridge.json")))!==JSON.stringify(c))throw Error("The source changed. Reopen before exporting.");
    const paths=new Set(assets.map(f=>f.name));
    for(const x of [...m.steps,...m.library,...m.steps.flatMap(s=>s.panels||[])])
      for(const b of x.blocks||[])if(["file","image"].includes(b.t)&&b.src?.startsWith("pages/")&&!paths.has(b.src)){
        paths.add(b.src);assets.push({name:b.src,file:"Source/"+b.src});
      }
    m.exportedAt=new Date().toISOString();m.version=m.exportedAt.slice(0,10);
    const dest=await fdFin()||await dir("Finished");
    const entries=[];let off=0;
    w=await beginEdition(dest,{count:m.tracks.length,unit:"imported tracks"});const name=DISC_NAME;
    async function add(name,bytes,expected){
      const crc=Finish.crcEnd(Finish.crc32(bytes)),size=bytes.length;
      if(expected!=null&&crc!==expected)throw Error("Changed media. Check "+name);
      if(off+size>4100000000||entries.length>=65534)throw Error("It would be over 4 GB, too large for a phone to read.");
      entries.push({name,crc,csize:size,size,method:0,off});
      const h=Finish.zipLocal(name,crc,size,size,0);
      await w.write(h);await w.write(bytes);off+=h.length+size;
    }
    await add("verger.json",new TextEncoder().encode(JSON.stringify(m)));
    for(const f of assets){
      if(entries.length%10===1)report("Packing "+entries.length+" of "+assets.length+" files…");
      await add(f.name,new Uint8Array(await (await sourceFile(root,f.file)).arrayBuffer()),f.crc);
    }
    for(const part of Finish.zipCentral(entries,off))await w.write(part);
    await w.close();w=null;
    whvRender();toast("Packed "+name);
  }catch(e){if(w)await w.abort().catch(()=>{});olBar("Could not confirm export. "+sayWhy(e),{buttons:[{text:"Retry",go:pack}]});}
  finally{whv.busy=state.busy=false;}
}
function pictures(sh,editIndex=null,query="") {
  const c=whvCopy(),targets=[{obj:c,key:"cover",label:"Cover"}];
  const list=(rows,label)=>{for(const obj of rows)targets.push({obj,key:"picture",label:label+" · "+obj.title});};
  list(c.steps,"Reading");list(c.groups,"Group");
  for(const s of c.collection.sections)list(s.items||[],s.title||"Book");
  list(c.recordings,"Track");
  // Match Verger stepArt for reading headers. An item's detail shows only
  // its assigned plate, even when playback can fall back to a track or cover.
  const records=new Map(c.recordings.map(r=>[r.id,r]));
  const art=new Map(c.pictures.map(p=>[p.id,p]));
  const assets=new Map(c.importedEdition.files.map(f=>[f.name,f.file]));
  function resolve(t,choice=t.obj[t.key]){
    const o=t.obj,reading=c.steps.includes(o),book=!!o.tracks&&!reading;
    const track=reading?o.tracks?.map(id=>records.get(id)).find(r=>art.has(r?.picture)):book?records.get(o.tracks[0]):null;
    const group=reading?c.groups.find(g=>g.id===o.group):null;
    const location=o===c?"Cartridge cover":reading?"Today and reading detail":book?(choice?"Book detail and playback":"First track playback · no book plate"):o.track?"Track playback unless overridden":"Reading headers without their own or track artwork";
    const fallback=art.has(track?.picture)?track:art.has(group?.picture)?group:null;
    const id=choice||(o!==c&&(fallback?.picture||c.cover));
    return {pic:art.get(id),location,origin:choice?"Assigned here":id?"Inherited from "+(fallback?.title||"cover"):"No picture"};
  }
  if(editIndex==null){
    sh.append(make("h1","Pictures"),dvEl("p","guide","Preview only. Choose Edit artwork to change an assignment."));
    const search=dvEl("input","dv-input");search.type="search";search.placeholder="Find a reading, book, track or picture";search.setAttribute("aria-label","Find artwork");
    search.value=query;
    const line=dvEl("p","meta");line.setAttribute("role","status");
    const rows=make("div"),more=dvEl("button","btn","Show more");
    let limit=12;
    function draw(){
      release();const seq=ticket;rows.replaceChildren();
      const q=search.value.trim().toLowerCase();
      const matches=targets.map((t,i)=>({t,i,...resolve(t)})).filter(x=>!q||[x.t.label,x.pic?.title,x.origin,x.t.obj.label,x.t.obj.id].join(" ").toLowerCase().includes(q));
      line.textContent=matches.length+(matches.length===1?" match":" matches")+" · showing "+Math.min(limit,matches.length);
      more.hidden=matches.length<=limit;
      for(const {t,i,pic,location,origin} of matches.slice(0,limit)){
        const row=dvEl("div","artReview"),img=make("img"),text=make("div"),edit=dvEl("button","btn small","Edit artwork");
        const title=t.label+(t.obj.label?" · "+t.obj.label:t.obj.id&&i?" · "+t.obj.id:"");
        const status=dvEl("p","meta",[location,origin,pic?.title||pic?.id].filter(Boolean).join(" · "));
        text.append(make("strong",title),status);
        if(pic)text.append(dvEl("p","muted small",[pic.artist,pic.source||"Source not supplied",pic.licence||"Licence not supplied"].filter(Boolean).join(" · ")));
        edit.dataset.target=i;edit.onclick=()=>{release();sh.replaceChildren();pictures(sh,i,search.value);sh.querySelector('[aria-label="Picture"]').focus()};
        img.alt=pic?.alt||pic?.title||"";img.hidden=true;
        row.append(img,text,edit);rows.append(row);
        if(!pic)continue;
        const missing=()=>{if(seq===ticket){status.textContent+=" · Picture file unavailable";img.hidden=true}};
        const file=assets.get(pic.square)||assets.get(pic.src);
        if(!file){missing();continue;}
        sourceFile(state.root,file).then(blob=>{
          if(seq!==ticket||!row.isConnected)return;
          const url=URL.createObjectURL(blob);urls.push(url);img.onerror=missing;img.src=url;img.hidden=false;
        }).catch(missing);
      }
    }
    search.oninput=()=>{limit=12;draw()};
    more.onclick=()=>{const n=limit;limit+=12;draw();rows.querySelectorAll("button")[n]?.focus()};
    sh.append(search,line,rows,more);draw();return;
  }
  const back=dvEl("button","btn small","Back to pictures");
  back.onclick=()=>{release();sh.replaceChildren();pictures(sh,null,query);(sh.querySelector('[data-target="'+editIndex+'"]')||sh.querySelector("input")).focus()};
  sh.append(back);
  sh.append(make("h1","Pictures"),dvEl("p","meta","Assign an existing illustration or add a picture for a reading, book or track."));
  const section=dvSection(sh,"Artwork",true);
  const field=(text,el)=>{const l=dvEl("label","edlabel",text);el.className="dv-input";el.setAttribute("aria-label",text);l.append(el);section.append(l);return el;};
  const where=field("Artwork for",make("select"));targets.forEach((t,i)=>option(where,t.label,i));
  const pic=field("Picture",make("select"));option(pic,"Use default","");
  const add=p=>option(pic,(p.title||p.caption||p.id)+" · "+p.id,p.id);
  c.pictures.forEach(add);
  const image=make("img"),info=make("p");image.style.cssText="max-width:100%;max-height:260px";const frame=make("div");
  frame.style.cssText="height:260px;display:grid;place-items:center;overflow:hidden";
  frame.append(image);section.append(frame,info);
  info.role="status";
  const input=field("Add a picture",make("input"));input.type="file";input.accept="image/jpeg,image/png,image/webp";
  const source=field("New picture source",make("input")),rights=field("Licence or permission",make("input"));
  const save=dvEl("button","btn primary","Save picture");section.append(save);
  const selected=()=>targets[+where.value];
  async function paint(){
    release();const seq=ticket,{obj,key}=selected();
    const p=resolve(selected(),pic.value).pic;
    image.hidden=true;
    info.textContent=p?(pic.value?"":"Default · ")+(p.title||p.id)+" · "+(p.artist||p.source||""):"No artwork";
    source.parentElement.hidden=rights.parentElement.hidden=!input.files.length;
    if(!p)return;
    const f=c.importedEdition.files.find(f=>f.name===p.src);
    const blob=await sourceFile(state.root,f.file);if(seq!==ticket||!image.isConnected)return;
    const url=URL.createObjectURL(blob);urls.push(url);image.src=url;image.alt=p.title||"Artwork";image.hidden=false;
  }
  where.onchange=()=>{const {obj,key}=selected();pic.value=obj[key]||"";input.value="";paint().catch(e=>toast(sayWhy(e)));};
  pic.onchange=()=>{input.value="";paint().catch(e=>toast(sayWhy(e)));};
  input.onchange=()=>{const f=input.files[0];if(!f)return;release();const u=URL.createObjectURL(f);urls.push(u);image.src=u;image.hidden=false;info.textContent="New picture · "+f.name;source.parentElement.hidden=rights.parentElement.hidden=false;};
  where.value=String(editIndex);where.onchange();
  save.onclick=async()=>{
    if(whv.busy||state.busy)return;
    const {obj,key}=selected(),f=input.files[0];save.disabled=true;
    try{
      if(f){
        if(!source.value.trim()||!rights.value.trim())throw Error("Add the picture source and licence before saving.");
        const id="art-"+crypto.randomUUID(),made=await picMake(f,null,1,"color");
        if(!sh.contains(save))return;
        const p={id,title:f.name.replace(/\.[^.]+$/,""),source:source.value.trim(),licence:rights.value.trim(),src:"pictures/"+id+".jpg",square:"pictures/"+id+"-square.jpg"};
        for(const [name,blob] of [[p.src,made.full],[p.square,made.square]]){
          const file="Source/Recovered/"+name.split("/").pop();
          await writeFile(file,blob);c.importedEdition.files.push({name,file,size:blob.size,crc:Finish.crcEnd(Finish.crc32(new Uint8Array(await blob.arrayBuffer())))});
        }
        c.pictures.push(p);obj[key]=id;
      }else if(pic.value)obj[key]=pic.value;else delete obj[key];
      if(!sh.contains(save))return;
      const why=await whvSave(c);if(why)throw Error(why);
      const at=where.value;whvRender();(sh.querySelector('[data-target="'+at+'"]')||sh.querySelector("input"))?.focus();
    }catch(e){info.textContent=sayWhy(e);}finally{save.disabled=false;}
  };
}
$("recoverOpen").onclick=start;
return {validate,phone,pack,pictures,release};
})();
