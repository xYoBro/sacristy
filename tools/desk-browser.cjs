const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME})
 try{
  const base=process.env.DESK_BASE
  const p=await browser.newPage({viewport:{width:390,height:844}})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.addInitScript(()=>{
   Object.defineProperty(window,'showDirectoryPicker',{value:undefined})
   Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{
    if(location.search)throw Error('Clipboard unavailable')
    window.copied=text
   }}})
  })
  for(const open of [false,true]){
   await p.goto(base)
   await p.locator('#folderHint').waitFor()
   await p.getByRole('link',{name:open?'Open existing work to edit →':'Make',exact:true}).click()
   await p.getByRole('heading',{name:'Open in desktop Chrome'}).waitFor()
   await p.keyboard.press('Escape')
   assert.equal(await p.locator('dialog[open],#newName').count(),0)
   assert.equal(await p.getByText('New work',{exact:true}).count(),0)
   await p.locator('#copyDesk').press('Enter')
   if(open)await p.locator('#deskLink').waitFor()
   else await p.getByText('Link copied').waitFor()
   assert.equal(open?await p.inputValue('#deskLink'):await p.evaluate(()=>window.copied),base+'make/'+(open?'?open':''))
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   await p.locator('a[href="../verger/"]').click()
   await p.getByText('Load a cartridge',{exact:true}).first().waitFor()
  }
  assert.deepEqual(errors,[])
  const supported=await browser.newPage()
  await supported.goto(base)
  assert(await supported.locator('#folderHint').isHidden())
  await supported.getByRole('link',{name:'Make',exact:true}).click()
  await supported.getByText('New work',{exact:true}).waitFor()
  console.log('PASS desktop Chrome, unsupported Make and Open, link copy and fallback, Verger')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
