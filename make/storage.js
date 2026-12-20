// The source directory is the backup unit. Only directory handles live in browser storage.
const folders=new WeakMap(),picturesOnDisk=new Map(),committed=new WeakMap(),pending=new Set()
let saving=Promise.resolve(),failedSave=false,blocked=false
const uuid=()=>crypto.randomUUID()
const safeTitle=s=>s.replace(/[\\/:*?"<>|\x00-\x1f]/g,' ').trim().slice(0,72)||'Untitled'
function message(s){const el=document.getElementById('disk');el.textContent=s;el.classList.toggle('unsaved',s.startsWith('Unsaved'))}
function warn(e){
 if(e.name==='AbortError')return
 pop('Could not finish','<p role=alert>'+esc(e.message||e)+'</p>'+btn('Close','modal.close()'))
}
async function diskWrite(dir,name,data){
 const h=await dir.getFileHandle(name,{create:true}),out=await h.createWritable()
 try{await out.write(data);await out.close()}catch(e){try{await out.abort()}catch{}throw e}
 return h.getFile()
}
async function readFile(dir,name){return (await dir.getFileHandle(name)).getFile()}
async function historyDB(){
 return new Promise((resolve,reject)=>{
 const r=indexedDB.open('sacristan-desk',1)
 r.onupgradeneeded=()=>r.result.createObjectStore('recent')
 r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
 })
}
let recent=[]
async function remember(w){
 try{
 const db=await historyDB(),tx=db.transaction('recent','readwrite')
 tx.objectStore('recent').put({title:w.title,dir:folders.get(w),uid:w.uid,at:Date.now()},w.uid)
 await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=no})
 db.close()
 }catch{message('Open the project folder to return. Browser history unavailable.')}
}
function diskModel(w){
 const data=structuredClone(w)
 for(const p of [data,data.copy].filter(Boolean)){
 const ref=n=>typeof n==='number'?n:picturesOnDisk.get(n)
 p.n=ref(p.n)
 for(const k in p.photos)p.photos[k]=ref(p.photos[k])
 }
 if(data.copy)delete data.copy.unavailable;data.counter=seq
 return data
}
async function saveNow(w){
 const dir=folders.get(w)
 if(!dir)return
 for(const p of [w,w.copy].filter(Boolean)){
 for(const url of new Set([p.n,...Object.values(p.photos||{})])){
 if(typeof url!=='string'||picturesOnDisk.has(url))continue
 if(!url.startsWith('blob:'))throw Error('Unavailable picture. Choose it again.')
 const b=await (await fetch(url)).blob(),file='image-'+uuid()+'.'+({'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[b.type]||'jpg')
 await diskWrite(dir,file,b);picturesOnDisk.set(url,file)
 }}
 const model=diskModel(w);validateSource(model);const next=JSON.stringify(model)
 if(next===committed.get(w))return
 await navigator.locks.request('desk-'+w.uid,async()=>{
 let old
 try{old=await (await readFile(dir,'Sacristan.json')).text()}catch(e){if(e.name!=='NotFoundError')throw e}
 if(old!==committed.get(w))throw Error('Another window changed this source. Reopen the folder before editing again.')
 await diskWrite(dir,'Sacristan.json',next)
 committed.set(w,next)
 })
 await remember(w)
}
function persist(w=work){
 if(!w||!folders.has(w))return saving
 if(w===work&&w.items.some(x=>x.id===selected))w.lastPart=selected
 pending.add(w);message('Saving…')
 saving=saving.then(async()=>{
 for(const p of [...pending]){pending.delete(p);try{await saveNow(p)}catch(e){pending.add(p);throw e}}
 if(!pending.size){failedSave=false;message('Saved on this Mac')}
 }).catch(e=>{failedSave=true;message('Unsaved · '+e.message+' · Retry');console.error(e)})
 return saving
}
window.addEventListener('beforeunload',e=>{if(failedSave||pending.size||live||blocked||document.getElementById('disk').textContent==='Saving…'){e.preventDefault();e.returnValue=''}})
function emptyDesk(){
 let list=recent.filter(r=>!works.some(w=>w.uid===r.uid))
 return '<div class="home desk"><section class=resume><div>'+tag('Sacristan')+'<h1>'+(list.length?'Your work':'Begin a recording.')+'</h1>'+bar(btn('New work','create()','primary'),btn('Open existing…','openWork()'),btn('Inbox','inbox()','bare'))+'</div><img src="../coast.svg" alt=""></section>'+list.map(r=>row(r.title,r.dir.name,'reopen('+recent.indexOf(r)+')')).join('')+'<p><a href="../sacristan/">Classic Studio · Inbox, earlier sources, ZIP recovery and workouts</a></p></div>'
}
function openWork(){
 pop('Open existing work',row('Open Desk folder','Choose the folder containing Sacristan.json','openFolder()')+row('Recover a Desk ZIP','Create a separate project from a listening copy', "document.getElementById('openZip').click()")+row('Made in Classic Studio','Choose your Sacristy folder','openFolder()')+'<input hidden type=file accept=".zip" id=openZip onchange="inspectArchive(this)">'+recent.map((r,i)=>row(r.title,r.dir.name,'reopen('+i+')')).join('')+'<p><a href="../sacristan/">Open a classic Studio folder or recover a finished book ZIP →</a></p><p class=muted>Classic projects open in their original editor. Desk folders are separate.</p>')
}
async function reopen(i){
 const d=recent[i].dir
 try{if(await d.requestPermission({mode:'readwrite'})==='granted')await openFolder(d);else throw Error('Allow folder access to save changes, or choose another folder.')}catch(e){warn(e)}
}
async function openFolder(d){
 try{
 d=d||await showDirectoryPicker({mode:'readwrite'})
 for(let w of works)if(await d.isSameEntry(folders.get(w)))return enter(works.indexOf(w))
 let raw
 try{raw=await (await readFile(d,'Sacristan.json')).text()}catch{return await openClassicPlace(d)}
 const w=JSON.parse(raw)
 validateSource(w)
 if(works.some(a=>a.uid===w.uid))throw Error('Another copy of this project is already open. Reload before switching copies.')
 const urls=new Map()
 async function picture(ref){
 if(Number.isInteger(ref))return ref
 if(!/^image-[a-f0-9-]+\.(jpg|png|webp)$/.test(ref))throw Error('Invalid artwork reference.')
 if(!urls.has(ref)){const url=URL.createObjectURL(await readFile(d,ref));urls.set(ref,url);picturesOnDisk.set(url,ref)}
 return urls.get(ref)
 }
 for(const p of [w,w.copy].filter(Boolean)){p.n=await picture(p.n);for(const k in p.photos)p.photos[k]=await picture(p.photos[k])}
 seq=Math.max(seq,w.counter)
 folders.set(w,d);committed.set(w,raw)
 if(w.copy){try{await archive(w)}catch{w.copy.unavailable=true}}
 works.unshift(w);enter(0)
 }catch(e){warn(e)}
}
function validateSource(w){
 const bad=()=>{throw Error('This is not a supported Desk source. No changes made.')}
 if(w.desk!==2||!/^[a-f0-9-]{36}$/.test(w.uid)||!Number.isSafeInteger(w.counter)||w.counter>1e9||!Number.isInteger(w.rev)||!Array.isArray(w.items)||!w.items.length)bad()
 for(const p of [w,w.copy].filter(Boolean)){
 const ids=new Set(),nums=a=>Array.isArray(a)&&a.every(i=>ids.has(i))
 const check=x=>{if(!Number.isSafeInteger(x.id)||x.id<=0||x.id>w.counter||ids.has(x.id))bad();ids.add(x.id)}
 for(const x of p.items){check(x);if(typeof x.group!=='string')bad();if(typeof x.body!=='string'||typeof x.title!=='string'||!Array.isArray(x.takes)||x.takes.some(f=>!Object.hasOwn(w.assets,f))||x.audio&&!x.takes.includes(x.audio))bad()}
 if(!Array.isArray(p.tree)||!Array.isArray(p.order)||!nums(p.order)||new Set(p.order).size!==p.order.length)bad()
 const sourceIds=new Set(ids);for(const d of p.tree){check(d);for(const s of d.children){check(s);for(const n of s.children){if(!nums(n.children)||!n.children.every(id=>sourceIds.has(id)))bad();check(n)}}}
 }
 if(w.copy&&(!/\.verger\.zip$/.test(w.copy.file)||!Array.isArray(w.copy.warnings)))bad()
 if(w.sound&&(!Array.isArray(w.sound)||w.sound.length!==tuning.length||w.sound.some((v,i)=>!Number.isFinite(v)||v<tuning[i][1]||v>tuning[i][2])))bad()
}
async function start(mode){
 const name=$('#newName').value.trim()||'Untitled'
 try{
 const root=await showDirectoryPicker({mode:'readwrite'})
 const w=book(name,works.length,[part()]);Object.assign(w,{desk:2,uid:uuid(),assets:{}})
 const dir=await root.getDirectoryHandle(safeTitle(name)+' - '+w.uid.slice(0,8),{create:true})
 folders.set(w,dir);setup(w);await saveNow(w);works.unshift(w);enter(0)
 if(mode===0)$('.words').focus();if(mode===1)record();if(mode===2)audio()
 }catch(e){warn(e)}
}
function chromeReminder(){
 head.innerHTML='<a class=suiteBack href="../">‹ Sacristy</a>'
 app.innerHTML=`<div class="home desk"><section class=resume><div>
  ${tag('Sacristan')}<h1>Open in desktop Chrome</h1>
  <p>Sacristan needs access to a project folder to save your work. Open this link in Chrome on a computer.</p>
  <button class=primary id=copyDesk>Copy link</button>
  <span role=status id=copyStatus></span>
  <div id=manualCopy hidden><label>Copy this link<input readonly id=deskLink></label></div>
 </div><img src="../coast.svg" alt=""></section>
 <a href="../verger/">Listen here in Verger →</a></div>`
 const link=$('#deskLink')
 link.value=new URL(q.has('open')?'./?open':'./',location.href).href
 $('#copyDesk').onclick=async()=>{
  try{
   await navigator.clipboard.writeText(link.value)
   $('#copyStatus').textContent='Link copied'
  }catch{
   $('#manualCopy').hidden=false
   link.focus();link.select()
  }
 }
}
async function boot(){
 if(typeof window.showDirectoryPicker!=='function')return chromeReminder()
 try{const db=await historyDB()
 recent=await new Promise((ok,no)=>{const r=db.transaction('recent').objectStore('recent').getAll();r.onsuccess=()=>ok(r.result.sort((a,b)=>b.at-a.at));r.onerror=no});db.close()}catch{}
 draw();if(q.has('open'))openWork()
}
