// A new, uniquely named archive for each successful finish.
function copyCard(){
 const c=work.copy
 return '<div class=copyCard>'+art(c.n)+'<div>'+tag(c.unavailable?'Unavailable':c.rev===work.rev?'Current':'Earlier copy')+'<h3>'+esc(c.title)+'</h3><small>'+esc(c.file)+' · '+new Date(c.date).toLocaleString()+'</small>'+(c.unavailable?'<p>Make a new listening copy or restore this ZIP in Cartridges.</p>':bar(btn('Open in Verger','sendEdition()','primary'),btn('Download ZIP','downloadZip()','bare')))+'</div></div>'+(c.warnings?.length?'<details open><summary>Check the sound</summary>'+c.warnings.map(w=>'<p>'+esc(w)+'</p>').join('')+'</details>':'')
}
async function archive(w){
 const c=w.copy,dir=await folders.get(w).getDirectoryHandle('Cartridges'),file=await readFile(dir,c.file)
 if(c.size!==file.size||c.modified!==file.lastModified)throw Error('The ZIP has changed. Make a new copy.')
 return file
}
async function downloadZip(){
 try{let file=await archive(work),link=document.createElement('a');link.download=file.name;link.href=URL.createObjectURL(file);link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000)}catch(e){warn(e)}
}
function sendEdition(){
 const key=uuid(),w=work,c=w.copy,win=window.open('../verger/?studio='+key,'_blank')
 if(!win)return warn(Error('Allow a new tab or download the ZIP and choose it in Verger.'))
 async function send(e){
 if(e.origin!==location.origin||e.source!==win||e.data?.studioReady!==key)return
 window.removeEventListener('message',send)
 let file
 try{if(c!==w.copy)throw Error('The listening copy changed.');file=await archive(w)}catch(err){warn(err)}
 win.postMessage({studioCopy:key,file},location.origin)
 }
 window.addEventListener('message',send)
 setTimeout(()=>window.removeEventListener('message',send),22000)
}
async function outputAudio(raw,settings){
 if(!settings||String(settings)===String(standard)){
 const {pieces,qc}=await Finish.chapter(raw,48000)
 return {buf:pieces[0].buf,warnings:qc.warnings}
 }
 const [rumble,esses,even,lead,tail,target,peak]=settings
 let y=raw.slice(),hp=Finish.highpass(y)
 for(let i=0;i<y.length;i++)y[i]+=(hp[i]-y[i])*rumble/100
 if(esses)y=Finish.deEss(y,{maxDb:esses*.12})
 if(even)y=Finish.compress(y,{ratio:1+even/25})
 let gain=10**(Math.min(target-Finish.lufs(y),peak-Finish.truePeakDb(y))/20)
 if(!Number.isFinite(gain))throw Error('Check the recording level.')
 let buf=new Float32Array(y.length+Math.round((lead+tail)*48000))
 for(let i=0;i<y.length;i++)buf[i+Math.round(lead*48000)]=y[i]*gain
 return {buf,warnings:[]}
}
async function coverImage(n){
 const image=new Image(),canvas=document.createElement('canvas')
 const generated=typeof n==='number'
 image.src=generated?URL.createObjectURL(new Blob([art(n).replace('<svg class=cover aria-hidden=true','<svg xmlns="http://www.w3.org/2000/svg"')],{type:'image/svg+xml'})):n
 try{await image.decode();const scale=Math.min(1,1600/Math.max(image.width,image.height))
 canvas.width=generated?900:Math.max(1,image.width*scale);canvas.height=generated?1206:Math.max(1,image.height*scale)
 canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height)
 return await new Promise(r=>canvas.toBlob(r,'image/jpeg',.93))
 }finally{if(generated)URL.revokeObjectURL(image.src)}
}
async function buildArchive(w,c,progress){
 const dir=await folders.get(w).getDirectoryHandle('Cartridges',{create:true})
 const h=await dir.getFileHandle(c.file,{create:true}),out=await h.createWritable()
 const entries=[],pictures=[],artIds=new Map(),tracks=[],steps=[],sections=[],doors=[]
 let at=0
 async function append(name,blob){
 const size=blob.size
 if(size+at>=0xff000000||entries.length>=65000)throw Error('Split this work into smaller cartridges.')
 const crc=Finish.crcEnd(Finish.crc32(new Uint8Array(await blob.arrayBuffer())))
 const header=Finish.zipLocal(name,crc,size,size,0)
 entries.push({name,crc,size,csize:size,off:at,method:0})
 await out.write(header);await out.write(blob);at+=header.length+size
 }
 async function picture(n){
 if(artIds.has(n))return artIds.get(n)
 const id='art'+pictures.length,src='pictures/'+id+'.jpg'
 await append(src,await coverImage(n));const key=n===c.n?'cover':Object.keys(c.photos).find(k=>c.photos[k]===n)
 const credit=generatedCredit(n)||w.credits?.[key]
 if(!credit?.licence||!credit?.source)throw Error('Add a picture source and licence in Photos first.')
 pictures.push({id,src,title:key==='cover'?c.title:photoName(+key),source:credit.source,licence:credit.licence});artIds.set(n,id);return id
 }
 try{
 const cover=await picture(c.n)
 for(const [i,id] of c.order.entries()){
 const x=c.items.find(y=>y.id===id),src='audio/'+id+'.mp3',track='t'+id
 progress((i+1)+' of '+c.order.length+' · '+title(x))
 const raw=await decode(await rawTake(w,x.audio))
 const original=w.assets[x.audio].kind==='packed'&&!w.sound
 const {buf,warnings}=original?{buf:raw,warnings:[]}:await outputAudio(raw,w.sound)
 if(!buf.length||!Number.isFinite(Finish.lufs(buf)))throw Error('Check the sound in '+title(x))
 c.warnings.push(...warnings.map(t=>title(x)+' · '+t))
 const data=original?await rawTake(w,x.audio):new Blob(await Finish.mp3(buf,64),{type:'audio/mpeg'})
 await append(src,data)
 const provenance=w.assets[x.audio].kind==='mic'?'microphone':'imported'
 tracks.push({id:track,src,title:title(x),seconds:buf.length/48000,provenance})
 steps.push({id:'s'+id,label:(c.daily?'Day ':'Reading ')+(i+1),short:String(i+1),title:title(x),provenance,tracks:[track],picture:await picture(resolved(c,x).n)})
 }
 for(const d of c.tree){
 const door='d'+d.id;doors.push({id:door,title:d.name})
 for(const s of d.children){
 const items=[]
 for(const n of s.children)items.push({id:'b'+n.id,title:n.name,picture:await picture(resolved(c,n).n),tracks:members(n,c).map(id=>'t'+id)})
 sections.push({door,title:s.name,items})
 }}
 const m={verger:1,id:'desk-'+w.uid,title:c.title,version:new Date(c.date).toISOString(),pace:c.daily?'daily':'free',words:{step:c.daily?'Day':'Reading',steps:c.daily?'Days':'Readings'},pictures,cover,tracks,steps}
 m.deskLayout={version:1,groups:c.items.map(x=>x.group),books:all(c).filter(x=>x.group).map(x=>'b'+x.id),direct:[...c.items.filter(x=>c.photos[x.id]!=null).map(x=>'t'+x.id),...all(c).filter(x=>c.photos[x.id]!=null).map(x=>'b'+x.id)]}
 if(sections.length)m.collection={word:'Books',title:'Books',unit:'chapter',units:'chapters',doors,sections}
 progress('Writing listening copy…')
 await append('verger.json',new Blob([JSON.stringify(m)]))
 for(const chunk of Finish.zipCentral(entries,at))await out.write(chunk)
 await out.close()
 const file=await h.getFile();c.size=file.size;c.modified=file.lastModified
 }catch(e){try{await out.abort()}catch{}
 try{if((await h.getFile()).size===0)await dir.removeEntry(c.file)}catch{}
 throw e}
}
async function pack(){
 if(blocked)return
 hold(true)
 const w=work,c=packedSnapshot(),old=w.copy
 c.date=Date.now();c.file=safeTitle(c.title)+' - '+uuid().slice(0,12)+'.verger.zip';c.warnings=[]
 pop('Making listening copy','<p role=status id=progress></p><p>Keep this tab open. Earlier copies stay in Cartridges.</p>')
 modal.querySelector('button').hidden=true;modal.oncancel=e=>e.preventDefault()
 try{
 await persist();if(failedSave)throw Error('Save the source before packing.')
 await buildArchive(w,c,s=>$('#progress').textContent=s)
 w.copy=c;await persist()
 if(failedSave){w.copy=old;throw Error('The ZIP was written, but the source could not be updated. Check Cartridges.')}
 prior=null;info='Listening copy saved in Cartridges';draw()
 }catch(e){warn(e)}finally{modal.oncancel=null;hold(false)}
}

function generatedCredit(n){return typeof n==='number'?{source:'Sacristan built-in illustration',licence:'Included for use in Sacristan cartridges'}:null}
function creditForm(old={}){
 return '<label>Picture source<input id=creditSource value="'+esc(old.source)+'" placeholder="Photographer or source"></label><label>Licence or permission<input id=creditLicence value="'+esc(old.licence)+'" placeholder="How you may share it"></label><small>Applies to selected images. Included in the ZIP.</small>'
}
function readCredit(){
 if(!$('#creditSource'))return
 const source=$('#creditSource').value.trim(),licence=$('#creditLicence').value.trim()
 if(!source||!licence){const el=!source?$('#creditSource'):$('#creditLicence');el.setCustomValidity('Enter a source and permission.');el.reportValidity();el.oninput=()=>el.setCustomValidity('');return}
 return {source,licence}
}
