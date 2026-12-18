// Real browser storage, workers and rendering. No private files or external requests.
const { chromium } = require("playwright-core");
const { zip } = require("../verger/test/fixtures");
const assert = require("node:assert/strict"), fs = require("node:fs"), http = require("node:http");
const server = http.createServer((req, res) => {
  const file = req.url.split("?")[0].replace(/\/$/, "/index.html");
  if (!/^\/(verger|sacristan)\/(index\.html|sw\.js|manifest\.webmanifest|[a-z0-9-]+\.png)$/.test(file)) return res.writeHead(404).end();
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
    await page.goto(base + "/sacristan/");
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
    await page.click('[data-act="restart"]'); await see("Begin");
    await go("details"); await page.click('[data-act="restoreJourney"]'); await see("opens tomorrow");
    await go("lib/long"); await see("Paragraph 1"); await page.evaluate(()=>window.scrollTo(0,820));
    await page.waitForFunction(()=>localStorage.getItem("verger.v1").includes("lib/long"));
    await page.reload(); await page.waitForFunction(()=>scrollY > 750);
    const keys=await page.evaluate(()=>caches.keys());
    for(const app of ["verger","sacristan"]) assert(keys.some(k=>k.startsWith(app+"-v")));
    await ctx.setOffline(true);
    await page.goto(base+"/sacristan/"); assert.match(await page.title(),/Sacristan/);
    await go(""); await see("opens tomorrow");
    assert.deepEqual(errors,[]);
    console.log("PASS Chrome import rollback, retry, daily lock, journeys, reading position and both offline apps");
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; }).finally(()=>server.close());
