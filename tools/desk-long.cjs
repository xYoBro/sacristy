const {chromium}=require('playwright-core'),assert=require('node:assert/strict')
;(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROME})
const ctx=await b.newContext({viewport:{width:390,height:844}}),p=await ctx.newPage()
ctx.setDefaultTimeout(10000)
const url=process.env.DESK_BASE,click=(n,t=p)=>t.getByText(n,{exact:true}).filter({visible:true}).first().click(),errors=[]
await ctx.addInitScript(()=>{
 window.showDirectoryPicker=()=>navigator.storage.getDirectory()
 const proto=FileSystemDirectoryHandle.prototype
 proto.requestPermission=async()=>'granted'
})
p.on('pageerror',e=>{errors.push(e.message);console.log('ERR',e.message,e.stack?.slice(0,210))})
p.on('response',r=>{if(r.status()===404)console.log('404',r.url())});p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,160))})
const saved=async()=>{await p.waitForFunction(()=>document.querySelector('#disk')?.textContent.startsWith('Saved'))}
try{
await p.goto(url);await click('Make');await click('New work');await p.fill('#newName','A winter walk');await click('Write')
const fit=async label=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&(!modal.open||modal.scrollWidth<=modal.clientWidth+1)),label)
const ask=async()=>{await click('Ask AI');await p.locator('#helper .row').first().click();await click('Use my own AI')}
const original='Blue paper. At dusk the light appeared.'
const addition=' '+('Mira watched the tiny boat drift quietly through the silver mist. ').repeat(11)+'FINAL MARKER: the lantern stayed lit.'
const boxes=p.locator('[data-edit]')
async function propose(text){
 await ask();await p.fill('#reply',text);await click('Review reply')
 await fit('Review words')
}
for(const width of [1280,768,390]){
 await p.setViewportSize({width,height:844})
 await p.emulateMedia({colorScheme:width===768?'dark':'light'})
 await p.fill('.words',original)
 await propose(original+addition)
 assert.equal(await boxes.count(),1)
 const box=boxes.first()
 const rect=await box.boundingBox()
 console.log(width,'long addition',rect.width,rect.height)
 if(process.env.PROOF)await p.screenshot({path:process.env.PROOF+'/'+width+'.png'})
 assert(rect.width>=20&&rect.height>=20)
 const label=p.locator('label.editPair').first()
 const target=await label.boundingBox()
 assert(target.height>=44&&Math.abs(rect.y-(await label.locator("span").boundingBox()).y)<10)
 await p.mouse.click(target.x+3,target.y+8)
 assert.equal(await p.inputValue('#proposal'),original)
 await box.press('Space')
 assert.equal(await p.inputValue('#proposal'),original+addition)
 await click('Keep original')
 for(const mask of [0,1,2,3]){
  await p.fill('.words',original)
  await propose('Red paper. At dusk the light appeared.'+addition)
  assert.equal(await boxes.count(),2)
  for(let i=0;i<2;i++){
   const control=boxes.nth(i)
   await control.scrollIntoViewIfNeeded()
   const bounds=await control.boundingBox()
   assert(bounds.width>=20&&bounds.height>=20)
   if(!(mask&(1<<i)))await control.press('Space')
  }
  const expected=(mask&1?original.replace('Blue','Red'):original)+(mask&2?addition:'')
  assert.equal(await p.inputValue('#proposal'),expected)
  assert(await p.locator('#proposal').evaluate(el=>el.scrollHeight<=el.clientHeight+1))
  if(mask)await click('Apply words')
  else{assert(await p.isDisabled('#acceptWords'));await click('Keep original')}
  await saved();await p.reload();await click('A winter walk')
  assert.equal(await p.inputValue('.words'),expected)
 }
 console.log('PASS long and mixed changes, pointer, Space, apply and reopen at',width)
}
assert.deepEqual(errors,[])
}finally{await b.close()}})()
