// A temporary list of local references. Filing copies selected media into the project.
let tray=[]
function inbox(){
 pop('Inbox','<p>Choose recordings for a new collection. Originals stay where they are. Unfiled choices stay here until reload.</p><input type=file multiple accept="audio/*" aria-label="Choose recordings" onchange="addToTray(this)">'+(tray.length?
 '<label>New collection<input id=collectionName></label><details><summary>Suggest titles with AI</summary><p>Copy this brief to any assistant. Only names are listed. Nothing is sent automatically.</p><textarea readonly id=trayBrief>'+esc('Suggest titles for these recordings. Return JSON only, an array of objects with a numeric id and a title string. Omit uncertain items.\n'+JSON.stringify(tray.map((r,id)=>({id,name:r.file.name}))))+'</textarea><label>Paste suggestions<textarea id=trayReply></textarea></label>'+btn('Review titles','trayReplyReview()')+'</details>'+
 tray.map((r,i)=>'<div class=assignment><label><input type=checkbox id=keep'+i+'> '+esc(r.file.name)+'</label><input id=file'+i+' value="'+esc(r.name)+'" aria-label="Title for '+esc(r.file.name)+'"></div>').join('')+
 '<small>Only checked recordings will be copied. Choose the parent folder next.</small><p role=alert id=inboxIssue></p>'+bar(btn('File selected','fileTray()','primary'),cancel()):''))
}
function addToTray(input){
 for(const f of input.files)tray.push({file:f,name:f.name.replace(/\.[^.]+$/,'')})
 inbox()
}
function trayReplyReview(){
 try{
 const list=JSON.parse($('#trayReply').value),ids=new Set()
 if(!Array.isArray(list)||!list.length)throw Error()
 for(const row of list){
 if(!Number.isInteger(row.id)||!tray[row.id]||ids.has(row.id)||typeof row.title!=='string'||!row.title.trim())throw Error()
 ids.add(row.id)
 }
 for(const row of list)$('#file'+row.id).value=row.title.trim()
 $('#inboxIssue').textContent='Review the proposed titles and check the recordings to include.'
 }catch{$('#inboxIssue').textContent='Check the reply format and recording numbers. No titles changed.'}
}
async function fileTray(){
 const field=$('#collectionName'),name=field.value.trim(),issue=$('#inboxIssue')
 const names=[...works,...recent].map(a=>a.title.toLowerCase())
 if(!name||names.includes(name.toLowerCase())){
 let i=2;while(names.includes(name.toLowerCase()+' '+i))i++
 issue.textContent=name?'“'+name+'” already exists. Try “'+name+' '+i+'”.':'Name the collection first.'
 field.focus();field.select();return
 }
 const selectedFiles=tray.filter((r,i)=>{r.name=$('#file'+i).value.trim();return $('#keep'+i).checked})
 if(!selectedFiles.length||selectedFiles.some(r=>!r.name)){issue.textContent='Select a recording and name each checked item.';return}
 try{
 const root=await showDirectoryPicker({mode:'readwrite'})
 hold(true);modal.inert=true
 const w=book(name,works.length,[]);Object.assign(w,{desk:2,uid:uuid(),assets:{}})
 for(const r of selectedFiles){issue.textContent='Checking '+r.file.name;await decode(r.file)}
 const d=await root.getDirectoryHandle(safeTitle(name)+' - '+w.uid.slice(0,8),{create:true});folders.set(w,d)
 for(const r of selectedFiles){
 const f=r.file,x=part(r.name,'','',name)
 let label=f.name,i=1
 while(label in w.assets)label=f.name+' ('+(++i)+')'
 const file='take-'+uuid()+'.audio'
 await diskWrite(d,file,f)
 w.assets[label]={file,type:f.type,kind:'import',body:'',created:Date.now()}
 x.audio=label;x.takes=[label];w.items.push(x);w.order.push(x.id)
 }
 setup(w);await saveNow(w);works.unshift(w);tray=tray.filter(r=>!selectedFiles.includes(r));enter(0)
 }catch(e){issue.textContent=e.name==='AbortError'?'Cancelled. No selections changed.':e.message}
 finally{modal.inert=false;hold(false)}
}
