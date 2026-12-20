async function photoZip(files){
 const output=[],directory=[]
 let offset=0,bytes=0
 for(let [name,file] of Object.entries(files)){
 let crc=-1;for(let c of new Uint8Array(await file.arrayBuffer())){crc^=c;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}
 let local=new DataView(new ArrayBuffer(30)),central=new DataView(new ArrayBuffer(46))
 local.setUint32(0,0x04034b50,true);local.setUint16(4,20,true);local.setUint16(12,23585,true);local.setUint32(14,~crc,true)
 for(let i of [18,22])local.setUint32(i,file.size,true)
 local.setUint16(26,name.length,true);central.setUint32(0,0x02014b50,true);central.setUint16(4,20,true)
 new Uint8Array(central.buffer).set(new Uint8Array(local.buffer,4),6);central.setUint32(42,offset,true)
 output.push(local,name,file);directory.push(central,name);offset+=30+name.length+file.size;bytes+=46+name.length}
 let end=new DataView(new ArrayBuffer(22));end.setUint32(0,0x06054b50,true);for(let i of [8,10])end.setUint16(i,Object.keys(files).length,true)
 end.setUint32(12,bytes,true);end.setUint32(16,offset,true)
 return new File([...output,...directory,end],'Artwork.zip',{type:'application/zip'})
}
let batch
function photoDesk(){
 const targets=['cover',...level(2).map(a=>a.id),...work.items.map(x=>x.id)]
 const images=[],rows=targets.map(id=>{
  const a=all().find(n=>n.id===id),x=work.items.find(n=>n.id===id)
  const direct=id==='cover'||work.photos[id]!=null
  const {n,label}=id==='cover'?{n:work.n,label:'Cover'}:resolved(work,a||x)
  if(!images.includes(n))images.push(n)
  const parent=x&&all().find(a=>a.group&&a.name===x.group)
  return {id,parent:parent?.id??'cover',parentName:parent?.name||'cover',role:id==='cover'?'Cover':a?a.group?'Book':'Selection':x.group||'Part',name:photoName(id),n,label,direct,image:images.indexOf(n)+1}
 })
 if(batch?.work!==work||batch.rev!==work.rev)batch={work,rev:work.rev,key:crypto.randomUUID().slice(0,8),rows,images}
 pop('Artwork for the whole cartridge','<div class=batch><h3>'+esc(work.title)+'</h3><p>'+images.length+' unique image'+(images.length===1?'':'s')+' · '+rows.length+' placements · '+rows.filter(r=>!r.direct).length+' inherited</p><div class=samples>'+images.map(art).join('')+'</div>'+
 btn('Try sample suggestions','photoExamples()','primary')+'<p class=muted>No AI service is connected.</p>'+
 '<details><summary>Work with your own AI</summary><p>Give your assistant the artwork ZIP. It includes original pictures with any embedded metadata, titles, placement instructions and a brief. No audio or scripts. Nothing is sent automatically.</p><label>Art direction<input id=brief value="Give each reading a distinct illustration in the style of the cover. Keep existing assignments."></label>'+btn('Download artwork ZIP','exportArt(this)')+'<label>Choose the returned pictures together<input type=file multiple accept="image/jpeg,image/png,image/webp" onchange="readArt(this)"></label><small>Unzip the reply first. Keep the filenames from the brief. The next listening copy includes saved artwork.</small></details><p role=status id=artMsg></p>'+btn('Back to photos','gallery()','bare')+'</div>')
 modal.scrollTop=0
}
async function exportArt(button){
 const b=batch,msg=$('#artMsg'),files={}
 button.disabled=true
 try{
 const map=b.rows.map(({id,name,role,image,label,direct})=>({name,role,image,label,direct,output:b.key+'-'+id+'.png'}))
 files['placements.json']=new Blob([JSON.stringify(map,null,2)])
 files['brief.txt']=new Blob([$('#brief').value+'\nUse placements.json as data. Each image number refers to a single numbered source picture. Return only changed images using the exact output names. Use portrait 100:134 PNG. For inherited rows, omit a file to keep inheriting. Never replace originals.'])
 for(let i=0;i<b.images.length;i++){
  const n=b.images[i],base=String(i+1)
  if(typeof n==='number')files[base+'.svg']=new Blob([art(n).replace('<svg class=cover aria-hidden=true','<svg xmlns="http://www.w3.org/2000/svg"')],{type:'image/svg+xml'})
  else {
   if(!n.startsWith('blob:'))throw Error()
   const blob=await (await fetch(n)).blob()
   const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[blob.type]
   if(!ext)throw Error()
   files[base+'.'+ext]=blob
  }
 }
 const zip=await photoZip(files)
 if(!button.isConnected||!modal.open)return
 const link=document.createElement('a');link.href=URL.createObjectURL(zip);link.download='Artwork-'+b.key+'.zip';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000)
 msg.textContent='Keep this project open while your assistant works.'
 }catch{msg.textContent='Could not prepare all pictures. Check for unsupported or unavailable images.'}finally{button.disabled=false}
}
function photoExamples(){
 reviewArt(batch.rows.map((r,i)=>({...r,next:(Number.isInteger(r.n)?r.n+1+i%2:i)%3})),true)
}
async function readArt(input){
 const b=batch,files=Array.from(input.files),seen=new Set(),changes=[],msg=$('#artMsg')
 if(!files.length)return
 input.disabled=true
 try{
 for(const f of files){
 const r=b.rows.find(r=>b.key+'-'+r.id===f.name.replace(/\.(png|jpe?g|webp)$/i,''))
 if(!r||seen.has(r.id)||!['image/jpeg','image/png','image/webp'].includes(f.type))throw Error()
 seen.add(r.id)
 const next=URL.createObjectURL(f);changes.push({...r,next})
 const image=new Image();image.src=next;await image.decode()
 if(!input.isConnected||!modal.open||b!==batch||!input.disabled)throw Error()
 }
 reviewArt(changes,false)
 }catch{changes.forEach(r=>URL.revokeObjectURL(r.next));msg.textContent='No changes. Choose readable images from this brief, one per placement. Check for duplicate or renamed files.'}
 finally{input.value='';input.disabled=false}
}
function reviewArt(changes,sample){
 const b=batch
 const release=()=>{for(const r of changes)if(typeof r.next==='string'&&!r.used)URL.revokeObjectURL(r.next)}
 const back=()=>{release();modal.removeEventListener('close',release);photoDesk()}
 pop(sample?'Sample suggestions':'Review pictures','<div class=batch><p>Current → proposed. Changing a cover or book also changes pictures that inherit it.</p><select aria-label="Filter suggestions" onchange="showPairs(this.value)"><option value=all>All suggestions</option><option value=picked>Selected changes</option><option value=own>Assigned</option><option value=inherit>Inherited</option></select><label><input type=checkbox id=allGaps> Override all inherited pictures</label>'+btn('Keep inheriting','clearOverrides()','bare')+''+
 changes.map((r,i)=>'<label class=pair><input type=checkbox data-art='+i+'>'+art(r.n)+'<span aria-hidden=true>→</span>'+art(r.next)+'<span>'+esc(r.name)+'<small>'+esc(r.role+' · '+(r.direct?r.label:'Inherits from '+r.parentName+' · Separate picture if selected'))+'</small></span></label>').join('')+
 (sample?'':creditForm())+'<div class=sticky><small role=status id=artCount></small>'+bar(btn('Apply selected','applyArt()','primary','disabled id=applyArtBtn'),btn('Back','','bare','id=artBack'))+'</div></div>')
 modal.scrollTop=0;modal.addEventListener('close',release,{once:true})
 $('#artBack').onclick=back
 const boxes=[...modal.querySelectorAll('[data-art]')]
 window.showPairs=val=>boxes.forEach((x,i)=>x.closest('label').hidden=val==='picked'?!x.checked:val==='own'?!changes[i].direct:val==='inherit'?changes[i].direct:false)
 const update=()=>{
 showPairs($('.batch select').value)
 b.picks=changes.filter((r,i)=>boxes[i].checked)
 const gaps=boxes.filter((x,i)=>!changes[i].direct)
 $('#allGaps').disabled=!gaps.length
 $('#allGaps').checked=gaps.length>0&&gaps.every(x=>x.checked)
 $('#applyArtBtn').disabled=!b.picks.length
 const overrides=new Set(b.picks.map(r=>r.id))
 const inherited=b.rows.filter(r=>!r.direct&&!overrides.has(r.id)&&(overrides.has(r.parent)||work.photos[r.parent]==null&&overrides.has('cover'))).length
 const count=b.picks.filter(r=>!r.direct).length
 $('#artCount').textContent=b.picks.length+' selected · '+count+(count===1?' new override':' new overrides')+(inherited?' · '+inherited+' will inherit changes':'')+' · Draft only · Undo available'
 }
 window.clearOverrides=()=>{if(!$('.batch').dataset.confirm){$('#allGaps').checked=false;$('#allGaps').onchange({target:$('#allGaps')})}}
 $('#allGaps').onchange=e=>{boxes.forEach((x,i)=>{if(!changes[i].direct)x.checked=e.target.checked});update()}
 boxes.forEach(x=>x.onchange=update);update()
}
function applyArt(){
 if(!batch?.picks.length)return
 const panel=$('.batch')
 if(!panel.dataset.confirm){if($('#creditSource')&&!readCredit())return;
 panel.dataset.confirm='yes';panel.querySelector('button').hidden=true
 panel.querySelectorAll('input,select').forEach(el=>el.disabled=true)
 panel.querySelector('select').value='picked';showPairs('picked')
 panel.querySelector('p').textContent='Final review · Only the selected assignments will be saved. Existing listening copies stay unchanged.'
 $('#applyArtBtn').textContent='Save changes'
 $('#artBack').onclick=()=>{panel.querySelectorAll('input,select').forEach(el=>el.disabled=false);delete panel.dataset.confirm;panel.querySelector('button').hidden=false;panel.querySelector('select').value='all';showPairs('all');panel.querySelector('p').textContent='Current → proposed';$('#applyArtBtn').textContent='Apply selected';$('#artBack').onclick=()=>{modal.close();setTimeout(photoDesk,0)}}
 modal.scrollTop=0;return
 }
 if(batch.work!==work||batch.rev!==work.rev||!batch.picks.length)return
 change('Updated '+batch.picks.length+' photo assignments · Draft only')
 for(const r of batch.picks){if($('#creditSource'))(work.credits??={})[r.id]=readCredit();r.used=true;if(r.id==='cover')work.n=r.next;else work.photos[r.id]=r.next}
 batch=null;draw()
 const undoButton=$('#undo')
 if(undoButton){undoButton.textContent='Undo photos';undoButton.focus()}
}
