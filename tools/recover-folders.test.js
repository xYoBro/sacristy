const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),F=require("../verger/test/fixtures");
const base="http://127.0.0.1:"+(Number(process.env.PORT)||8787)+"/";
(async()=>{
 const c=await chromium.launchPersistentContext('',{executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',serviceWorkers:'block'});
 try{
 const p=c.pages()[0];p.setDefaultTimeout(10000);
 await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
 await p.goto(base);await p.click("#toSacristan");await p.waitForSelector("#setupHome");
 const click=name=>p.getByRole('button',{name,exact:true}).first().click();
 await p.evaluate(async()=>{
  const home=await navigator.storage.getDirectory(),make=(h,n)=>h.getDirectoryHandle(n,{create:true});
  const legacy=await make(home,'Sacristy'),src=await make(legacy,'Sources'),cart=await make(src,'Earlier');
  window.before=JSON.stringify(Whole.blank({title:'Older project'}));window.cart=cart;
  const w=await (await cart.getFileHandle('cartridge.json',{create:true})).createWritable();await w.write(before);await w.close();
  window.dest=await make(home,'Destination');window.showDirectoryPicker=async opts=>opts.mode==='read'?legacy:dest;
 });
 await click('Open existing cartridge to edit');
 await p.setInputFiles('#recover input[type=file]',{name:"Illustrated.verger.zip",mimeType:"application/zip",buffer:F.picturedZip()});
 await click('Create source and open Studio');await click('Cancel copy');await p.getByText('Copy cancelled.',{exact:false}).waitFor();
 assert.deepEqual(await p.evaluate(async()=>Array.fromAsync(dest.keys())),[]);
 await click('Choose working folder');await click('Choose destination and copy');
 await p.waitForFunction(()=>state.screen==='director'&&WH.cart.title==='Older project');
 assert(await p.evaluate(async()=>await sourceText(cart,'cartridge.json')===before && !await cart.isSameEntry(state.root)));
 console.log('PASS interrupted copy leaves no partial project, legacy Sources folder copied, original unchanged, native editor open');
 }finally{await c.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
