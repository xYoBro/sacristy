// Real browser storage, workers and rendering. No private files or external requests.
const { chromium } = require("playwright-core");
const { zip } = require("../verger/test/fixtures");
const assert = require("node:assert/strict"), fs = require("node:fs"), http = require("node:http");
const server = http.createServer((req, res) => {
  const file = req.url.split("?")[0].replace(/\/$/, "/index.html");
  if (file !== "/index.html" && !/^\/(verger|sacristan|check)\/(index\.html|sw\.js|manifest\.webmanifest|[a-z0-9-]+\.png)$/.test(file)) return res.writeHead(404).end();
  res.setHeader("Content-Type", file.endsWith(".js") ? "text/javascript" : file.endsWith(".html") ? "text/html" : file.endsWith(".png") ? "image/png" : "application/manifest+json");
  res.end(fs.readFileSync(__dirname + "/.." + file));
});
const manifest = { verger: 1, id: "demo", title: "Test course", pace: "daily",
  steps: [{id:"one",title:"Begin",label:"Day 1"}, {id:"two",title:"Continue",label:"Day 2",blocks:[{t:"p",text:"Locked reading"}]}],
  library:[{id:"long",title:"Read",blocks:Array.from({length:100},(_,i)=>({t:"p",text:"Paragraph " + i}))}] };
const edition = version => zip({"verger.json":JSON.stringify({...manifest,version}), "one.txt":"first-" + version,"two.txt":"last-" + version});
(async () => {
  await new Promise(resolve=>server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  try {
    const ctx = await browser.newContext({viewport:{width:390,height:844}});
    const page = await ctx.newPage(), errors=[];
    page.setDefaultTimeout(10000);
    page.on("pageerror", e=>errors.push(e.message));
    const go = hash => page.goto(base + "/verger/#/" + hash);
    const load = buffer=>page.setInputFiles("#pickDisc",{name:"demo.zip",mimeType:"application/zip",buffer});
    const see = async text => { try { await page.getByText(text,{exact:false}).first().waitFor(); } catch(e) { console.error(await page.locator("body").innerText(), errors); throw e; } };
    for (const path of ["/","/check/"]) {
      await page.goto(base + path);
      for (const width of [320,375,390,768,1024]) {
        await page.setViewportSize({width,height:844});
        const overflow = await page.evaluate(()=>Array.from(document.querySelectorAll("body *")).filter(el=>el.getBoundingClientRect().right>innerWidth+1).map(x=>x.tagName+"."+x.className));
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), path+" "+width+" "+overflow.slice(0,8));
      }
    }
    await page.goto(base + "/sacristan/");
    await page.waitForSelector("#setupHome");
    if(process.env.DESIGN_SHOTS) await page.screenshot({path:process.env.DESIGN_SHOTS+"/folders.png"});
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(async()=>{await navigator.serviceWorker.register("sw.js"); await navigator.serviceWorker.ready;});
    // Exercise Chrome's real writable handles and LAME, without using a microphone or the user's disk folders.
    const audioCheck = await page.evaluate(async () => {
      state.root = await navigator.storage.getDirectory();
      const d = {folder:"test"}, p = {id:"one"}, e = {takes:[]};
      const tone = Float32Array.from({length:48000}, (_, i) => 0.2 * Math.sin(i * Math.PI / 60));
      eng.sr = 48000;
      const first = await saveNewTake(d, p, e, tone);
      const original = await readFile("takes/test/" + first.file);
      let refused = false;
      try { await saveNewTake(d, p, e, tone); } catch (error) { refused = /list missing/.test(error.message); }
      await writeJSON(manPath(d), {parts:{}});
      const second = await saveNewTake(d, p, e, new Float32Array(48000));
      const back = await readFile("takes/test/" + first.file);
      const encoded = new Blob(await Finish.mp3(tone, 64));
      const decoded = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await encoded.arrayBuffer());
      return [refused, second.n, original.length === back.length && original.every((x,i) => x === back[i]), decoded.duration >= 1];
    });
    assert.deepEqual(audioCheck, [true,2,true,true]);
    console.log("PASS Chrome take collision protection, missing manifest and real MP3 round trip");
    await page.evaluate(async () => {
      const src = document.createElement("canvas"); src.width = 1000; src.height = 500;
      const g = src.getContext("2d"); g.fillStyle="red"; g.fillRect(0,0,500,500); g.fillStyle="blue"; g.fillRect(500,0,500,500);
      const blob = await new Promise(done => src.toBlob(done));
      const row = {for:"Cartridge",file:"Source/Pictures/cartridge.jpg",picture:"Test art",why:"",original:await picOriginal(blob)};
      await picKeep("cartridge",await picMake(blob,null)); await picSave([row]);
      document.body.append(picEditor(row,{render:()=>{}},()=>{}));
    });
    await page.waitForFunction(()=>document.querySelector(".pic-focus")?.naturalWidth===1000);
    await page.evaluate(()=>{
      const sliders = document.querySelectorAll(".pic-frame input[type=range]");
      sliders[0].value=90; sliders[2].value=200; sliders[2].dispatchEvent(new Event("input"));
      document.querySelector(".pic-frame input.dv-input").value="Two colours";
    });
    assert.equal(await page.locator(".pic-strip canvas").first().evaluate(c=>c.getContext("2d").getImageData(20,20,1,1).data[2]),255);
    await page.click(".pic-save");
    await page.waitForFunction(()=>PIC.rows[0].alt==="Two colours");
    assert.deepEqual(await page.evaluate(async()=>{
      const im = await createImageBitmap(new Blob([await readFile("Source/Pictures/cartridge-square.jpg")]));
      return [im.width,im.height,PIC.rows[0].zoom];
    }),[250,250,"2"]);
    console.log("PASS live crop, zoom, metadata and saved square");
    await page.evaluate(manifest=>{
      const side = document.createElement("div"), ph=document.createElement("span"), cap=document.createElement("p");
      side.append(ph,cap); document.body.append(side);
      olVerger(side,ph,cap,async()=>({manifest}),1);
    },manifest);
    const preview=page.frameLocator(".olp-vg iframe");
    await preview.getByText("Locked reading").waitFor();
    await page.getByText("Dark preview",{exact:true}).click();
    await page.getByText("Small phone",{exact:true}).click();
    await page.waitForFunction(()=>{const win=document.querySelector(".olp-vg iframe").contentWindow; return win.innerWidth===320 && win.getComputedStyle(win.document.body).backgroundColor==="rgb(18, 17, 16)";});
    assert.equal(await page.evaluate(()=>localStorage.getItem("verger.v1")),null);
    console.log("PASS isolated step preview, small phone and dark theme");
    // Start with a clean DOM after mounting the picture editor and preview above.
    await page.reload();
    await page.waitForSelector("#setupHome");
    await page.evaluate(async()=>{
      state.root=await navigator.storage.getDirectory();state.whole=true;
      WH.cart=Whole.blank({title:"Sample journal"});
      WH.log={recordings:{}};WH.files={};
      await openWholeDirector();
      if (!$("dvState").textContent.includes("Open the Inbox") || $("dvRail").querySelector(".next")) throw new Error("Expected one first action for an empty journal");
      WH.cart.brief={for:"Family",why:"To hear his own thoughts",way:"By year"};
      for(const title of ["First snow","Looking back"]) WH.cart=Whole.file(WH.cart,{title,date:"2026-12-10",ext:"mp3"}).cart;
      whvRender(false);
    });
    await page.setViewportSize({width:390,height:844});
    assert(await page.locator(".olp-chip").first().isVisible());
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.setViewportSize({width:1346,height:804});
    await page.locator("#dvRail .srow").nth(1).press("Enter");
    await page.locator(".ol-topic summary").nth(1).click();
    await page.locator(".ol-topic[open] a.e").first().press("Space");
    await page.locator(".ol-topic[open] input").first().waitFor();
    await page.getByRole("button",{name:"Cancel",exact:true}).click();
    assert(await page.locator(".ol-topic").nth(1).evaluate(e=>e.open));
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.locator(".guide a").click();
    assert(await page.locator("#hp-what").isVisible());
    await page.locator("#olMenu").click();
    await page.locator("#dvRail .srow").last().click();
    assert(await page.locator("#hp-order").isVisible());
    console.log("PASS studio navigation, inline settings, mobile overview and contextual Help");
    await go(""); await see("Load a cartridge");
    await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
    await load(edition("v1")); await see("Begin");
    await page.click('[data-act="done"]'); await see("opens tomorrow");
    assert(!await page.locator("#app").innerText().then(t=>t.includes("Locked reading")));
    const damaged = edition("v2"); damaged[damaged.indexOf("last-v2")] ^= 1;
    await load(damaged); await see("Damaged file");
    const state = ()=>page.evaluate(async()=>{
      const db = await new Promise(resolve=>{const req=indexedDB.open("verger"); req.onsuccess=()=>resolve(req.result);});
      const get = (store,key)=>new Promise(resolve=>{const req=db.transaction(store).objectStore(store).get(key); req.onsuccess=()=>resolve(req.result);});
      const version=(await get("discs","demo")).manifest.version, first=await (await get("media","demo/one.txt")).text();
      db.close(); return [version,first];
    });
    assert.deepEqual(await state(),["v1","first-v1"]);
    await load(edition("v2")); await page.waitForFunction(()=>document.querySelector("#toast").textContent.includes("loaded"));
    assert.deepEqual(await state(),["v2","first-v2"]);
    await go("details"); await see("Version v2");
    await page.click('[data-act="restart"]'); await see("Start again from the beginning?"); await page.click('[data-act="restartyes"]'); await page.click(".edition .btn"); await see("Begin");
    await go("details"); await page.click('[data-act="restoreJourney"]'); await see("opens tomorrow");
    await go("lib/long"); await see("Paragraph 1"); await page.evaluate(()=>window.scrollTo(0,820));
    await page.waitForFunction(()=>localStorage.getItem("verger.v1").includes("lib/long"));
    await page.reload(); await page.waitForFunction(()=>scrollY > 750);
    const art = require("../verger/test/fixtures").picturedZip();
    await load(art); await page.waitForSelector(".edition img[src]");
    await page.click(".edition img");
    await page.click('[aria-label="Zoom in"]'); await see("150%");
    await page.keyboard.press("Escape"); await page.waitForSelector(".art-view",{state:"detached"});
    await page.click(".edition .btn");
    await page.waitForSelector('#app[data-scene="feature"] .front');
    for (const colorScheme of ["light","dark"]) {
      await page.emulateMedia({colorScheme});
      for (const [width,height] of [[320,568],[375,667],[390,844],[768,1024],[1280,800]]) {
        await page.setViewportSize({width,height});
        await page.waitForTimeout(120);
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        assert(await page.evaluate(()=>{
          const scene=document.querySelector("#scene img"), play=document.querySelector(".play button");
          return scene.naturalWidth > 0 && scene.clientWidth === innerWidth &&
            play.getBoundingClientRect().bottom <= document.querySelector("#tabs").getBoundingClientRect().top;
        }), "art and Play fit at "+width);
        if(process.env.DESIGN_SHOTS) await page.screenshot({path:process.env.DESIGN_SHOTS+"/"+colorScheme+width+".png"});
      }
    }
    await page.click("a.trail");
    await page.waitForSelector('#app[data-scene="journey"] .stages');
    await page.goto(base+"/check/");
    await page.setInputFiles("#file",{name:"art.zip",mimeType:"application/zip",buffer:art});
    await page.waitForSelector("#cover:visible"); await see("No record");
    await go("shelf"); await page.click('[data-act="use"][data-id="demo"]'); await see("opens tomorrow");
    const keys=await page.evaluate(()=>caches.keys());
    for(const app of ["verger","sacristan"]) assert(keys.some(k=>k.startsWith(app+"-v")));
    await ctx.setOffline(true);
    await page.goto(base+"/sacristan/"); assert.match(await page.title(),/Sacristan/);
    await go(""); await see("opens tomorrow");
    assert.deepEqual(errors,[]);
    console.log("PASS Chrome import rollback, retry, daily lock, journeys, reading position and both offline apps");
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; }).finally(()=>server.close());
