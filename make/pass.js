// Studio captures a run's membership when the scope is chosen.
let scopeOrigin=null,runIds=[],scopeBook='',batchPlan=new Set()
function scopeMatches(x){
 const state=!x.audio?x.body.trim()?'open':'empty':x.redo?'redo':x.checked?'reviewed':'review'
 return (!scopeBook||x.group===scopeBook)&&(!queueFilter||(queueFilter==='none'?['open','empty'].includes(state):queueFilter===state))
}
function setRun(filter,book){
 if(!scopeBook&&!queueFilter)scopeOrigin=selected
 if(!filter&&!book&&work.items.some(x=>x.id===scopeOrigin))selected=scopeOrigin
 queueFilter=filter;scopeBook=book
 const rows=work.items.filter(scopeMatches)
 runIds=rows.map(x=>x.id)
 if(rows.length&&!runIds.includes(selected))selected=(rows.find(owed)||rows[0]).id
 sessionDone=!rows.length;lastTake=0;info='';draw()
}
function runMenu(){return '<div class=runmenu>'+[...document.querySelectorAll('#queue select')].map(el=>el.outerHTML).join('')+'</div>'}
function syncMobileQueue(){
 modal.querySelectorAll('select').forEach((el,i)=>{el.value=document.querySelectorAll('#queue select')[i].value})
 for(let b of modal.querySelectorAll('[data-run]'))b.hidden=!runIds.includes(+b.dataset.run)
 for(let d of modal.querySelectorAll('details'))d.hidden=!d.querySelector('[data-run]:not([hidden])')
}
function filterGallery(){
 let q=$('#gallerySearch').value.toLowerCase(),v=$('.photoTools select').value
 for(let b of modal.querySelectorAll('.portrait'))b.hidden=(v!=='all'&&v!==b.dataset.image)||!b.textContent.toLowerCase().includes(q)
}
function runEnd(){
 let count=work.items.filter(owed).length,first=work.items.find(x=>runIds.includes(x.id)&&owed(x))
 return '<div class=readPage role=status><h1>'+(!runIds.length?'No matches':count?'End of run':'Recording complete')+'</h1><p>'+count+' still need recording or a check against changed words. '+work.items.filter(x=>!x.audio&&!x.body.trim()).length+' without a script or audio.</p>'+bar(first?btn('Continue at '+esc(title(first)),'choosePart('+first.id+')'):'',btn('Review takes','go(3)','primary'),btn('Back to Desk','go(0)'),lastTake?btn('Redo last','choosePart(lastTake)'):'')+'</div>'
}
function takes(){
 const x=item()
 pop('Takes',x.takes.map((f,i)=>'<div class="row takeChoice"><span class=grow>'+esc(f)+'<small>Take '+(i+1)+(x.audio===f?' · Selected':'')+'</small></span>'+btn('Preview','sampleTake('+i+')','bare','aria-label="Preview take '+(i+1)+'"')+(x.audio===f?'':btn('Use this take','use('+i+')'))+'</div>').join('')+'<p role=status id=takeCue></p>'+bar(btn('Record again','record()'),btn('Add audio','audio()')))
}
function resizeTitle(){
 const t=$('.paper .name');if(!t)return
 t.style.height='auto';t.style.height=t.scrollHeight+3+'px'
}
window.addEventListener('resize',resizeTitle)
function planCheck(id,checked){
 if(checked)batchPlan.add(id);else batchPlan.delete(id)
 $('#moveGroup').disabled=!batchPlan.size;$('#moveGroup').textContent=batchPlan.size?'Move '+batchPlan.size+' selected':'Move selected'
}
function groupDialog(){
 let chosen=work.order.filter(id=>batchPlan.has(id))
 if(!chosen.length)return
 pop('Move in reading plan','<label>Start at position<input type=number id=destination min=1 max='+(work.order.length-chosen.length+1)+' value='+(Math.min(work.order.indexOf(chosen[0])+1,work.order.length-chosen.length+1))+' oninput="groupDiff()"></label><div role=status id=groupDiff></div><p>Keep their relative order. Source and audio stay unchanged.</p>'+bar(btn('Move together','groupDiff(true)','primary'),cancel()))
 groupDiff()
}
function groupDiff(save=false){
 let dest=$('#destination'),chosen=work.order.filter(id=>batchPlan.has(id)),rest=work.order.filter(id=>!batchPlan.has(id))
 if(!dest.value||!dest.checkValidity()){$('#groupDiff').textContent='Choose a position from 1 to '+dest.max;return}
 let at=Number(dest.value)-1
 $('#groupDiff').innerHTML=chosen.map((id,i)=>'<div>'+esc(title(work.items.find(x=>x.id===id)))+' · '+(work.order.indexOf(id)+1)+' → '+(at+i+1)+'</div>').join('')
 if(!save)return
 rest.splice(at,0,...chosen)
 if(rest.join()!==work.order.join()){change('Moved '+chosen.length+' readings');work.order=rest}
 batchPlan.clear();query='';planStart=Math.floor(at/10)*10;focusId=chosen[0];draw()
}
function stepPlan(e,id){
 if(!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key))return
 e.preventDefault();const i=work.order.indexOf(id),d=e.key==='ArrowUp'?-1:1
 if(!work.order[i+d])return
 query='';planStart=Math.floor((i+d)/10)*10;move(i,d)
 $('[data-slot="'+id+'"] input')?.focus()
}
function fold(id){
 const node=all().find(x=>x.id===id),s=level(1).find(x=>x.children.includes(node)),d=work.tree.find(x=>x.children.includes(s||node))
 const path=[d?.id,s?.id,id].filter(Boolean)
 trail=trail.at(-1)===id?path.slice(0,-1):path;info='';spot=null;draw()
 $('#fold'+id)?.focus({preventScroll:true});$('#fold'+id)?.scrollIntoView({block:'nearest'})
}
function outlineRows(list,depth=0){
 return list.map((a,i)=>{
 const open=trail.includes(a.id),type=['Door','Section',a.group?'Book':'Selection'][depth]
 const inside=depth<2?a.children:members(a)
 const name='<span class=grow><b>'+esc(a.name)+'</b><small>'+type+' · '+(inside.length?inside.length+' '+[inside.length===1?'section':'sections',inside.length===1?'item':'items',inside.length===1?'chapter':'chapters'][depth]:'Empty')+'</small></span>'
 let head=btn((depth===2?art(resolved(work,a).n):'')+name+'<span aria-hidden=true>'+(open?'⌄':'›')+'</span>','fold('+a.id+')','row fold'+depth+(spot===a.id?' recent':''),'id=fold'+a.id+' aria-expanded='+open)
 if(!open)return head
 let controls=trail.at(-1)!==a.id?'':bar(btn('Rename','branchAction('+a.id+',0)','bare'),btn('Move or remove','branchAction('+a.id+',1)','bare'),btn(depth===0?'New section':depth===1?'New selection':a.group?'Add chapter':'Choose chapters','branchAction('+a.id+',2)'),depth===1?btn('New book','branchAction('+a.id+',3)'):'',depth===2?btn('Photo','photo('+a.id+')','bare'):'')
 let body=depth<2?outlineRows(a.children,depth+1):inside.map(id=>row(title(work.items.find(x=>x.id===id)),'Edit in Content','pick('+id+')')).join('')
 return head+'<div class=twig>'+controls+body+'</div>'
 }).join('')
}
function branchAction(id,act){
 trail=trail.slice(0,trail.indexOf(id)+1)
 if(act===0)editNode(true);else if(act===1)moveNode();else if(act===3)newBook();else if(trail.length<3)editNode(false);else if(current().group)addChapter();else references()
}
function library(){
 return '<div class=shelf>'+tag('Books in Verger')+'<div class=between><h2>Doors</h2>'+btn('New door','trail=[];editNode(false)','primary')+'</div><p class=muted>Each door is a tab in Verger. Sections group books and selections. Moving a placement leaves the source chapters in Content.</p>'+bar(helperButton(1),tool('photo','All photos','gallery()'),btn('Listener preview','openPreview()','bare'))+'<div class=tree>'+outlineRows(work.tree)+'</div></div>'
}
function outlineFocus(){
 const el=$('#fold'+focusId)
 if(el){el.focus({preventScroll:true});el.scrollIntoView({block:'nearest'});focusId=null}
}
