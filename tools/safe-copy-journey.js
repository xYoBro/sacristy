// A safe copy, from the press on Home to a new computer: in real Chrome, with made-up folders in Chrome's own storage.
// The copy it makes is also taken out to disk and checked by tools/archive.py, which knows nothing of this code.
const fs = require("node:fs"), path = require("node:path"), os = require("node:os"), { execFileSync } = require("node:child_process");
require("./journey.js")(async ({ page, studio, assert, shot }) => {
  const ok = (m) => console.log("PASS " + m);
  // what the page can do for the test: folders under Chrome's own storage, read whole
  await page.evaluate(() => {
    const top = () => navigator.storage.getDirectory();
    window.FT = {
      put: async (p, data) => { const parts = p.split("/"), n = parts.pop(); let d = await top(); for (const x of parts) d = await d.getDirectoryHandle(x, { create: true }); const w = await (await d.getFileHandle(n, { create: true })).createWritable(); await w.write(data); await w.close(); },
      dir: async (p) => { let d = await top(); for (const x of p.split("/").filter(Boolean)) d = await d.getDirectoryHandle(x, { create: true }); return d; },
      rm: async (p) => { const parts = p.split("/"), n = parts.pop(); await (await FT.dir(parts.join("/"))).removeEntry(n, { recursive: true }); },
      all: async (p) => { const out = {}; await (async function walk(d, at) { for await (const [n, e] of d.entries()) if (e.kind === "directory") { out[at + n + "/"] = "folder"; await walk(e, at + n + "/"); } else { const u = new Uint8Array(await (await e.getFile()).arrayBuffer()); out[at + n] = u.length + ":" + [...new Uint8Array(await crypto.subtle.digest("SHA-256", u))].map((x) => x.toString(16).padStart(2, "0")).join(""); } })(await FT.dir(p), ""); return out; },
      noise: (n, seed) => { const u = new Uint8Array(n); let x = seed; for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; u[i] = x >> 16; } return u; },
    };
  });
  const T = (fn, ...a) => page.evaluate(([f, x]) => FT[f](...x), [fn, a]), putN = (p, n, seed) => page.evaluate(([p, n, s]) => FT.put(p, FT.noise(n, s)), [p, n, seed]);
  const pickNext = (p) => page.evaluate((p) => { window.showDirectoryPicker = async () => { if (!p) throw Object.assign(new Error("no"), { name: "AbortError" }); return FT.dir(p); }; }, p);
  const safe = page.locator("#safe"), press = (n) => safe.getByRole("button", { name: n, exact: true }).click(), text = () => safe.innerText();
  const title = (t) => page.waitForFunction((t) => document.querySelector("#safeLabel")?.textContent === t, t, { timeout: 60000 }).catch(async () => assert.fail(`waited for “${t}”, on screen: ${await text()}`));
  const C = "Drive/Sacristy safe copy", A = "Sacristy/Studio/Sources/A book", same = async () => { const a = await T("all", "Sacristy"), b = await T("all", C + "/Sacristy"); assert.deepEqual(b, a); return a; };
  const earlier = async () => Object.keys(await T("all", C)).filter((k) => /^Earlier\/.*[^/]$/.test(k)).map((k) => k.replace(/^Earlier\/[\d. -]+\//, "Earlier/<when>/")).sort();

  // ---------- a studio with a bit of everything, one recording too long to hold at once ----------
  for (const [p, n] of [["takes/Day 01/a.flac", 90000], ["takes/Day 01/b.flac", 70000], ["Recordings/Café, été.wav", 50000], ["cartridge.json", 800], ["Source/scripts.txt", 4000]]) await putN(`${A}/${p}`, n, n);
  await putN(A + "/Recordings/An hour.wav", (33 << 20) + 77, 5); await putN("Sacristy/Cartridges/A book.verger.zip", 200000, 9); await T("put", "Sacristy/.DS_Store", "junk"); await T("dir", "Sacristy/Studio/Inbox/Filed");
  await page.evaluate(() => navHome()); await page.waitForFunction(() => !document.querySelector("#safeLine").classList.contains("hidden"));
  assert.equal(await page.locator("#safeBtn").innerText(), "Make a safe copy"); await shot("safe-1-home");
  const before = await T("all", "Sacristy");
  await page.click("#safeBtn"); await title("A safe copy of everything"); await shot("safe-2-first");

  // ---------- places it can't go ----------
  for (const [p, re] of [["Sacristy/Cartridges", /inside Sacristy itself/], ["Sacristy", /inside Sacristy itself/]]) { await pickNext(p); await press("Choose a drive"); await page.waitForFunction((r) => new RegExp(r).test(document.querySelector("#safe").innerText), re.source); }
  await page.evaluate(() => { window.showDirectoryPicker = () => navigator.storage.getDirectory(); }); await press("Choose a drive"); await page.waitForFunction(() => /already on that disk/.test(document.querySelector("#safe").innerText));
  ok("a safe copy can't go inside Sacristy, or on the disk it's on");

  // ---------- the first copy ----------
  await pickNext("Drive"); await press("Choose a drive"); await title("Your safe copy is up to date"); await shot("safe-3-done");
  const all = await T("all", "Sacristy"); assert.deepEqual(all, before, "nothing in Sacristy changed"); const copy = await T("all", C + "/Sacristy"); delete all[".DS_Store"]; assert.deepEqual(copy, all);
  assert.match(await text(), /every one was read back from the drive and is right/);
  ok("one press copies everything, reads each file back, and changes nothing in Sacristy");
  await press("Done"); assert.match(await page.locator("#safeBtn").innerText(), /^Safe copy: \w+ \d+/);
  await T("rm", "Sacristy/.DS_Store");

  // ---------- out to disk: the other tool agrees ----------
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "safe-")), out = async (from, to) => { for (const [k, v] of Object.entries(await T("all", from))) { const f = path.join(to, k); if (v === "folder") { fs.mkdirSync(f, { recursive: true }); continue; } fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(await page.evaluate(async ([d, k]) => { const parts = k.split("/"), n = parts.pop(), h = parts.length ? await FT.dir(d + "/" + parts.join("/")) : await FT.dir(d), u = new Uint8Array(await (await (await h.getFileHandle(n)).getFile()).arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 9000) s += String.fromCharCode(...u.subarray(i, i + 9000)); return btoa(s); }, [from, k]), "base64")); } };
  const py = (...a) => execFileSync("python3", [path.join(__dirname, "archive.py"), ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  await out(C, tmp + "/copy"); fs.writeFileSync(tmp + "/copy/Sacristy/.DS_Store", "Finder was here"); assert.match(py("verify", tmp + "/copy"), /verify complete/); py("restore", tmp + "/copy", tmp + "/back"); assert(fs.existsSync(tmp + "/back/Studio/Sources/A book/Recordings/An hour.wav"));
  fs.appendFileSync(tmp + "/copy/Sacristy/Studio/Sources/A book/cartridge.json", "x"); assert.throws(() => py("verify", tmp + "/copy"));
  ok("tools/archive.py checks and restores the same copy, and sees a changed file");

  // ---------- again, with nothing changed; then with a day's work ----------
  const again = async (t = "Your safe copy is up to date") => { await page.evaluate(() => navHome()); await page.click("#safeBtn"); await title("A safe copy of everything"); await press("Copy now to Drive"); await title(t); return text(); };
  // the apps, beside the copy: only the file the site says it is
  const kit = Buffer.from("the apps, zipped"), sha = require("node:crypto").createHash("sha256").update(kit).digest("hex"); let serve = "<html>Sign in</html>";
  await page.route("**/offline/version.json", (r) => r.fulfill({ json: { version: "one", sha256: sha } })); await page.route("**/offline/Sacristy-apps.zip", (r) => r.fulfill({ body: serve }));
  assert.match(await again(), /Nothing had changed/); assert.deepEqual(await earlier(), []); ok("with nothing changed, nothing is copied"); await press("Done");
  assert(!(await T("all", C))["Sacristy apps.zip"], "a sign-in page isn't taken for the apps"); serve = kit; assert.match(await again(), /The apps are on it too/); assert.equal((await T("all", C))["Sacristy apps.zip"], kit.length + ":" + sha); await press("Done"); ok("the apps go on the drive too, and only the real ones");
  for (const mode of ["moved by Chrome", "copied, where Chrome can't move"]) {
    if (mode[0] === "c") await page.evaluate(() => { delete FileSystemFileHandle.prototype.move; delete FileSystemHandle.prototype.move; }); assert.equal(await page.evaluate(() => typeof FileSystemFileHandle.prototype.move), mode[0] === "c" ? "undefined" : "function");
    const s = mode.length; await putN(A + "/Source/scripts.txt", 4000, s); await putN(A + "/takes/Day 02/c.flac", 1000, s); await putN("Sacristy/Cartridges/A book.verger.zip", 210000 + s, s);
    await T("put", A + "/gone.txt", "to be deleted " + mode); await again(); await press("Done"); await T("rm", A + "/gone.txt");
    await page.evaluate(async (A) => { const u = await (await (await (await FT.dir(A + "/takes/Day 01")).getFileHandle("b.flac")).getFile()).arrayBuffer(); await FT.put(A + "/takes/Set aside/b.flac", u); await FT.rm(A + "/takes/Day 01/b.flac"); await FT.put(A + "/takes/Day 01/b.flac.txt", "x"); }, A);
    await again(); await same(); await press("Done");
    const kept = await earlier(); assert(kept.some((k) => k.endsWith("A book/gone.txt")) && kept.some((k) => k.endsWith("Source/scripts.txt")), kept.join()); assert(!kept.some((k) => k.endsWith("b.flac")), "a file only moved isn't kept twice"); assert.equal(kept.filter((k) => /verger\.zip$/.test(k)).length, 1, kept.join());
    await page.evaluate(async (A) => { await FT.put(A + "/takes/Day 01/b.flac", FT.noise(70000, 70000)); await FT.rm(A + "/takes/Set aside"); }, A);
    ok(`what's replaced or deleted goes to Earlier (${mode}); a renamed file isn't copied twice; one earlier packed file is kept`);
  }
  // every byte in the copy, and every byte that was ever replaced, is what it was
  await again(); await same(); await press("Done");

  // ---------- trouble ----------
  const fails = (name, msg, when) => page.evaluate(([name, msg, when]) => { const real = FileSystemWritableFileStream.prototype.write; window.unbreak = () => { FileSystemWritableFileStream.prototype.write = real; }; let n = 0; FileSystemWritableFileStream.prototype.write = function (d) { if (d?.byteLength > 500 && ++n > when) return Promise.reject(new DOMException(msg, name)); return real.call(this, d); }; }, [name, msg, when]);
  const more = async (seed) => { for (let i = 0; i < 6; i++) await putN(`${A}/takes/Day 0${3 + i}/t${seed}.flac`, 3000 + i, seed * 10 + i); await putN(A + "/Source/scripts.txt", 4100, seed); };
  const good = await T("all", C + "/Sacristy"); await more(1); await fails("QuotaExceededError", "The disk is full", 2); assert.match(await again("The copy isn't finished"), /disk is full[\s\S]*Nothing in Sacristy changed/);
  await page.evaluate(() => unbreak()); const left = await T("all", C); for (const [k, v] of Object.entries(good)) if (v !== "folder") assert(Object.entries(left).some(([n, x]) => x === v), "still somewhere on the drive: " + k);
  for (const [k, v] of Object.entries(left)) { assert(!v.startsWith("0:"), "no empty file is left: " + k); const g = k.startsWith("Sacristy/") && good[k.slice(9)]; if (g) assert(v === g || (await T("all", "Sacristy"))[k.slice(9)] === v, "the old one or the new one, never neither: " + k); }
  for (const k in good) assert(left["Sacristy/" + k], "still in the copy: " + k);
  assert.equal(await page.evaluate(async () => JSON.parse(await (await (await (await FT.dir("Drive/Sacristy safe copy")).getFileHandle("Safe copy.json")).getFile()).text()).unfinished), true);
  await press("Try again"); await title("Your safe copy is up to date"); await same(); await press("Done"); ok("a full drive: it says so, nothing that was on it is lost, and Try again finishes it");

  await more(2); await page.evaluate(() => { const real = FileSystemFileHandle.prototype.getFile; window.unbreak = () => { FileSystemFileHandle.prototype.getFile = real; }; FileSystemFileHandle.prototype.getFile = function () { return this.name === "a.flac" ? Promise.reject(new DOMException("The requested file could not be read", "NotReadableError")) : real.call(this); }; });
  await putN(A + "/takes/Day 01/a.flac", 90000, 77); await T("put", A + "/takes/Day 01/.c2.flac.icloud", "x"); const t = await again("Almost everything is copied"); assert.match(t, /2 files couldn't be copied/); assert.match(t, /a\.flac: A file couldn't be read/); assert.match(t, /c2\.flac: still only in iCloud/); await shot("safe-4-almost"); await page.evaluate(() => unbreak());
  assert((await T("all", C + "/Sacristy"))["Studio/Sources/A book/takes/Day 01/a.flac"] === good["Studio/Sources/A book/takes/Day 01/a.flac"], "the good copy already there stays");
  await T("rm", A + "/takes/Day 01/.c2.flac.icloud"); await press("Try again"); await title("Your safe copy is up to date"); await same(); await press("Done"); ok("a file that can't be read, or is only in iCloud, is named; the rest is copied and the earlier copy of it stays");

  await more(3); await page.evaluate(() => { const real = FileSystemWritableFileStream.prototype.write; window.unbreak = () => { FileSystemWritableFileStream.prototype.write = real; }; FileSystemWritableFileStream.prototype.write = async function (d) { if (d?.byteLength > 500) await new Promise((r) => setTimeout(r, 400)); return real.call(this, d); }; });
  await page.evaluate(() => navHome()); await page.click("#safeBtn"); await press("Copy now to Drive"); await title("Making a safe copy"); await page.keyboard.press("Escape"); assert(await safe.isVisible(), "Escape doesn't hide it"); await press("Stop"); await title("Stopped part way"); await page.evaluate(() => unbreak()); assert.equal(await page.evaluate(() => state.busy), false);
  await press("Try again"); await title("Your safe copy is up to date"); await same(); await press("Done"); ok("Stop stops it, and the next press carries on");

  // ---------- the wrong folder, two tabs, a silent network, a stop anywhere ----------
  await putN("Other/Studio/one.flac", 900, 3); const kept0 = await T("all", C); await page.evaluate(async () => { window.mine = state.home; state.home = await FT.dir("Other"); }); await page.click("#safeBtn"); await press("Copy now to Drive"); await title("Is this the right Sacristy?"); await shot("safe-6-wrong");
  await press("Stop here"); const now0 = await T("all", C); delete kept0["Safe copy.json"]; delete now0["Safe copy.json"]; assert.deepEqual(now0, kept0); await page.evaluate(() => { state.home = mine; }); ok("a different or half-empty Sacristy asks before it touches the copy");

  await page.evaluate(() => new Promise((r) => { navigator.locks.request("sacristan-safe-copy", () => { r(); return new Promise((free) => { window.free = free; }); }); })); await page.click("#safeBtn"); await press("Copy now to Drive"); await page.waitForFunction(() => /another tab/.test(document.querySelector("#safe").innerText)); await page.evaluate(() => free()); await press("Close"); ok("two at once: the second waits its turn");

  await page.unroute("**/offline/version.json"); await page.route("**/offline/version.json", () => {}); await page.click("#safeBtn"); await press("Copy now to Drive"); await page.waitForFunction(() => /The apps too/.test(document.querySelector("#safe").innerText)); await press("Stop"); await title("Your safe copy is up to date"); await press("Done");
  await page.unroute("**/offline/version.json"); await page.route("**/offline/version.json", (r) => r.abort()); ok("a silent network can't hold up a finished copy");

  await page.evaluate(() => { const real = Blob.prototype.arrayBuffer; window.unbreak = () => { Blob.prototype.arrayBuffer = real; }; Blob.prototype.arrayBuffer = async function () { await new Promise((r) => setTimeout(r, 250)); return real.call(this); }; });
  await page.click("#safeBtn"); await safe.locator("summary").click(); await press("Check a copy"); await title("Checking the copy"); await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await page.waitForTimeout(200); assert(await safe.isVisible(), "two Escapes don't hide it"); await press("Stop"); await title("Stopped"); await page.evaluate(() => unbreak()); await press("Back"); await title("A safe copy of everything"); await press("Close"); ok("a check can be stopped, and leads back");

  await T("put", "Drive two/Sacristy safe copy/Sacristy/half.flac", ""); await pickNext("Drive two"); await page.click("#safeBtn"); await press("Use another drive"); await title("Your safe copy is up to date"); const two = await T("all", "Drive two/Sacristy safe copy"); assert(!Object.keys(two).some((k) => /half\.flac/.test(k))); await press("Done"); await T("rm", "Drive two"); await page.evaluate(async () => kv.set("safeCopies", (await kv.get("safeCopies")).filter((c) => c.label === "Drive"))); ok("a first copy cut off before it could say so is taken up again, not refused");

  // ---------- a drive where Day 01 and day 01 are one name, as on most Macs; a folder that became a file ----------
  await page.evaluate(() => { const P = FileSystemDirectoryHandle.prototype, real = [P.getFileHandle, P.getDirectoryHandle, P.removeEntry], match = async (d, n) => { for await (const k of d.keys()) if (k.toLowerCase() === n.toLowerCase()) return k; return n; }; window.unfold = () => { [P.getFileHandle, P.getDirectoryHandle, P.removeEntry] = real; }; for (const [i, f] of ["getFileHandle", "getDirectoryHandle", "removeEntry"].entries()) P[f] = async function (n, o) { return real[i].call(this, await match(this, n), o); }; });
  await page.evaluate(async (A) => { const d = await FT.dir(A + "/takes/Day 01"), was = []; for await (const [n, h] of d.entries()) was.push([n, await (await h.getFile()).arrayBuffer()]); await FT.rm(A + "/takes/Day 01"); for (const [n, b] of was) await FT.put(`${A}/takes/day 01/${n === "b.flac" ? "B.flac" : n}`, n === "a.flac" ? FT.noise(90000, 4321) : b); }, A);
  const names = async (p) => Object.fromEntries(Object.entries(await T("all", p)).map(([k, v]) => [k.toLowerCase(), v])), aside0 = (await earlier()).length; await again(); assert.deepEqual(await names(C + "/Sacristy"), await names("Sacristy")); assert.equal((await earlier()).length, aside0 + 1, "the changed one is kept, once"); await press("Done"); assert.match(await again(), /Nothing had changed/); assert.deepEqual(await names(C + "/Sacristy"), await names("Sacristy"));
  await press("Done"); await out(C, tmp + "/fold"); assert.match(py("verify", tmp + "/fold"), /verify complete/); await page.evaluate(() => unfold()); await again(); await names(C + "/Sacristy"); await press("Done"); ok("a rename that only changes capitals loses nothing");
  await putN(A + "/extra/x.txt", 40, 1); await again(); await press("Done"); await T("put", C + "/Sacristy/Studio/Sources/A book/extra/.DS_Store", "Finder"); await T("rm", A + "/extra"); await T("put", A + "/extra", "now a file"); await again("Almost everything is copied"); await press("Try again"); await title("Your safe copy is up to date"); assert.deepEqual(await names(C + "/Sacristy"), await names("Sacristy")); await press("Done"); ok("a folder that became a file is sorted out by the next press");
  await page.evaluate(async (A) => { const d = await FT.dir(A + "/takes/day 01"), was = []; for await (const [n, h] of d.entries()) was.push([n, await (await h.getFile()).arrayBuffer()]); await FT.rm(A + "/takes/day 01"); for (const [n, b] of was) await FT.put(`${A}/takes/Day 01/${n === "B.flac" ? "b.flac" : n}`, b); }, A); await again(); await press("Done"); assert.deepEqual(await names(C + "/Sacristy"), await names("Sacristy"));

  // ---------- a spoiled drive ----------
  const onDrive = async (p) => { const want = ("Studio/Sources/A book/" + p).toLowerCase(); return C + "/Sacristy/" + Object.keys(await T("all", C + "/Sacristy")).find((k) => k.toLowerCase() === want); };
  const spoil = (p) => page.evaluate(async (p) => { const parts = p.split("/"), n = parts.pop(), h = await (await FT.dir(parts.join("/"))).getFileHandle(n), u = new Uint8Array(await (await h.getFile()).arrayBuffer()); u[7] ^= 1; const w = await h.createWritable(); await w.write(u); await w.close(); }, p);
  await spoil((await onDrive("takes/Day 01/b.flac"))); await page.click("#safeBtn"); await safe.locator("summary").click(); await press("Check a copy"); await title("Some files aren't right"); assert.match(await text(), /takes\/Day 01\/b\.flac: not as it was/i); await press("Back"); await title("A safe copy of everything"); await press("Close");
  await page.evaluate(async () => { const c = await FT.dir("Drive/Sacristy safe copy"), h = await c.getFileHandle("Safe copy.json"), r = JSON.parse(await (await h.getFile()).text()); r.checked = "2020-01-01T00:00:00Z"; const w = await h.createWritable(); await w.write(JSON.stringify(r)); await w.close(); });
  assert.match(await again(), /1 file had gone bad on the drive and was put right/); assert.deepEqual(await names(C + "/Sacristy"), await names("Sacristy")); await press("Done"); ok("Check a copy names a file the drive has spoiled, and the monthly check puts it right");

  // ---------- damage found by Check, a bad write, an unreadable change pressed three times ----------
  const edit = (fn, ...x) => page.evaluate(fn, ...x), book = "Studio/Sources/A book/";
  await spoil(await onDrive("takes/Day 01/a.flac")); await page.click("#safeBtn"); await safe.locator("summary").click(); await press("Check a copy"); await title("Some files aren't right"); await press("Back"); await press("Close"); assert.match(await again(), /put right/); assert.deepEqual(await names(C + "/Sacristy"), await names("Sacristy")); await press("Done"); ok("what Check finds wrong, the next copy puts right");

  await edit(() => { const real = FileSystemFileHandle.prototype.getFile; window.unbreak = () => { FileSystemFileHandle.prototype.getFile = real; }; FileSystemFileHandle.prototype.getFile = async function () { if (this.name === "scripts.txt" && window.away) throw new DOMException("could not be read", "NotReadableError"); return real.call(this); }; });
  await putN(A + "/Source/scripts.txt", 5555, 8); const e0 = (await T("all", C)); let e1; await edit(() => { const real = Blob.prototype.arrayBuffer; window.mend = () => { Blob.prototype.arrayBuffer = real; }; Blob.prototype.arrayBuffer = function () { return this.size === 5555 ? Promise.reject(new DOMException("could not be read", "NotReadableError")) : real.call(this); }; });
  await again("Almost everything is copied"); for (const n of [2, 3]) { await edit(() => { document.querySelector("#safeLabel").dataset.old = "1"; }); await press("Try again"); await page.waitForFunction(() => !document.querySelector("#safeLabel").dataset.old && !state.busy); await title("Almost everything is copied"); } await edit(() => { mend(); unbreak(); }); e1 = await T("all", C); const list = (o) => Object.keys(o).filter((k) => /^Earlier.*scripts\.txt$/.test(k)).length; assert.equal(list(e1), list(e0), "a change that can't be read doesn't pile up old copies"); assert.equal(e1["Sacristy/" + book + "Source/scripts.txt"], e0["Sacristy/" + book + "Source/scripts.txt"]);
  await press("Try again"); await title("Your safe copy is up to date"); assert.deepEqual(await names(C + "/Sacristy"), await names("Sacristy")); await press("Done"); ok("a change that can't be read, tried three times, fills nothing and loses nothing");

  await T("put", C + "/Sacristy/" + book + "cartridge.json", "shorter"); await edit(() => { const real = FileSystemWritableFileStream.prototype.write; let once = true; FileSystemWritableFileStream.prototype.write = function (d) { if (once && d?.byteLength === 800) { once = false; FileSystemWritableFileStream.prototype.write = real; return real.call(this, new Uint8Array(800)); } return real.call(this, d); }; });
  assert.match(await again("Almost everything is copied"), /didn't match/); await press("Try again"); await title("Your safe copy is up to date"); assert.deepEqual(await names(C + "/Sacristy"), await names("Sacristy")); await press("Done"); ok("a write that went wrong is never taken on trust the next time");

  await edit(async () => { window.mine = state.home; await FT.put("Cloudy/Studio/.a.flac.icloud", "x"); state.home = await FT.dir("Cloudy"); }); assert.match(await again("The copy isn't finished"), /only in iCloud/); await press("Close"); await edit(() => { state.home = mine; }); ok("a folder still in iCloud: it says so, and can be closed");

  // ---------- a new computer, with only the drive ----------
  await page.evaluate(async () => { await kv.set("safeCopies", []); await pickedBefore(); async function pickedBefore() { for (const k of ["home", "lib", "out", "cart"]) await kv.set(k, null); } }); await page.reload(); await page.waitForFunction(() => typeof state === "object" && state.screen === "home");
  await page.evaluate(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("Drive", { create: true }); });
  await page.click("#recoverOpen"); await page.locator("#recover").getByRole("button", { name: "Bring back a safe copy" }).click(); await title("Bring it back"); await shot("safe-5-back"); assert.match(await text(), /makes a new Sacristy folder/);
  await page.evaluate(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("New Mac", { create: true }); }); await press("Choose where to put it"); await title("Everything is back");
  await press("Open Sacristy"); await page.waitForFunction(() => state.home?.name === "Sacristy" && state.lib?.name === "Studio");
  const [mine, back] = await page.evaluate(async () => { const all = async (p) => { const out = {}; let d = await navigator.storage.getDirectory(); for (const x of p.split("/")) d = await d.getDirectoryHandle(x); await (async function walk(d, at) { for await (const [n, e] of d.entries()) if (e.kind === "directory") { out[at + n + "/"] = 1; await walk(e, at + n + "/"); } else out[at + n] = (await SafeCopy.shaOf(await e.getFile())); })(d, ""); return out; }; return [await all("Sacristy"), await all("New Mac/Sacristy")]; });
  const low = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.toLowerCase(), v])); assert.deepEqual(low(back), low(mine)); ok("on a new computer the drive alone brings everything back, byte for byte, and it opens");
  fs.rmSync(tmp, { recursive: true });
});
