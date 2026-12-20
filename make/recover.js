let candidate
async function inspectArchive(input){
 const file=input.files[0];if(!file)return
 try{
 const entries=await readZip(file),entry=entries['verger.json']
 if(!entry||entry.size>12e6)throw Error()
 const m=JSON.parse(await (await entryBlob(file,'verger.json',entry)).text())
 if(m.verger===1&&!m.deskLayout&&typeof m.id==='string'&&typeof m.title==='string'){input.value='';return showClassic(m,file,entries)}
 if(m.verger!==1||m.deskLayout?.version!==1||!m.steps.length||m.steps.length!==m.tracks.length||m.steps.some(s=>s.tracks.length!==1))throw Error()
 for(const a of [...m.tracks,...m.pictures])if(!entries[a.src]?.size||entries[a.src].size>500e6)throw Error()
 candidate={file,entries,m}
 pop('Recover a new work',tag('Listening copy')+'<h3>'+esc(m.title)+'</h3><p>'+m.tracks.length+' recordings · '+m.pictures.length+' pictures</p><p>Keep the packed audio, artwork, titles, doors and plan. Scripts, raw takes, editing history and listener progress are absent. Recovered audio is imported.</p><p>Choose a parent folder for a new project and edition ID. The ZIP stays untouched.</p>'+bar(btn('Create copy and open','recoverDesk()','primary'),cancel()))
 }catch{pop('Cannot recover this ZIP','<p>Choose an intact Desk ZIP. For an earlier illustrated book, use Classic Studio. No files were copied.</p><a href="../sacristan/">Open Classic Studio</a>'+btn('Try again','openWork()'))}
}
async function recoverDesk(){
 const {m,file,entries}=candidate
 let stop=false
 try{
 const root=await showDirectoryPicker({mode:'readwrite'})
 const w=book(String(m.title),0,[])
 Object.assign(w,{desk:2,uid:uuid(),assets:{},tree:[],photos:{},credits:{},daily:m.pace==='daily'})
 const d=await root.getDirectoryHandle(safeTitle(w.title)+' - '+w.uid.slice(0,8),{create:true})
 folders.set(w,d)
 hold(true);pop('Recovering '+w.title,'<p id=recoverProgress role=status></p>'+btn('Cancel copy','modal.close()'))
 const progress=$('#recoverProgress')
 const guard=()=>{if(!modal.open||!progress.isConnected)throw new DOMException('Cancelled','AbortError')}
 const artMap=new Map(),ids=new Map()
 async function pic(id,target){
 if(!id)return
 const im=m.pictures.find(p=>p.id===id)
 if(!im)throw Error('Missing artwork.')
 if(!artMap.has(id)){
 const blob=await entryBlob(file,im.src,entries[im.src])
 const u=URL.createObjectURL(blob),image=new Image();image.src=u;await image.decode();artMap.set(id,u)
 }
 if(target==='cover')w.n=artMap.get(id);else w.photos[target]=artMap.get(id)
 w.credits[target]={source:String(im.source||'Supplied cartridge'),licence:String(im.licence||'Permission unconfirmed')}
 }
 await pic(m.cover,'cover')
 for(const [i,t] of m.tracks.entries()){
 guard();progress.textContent=(i+1)+' of '+m.tracks.length+' · '+t.title
 if(ids.has(t.id))throw Error('Repeated track ID.')
 const blob=await entryBlob(file,t.src,entries[t.src])
 const label='Imported '+(i+1)+'.mp3',filename='take-'+uuid()+'.mp3'
 await diskWrite(d,filename,blob)
 w.assets[label]={file:filename,type:'audio/mpeg',kind:'packed',body:'',created:Date.now()}
 const x=part(String(t.title),'',label,String(m.deskLayout.groups[i]||''))
 w.items.push(x);ids.set(t.id,x.id)
 }
 for(const step of m.steps){
 const id=ids.get(step.tracks[0]);if(!id||w.order.includes(id))throw Error('Unsupported listening plan.')
 w.order.push(id)
 if(m.deskLayout.direct.includes(step.tracks[0]))await pic(step.picture,id)
 }
 const col=m.collection||{doors:[],sections:[]}
 for(const door of col.doors){
 const a=node(String(door.title));w.tree.push(a)
 for(const section of col.sections.filter(s=>s.door===door.id)){
 const s=node(String(section.title));a.children.push(s)
 for(const e of section.items){
 const isBook=m.deskLayout.books.includes(e.id),members=e.tracks.map(k=>ids.get(k))
 if(!members.every(Boolean)||isBook&&members.join()!==w.items.filter(x=>x.group===e.title).map(x=>x.id).join())throw Error('Inconsistent chapter list.')
 const b=node(String(e.title),isBook?[]:members,isBook);s.children.push(b)
 if(m.deskLayout.direct.includes(e.id))await pic(e.picture,b.id)
 }}}
 for(const name of ['Selections','Every book'])if(w.tree.length<2&&!w.tree.some(d=>d.name===name))w.tree.push(node(name))
 guard();modal.oncancel=e=>e.preventDefault();modal.querySelectorAll('button').forEach(b=>b.disabled=true)
 progress.textContent='Saving project…';w.counter=seq;validateSource(w)
 await saveNow(w);candidate=null;works.unshift(w);enter(0)
 }catch(e){warn(e)}finally{modal.oncancel=null;hold(false)}
}
