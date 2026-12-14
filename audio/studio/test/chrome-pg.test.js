// Real Chrome check, see chrome.test.js for setup. node pg.js
// Page-side causes of silence, in real Chrome: a held audio engine, a worklet that never delivers.
const { chromium } = require("/opt/node-tools/node_modules/playwright-core");
let fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fail++; };
async function page(init) {
  const b = await chromium.launch({ executablePath: "/tmp/cft/x/chrome-headless-shell-linux64/chrome-headless-shell", args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-file-for-fake-audio-capture=/tmp/rc/voice.wav"] });
  const p = await (await b.newContext()).newPage(); const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("R", { create: true }); });
  await p.addInitScript(init);
  await p.goto("http://127.0.0.1:8765/Sacristan.html"); await p.click("#startBtn"); await p.waitForSelector("#s-mic:not(.hidden)");
  return { b, p, errs };
}
(async () => {
  let { b, p, errs } = await page(() => {
    const O = window.AudioContext;
    window.AudioContext = class extends O { constructor(o) { super(o); this.suspend(); } resume() { return window.__ok ? super.resume() : new Promise(() => {}); } };
  });
  await p.waitForTimeout(4600);
  ok((await p.textContent("#micState")) === "Click anywhere on this page to start the mic.", "held audio engine: " + (await p.textContent("#micState")));
  console.log(await p.textContent("#micDiag"));
  await p.evaluate(() => (window.__ok = true)); await p.mouse.click(5, 5);
  await p.waitForFunction(() => /Hearing you/.test(document.getElementById("micState").textContent), null, { timeout: 5000 }).catch(() => {});
  ok(/Hearing you/.test(await p.textContent("#micState")), "a click wakes it and the voice comes through: " + (await p.textContent("#micState")));
  ok(!errs.length, "no page errors " + errs); await b.close();
  ({ b, p, errs } = await page(() => {
    const d = Object.getOwnPropertyDescriptor(MessagePort.prototype, "onmessage");
    Object.defineProperty(MessagePort.prototype, "onmessage", { set() {}, get: d.get, configurable: true });
  }));
  await p.waitForFunction(() => /Hearing you/.test(document.getElementById("micState").textContent), null, { timeout: 6000 }).catch(() => {});
  ok(/Hearing you/.test(await p.textContent("#micState")) && (await p.evaluate(() => eng.node.constructor.name)) === "ScriptProcessorNode", "silent worklet: switches to the older capture node and hears the voice");
  ok(!errs.length, "no page errors " + errs); await b.close();
  process.exitCode = fail ? 1 : 0;
})();
