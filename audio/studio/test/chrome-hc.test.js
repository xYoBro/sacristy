// Real Chrome check, see chrome.test.js for setup. node hc.js
// Chrome hiding the mic list (no kept OK): node hc.js
const { chromium } = require("/opt/node-tools/node_modules/playwright-core");
const EXE = "/tmp/cft/x/chrome-headless-shell-linux64/chrome-headless-shell";
let fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fail++; };
async function run(wav, perm, url) {
  const b = await chromium.launch({ executablePath: EXE, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-audio-capture=${wav}`] });
  const ctx = await b.newContext();
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript((perm) => {
    window.__hide = true;
    const en = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices);
    navigator.mediaDevices.enumerateDevices = async () => window.__hide ? [{ kind: "audioinput", deviceId: "", label: "", groupId: "" }] : en();
    const q = navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query = async (d) => d.name === "microphone" ? { state: window.__hide ? perm : "granted" } : q(d);
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("R", { create: true });
  }, perm);
  await p.goto(url); await p.click("#startBtn"); await p.waitForSelector("#s-mic:not(.hidden)");
  await p.waitForTimeout(5200);
  const r = { opts: await p.$$eval("#micSel option", (o) => o.map((x) => x.text)), msg: await p.textContent("#micState"), next: !(await p.isDisabled("#micNext")), retry: await p.isVisible("#micRetry"), pick: await p.isVisible("#micPick") };
  return { b, p, r, errs };
}
(async () => {
  const url = "http://127.0.0.1:8765/Sacristan.html";
  let { b, p, r, errs } = await run("/tmp/rc/zero.wav", "prompt", url);
  console.log(JSON.stringify(r));
  ok(r.opts.length === 1 && r.opts[0] === "Fake Default Audio Input (picked in Chrome)", "hidden list names what Chrome gives: " + r.opts[0]);
  ok(/^No voice is coming from Fake Default Audio Input\. Press Choose another mic/.test(r.msg) && /Privacy & Security/.test(r.msg) && /What Chrome reports: Chrome \d+ reports 1 input, names hidden · mic permission: prompt · using "Fake Default Audio Input", live · \d+ Hz, \d ch · audio running, \w+, \d+ blocks · signal: none, pure zeros/.test(await p.textContent("#micDiag")) && !r.next && await p.isVisible("#micPick"), "no kept OK + silence: says why, can't go on, Try again shows");
  console.log(await p.textContent("#micDiag")); await p.screenshot({ path: "h1.png" });
  // the OK is kept now: Chrome sends devicechange, the full list comes in
  await p.evaluate(() => { window.__hide = false; navigator.mediaDevices.dispatchEvent(new Event("devicechange")); }); await p.waitForTimeout(800);
  const opts = await p.$$eval("#micSel option", (o) => o.map((x) => x.text));
  ok(opts.length === 3 && opts.includes("Fake Audio Input 1"), "list fills in on devicechange: " + opts.join(" | "));
  ok(!errs.length, "no page errors " + errs.join()); await b.close();
  ({ b, p, r, errs } = await run("/tmp/rc/voice.wav", "prompt", url));
  console.log(JSON.stringify(r));
  ok(/^Hearing you on Fake Default Audio Input\. If that isn.t the mic you mean to read into, press Choose another mic/.test(r.msg) && r.next && r.pick, "hidden but hearing: can go on, told to check it's the podcast mic");
  await b.close();
  ({ b, p, r } = await run("/tmp/rc/silence.wav", "granted", url));
  ok(/Choose another mic/.test(r.msg), "granted but one input: same advice: " + r.msg);
  await b.close();
  process.exitCode = fail ? 1 : 0;
})();
