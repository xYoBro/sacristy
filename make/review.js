// Match complete sentences, keeping each separator attached to the sentence it
// introduces. A line break can change spacing, never consume another sentence.
function scriptChanges(before,after){
 const split=s=>{
  const result=[]
  for(const m of s.matchAll(/[^.!?。！？\n]+[.!?。！？]*|[.!?。！？]+/gu)){
   const words=m[0].trim()
   if(!words)continue
   const end=m.index+m[0].trimEnd().length
   result.push({words,raw:s.slice(result.at(-1)?.end||0,end),end})
  }
  if(result.length)result.at(-1).raw+=s.slice(result.at(-1).end)
  else if(s)result.push({words:'',raw:s})
  return result
 }
 const a=split(before),b=split(after),out=[]
 const whole=()=>[{before,after}]
 if(before===after)return [{same:before}]
 if((a.length+1)*(b.length+1)>300000)return whole()
 const lengths=Array.from({length:a.length+1},()=>new Uint32Array(b.length+1))
 for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)
  lengths[i][j]=a[i].words===b[j].words?1+lengths[i+1][j+1]:Math.max(lengths[i+1][j],lengths[i][j+1])
 const removed=new Set(),added=new Set()
 let i=0,j=0
 while(i<a.length||j<b.length){
  if(a[i]&&b[j]&&a[i].words===b[j].words){
   const left=a[i++],right=b[j++]
   out.push(left.raw===right.raw?{same:left.raw}:{before:left.raw,after:right.raw,spacing:true})
   continue
  }
  const start=i,next=j
  while((i<a.length||j<b.length)&&a[i]?.words!==b[j]?.words){
   if(j===b.length||i<a.length&&lengths[i+1][j]>=lengths[i][j+1])removed.add(a[i++].words)
   else added.add(b[j++].words)
  }
  // A split, merge or deletion has only one decision for the entire affected range.
  const left=a.slice(start,i),right=b.slice(next,j)
  if(left.length===right.length){
   left.forEach((p,k)=>out.push({before:p.raw,after:right[k].raw}))
  }else{
   const edit={before:left.map(p=>p.raw).join(''),after:right.map(p=>p.raw).join('')}
   // A new first sentence owns the gap to the old first sentence too.
   if(!start&&!next&&a[i]&&b[j]){
    edit.before+=a[i++].raw
    edit.after+=b[j++].raw
   }
   out.push(edit)
  }
 }
 // A move cannot be independently inserted and deleted.
 return [...removed].some(word=>added.has(word))?whole():out
}
function composeScript(pieces,accepted){
 return pieces.map((p,i)=>p.same??(accepted(i)?p.after:p.before)).join('')
}
function reviewWords(x,s){
 pop('Review words','<div id=edits></div><label>Full script after changes<textarea id=proposal>'+esc(s)+'</textarea></label>'+
  (x.audio?'<p>Review the kept take against any new words before sharing.</p>':'')+
  bar(btn('Apply words','applyAI()','primary','id=acceptWords'),btn('Keep original','modal.close()')))
 const field=$('#proposal'),panel=$('#edits')
 function describe(p){
  if(p.spacing){
   const gap=t=>t.match(/^\s*/)[0].includes('\n')?'Line break':'Space'
   const from=gap(p.before),to=gap(p.after)
   return esc((from===to?'Spacing':to)+' before “'+p.after.trim().slice(0,55)+'”')
  }
  return (p.before?'<del>Removed · '+esc(p.before)+'</del>':'')+(p.after?'<ins>Added · '+esc(p.after)+'</ins>':'')
 }
 function show(){
  const pieces=scriptChanges(x.body,field.value)
  panel.innerHTML='<p role=status>'+(pieces.some(p=>p.before&&!p.spacing)?'Check removed words. ':'')+'Uncheck a change to keep the original.</p>'+
   pieces.map((p,i)=>p.same!==undefined?'':'<label class=editPair><input type=checkbox checked data-edit='+i+'><span>'+describe(p)+'</span></label>').join('')
  const boxes=new Map([...panel.querySelectorAll('[data-edit]')].map(el=>[+el.dataset.edit,el]))
  const check=()=>{
   $('#acceptWords').disabled=!field.value.trim()||field.value===x.body
   field.style.height='auto'
   field.style.height=(field.scrollHeight+4)+'px'
  }
  panel.onchange=()=>{field.value=composeScript(pieces,i=>boxes.get(i).checked);check()}
  check()
 }
 field.oninput=show;show();modal.scrollTop=0
}
function reviewOrder(ids){
 pop('Review order','<p role=status id=orderStatus></p><div id=orderRows></div>'+bar(btn('Apply order','applyAI()','primary','id=applyOrder'),cancel()))
 const root=$('#orderRows'),items=new Map(work.items.map(x=>[x.id,x]))
 function render(focus){
  const same=ids.every((id,i)=>work.order[i]===id)
  $('#orderStatus').textContent=same?'No changes. Adjust the order here or cancel.':'Current → proposed position. Source recordings stay in place.'
  $('#applyOrder').disabled=same
  root.innerHTML=ids.map((id,i)=>{
   const name=title(items.get(id))
   return '<div class="between orderLine"><input hidden checked type=checkbox class=aid value='+id+'><span class=grow><small>'+(work.order.indexOf(id)+1)+' → '+(i+1)+'</small>'+esc(name)+'</span>'+
    [-1,1].map(d=>'<button data-at='+i+' data-direction='+d+' aria-label="'+(d<0?'Move earlier · ':'Move later · ')+esc(name)+'" '+(ids[i+d]==null?'disabled':'')+'>'+(d<0?'↑':'↓')+'</button>').join('')+'</div>'
  }).join('')
  if(focus!=null)root.querySelector('[data-at="'+focus+'"]:enabled')?.focus()
 }
 root.onclick=e=>{
  const b=e.target.closest('button');if(!b)return
  const i=+b.dataset.at,j=i+Number(b.dataset.direction)
  ids.splice(j,0,ids.splice(i,1)[0]);render(j)
 }
 render();modal.scrollTop=0
}

function placementDialog(){
 const n=current(),depth=trail.length,parent=all().find(a=>a.id===trail.at(-2))
 const list=parent?.children||work.tree,idx=list.indexOf(n)
 const position=idx+1
 const destinations=depth>1?'<label>Inside<select id=parent>'+level(depth-2).map(a=>{
  const door=depth===3&&work.tree.find(d=>d.children.includes(a))
  return '<option value='+a.id+(parent===a?' selected':'')+'>'+esc((door?door.name+' / ':'')+a.name)+'</option>'
 }).join('')+'</select></label>':''
 const protectedDoor=depth===1&&list.length<=2
 const remove=n.group?'<p>Move this book to another section to keep its chapters together.</p>':protectedDoor?'<p>Keep at least two doors.</p>':btn('Remove placement','removeBranch()','bare')
 pop(n.name,bar(btn('↑ Earlier','moveRelative(-1)','',idx?'':'disabled'),btn('↓ Later','moveRelative(1)','',position===list.length?'disabled':''))+
  destinations+'<label>Position<input type=number min=1 id=pos value="'+position+'"></label><p>Source recordings and the reading plan stay unchanged.</p>'+
  bar(btn('Move','relocate(false)','primary'),remove,cancel()))
 $('#parent')?.addEventListener('change',()=>{
  const dest=all().find(a=>a.id===+$('#parent').value)
  $('#pos').value=dest===parent?position:dest.children.length+1
 })
}
function moveRelative(delta){
 const list=all().find(a=>a.id===trail.at(-2))?.children||work.tree
 if($('#parent'))$('#parent').value=trail.at(-2)
 $('#pos').value=list.indexOf(current())+1+delta
 relocate(false)
}
function removeBranch(){
 const n=current(),depth=trail.length
 if(!n||n.group||depth===1&&work.tree.length<=2)return
 if(depth===3||!n.children.length)return relocate(true)
 const entries=depth===1?n.children.flatMap(a=>a.children):n.children
 const destinations=level(depth-1).filter(a=>a!==n)
 const bookCount=entries.filter(a=>a.group).length,books=bookCount>0
 const noun=(n,word)=>n?n+' '+word+(n===1?'':'s'):''
 const summary=[depth===1?noun(n.children.length,'section'):'',noun(bookCount,'book'),noun(entries.length-bookCount,'selection')].filter(Boolean).join(' · ')
 const options=destinations.map(a=>'<option value='+a.id+'>'+esc(a.name)+'</option>').join('')
 pop('Remove “'+n.name+'”?','<p>'+summary+'</p>'+
  '<p>Source chapters, takes, reading plan and existing ZIPs stay unchanged. Undo is available until your next edit.</p>'+
  (options?'<label>Move contents to<select id=branchTarget>'+options+'</select></label>':'')+
  (books?'<p>Keep the books together by moving the contents first.</p>':'<p>Removing all placements also removes the selections inside this group.</p>')+
  bar(options?btn('Move contents and remove','finishRemoval(true)','primary'):'',books?'':btn('Remove all placements','finishRemoval(false)'),cancel()))
}
function finishRemoval(move){
 const n=current(),depth=trail.length,dest=level(depth-1).find(a=>a.id===+$('#branchTarget')?.value)
 if(move){if(!dest||dest===n)return;change('Moved contents · Source kept');dest.children.push(...n.children)}
 else {if((depth===1?n.children.flatMap(a=>a.children):n.children).some(a=>a.group))return;change('Removed placements · Source kept')}
 const siblings=all().find(a=>a.id===trail.at(-2))?.children||work.tree
 undoTrail=trail.slice(0,-1);undoSpot=n.id
 siblings.splice(siblings.indexOf(n),1);trail.pop()
 if(move&&depth===2)trail=[work.tree.find(d=>d.children.includes(dest)).id]
 focusId=spot=move?dest.id:siblings[0]?.id;draw()
}
