// Read a cartridge without switching the open editor or borrowing its mutable caches.
async function sourceFile(root, path) {
  const parts = path.split("/"), name = parts.pop();
  for (const part of parts) root = await root.getDirectoryHandle(part);
  return (await root.getFileHandle(name)).getFile();
}
async function sourceText(root, path, fallback) {
  try {
    const text = new TextDecoder().decode(await (await sourceFile(root,path)).arrayBuffer());
    return fallback !== undefined && !text.trim() ? fallback : text;   // empty: cut off before it was ever written
  }
  catch (error) { if (fallback !== undefined && missingFile(error)) return fallback; throw error; }
}
const receiptPath = "Finished/listening-copy.json";
async function receipt(root) { return JSON.parse(await sourceText(root,receiptPath,"{}")); }

// A compact revision of the editable files, selected takes and committed finish results.
// Ignore history, reports, generated playlists and the receipt itself.
async function sourceRevision(root) {
  const files = [];
  async function walk(folder, base) {
    for await (const [name,h] of folder.entries()) {
      if (name.startsWith(".") || ["Older versions","Set aside","_imports"].includes(name)) continue;
      const path = base + name;
      if (h.kind === "directory") {
        if (base || ["Source","takes","Recordings","Chapters"].includes(name)) await walk(h,path + "/");
      } else if ((!base && name === "cartridge.json") || (base && (!base.startsWith("takes/") || name === "manifest.json"))) {
        const f = await h.getFile();
        files.push([path,f.size,f.lastModified]);
      }
    }
  }
  await walk(root,"");
  const finished = JSON.parse(await sourceText(root,"Finished/finished.json","{}"));
  return Cartridge.sha1(JSON.stringify([files.sort(),finished]));
}
async function editionInfo(root) {
  const { pending, last } = await receipt(root);
  let current = false, present = false, label = "Not packed yet", brief = label;
  if (last) {
    const out = state.lib ? state.out : await root.getDirectoryHandle("Finished");
    const f = out && await sourceFile(out,last.name).catch(() => null);
    present = f && f.size === last.bytes && f.lastModified === last.modified;
    current = !pending && present && last.rev === await sourceRevision(root);
    const partial = last.count < last.total || last.waiting > 0;
    const packed = last.count < last.total ? last.count + " of " + last.total + " recordings packed" :
      last.count === 1 && /s$/.test(last.unit || "") ? "1 " + last.unit.slice(0, -1) + " packed" : last.count + " " + last.unit + " packed";
    brief = (current ? (partial ? "Partly packed" : "Up to date") : present ? "Changed since it was packed" : "The packed file has moved or changed") +
      (last.count == null ? "" : " · " + packed) + " · " + new Date(last.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
    label = brief + " · " + last.path;
  }
  if (pending) { brief = "Packing was interrupted. Pack again before sharing."; label = brief + " " + label; }
  return { current, present: !!present, label, brief, last, pending };
}
/* Where a cartridge stands for whoever it's for, in one word beside its name, on Home and on its own page. A cartridge
   is a Draft until every recording in it is packed and nothing has changed since; only then is it Ready to share.
   waits: something is still to be recorded, finished or put right, whatever the packed file holds. */
function standing(copy, waits = false) {
  const { last } = copy;
  if (copy.pending) return { cls: "warn", text: "Don't share yet", why: "Packing stopped part way. Pack it again." };
  if (!last) return { cls: "", text: "Draft", why: "Nothing has been packed, so there's no file to share yet." };
  if (!copy.present) return { cls: "warn", text: "Pack it again", why: "The packed file isn't where it was, or isn't the one that was packed." };
  if (!copy.current) return { cls: "warn", text: "Changed since packed", why: "The file in Cartridges is the earlier one. Pack it again to share what's new." };
  if (last.count < last.total) return { cls: "warn", text: `In part: ${last.count} of ${last.total}`, why: "The packed file works, and holds what's finished so far." };
  if (last.waiting > 0 || waits) return { cls: "warn", text: "In part", why: "The packed file works, and holds what's finished so far." };
  return { cls: "ok", text: "Ready to share", why: `Everything is in it: ${last.path}` };
}
function standingEl(copy, waits) { const s = standing(copy, waits), el = dvEl("span", "stand " + s.cls, s.text); el.title = s.why; return el; }
// Beside the open cartridge's name. shell.js paints the name again on each screen, and this with it.
let standNow = null;
function showStanding(copy) {
  const name = $("dvName"); if (!name) return; standNow = { root: state.root, copy };
  name.querySelector(".stand")?.remove();
  let waits = false;
  if (state.whole && WH.cart && !WH.cart.importedEdition) waits = (WH.cart.recordings || []).some((r) => r.draft || (WH.log && WH.files && !whIsDone(r)));
  else if (state.readings && RD.r) waits = RD.r.errors.length > 0 || (!!RD.log && RD.r.recordings.some((rec) => !rdIsDone(rec)));
  name.append(standingEl(copy, waits));
}
// The File snapshot from this tab's most recent successful write: it becomes unreadable when the file changes.
// After a reload there is none, and the packed file is opened only if its size and time are exactly the receipt's.
let recentPack;
async function beginEdition(fin, details = {}, outputName) {
  const root = state.root;
  if (!outputName) outputName = DISC_NAME = await ownName(fin, DISC_NAME, CART.id, (await receipt(state.root)).last);
  const { last } = await receipt(root), rev = await sourceRevision(root);
  if (state.root !== root) throw Error("Cartridge changed. Open it again before packing.");
  const name = outputName, path = (state.lib ? outName() : state.root.name + " › Finished") + " › " + name;
  const fh = await fin.getFileHandle(name,{create:true});
  const writable = await fh.createWritable({mode:"exclusive"});
  try { await writeJSON(receiptPath,{last,pending:{name,at:new Date().toISOString()}}); }
  catch (error) { await writable.abort(); throw error; }
  return {
    write: data => writable.write(data), abort: () => writable.abort(),
    async close() {
      if (state.root !== root || rev !== await sourceRevision(root)) throw Error("Source changed while packing. Pack it again.");
      await writable.close();
      try {
        const file = await fh.getFile();
        const last={...details,name,path,rev,bytes:file.size,modified:file.lastModified,at:new Date().toISOString()};
        await writeJSON(receiptPath,{last});
        recentPack={root,file,last};
      } catch { throw Error("ZIP written but its receipt could not be saved. Check " + path + " before sharing."); }
    }
  };
}

async function workSummary(root,cj) {
  if (cj.importedEdition) {
    const copy=await editionInfo(root);
    return {line:cj.recordings.length+" imported tracks",next:copy.current?"Resume editing":"Pack the cartridge",copy};
  }
  const copy = await editionInfo(root);
  let line = "", next = "", resume;
  if (await hasFile(root,"pending-edit.json")) return {line:"Edit interrupted",next:"Open to recover",copy,waits:true};
  if (cj.readings || Whole.is(cj)) {
    const log = JSON.parse(await sourceText(root,"Finished/finished.json","{}"));
    let rows, folder = plainMP3s(cj.title);
    if (cj.readings) {
      const R = cj.readings, text = {};
      for (const key of ["books","plan","lists","splits"]) text[key] = R[key] ? await sourceText(root,R[key],"") : "";
      let dir = root;
      for (const n of R.recordings.split("/")) dir = await dir.getDirectoryHandle(n);
      folder = plainMP3s(R.outputTitle || cj.title);
      const result = Readings.resolve(cj,text,await rdBookFiles(root,R,await rdList(dir,R.recordings,false)));
      if (result.errors.length) next = "Check the reading plan";
      rows = result.recordings.map(rec => [rec.key,rdSig(rec)]);
    } else {
      folder = log.mp3s || folder;
      const waits = (cj.recordings || []).filter(r => r.draft);
      if (waits.length) { line += ` · ${waits.length} to record`; next = "Record · " + waits[0].title; }
      rows = await Promise.all((cj.recordings || []).filter(r => !r.draft).map(async r => {
        const { f } = await whFileOf(r,root);
        return [r.id,f && whSig(r,f)];
      }));
    }
    let done = 0;
    for (const [id,sig] of rows) {
      const e = log.recordings?.[id];
      if (!sig || !e || e.error || e.sig !== sig) continue;
      const valid = await Promise.all(e.pieces.map(async p => (await sourceFile(root,[folder,...p.place].join("/")).catch(() => null))?.size === p.bytes));
      if (valid.every(Boolean)) done++;
    }
    line += ` · ${done} of ${fmtRecs(rows.length)} finished`;

    if (!rows.length) next ||= "File recordings";
    else if (rows.length > done) next ||= "Finish " + (rows.length - done) + " recordings";
  } else if (cj.workouts) {
    const program = await Workouts.build(cj,path => sourceText(root,path,null));
    line += " · " + program.manifest.steps.length + " training days";
  } else {
    const days = (await Cartridge.fromFolder(root)).data.days;
    const audio = days.filter(d => d.parts);
    let finished = 0, ready = 0, missing;
    for (const d of audio) {
      const m = JSON.parse(await sourceText(root,manPath(d),"null"));
      if (!m || !partsOf(d).every(p => m.parts[p.id]?.keep)) { missing ||= d; continue; }
      const path = finishedPath(d);
      const mp3 = m.finishedAt && (!m.qc?.mp3 || m.qc.mp3 === path) && await sourceFile(root,path).catch(() => null);
      if (mp3 && m.qc?.finishVersion >= Finish.VERSION && mp3.size && (!m.qc.bytes || mp3.size === m.qc.bytes)) finished++;
      else ready++;
    }
    line += audio.length ? ` · ${finished} of ${audio.length} finished` : ` · ${days.length} to read`;
    if (missing) next = "Record or import · " + missing.theme;
    else if (ready) next = "Finish " + ready;
    const saved = await kv.get("editing:" + cj.id).catch(() => null);
    const day = days.find(d => (cj.stepIds?.[d.id] || d.id) === saved?.id);
    if (day) resume = {id:saved.id,title:day.theme};
  }
  const waits = !!next;   // something besides packing it
  if (!copy.current) next ||= "Pack the cartridge";
  return {line:line.replace(/^ · /, ""),next,copy,resume,waits};
}
const packButton = (host) => { const id = {whCard:"whGo",rdCard:"rdGo",wkDays:"wkPack"}[host?.id]; return id ? $(id) : null; };
function offerVerger(note,root,copy) {
  if(!copy.current || !/^https?:$/.test(location.protocol) || window.top!==window)return;
  const mine=()=>recentPack?.root===root && recentPack.last.at===copy.last.at ? recentPack : null;
  const packedFile=async()=>{
    if(mine())return mine().file;
    const f=await sourceFile(state.lib ? state.out : await root.getDirectoryHandle("Finished"),copy.last.name);
    if(f.size!==copy.last.bytes || f.lastModified!==copy.last.modified)throw Error();
    return f;
  };
  const b=dvEl("button","btn","Open in Verger");
  if(note.parentNode===$("dvSheet") && dv.built)b.classList.add("primary");
  const again=packButton(note.parentNode);   // packed: hearing it comes before packing it again
  if(again){b.classList.add("primary");again.classList.remove("primary");}
  const reason=dvEl("span");reason.role="status";
  function fallback(){
    b.classList.remove("primary");b.textContent="Launch Verger";
    reason.textContent="In Verger, press Load a cartridge and pick the ZIP.";
    b.disabled=false;
    b.onclick=()=>window.open("../verger/","_blank","noopener");
  }
  note.append(b,reason);
  b.onclick=()=>{
    const target=window.open("about:blank","_blank");
    if(!target){fallback();return;}
    b.disabled=true;
    const token=crypto.randomUUID();
    const origin=location.origin;
    const timeout=setTimeout(()=>{stop();fallback();},15000);
    function stop(){clearTimeout(timeout);window.removeEventListener("message",ready);b.disabled=false;}
    async function ready(e){
      if(e.origin!==origin||e.source!==target||e.data?.studioReady!==token)return;
      stop();
      try{
        const now=await editionInfo(root);
        if(root!==state.root||!note.isConnected||!now.current||now.last.at!==copy.last.at||state.busy)throw Error();
        const file=await packedFile();
        await file.slice(0,1).arrayBuffer();
        target.postMessage({studioCopy:token,file},origin);
      }catch{
        target.postMessage({studioCopy:token},origin);
        fallback();
      }
    }
    window.addEventListener("message",ready);
    target.location.replace("../verger/?studio="+token);
  };
}
function showEdition(host) {
  const note = dvEl("p","edition-note");
  packButton(host)?.classList.add("primary");
  host.querySelector(".edition-note")?.remove(); const actions=host.querySelector(".step-actions");
  if(actions)actions.after(note);else host.prepend(note);
  const root=state.root;
  editionInfo(root).then(copy => { if(state.root!==root)return; showStanding(copy); if(!note.isConnected)return;
    if (!copy.last && !copy.pending && host.querySelector(".step-actions, .dv-slots") && !DAYS.some(d => state.manifests[d.id]?.finishedAt)) note.remove();
    else {
      note.append(dvEl("span","",copy.label));
      offerVerger(note,root,copy);
    } }).catch(() => { note.textContent = "Check export history before sharing."; });
}
async function finishLanes(workers,lane,model) {
  const jobs = (workers.length ? workers : [null]).map(w => lane(w).catch(error => { model.stop = true; throw error; }));
  const failed = (await Promise.allSettled(jobs)).find(result => result.status === "rejected");
  if (failed) throw failed.reason;
}
let logTail = Promise.resolve();
function saveFinished(log) {
  const snapshot = JSON.stringify(log,null,2);
  const job = logTail.then(() => writeFile("Finished/finished.json",snapshot));
  logTail = job.catch(() => {});
  return job;
}
function qualityAdvice(log) {
  const items = Object.values(log.recordings).filter(e => e.qc?.warnings?.some(w => /cut off/i.test(w)));
  return items.length ? " Review possible cut-off endings before sharing. Preview " + items.map(e => e.pieces[0].title || e.source).join(", ") + "." : "";
}

// The id of the cartridge inside a packed file: its first entry is always verger.json. "" for one that isn't a cartridge, null for one that can't be read.
async function packedId(file) {
  try {
    const head = new DataView(await file.slice(0, 30).arrayBuffer()); if (head.getUint32(0, true) !== 0x04034b50) return "";
    const method = head.getUint16(8, true), size = head.getUint32(18, true), at = 30 + head.getUint16(26, true) + head.getUint16(28, true);
    if (new TextDecoder().decode(await file.slice(30, 30 + head.getUint16(26, true)).arrayBuffer()) !== "verger.json" || !size) return "";
    const body = file.slice(at, at + size), text = await new Response(method ? body.stream().pipeThrough(new DecompressionStream("deflate-raw")) : body).text();
    return JSON.parse(text).id || "";
  } catch (e) { return null; }
}
// Two cartridges can have one title. Each keeps its own packed file: the second is "Stories 2.verger.zip", every time.
async function ownName(fin, name, id, last) {
  const base = name.replace(/\.verger\.zip$/i, "");
  // the file it was packed as last time is its own, whatever has happened to the other one since
  if (last?.name && last.name.startsWith(base) && /^( \d+)?\.verger\.zip$/i.test(last.name.slice(base.length))) {
    const f = await sourceFile(fin, last.name).catch(() => null), whose = f && f.size ? await packedId(f) : "";
    if (f && (whose === id || whose === null && f.size === last.bytes && f.lastModified === last.modified)) return last.name;
  }
  for (let k = 1; ; k++) {
    const n = k === 1 ? name : `${base} ${k}.verger.zip`, f = await sourceFile(fin, n).catch(() => null);
    const other = f && f.size ? await packedId(f) : "";
    if (other === "" || other === id) return n;   // null: it can't be read just now, so it may be another's
  }
}

async function protectRenamedCopy(fin,cart){
  if(await hasFile(fin,DISC_NAME)) {
    const last=(await receipt(state.root)).last, f=await sourceFile(fin,DISC_NAME);
    if(last?.name!==DISC_NAME || last.modified!==f.lastModified || last.bytes!==f.size)
      DISC_NAME=cartFile(cart).replace(/\.verger\.zip$/," - "+crypto.randomUUID().slice(0,8)+".verger.zip");
  }
}
