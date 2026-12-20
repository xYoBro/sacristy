const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),F=require('../verger/test/fixtures')
const url=process.env.DESK_BASE+'verger/'
function edition(title,changed=false){
 const m=structuredClone(F.pictured)
 m.title=title;m.tracks[0].seconds=120
 const files={'verger.json':JSON.stringify(m)}
 for(const t of m.tracks)files[t.src]=F.wav(t.seconds)
 if(changed)files[m.tracks[0].src][2000]^=1
 for(const p of m.pictures){files[p.src]=F.png(120,120,21);files[p.square]=F.png(60,60)}
 return F.zip(files).toString('base64')
}
;(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME,args:['--mute-audio']})
 try{
 const ctx=await b.newContext(),errors=[]
 ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)))
 ctx.setDefaultTimeout(10000)
 await ctx.addInitScript(()=>{if(!navigator.storage)return;navigator.storage.estimate=async()=>({quota:12345,usage:1});window.showOpenFilePicker=async()=>[window.pickZip]})
 async function open(p,title,changed){
  await p.goto(url+'#/shelf')
  await p.evaluate(async ([title,bytes])=>{
   const dir=await navigator.storage.getDirectory(),file=await dir.getFileHandle(title+'.zip',{create:true})
   const w=await file.createWritable();await w.write(Uint8Array.from(atob(bytes),s=>s.charCodeAt(0)));await w.close();window.pickZip=file
  },[title,edition(title,changed)])
  await p.click('[data-act=disc]')
  await p.waitForFunction(name=>JSON.parse(localStorage['verger.v1']||'{}').filePlace?.title===name&&document.querySelector('#busy').classList.contains('hidden'),title)
  return (await state(p)).current
 }
 const state=p=>p.evaluate(()=>JSON.parse(localStorage['verger.v1']))
 const pos=async(p,id)=>(await state(p)).prog[id]?.pos?.['d-001']||0
 async function play(p){
  await p.goto(url+'#/step/0');await p.click('[data-act=play]')
  await p.waitForFunction(()=>{const a=document.querySelector('audio');return !a.paused&&a.readyState>=2&&!a.seeking})
  return p.evaluate(()=>document.querySelector('audio').currentTime)
 }
 async function pauseAt(p,t){
  await p.evaluate(t=>new Promise(resolve=>{const a=document.querySelector('audio');a.addEventListener('pause',()=>resolve(),{once:true});a.currentTime=t;a.pause()}),t)
  await p.waitForFunction(t=>Math.abs(document.querySelector('audio').currentTime-t)<0.2,t)
 }
 const first=await ctx.newPage(),id=await open(first,'Harbour')
 await play(first);await pauseAt(first,42)
 assert(Math.abs(await pos(first,id)-42)<.3)
 const second=await ctx.newPage()
 await second.goto(url);await second.waitForSelector('#app [data-act=play],#app a[href="#/step/0"]')
 await first.click('[data-act=toggle]')
 await first.waitForFunction(()=>!document.querySelector('audio').paused)
 await pauseAt(first,57)
 assert.deepEqual(errors,[])
 const active=await pos(second,id)
 assert(Math.abs(active-57)<.3,'Active first tab lost 57s checkpoint, got '+active)
 const start=await play(second)
 assert(Math.abs(start-54)<1,'Expected a 3s rewind, got '+start)
 await pauseAt(second,86);await second.keyboard.press('Escape')
 assert(Math.abs(await pos(second,id)-86)<.3)
 await first.keyboard.press('Escape');await first.goto('about:blank');await first.close()
 const kept=await pos(second,id)
 assert(Math.abs(kept-86)<.3,'Stale tab overwrote 86s with '+kept)
 console.log('PASS two tabs, 120s track, 42s → 57s → resume at 54s, second checkpoint 86s')
 const next=await open(second,'New title')
 assert.notEqual(next,id);assert(Math.abs(await pos(second,next)-86)<.3)
 const revised=await open(second,'Changed take',true)
 assert.equal(await pos(second,revised),0)
 assert(Math.abs(await pos(second,id)-86)<.3)
 assert.deepEqual(errors,[])
 console.log('PASS rename retains 86s, replaced audio resets, original edition preserved')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
