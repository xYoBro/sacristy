let capture,playing,playerUrl
function hold(on){blocked=on;app.inert=on;head.inert=on||live}
function halt(){
 if(playing){playing.pause();playing=null}
 if(playerUrl)URL.revokeObjectURL(playerUrl)
 playerUrl=null
}
async function asset(blob,name,kind,used=new Set()){
 const file='take-'+uuid()+'.'+(blob.type.includes('mp4')?'m4a':blob.type.includes('webm')?'webm':blob.type.includes('wav')?'wav':blob.type.includes('mpeg')?'mp3':'audio')
 await diskWrite(folders.get(work),file,blob)
 let label=name,i=1
 while(used.has(label)||Object.hasOwn(work.assets,label)||label in Object.prototype)label=name+' ('+(++i)+')'
 return {label,meta:{file,type:blob.type,kind,created:Date.now()}}
}
async function rawTake(w,name){
 const a=w.assets[name]
 if(!a||!/^take-[a-f0-9-]+\.[a-z0-9]+$/.test(a.file))throw Error('Choose an available take.')
 const f=await readFile(folders.get(w),a.file)
 return f.slice(0,f.size,a.type)
}
function originLabel(x){return work.assets[x.audio]?.kind==='mic'?'Microphone':'Imported audio'}
async function hear(name,review=false){
 halt()
 try{
 const target=item(),blob=await rawTake(work,name)
 if(target!==item()||review&&target.audio!==name)return
 playerUrl=URL.createObjectURL(blob)
 pop(name,'<audio controls style="width:100%"></audio><p class=muted>'+esc(work.assets[name].kind==='mic'?'Microphone':'Imported audio')+' · Original take</p>'+(review&&target.redo?'<p>Listen against the revised words. Confirm only if the take still matches.</p><blockquote style="white-space:pre-wrap">'+esc(target.body)+'</blockquote>'+bar(btn('Take matches these words','reviewed()','primary','id=matchWords disabled'),btn('Record again','modal.close();studio(selected)')):'')+bar(review&&!item().checked&&!item().redo?btn('Mark reviewed','reviewed()','primary'):'',btn('Done','modal.close()')))
 playing=modal.querySelector('audio');playing.src=playerUrl
 const match=$('#matchWords')
 if(match)playing.addEventListener('playing',()=>{match.disabled=false},{once:true})
 await playing.play()
 }catch(e){if(e.name!=='AbortError')warn(e)}
}
function play(){hear(item().audio,true)}
function audition(){if(!live&&item().audio)play()}
function sampleTake(i){hear(item().takes[i])}
function audio(){
 pop('Add recordings','<p>Choose audio files, then match them to the script. Previous takes stay available.</p><input aria-label="Choose audio" type=file multiple accept="audio/*" onchange="mapAudio(this)"><div id=mapping></div>')
}
function mapAudio(input){
 const fs=[...input.files]
 $('#mapping').innerHTML=fs.map((f,i)=>'<label>'+esc(f.name)+'<select class=match><option value="">Skip</option><option value="new">New part</option>'+work.items.map((x,k)=>'<option value="'+x.id+'" '+(fs.length===1&&x.id===selected?'selected':'')+'>'+(k+1)+' · '+esc(title(x))+(x.audio?' · replaces '+esc(x.audio):'')+'</option>').join('')+'</select></label><audio style="width:100%" controls preload=none src="'+URL.createObjectURL(f)+'"></audio>').join('')+'<p>Imported audio carries no signed reading proof. Any earlier ZIP stays unchanged.</p><p id=issue role=alert></p>'+bar(btn('Import selected','importSelected()','primary'),cancel())
}
async function decode(blob){
 const ctx=new OfflineAudioContext(1,1,48000)
 const audio=await ctx.decodeAudioData(await blob.arrayBuffer())
 if(audio.duration<1)throw Error('Choose a recording at least one second long.')
 const samples=new Float32Array(audio.length)
 for(let i=0;i<audio.numberOfChannels;i++){let channel=audio.getChannelData(i);for(let k=0;k<samples.length;k++)samples[k]+=channel[k]/audio.numberOfChannels}
 if(!samples.some(n=>Math.abs(n)>.0001))throw Error('This recording appears silent. Check the input and try again.')
 return samples
}
async function importSelected(){
 const fs=modal.querySelector('input').files,rows=[...modal.querySelectorAll('.match')].map((s,i)=>({file:fs[i],to:s.value})).filter(r=>r.to)
 const ids=rows.filter(r=>r.to!=='new').map(r=>r.to)
 if(!rows.length||new Set(ids).size!==ids.length){$('#issue').textContent='Choose a different destination for each file.';return}
 const staged=[],used=new Set()
 hold(true);modal.inert=true
 try{
 for(const r of rows){
 await decode(r.file)
 const hash=await fingerprint(r.file)
 const duplicate=Object.entries(work.assets).find(([k,a])=>a.hash===hash)?.[0]||rows.find(s=>s.hash===hash)?.file.name
 if(duplicate){
 modal.inert=false
 const confirm=await confirmDuplicate(r.file,duplicate)
 if(!confirm)return
 modal.inert=true
 }
 r.hash=hash
 }
 for(const r of rows){const entry=await asset(r.file,r.file.name,'import',used);entry.meta.hash=r.hash;used.add(entry.label);staged.push({...r,...entry})}
 change('Imported recordings · Review before sharing')
 for(const r of staged){
 let x=work.items.find(x=>x.id===+r.to)
 if(!x){x=part(r.file.name.replace(/\.[^.]+$/,''));work.items.push(x);work.order.push(x.id)}
 work.assets[r.label]=r.meta;attach(x,r.label)
 }
 draw();await persist()
 }catch(e){$('#issue').textContent=e.message+' No assignments changed.'}finally{modal.inert=false;hold(false)}
}
async function toggleRec(){
 if(blocked||sessionDone)return
 if(failedSave&&!live)return warn(Error('Save your pending edits before recording another take.'))
 if(live){if(capture.state==='recording'){hold(true);capture.stop()}return}
 halt();hold(true)
 let stream
 try{
 stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:false,autoGainControl:false,noiseSuppression:false}})
 const x=item(),chunks=[],r=new MediaRecorder(stream)
 let broken=false
 capture=r
 r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
 r.onerror=()=>{broken=true}
 stream.getAudioTracks()[0].onended=()=>{broken=true;if(r.state==='recording')r.stop()}
 r.onstop=async()=>{
 clearInterval(tick);hold(true);stream.getTracks().forEach(t=>t.stop());live=false
 const data=new Blob(chunks,{type:r.mimeType})
 try{
 if(broken)throw Error('The microphone disconnected.')
 await decode(data)
 const {label,meta}=await asset(data,'Voice '+(x.takes.length+1),'mic')
 change('Take kept · '+title(x));work.assets[label]=meta;attach(x,label);scopeOrigin=null;lastTake=x.id;resting=true
 await persist()
 if(auto&&!failedSave){const nx=nextDue(x);if(nx)selected=nx.id;else sessionDone=true}
 draw()
 }catch(e){
 draw()
 pop('Take interrupted','<p>'+esc(e.message)+' The previous take is unchanged.</p>'+(data.size?'<a download="partial.'+(r.mimeType.includes('mp4')?'m4a':'webm')+'" href="'+URL.createObjectURL(data)+'">Save partial recording</a>':'')+btn('Return to script','modal.close()'))
 }finally{hold(false);if(!modal.open)$('.reading')?.focus()}
 }
 r.start(1000);live=true;started=Date.now();draw()
 tick=setInterval(()=>{const t=Math.floor((Date.now()-started)/1000);if($('#timer'))$('#timer').textContent=Math.floor(t/60)+':'+String(t%60).padStart(2,'0')},250)
 }catch(e){stream?.getTracks().forEach(t=>t.stop());live=false;warn(Error('Microphone unavailable. Check browser access or use Add audio. No take was changed.'))}
 finally{hold(false);if(!modal.open)$('.reading')?.focus()}
}


async function fingerprint(file){
 const bytes=await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
 return [...new Uint8Array(bytes)].map(v=>v.toString(16).padStart(2,'0')).join('')
}
function confirmDuplicate(file,name){
 return new Promise(resolve=>{
 const panel=document.createElement('div')
 panel.innerHTML='<p role=alert>'+esc(file.name)+' matches '+esc(name)+' byte for byte. Keep a separate take?</p><button type=button>Keep both</button> <button type=button>Back to matching</button>'
 const finish=v=>{panel.remove();modal.removeEventListener('close',cancelled);modal.querySelectorAll('button,select,input').forEach(b=>b.disabled=false);resolve(v)}
 const cancelled=()=>finish(false)
 modal.addEventListener('close',cancelled)
 modal.querySelectorAll('button,select,input').forEach(b=>b.disabled=true)
 modal.append(panel)
 panel.firstElementChild.nextElementSibling.onclick=()=>finish(true)
 panel.lastElementChild.onclick=cancelled
 panel.lastElementChild.focus()
 })
}
