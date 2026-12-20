const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),fs=require('fs')
;(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROME})
const ctx=await b.newContext({viewport:{width:1240,height:890}}),p=await ctx.newPage()
ctx.setDefaultTimeout(10000)
const url=process.env.DESK_BASE,click=(n,t=p)=>t.getByText(n,{exact:true}).filter({visible:true}).first().click(),errors=[]
await ctx.addInitScript(()=>{
 window.showDirectoryPicker=()=>navigator.storage.getDirectory()
 const proto=FileSystemDirectoryHandle.prototype
 proto.requestPermission=async()=>'granted'
 navigator.mediaDevices.getUserMedia=async()=>{
 const a=new AudioContext(),osc=a.createOscillator(),d=a.createMediaStreamDestination(),gain=a.createGain()
 gain.gain.value=.08;osc.connect(gain);gain.connect(d);osc.start();await a.resume()
 return d.stream}
})
p.on('pageerror',e=>{errors.push(e.message);console.log('ERR',e.message,e.stack?.slice(0,210))})
p.on('response',r=>{if(r.status()===404)console.log('404',r.url())});p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,160))})
const saved=async()=>{await p.waitForFunction(()=>document.querySelector('#disk')?.textContent.startsWith('Saved'))}
try{
await p.goto(url);await click('Make');await click('New work');await p.fill('#newName','A winter walk');await click('Write')
await p.fill('.name','First snow');await p.fill('.words','The path is quiet.');await saved()
console.log('PASS source',await p.evaluate(async()=>JSON.parse(await (await readFile(folders.get(work),'Sacristan.json')).text()).items[0].body))
await click('Photo')
await p.setInputFiles('#imageFile',require('path').join(__dirname,'../verger/icon-192.png'));await p.fill('#creditSource','Verger icon');await p.fill('#creditLicence','Local test only');await click('Save photo');await saved()
await click('Add audio');await p.setInputFiles('dialog input[type=file]',require('path').join(__dirname,'../make/sample.wav'));await click('Import selected')
await p.getByLabel('Play take').click();await p.waitForFunction(()=>document.querySelector('audio')?.currentTime>0);await click('Mark reviewed');await saved()
await click('New book');await p.fill('#bookTitle','A morning');await p.fill('#chapterTitle','River');await click('Create book')
await p.fill('.words','A river is flowing.');await click('Studio')
await p.keyboard.press('Space');await p.waitForSelector('#timer');await p.waitForTimeout(2100);await p.keyboard.press('Space');await click('Review takes')
await p.locator('button.row').filter({hasText:'River'}).click();await click('Mark reviewed');await saved()
console.log('PASS media recorder and imported review',await p.evaluate(()=>work.items.map(x=>[x.audio,originLabel(x)])))
await p.reload();await click('A winter walk');await click('Share');await click('Make listening copy');await p.getByText('Open in Verger',{exact:true}).waitFor({timeout:30000})
let [d]=await Promise.all([p.waitForEvent('download'),click('Download ZIP')]);await d.saveAs('live.verger.zip')
console.log('PASS reopen, pack, download')
const [listener]=await Promise.all([ctx.waitForEvent('page'),click('Open in Verger')]);await listener.getByText("Open Today",{exact:true}).waitFor()
console.log((await listener.innerText('body')).slice(0,310));if(await listener.getByText('Open Today',{exact:true}).count())await click('Open Today',listener);await listener.getByText('First snow',{exact:true}).first().waitFor()
await listener.locator('[data-act=play]').first().click();await listener.locator('[data-act=toggle]').waitFor();await listener.waitForTimeout(650);console.log((await listener.innerText('body')).slice(-200))
await listener.waitForFunction(()=>document.querySelector('audio')?.currentTime>0 || document.querySelector('.left')?.innerText.includes('0:07'),null,{timeout:5500})
console.log('PASS handoff and advancing playback')
await click('Open…');await p.setInputFiles('#openZip','live.verger.zip');await click('Create copy and open');await p.locator('.name').waitFor();await saved()
assert(await p.evaluate(()=>work.uid!==works[1].uid&&work.order.length===2&&work.items[1].group==='A morning'&&work.assets[work.items[0].audio].kind==='packed'&&typeof work.photos[work.items[0].id]==='string'))
console.log('PASS recovered new source, artwork and group');assert.equal(errors.length,0)
}catch(e){console.log((await p.innerText('body')).slice(-660));throw e}finally{await b.close()}
})()
