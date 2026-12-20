// Desk opens cartridges made in Classic Studio: from the Sacristy folder, and from a .verger.zip on its own.
// It only reads them: the test checks that no file in the folder changes.
const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),{execFileSync}=require('child_process')
const R=path.join(__dirname,'..')
// A recorded book with a plan in periods and a shelf behind two doors, as Classic Studio's readings kind packs one.
const book={verger:1,id:'year-of-books',title:'A Year of Books',pace:'daily',words:{step:'Day',steps:'Days',group:'Season',groups:'Seasons'},
 groups:[{id:'p1',title:'Winter'},{id:'p2',title:'Spring'}],
 tracks:[{id:'A1',src:'audio/A1.mp3',title:'Rivers 1',seconds:420},{id:'A2',src:'audio/A2.mp3',title:'Rivers 2',seconds:480},{id:'B1',src:'audio/B1.mp3',title:'Coasts 1',seconds:300}],
 steps:[{id:'d1',title:'Rivers 1, Rivers 2',group:'p1',tracks:['A1','A2']},{id:'d2',title:'Coasts 1',group:'p2',tracks:['B1']}],
 collection:{word:'Books',title:'Every book, any time',doors:[{id:'sel',title:'Selections'},{id:'all',title:'Every book'}],
  sections:[{title:'Short walks',door:'sel',items:[{id:'s1',title:'Quiet water',tracks:['B1']}]},{title:'Land',door:'all',items:[{id:'R',title:'Rivers',tracks:['A1','A2']}]}]},
 library:[{id:'how',title:'How to listen'}]}
const zip=execFileSync('python3',['-I','-c',"import sys,io,zipfile,json\nm=json.loads(sys.stdin.read());b=io.BytesIO()\nwith zipfile.ZipFile(b,'w') as z:\n z.writestr('verger.json',json.dumps(m))\n for t in m['tracks']: z.writestr(t['src'],b'ID3'+bytes(64))\nsys.stdout.buffer.write(b.getvalue())"],{input:JSON.stringify(book)})
const readme=fs.readFileSync(path.join(R,'folder/Studio READ ME FIRST.txt'),'utf8')
;(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROME})
const ctx=await b.newContext({viewport:{width:1240,height:890}}),p=await ctx.newPage()
ctx.setDefaultTimeout(10000)
const click=(n)=>p.getByText(n,{exact:true}).filter({visible:true}).first().click(),errors=[]
await ctx.addInitScript(()=>{window.showDirectoryPicker=async()=>(await navigator.storage.getDirectory()).getDirectoryHandle('Sacristy',{create:true});FileSystemDirectoryHandle.prototype.requestPermission=async()=>'granted'})
p.on('pageerror',e=>{errors.push(e.message);console.log('ERR',e.message)})
try{
await p.goto(process.env.DESK_BASE+'make/')
const snapshot=()=>p.evaluate(async()=>{const out=[];async function walk(d,pre){for await(const[n,h]of d.entries()){if(h.kind==='file'){const f=await h.getFile();out.push(pre+n+':'+f.size+':'+f.lastModified)}else await walk(h,pre+n+'/')}}
 await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('Sacristy',{create:true}),'');return out.sort().join('\n')})
await p.evaluate(async([readme,z])=>{
 const root=await (await navigator.storage.getDirectory()).getDirectoryHandle('Sacristy',{create:true})
 const put=async(d,n,data)=>{const w=await (await d.getFileHandle(n,{create:true})).createWritable();await w.write(data);await w.close()}
 const studio=await root.getDirectoryHandle('My studio',{create:true});await put(studio,'READ ME FIRST.txt',readme)
 const src=await (await studio.getDirectoryHandle('Sources',{create:true})).getDirectoryHandle('A Year of Books',{create:true})
 await put(src,'cartridge.json',JSON.stringify({id:'year-of-books',title:'A Year of Books',readings:{}}))
 const later=await (await studio.getDirectoryHandle('Sources')).getDirectoryHandle('Strength',{create:true})
 await put(later,'cartridge.json',JSON.stringify({id:'strength',title:'Strength',workouts:'Source/program.liftoscript'}))
 const out=await root.getDirectoryHandle('For the family',{create:true});await put(out,'A Year of Books.verger.zip',Uint8Array.from(atob(z),c=>c.charCodeAt(0)))
},[readme,zip.toString('base64')])
const before=await snapshot()
await p.reload();await click('Open existing…');await click('Made in Classic Studio')
await p.getByText('A recorded book with a reading plan · Packed').waitFor();await p.getByText('A training program · Not packed yet').waitFor()
console.log('PASS Classic cartridges listed from the Sacristy folder, packed or not')
await click('A Year of Books');await p.locator('.classic h1').waitFor()
const page=await p.innerText('#app')
for(const t of ['A RECORDED BOOK WITH A READING PLAN','2 days, one a day','Winter','Day 1 · Rivers 1, Rivers 2','2 recordings · 15 min','Every book, any time','Selections','Short walks','Land','Library','How to listen'])assert(page.includes(t),'shows '+t)
assert.equal(await p.locator('.classic details[open]').count(),1)
console.log('PASS a Classic cartridge in its own words: days by season, shelf by door, pages')
await click('Spring');await p.getByText('Day 2 · Coasts 1').waitFor()
const [tab]=await Promise.all([ctx.waitForEvent('page'),click('Open in Verger')]);await tab.waitForLoadState();await tab.close()
await click('All work');await p.getByText('Begin a recording.').waitFor()
console.log('PASS fold, Open in Verger and back to All work')
await click('Open existing…');await p.setInputFiles('#openZip',{name:'A Year of Books.verger.zip',mimeType:'application/zip',buffer:zip})
await p.locator('.classic h1').waitFor();assert((await p.innerText('#app')).includes('LISTENING COPY'))
console.log('PASS a Classic ZIP chosen on its own opens to look through')
await click('Open…');await p.setInputFiles('#openZip',{name:'broken.verger.zip',mimeType:'application/zip',buffer:Buffer.from('broken')})
await p.getByText('Cannot recover this ZIP').waitFor();await p.keyboard.press('Escape')
assert.equal(await snapshot(),before,'Desk changed nothing in the Sacristy folder')
assert.deepEqual(errors,[])
console.log('PASS a broken ZIP still refused, and nothing in the folder changed')
}catch(e){console.log('FAIL',e.message);process.exitCode=1}finally{await b.close()}
})()
