// Guide, Studio, Verger and recovery in Chrome: browser storage stands in for the Sacristy folder, a few made-up tones
// stand in for recordings. No microphone, no private files, no requests outside this computer.
// Run: CHROME=/path/to/chrome node tools/loops.js   (SHOTS=/some/folder saves a picture of each step)
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict"),
  fs = require("node:fs");
const server = require("./serve.js")();
(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({
    args: ["--mute-audio"],
    executablePath: process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  });
  const shots = process.env.SHOTS,
    errors = [],
    outside = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, colorScheme: "dark" });
    const page = await ctx.newPage();
    globalThis.page = page;
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (!r.url().startsWith(base) && !r.url().startsWith("blob:") && !r.url().startsWith("data:"))
        outside.push(r.url());
    });
    const shot = async (name) => {
      if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
    };
    const press = (name) =>
      page
        .locator("button:visible", {
          hasText: new RegExp("^" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$"),
        })
        .first()
        .click();
    await ctx.route("**/*", (r) => (r.request().url().startsWith(base) ? r.continue() : r.abort()));
    await ctx.addInitScript(() => {
      window.showDirectoryPicker = async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle("Demo", { create: true });
      navigator.mediaDevices.getUserMedia = async () => {
        throw Error("No device in test");
      };
    });
    await page.goto(base);
    await page.click("#toExisting");
    await page.getByRole("button", { name: "Open my folder", exact: true }).waitFor();
    await page.keyboard.press("Escape");
    await page.goBack();
    await page.click("#toSacristan");
    await page.waitForSelector("#setupHome");
    await page.click("#homeHelp");
    const [guide] = await Promise.all([ctx.waitForEvent("page"), page.click("#quickHelp a")]);
    await guide.waitForSelector("#make:focus");
    assert.match(await guide.innerText("#make h2"), /Your first cartridge/);
    await guide.close();
    await page.keyboard.press("Escape");
    await page.waitForSelector("#homeHelp:focus");
    console.log("PASS guide section and focus return");
    const clip = await page.evaluate(async () => {
      const dir = async (h, name) => h.getDirectoryHandle(name, { create: true });
      const home = await dir(await navigator.storage.getDirectory(), "Demo");
      const studio = await dir(home, "Studio");
      await dir(home, "Cartridges");
      await dir(studio, "Inbox");
      await fdWrite(studio, "READ ME FIRST.txt", FD_MARK + "\n");
      const book = await dir(await dir(studio, "Sources"), "Morning"),
        source = await dir(book, "Source"),
        audio = await dir(book, "Chapters");
      await fdWrite(
        book,
        "cartridge.json",
        JSON.stringify({
          id: "morning",
          code: "MO",
          cartridge: 1,
          title: "Morning",
          pace: "daily",
          readings: { books: "Source/books.tsv", plan: "Source/plan.tsv", recordings: "Chapters" },
        }),
      );
      await fdWrite(source, "books.tsv", "1\tLake\tLake\tLake\tNorth\t1\n");
      await fdWrite(source, "plan.tsv", "1\tEarly\tLake 1\n");
      await fdWrite(source, "lists.tsv", "Stories\tMorning mist\tLake 1\n");
      const wav = (sec, hz) => {
        const sr = 8000,
          n = sr * sec,
          b = new DataView(new ArrayBuffer(44 + n * 2)),
          s = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
        s(0, "RIFF");
        b.setUint32(4, 36 + n * 2, true);
        s(8, "WAVEfmt ");
        b.setUint32(16, 16, true);
        b.setUint16(20, 1, true);
        b.setUint16(22, 1, true);
        b.setUint32(24, sr, true);
        b.setUint32(28, sr * 2, true);
        b.setUint16(32, 2, true);
        b.setUint16(34, 16, true);
        s(36, "data");
        b.setUint32(40, n * 2, true);
        for (let i = 0; i < n; i++)
          b.setInt16(44 + i * 2, Math.sin((i * hz * 2 * Math.PI) / sr) * 6000, true);
        return b.buffer;
      };
      const w = await (await audio.getFileHandle("Lake 1.wav", { create: true })).createWritable();
      await w.write(wav(4, 300));
      await w.close();
      return Array.from(new Uint8Array(wav(4, 440)));
    });
    await press("Open my folders");
    const open = async () => {
      const card = page.locator('[data-folder="Morning"] button:visible').first();
      await card.click();
    };
    const shelf = async () => page.locator("#dvRail .rdv-link").filter({ hasText: "Every book" }).click();
    await shelf();
    await shot("01-books");
    await press("+ New book");
    await page.keyboard.press("Escape");
    assert.equal((await page.evaluate(() => document.activeElement.textContent)).trim(), "+ New book");
    await page.setViewportSize({ width: 390, height: 844 });
    await press("+ New book");
    const dialog = page.locator("dialog.books-edit");
    const field = (name) => dialog.getByLabel(name, { exact: true });
    await press("Record a chapter");
    await dialog.getByText(/Microphone unavailable/).waitFor();
    await field("Book title").fill("Forest");
    await field("Section").fill("North");
    const file = (name) => ({ name: name + ".wav", mimeType: "audio/wav", buffer: Buffer.from(clip) });
    const add = field("Add chapters from audio files");
    await add.setInputFiles({ ...file("Broken"), buffer: Buffer.from("bad") });
    await press("Save book");
    await dialog.getByText(/Cannot decode/).waitFor();
    await press("Remove from draft");
    await add.setInputFiles([file("Dusk"), file("Dawn")]);
    await dialog
      .getByRole("button", { name: /Earlier/ })
      .last()
      .click();
    await shot("02-add");
    assert.deepEqual(await dialog.evaluate((d) => (d.scrollWidth <= d.clientWidth + 1 ? [] : [d.scrollWidth, d.clientWidth, ...[...d.querySelectorAll("*")].filter((e) => e.getBoundingClientRect().right > d.getBoundingClientRect().left + d.clientWidth + 1).map((e) => e.tagName + "." + e.className + " " + (e.textContent || "").slice(0, 20))])), []);
    const saveBook = async () => {
      await press("Save book");
      await dialog.waitFor({ state: "hidden", timeout: 15000 });
    };
    await saveBook();
    const forest = page.locator("#dvSheet details").filter({ hasText: "Forest" }).first();
    await forest.locator("summary").click();
    await forest.locator("li").first().waitFor();
    assert.deepEqual(await forest.locator("li").allTextContents(), ["Dawn", "Dusk"]);
    await press("Preview chapters");
    await dialog
      .getByRole("button", { name: /Preview Chapter/ })
      .first()
      .click();
    await page.waitForFunction(() => document.querySelector("dialog.books-edit audio")?.currentTime > 0);
    await dialog.getByText("Close").click();
    await press("Edit book");
    await field("Book title").fill("Woodland");
    await saveBook();
    const woodland = page.locator("#dvSheet details").filter({ hasText: "Woodland" }).first();
    await woodland.locator("summary").click();
    await press("Edit book");
    await field("Take off the shelf · keep recordings and plan").check();
    await saveBook();
    await woodland.getByText("Off shelf").waitFor();
    await press("Earlier versions");
    await dialog.locator("pre").waitFor();
    await press("Restore version");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await woodland.getByText("Off shelf").count(), 0);
    await page.click("#olMenu");
    await page.locator("#dvRail").getByText("Name and pace").click();
    await press("Edit name and pace");
    await field("Cartridge title").fill("Sunrise");
    await field("Reading plan").selectOption("free");
    await press("Save changes");
    await dialog.waitFor({ state: "hidden" });
    await page.reload();
    await page.waitForSelector("[data-folder=Morning] button:visible,#olMenu:visible");
    if (await page.isVisible("[data-folder=Morning] button")) await open();
    await page.waitForSelector("#olMenu:visible");
    if (!(await page.isVisible("#dvRail .rdv-link"))) await page.click("#olMenu");
    await shelf();
    await page.getByText("Woodland", { exact: true }).first().waitFor();
    await press("Earlier versions");
    await dialog.locator("pre").waitFor();
    await dialog.getByText("Cancel").click();
    await shot("03-reopened");
    await press("Finish and pack");
    await page.waitForSelector("#rdRes:visible", { timeout: 90000 });
    assert.match(await page.innerText("#rdRes"), /Sunrise is ready/);
    const [v] = await Promise.all([ctx.waitForEvent("page"), press("Open in Verger")]);
    v.setDefaultTimeout(15000);
    await v.waitForSelector("[data-act=play]", { timeout: 15000 });
    const bytes = await page.evaluate(async () => {
      const root = await navigator.storage.getDirectory(),
        home = await root.getDirectoryHandle("Demo");
      const file = await (
        await (await home.getDirectoryHandle("Cartridges")).getFileHandle("Sunrise.verger.zip")
      ).getFile();
      return Array.from(new Uint8Array(await file.arrayBuffer()));
    });
    const checker = require("../verger/tools/check"),
      zip = checker.readZip(Buffer.from(bytes));
    const manifest = JSON.parse(zip.get("verger.json")());
    assert.deepEqual(checker.check(manifest, new Set(zip.keys())).errors, []);
    assert.equal(manifest.title, "Sunrise");
    assert.equal(manifest.pace, "free");
    assert(await v.evaluate(() => document.querySelector("audio").paused));
    assert.deepEqual(
      manifest.steps.map((x) => x.tracks),
      [["MO-01-001"]],
    );
    assert.deepEqual(
      manifest.collection.sections.flatMap((s) => s.items).find((x) => x.title === "Woodland").tracks,
      ["MO-02-002", "MO-02-001"],
    );
    assert.equal(manifest.tracks.length, 3);
    await v.locator('a[href="#/c"]').last().click();
    await v.getByRole("tab", { name: "Every book" }).click();
    if (!(await v.locator('a[href="#/c/MO-B02"]').count()))
      await v.getByText("North", { exact: false }).first().click();
    await v.locator('a[href="#/c/MO-B02"]').click();
    await v.waitForSelector('button[data-act="book"][data-k="1"]');
    assert.match(await v.innerText("#app"), /Dawn[\s\S]+Dusk/);
    assert(await v.evaluate(() => document.querySelector("audio").paused));
    const proof = await ctx.newPage();
    await proof.goto(base);
    await proof.locator("a[href='check/']").first().click();
    await proof.setInputFiles("#file", {
      name: "Sunrise.verger.zip",
      mimeType: "application/zip",
      buffer: Buffer.from(bytes),
    });
    await proof.waitForSelector("#out:visible");
    assert.doesNotMatch(await proof.innerText("#verdict"), /Every recording was read live/);
    await proof.locator("footer a").click();
    await proof.waitForSelector("#toVerger");
    console.log("PASS public provenance checker and return to guide");
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto(base);
    await page.click("#toExisting");
    await page.waitForFunction(() => document.activeElement?.id === "resumeBtn");   // it knows this folder, so the way back is Continue
    await press("Open existing…");
    await page.setInputFiles("#recover input[type=file]", {
      name: "Sunrise.verger.zip",
      mimeType: "application/zip",
      buffer: Buffer.from(bytes),
    });
    await press("Make it a cartridge I can edit");
    await page.locator("#dvRail .srow").filter({ hasText: "The collection" }).first().click();
    await page.locator("#dvSheet button").filter({ hasText: "+ New book" }).last().click();
    await field("Book title").fill("Tall Hills");
    await add.setInputFiles(file("Summit"));
    await saveBook();
    await page.getByText("Tall Hills", { exact: true }).first().waitFor();
    await page.waitForFunction(
      () =>
        document.activeElement?.dataset.shelfId && document.activeElement.innerText.includes("Tall Hills"),
    );
    const sf = page.getByPlaceholder("Find a title or section");
    await sf.fill("tall hills");
    assert.equal(await page.locator("[data-shelf-id]:visible").count(), 1);
    await sf.press("Escape");
    assert.equal(await sf.inputValue(), "");
    console.log("PASS collection focus and filtering after save");
    await press("Earlier versions");
    await dialog.getByText(/3 tracks/).waitFor();
    await dialog.getByText("Cancel").click();
    await shot("04-recovered");
    await press("Pack the cartridge");
    await page.getByRole("button", { name: "Open in Verger", exact: true }).first().waitFor();
    const recovered = await page.evaluate(async () => {
      const { last } = await editionInfo(state.root), f = await (await state.out.getFileHandle(last.name)).getFile();
      return Array.from(new Uint8Array(await f.arrayBuffer()));
    });
    const repack = checker.readZip(Buffer.from(recovered)),
      m = JSON.parse(repack.get("verger.json")());
    assert.deepEqual(checker.check(m, new Set(repack.keys())).errors, []);
    assert.notEqual(m.id, manifest.id);
    assert.deepEqual(
      m.steps.map((s) => s.tracks),
      manifest.steps.map((s) => s.tracks),
    );
    assert.equal(m.tracks.length, 4);
    for (const t of manifest.tracks) assert(zip.get(t.src)().equals(repack.get(t.src)()));
    console.log("PASS recovery, new chapter and repack, original audio identical");
    const search = await browser.newPage({ serviceWorkers: "block", viewport: { width: 390, height: 844 } });
    search.setDefaultTimeout(15000);
    const F = require("../verger/test/fixtures");
    await search.goto(base);
    await search.click("#toVerger");
    const many = {
      verger: 1,
      id: "many",
      title: "Many",
      steps: [],
      collection: {
        word: "Books",
        sections: [
          {
            title: "North",
            items: Array.from({ length: 20 }, (_, k) => ({
              id: "b" + k,
              title: "Mountain " + k,
              tracks: ["t"],
            })),
          },
        ],
      },
      tracks: [{ id: "t", src: "audio/t.wav", title: "Tone" }],
    };
    search.on("pageerror", (e) => errors.push(e.message));
    await search.waitForSelector("[data-act=disc]");
    await search.setInputFiles("#pickDisc", {
      name: "many.zip",
      mimeType: "application/zip",
      buffer: F.zip({ "verger.json": JSON.stringify(many), "audio/t.wav": F.wav(3) }),
    });
    const find = search.getByRole("searchbox");
    await find.waitFor();
    const snapshot = () =>
      new Promise((resolve, reject) => {
        const r = indexedDB.open("verger");
        r.onerror = () => reject(r.error);
        r.onsuccess = () => {
          const db = r.result,
            tx = db.transaction(["media", "discs"]),
            media = tx.objectStore("media").count(),
            discs = tx.objectStore("discs").getAll();
          tx.oncomplete = () => {
            db.close();
            resolve([localStorage["verger.v1"], media.result, discs.result]);
          };
        };
      });
    const beforeCancel = await search.evaluate(snapshot);
    const extras = Object.fromEntries(
      Array.from({ length: 1658 }, (_, i) => ["files/" + i + ".txt", "test"]),
    );
    await search.setInputFiles("#pickDisc", {
      name: "update.zip",
      mimeType: "application/zip",
      buffer: F.zip({
        "verger.json": JSON.stringify({ ...many, title: "Wrong update" }),
        "audio/t.wav": F.wav(2),
        ...extras,
      }),
    });
    await search.getByRole("button", { name: "Cancel this import" }).click();
    await search.locator("#busy").waitFor({ state: "hidden" });
    assert.deepEqual(await search.evaluate(snapshot), beforeCancel);
    assert.equal(beforeCancel[2][0].manifest.title, "Many");
    console.log("PASS cancel staged update keeps edition, place and media count");
    await find.fill("missing").catch(async (e) => {
      console.error((await search.innerText("body")).slice(0, 500));
      throw e;
    });
    await search.getByText(/No matches/).waitFor();
    await find.fill("Mountain 17");
    await search.click('#shelfMatches a[href="#/c/b17"]');
    await search.waitForSelector("[data-act=book][data-id=b17]");
    assert(await search.evaluate(() => document.querySelector("audio").paused));
    await search.goBack();
    assert.equal(await find.inputValue(), "Mountain 17");
    await find.press("Escape");
    assert.equal(await find.inputValue(), "");
    await search.click('a[href="#/shelf"]');
    assert.equal(await search.getByText(/sacrist/i).count(), 0, "a listener never sees the studio");
    await search.goto(base);
    await search.waitForSelector("#toExisting");
    console.log("PASS long-shelf search, back and clear, with nothing about the studio");
    const fresh = await browser.newPage({ serviceWorkers: "block", viewport: { width: 390, height: 844 } });
    fresh.setDefaultTimeout(12000);
    fresh.on("pageerror", (e) => errors.push(e.message));
    await fresh.addInitScript(() => (window.showDirectoryPicker = () => navigator.storage.getDirectory()));
    await fresh.goto(base);
    await fresh.click("#toSacristan");
    await fresh.click("#setupHome");
    await fresh.waitForSelector("#setupHome", { state: "hidden" });
    await fresh.click("#newBtn");
    await fresh.click("[data-k=workouts]");
    await fresh.fill("#ncName", "Morning stretch");
    await fresh.fill("#ncExercise", "Raise arms");
    await fresh.fill("#ncSets", "2");
    await fresh.fill("#ncReps", "6");
    await fresh.fill("#ncRest", "20");
    await fresh.evaluate(() => window.scrollTo(0, 0));
    if (shots) await fresh.screenshot({ path: shots + "/training-start.png", fullPage: true });
    await fresh.click("#ncMake");
    await fresh.click("#wkOpenEdit");
    assert.equal(await fresh.getByLabel("Exercise", { exact: true }).first().inputValue(), "Raise arms");
    assert.equal(
      await fresh.locator("#restChoices").getByLabel("Rest (seconds)", { exact: true }).last().inputValue(),
      "20",
    );
    await fresh.getByRole("button", { name: "+ Add exercise", exact: true }).first().click();
    await fresh.locator("#restChoices input[aria-label=Exercise]").last().fill("Walk");
    await fresh.getByRole("button", { name: "Later", exact: true }).first().click();
    assert.deepEqual(
      await fresh
        .locator("#restChoices input[aria-label=Exercise]")
        .evaluateAll((xs) => xs.map((x) => x.value)),
      ["Walk", "Raise arms"],
    );
    await fresh.getByRole("button", { name: "Remove exercise" }).last().click();
    await fresh.getByRole("button", { name: "+ Add day", exact: true }).click();
    await fresh.click("#wkSave");
    await fresh.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Exercise" && !document.activeElement.value);   // a new day has an exercise with no name yet
    await fresh.locator("#restChoices input[aria-label=Exercise]").last().fill("Stretch");
    await fresh.click("#wkSave");
    await fresh.click("#wkOpenEdit");
    await fresh.waitForSelector("#restChoices input[aria-label=Day]");
    assert.equal(await fresh.locator("#restChoices input[aria-label=Day]").count(), 2);
    console.log("PASS create workout, add, move, remove and reopen without syntax");
    await fresh.close();
    const exercise = await browser.newPage({
      serviceWorkers: "block",
      viewport: { width: 390, height: 844 },
    });
    exercise.setDefaultTimeout(10000);
    exercise.on("pageerror", (e) => errors.push(e.message));
    await exercise.addInitScript(() => {
      window.showDirectoryPicker = async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle("Training", { create: true });
    });
    await exercise.goto(base);
    await exercise.click("#toSacristan");
    await exercise.waitForSelector("#setupHome");
    const sample = ["cartridge.json", "Source/program.liftoscript", "Source/pages/Breathing.md"].map((n) => [
      n,
      fs.readFileSync(__dirname + "/../cartridges/example-workouts/" + n, "utf8"),
    ]);
    await exercise.evaluate(async (files) => {
      const folder = async (h, name) => h.getDirectoryHandle(name, { create: true });
      const home = await showDirectoryPicker(),
        studio = await folder(home, "Studio");
      await folder(home, "Cartridges");
      await folder(studio, "Inbox");
      await fdWrite(studio, "READ ME FIRST.txt", FD_MARK + "\n");
      const project = await folder(await folder(studio, "Sources"), "Practice");
      for (const [path, text] of files) {
        const parts = path.split("/"),
          name = parts.pop();
        let h = project;
        for (const part of parts) h = await folder(h, part);
        await fdWrite(h, name, text);
      }
    }, sample);
    await exercise.click("#startBtn");
    await exercise.click("#wkSettings");
    await exercise.getByLabel("Cartridge title").fill("Evening practice");
    await exercise.getByLabel("Schedule", { exact: true }).selectOption("daily");
    await exercise.getByText("Save changes", { exact: true }).click();
    await exercise.locator("#wkTitle").filter({ hasText: "Evening practice" }).waitFor();
    await exercise.click("#wkOpenEdit");
    const sets = exercise.locator("#restChoices").getByLabel("Sets", { exact: true }).first();
    await sets.fill("4");
    await exercise.locator("#restChoices").getByLabel("Rest (seconds)", { exact: true }).first().fill("75");
    assert.match(await exercise.inputValue("#wkArea"), /4x8 135lb 75s/);
    await exercise.getByRole("button", { name: "+ New rest page" }).first().click();
    await exercise.locator("#wkPage input").first().fill("Stillness");
    await exercise.locator("#wkPage textarea").first().fill("Pause for a breath.");
    await exercise.locator("#wkPage .edrow button.primary").click();
    await exercise.waitForFunction(
      () => document.querySelector("#restChoices select")?.value === "Stillness.md",
    );
    assert.equal(await sets.inputValue(), "4");
    assert(await exercise.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await exercise.screenshot({ path: shots ? shots + "/exercises.png" : undefined });
    await exercise.click("#wkCancel");
    await exercise.click("#wkOpenEdit");
    const rest = exercise.locator("#restChoices select").first();
    assert.equal(await rest.inputValue(), "Breathing.md");
    await rest.selectOption("");
    await exercise.click("#wkSave");
    await exercise.click("#wkOpenEdit");
    assert.equal(await rest.inputValue(), "");
    await exercise.click("#wkPrevious");
    await exercise.getByText("Review this version", { exact: true }).click();
    await exercise.locator("dialog.books-edit").waitFor({ state: "hidden" });
    assert.equal(await rest.inputValue(), "Breathing.md");
    await exercise.click("#wkSave");
    await exercise.click("#wkPack");
    await exercise.locator("#wkRes").filter({ hasText: "Packed" }).waitFor();
    const [workout] = await Promise.all([
      exercise.waitForEvent("popup", { timeout: 12000 }),
      exercise.locator("#wkRes").getByRole("button", { name: "Open in Verger" }).click(),
    ]);
    await workout.getByText("Push", { exact: true }).first().waitFor({ timeout: 12000 });
    assert.equal(
      await workout.evaluate(() => {
        const s = JSON.parse(localStorage["verger.v1"]);
        return s.files.find((f) => f.id === s.current).title;
      }),
      "Evening practice",
    );
    assert(await workout.evaluate(() => document.querySelector("audio").paused));
    await workout.close();
    console.log("PASS guided workout edit, page creation, cancel and paused handoff");
    console.log("PASS workout settings, clear and restore rest page, pack");
    await scripts(browser, base + "/", clip);
    await inbox(browser, base + "/", clip);
    await illustrated(browser, base + "/", shots);
    assert.deepEqual(errors, []);
    assert.deepEqual(outside, []);
    console.log("PASS Guide → native book → reload → finish → paused Verger", manifest.title);
  } catch (e) {
    console.error(e, errors, (await globalThis.page.locator("body").innerText()).slice(-800));
    process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
// A clean profile and generated tones for the script branch of the guide.
async function scripts(b, base, clip) {
  const width = 1280;
  const context = await b.newContext({ serviceWorkers: "block", viewport: { width, height: 844 } });
  const p = await context.newPage();
  p.setDefaultTimeout(15000);
  let errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/*", (r) => (r.request().url().startsWith(base) ? r.continue() : r.abort()));
  await p.addInitScript(() => {
    window.showDirectoryPicker = async () => navigator.storage.getDirectory();
    navigator.mediaDevices.getUserMedia = () => {
      throw Error("mic");
    };
  });
  const btn = (name) => p.getByRole("button", { name, exact: true }).first().click(),
    shot = (name) =>
      process.env.SHOTS && p.screenshot({ path: process.env.SHOTS + "/script-" + name + ".png" });
  const cart = (name) =>
    p.evaluate(async (name) => {
      let d = await navigator.storage.getDirectory();
      for (let s of ["Studio", "Sources", name]) d = await d.getDirectoryHandle(s);
      return JSON.parse(await (await (await d.getFileHandle("cartridge.json")).getFile()).text());
    }, name);
  await p.goto(base);
  await p.click("#toSacristan");
  await p.click("#setupHome");
  await p.waitForSelector("#setupHome", { state: "hidden" });
  const mk = async (name) => {
    await p.click("#newBtn");
    await p.click("[data-k=scripts]");
    await p.fill("#ncName", name);
    await p.click("#ncMake");
    await p.waitForSelector("#dvSheet textarea");
    if (await p.locator("#olMenu").isVisible()) await p.click("#olMenu");
    await p.locator("#dvRail .srow").filter({ hasText: "Write with AI" }).click();
  };
  const bring = async (buffer) => {
    const chooser = p.waitForEvent("filechooser");
    await btn("Choose scripts.txt…");
    await (await chooser).setFiles({ name: "scripts.txt", mimeType: "text/plain", buffer });
    await btn("See what it changes");
    await p.locator(".bringbox").waitFor();
  };
  await mk("Day work");
  await bring(Buffer.from("not a script"));
  await p.getByText(/file can't come in/).waitFor();
  await p.locator("#director .trail a").first().click();
  await mk("Morning");
  assert.equal(await p.locator(".bringbox").count(), 0);
  console.log("no old preview");
  const script = Buffer.from(
    ["The Doorway", "The Corner", "The Park"]
      .map(
        (name, i) =>
          "=== EPISODE " +
          (i + 1) +
          " | " +
          name +
          " | Section 1: First section | 2\n@aim A slow walk\n* bell\nWe take a moment to look around.\n* bell\n",
      )
      .join("\n"),
  );
  await bring(script);
  console.log(await p.innerText(".bringbox"));
  await p.getByText(/Change the label from Day to Episode/).waitFor();
  await shot("label");
  assert.equal((await cart("Morning")).words.step, "Day");
  await btn("Cancel");
  assert.equal((await cart("Morning")).words.step, "Day");
  await bring(script);
  await btn("Bring it in");
  await p.locator(".bringbox").waitFor({ state: "hidden" });
  assert.equal((await cart("Morning")).words.step, "Episode");
  assert.equal(await p.evaluate(() => DAYS.length), 3);
  console.log("PASS changed label with explicit import only");
  assert.deepEqual(errors, []);
  p.setDefaultTimeout(12000);
  const rail = (t) => p.locator("#dvRail .srow").filter({ hasText: t }).first().click();
  const take = async (title, file) => {
    await rail(title);
    await p.click("#dvSheet .take-choice");
    await p.locator("dialog input[type=file]").setInputFiles({
      name: file + ".wav",
      mimeType: "audio/wav",
      buffer: Buffer.from(clip.map((v, i) => (i > 50 && i % 4 === 0 ? v ^ file.length : v))),
    });
    await btn("Keep this take");
    await p.waitForSelector("dialog[open]", { state: "hidden" });
    console.log(await p.innerText("#dvState"));
  };
  const finish = async () => {
    await p
      .locator("#dvState button")
      .filter({ hasText: /Finish/ })
      .first()
      .click();
    await p.waitForSelector('button:has-text("Open in Verger")', { timeout: 30000 });
    console.log(await p.innerText("#dvState"));
  };
  const launch = async () => {
    const next = p.waitForEvent("popup");
    await btn("Open in Verger");
    const v = await next;
    await v.waitForSelector("h1.big,#importProblem:not(.hidden)", { timeout: 8000 });
    console.log("Verger", (await v.innerText("body")).slice(0, 360));
    return v;
  };
  await p.setViewportSize({ width: 390, height: 844 });
  await p.click("#olMenu");
  await p.keyboard.press("Tab");
  await p.keyboard.press("Escape");
  assert.equal(await p.getAttribute("#olMenu", "aria-expanded"), "false");
  assert.equal(await p.evaluate(() => document.activeElement.id), "olMenu");
  console.log("PASS menu Escape");
  await p.setViewportSize({ width: 1280, height: 844 });
  await rail("Write with AI");
  const priorCart = await cart("Morning");
  await bring(Buffer.from("=== DAY 1 | Intro | Section 1: First section | 2\nHello there.\n"));
  await p.getByText(/treated as an introduction/).waitFor();
  assert.equal(await p.locator(".bringbox button").count(), 1);
  await shot("conflict");
  await btn("Close");
  assert.deepEqual(await cart("Morning"), priorCart);
  console.log("PASS cross-label guard");
  await btn("Earlier scripts");
  await btn("Review this version");
  await p.waitForSelector(".bringbox");
  await p.locator(".bringbox button").last().waitFor();
  await p.locator(".bringbox button").first().click();
  await p.waitForSelector(".bringbox", { state: "hidden" });
  assert.deepEqual(await cart("Morning"), priorCart);
  await take("The Doorway", "Door");
  await finish();
  let data = await p.evaluate(async () => {
    const f = await (await navigator.storage.getDirectory()).getDirectoryHandle("Cartridges");
    for await (const entry of f.values())
      if (entry.name.endsWith(".zip"))
        return Array.from(new Uint8Array(await (await entry.getFile()).arrayBuffer()));
  });
  assert((await p.innerText("body")).includes("1 of 3 recordings packed"));
  await shot("part");
  const partial = await launch();
  await partial.click("[data-act=play]");
  await partial.waitForFunction(
    () =>
      !document.querySelector("audio").paused && Number.isFinite(document.querySelector("audio").duration),
  );
  await partial.evaluate(() => {
    let a = document.querySelector("audio");
    a.currentTime = a.duration - 0.5;
  });
  await partial.getByText(/No more steps are ready/).waitFor({ timeout: 5000 });
  await partial.evaluate(() => (location.hash = "#/step/1"));
  await partial.getByText(/Recording pending/).waitFor();
  assert.equal(await partial.locator("#app [data-act=done],#app [data-act=play]").count(), 0);
  await partial.close();
  console.log("PASS direct partial");
  const manual = await b.newPage({ serviceWorkers: "block" });
  await manual.goto(base + "verger/");
  await manual.setInputFiles("#pickDisc", {
    name: "partial.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(data),
  });
  await manual.waitForSelector("h1.big,#importProblem:not(.hidden),#app .hero");
  console.log("manual", (await manual.innerText("body")).slice(0, 300));
  await manual.waitForSelector("[data-act=play]");
  await manual.evaluate(() => (location.hash = "#/step/2"));
  await manual.getByText(/Recording pending/).waitFor();
  await manual.close();
  console.log("PASS manual partial");
  await take("The Corner", "untitled");
  await take("The Park", "Park");
  await finish();
  const v = await launch();
  assert((await v.innerText("body")).includes("The Corner"));
  console.log("PASS partial to complete kept finished Episode 1");
  const place = () => {
    const s = JSON.parse(localStorage["verger.v1"]);
    return s.prog[s.current];
  };
  await v.waitForFunction(() => {
    let s = JSON.parse(localStorage["verger.v1"]);
    return Object.keys(s.prog[s.current].done).length === 1;
  });
  await v.goto(v.url().split("#")[0] + "#/step/1");
  await v.waitForSelector('h1:has-text("The Corner")');
  await v.click("[data-act=play]");
  await v.waitForFunction(() => !document.querySelector("audio").paused);
  await v.evaluate(() => (document.querySelector("audio").currentTime = 15));
  await v.waitForFunction(() => document.querySelector("audio").currentTime >= 15);
  await v.keyboard.press("Escape");
  await v.waitForFunction(() => document.querySelector("audio").paused);
  await rail("The Doorway");
  await p.locator("#dvSheet .rn").click();
  const edit = p.locator("#dvSheet .headrow input");
  await edit.fill("Open Doorway");
  await edit.press("Enter");
  await p.waitForSelector('#dvSheet h1:has-text("Open Doorway")');
  await finish();
  const prior = await v.evaluate(place);
  console.log("prior", prior);
  const w = await launch();
  await v.close();
  const updated = await w.evaluate(place);
  console.log("updated", updated);
  assert.deepEqual(updated, prior);
  await w.click("[data-act=play]");
  await w.waitForFunction(
    () => !document.querySelector("audio").paused && document.querySelector("audio").currentTime > 0,
  );
  console.log("resume", await w.evaluate(() => document.querySelector("audio").currentTime));
  assert(Math.abs((await w.evaluate(() => document.querySelector("audio").currentTime)) - 12) < 1);
  assert.deepEqual(errors, []);
  console.log("PASS near-end resume after rename");
  await context.close();
}

// A synthetic response, supplied locally. Verify the saved file after each decision.
async function inbox(b, base, clip) {
  const context = await b.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 844 } });
  const p = await context.newPage();
  globalThis.page = p;
  p.setDefaultTimeout(15000);
  const { wav } = require("../verger/test/fixtures");
  let errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/*", (r) => (r.request().url().startsWith(base) ? r.continue() : r.abort()));
  await p.addInitScript(() => {
    window.showDirectoryPicker = async () => navigator.storage.getDirectory();
    navigator.mediaDevices.getUserMedia = () => {
      throw Error("mic");
    };
  });
  const btn = (name) => p.getByRole("button", { name, exact: true }).first().click(),
    shot = (name) =>
      process.env.SHOTS && p.screenshot({ path: process.env.SHOTS + "/inbox-" + name + ".png" });
  const put = (path, name) =>
    p.evaluate(
      async ([path, data]) => {
        let d = await navigator.storage.getDirectory(),
          a = path.split("/"),
          n = a.pop();
        for (let s of a) d = await d.getDirectoryHandle(s, { create: true });
        let w = await (await d.getFileHandle(n, { create: true })).createWritable();
        await w.write(Uint8Array.from(atob(data), (x) => x.charCodeAt(0)));
        await w.close();
      },
      ["Studio/Inbox/" + path, (name === "Door" ? Buffer.from(clip) : wav(3)).toString("base64")],
    );
  const cart = (name) =>
    p.evaluate(async (name) => {
      let d = await navigator.storage.getDirectory();
      for (let s of ["Studio", "Sources", name]) d = await d.getDirectoryHandle(s);
      return JSON.parse(await (await (await d.getFileHandle("cartridge.json")).getFile()).text());
    }, name);
  const ready = () => p.waitForFunction(() => !state.busy && state.screen === "inbox");
  const make = async (name) => {
    await p.fill("#ncName", name);
    await p.click("#ncMake");
    await ready();
  };
  await p.goto(base);
  await p.click("#toSacristan");
  await p.click("#setupHome");
  await p.waitForSelector("#setupHome", { state: "hidden" });
  await p.click("#inboxBtn");
  await p.getByText("Nothing is waiting.", { exact: true }).waitFor();
  const uploaded = { name: "Door.wav", mimeType: "audio/wav", buffer: Buffer.from(clip) };
  const picker = p.waitForEvent("filechooser");
  await btn("Import recordings");
  await (await picker).setFiles([uploaded, { ...uploaded, name: "Copy.wav" }]);
  const imp = p.locator("dialog[open]");
  await imp.getByText(/Exact duplicate of Door/).waitFor();
  assert.deepEqual(await imp.locator("input").evaluateAll((xs) => xs.map((x) => x.checked)), [true, false]);
  await btn("Copy selected to Inbox");
  await p.locator("#ibList").getByText("File it…").first().waitFor();
  const other = await p.context().newPage();
  await other.bringToFront();
  await p.bringToFront();
  await p.evaluate(() => window.dispatchEvent(new Event("focus")));
  await btn("File it…");
  await make("Field Notes");
  console.log("resumed forms", await p.locator("#ibList .ib-form").count());
  await shot("made");
  const form = p.locator("#ibList .ib-form"),
    inputs = form.locator("input"),
    sel = form.locator("select");
  const narrow = async () =>
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await form.waitFor();
  assert.equal(await sel.inputValue(), "Field Notes");
  assert.equal((await cart("Field Notes")).recordings.length, 0);
  await inputs.first().fill("Doorway");
  await inputs.nth(2).fill("Morning walk");
  await p.click("#ibRefresh");
  assert.equal(await inputs.first().inputValue(), "Doorway");
  await narrow();
  await btn("File it");
  await p.waitForFunction(() => document.querySelector("#ibRes").innerText.includes("Filed “"));
  await ready();
  let original = await cart("Field Notes");
  assert.equal(original.recordings[0].title, "Doorway");
  console.log("single created, reviewed, filed", original.recordings[0].id);
  await btn("Copy back from Filed");
  await imp.getByText(/Door.wav/).waitFor();
  await imp.locator("input").check();
  await btn("Copy selected to Inbox");
  await p.waitForFunction(() => document.querySelector("#ibSub").textContent.includes("1 recording"));
  const proof = await p.evaluate(async () => {
    let ib = await (
      await (await navigator.storage.getDirectory()).getDirectoryHandle("Studio")
    ).getDirectoryHandle("Inbox");
    const read = async (d) =>
      Array.from(new Uint8Array(await (await (await d.getFileHandle("Door.wav")).getFile()).arrayBuffer()));
    const pair = [await read(ib), await read(await ib.getDirectoryHandle("Filed"))];
    await ib.removeEntry("Door.wav");
    return pair;
  });
  for (const a of proof) assert(Buffer.from(a).equals(Buffer.from(clip)));
  console.log("PASS Inbox import, duplicate, return and exact Filed bytes");
  await put("Park.wav", "Park");
  await btn("Refresh Inbox");
  await btn("File it…");
  await inputs.first().fill("Arrival at the park");
  await inputs.nth(2).fill("Landscapes");
  await sel.selectOption("__new");
  await make("Later");
  await form.waitFor();
  assert.equal(await sel.inputValue(), "Later");
  assert.equal(await inputs.first().inputValue(), "Arrival at the park");
  assert.equal(await inputs.nth(2).inputValue(), "Landscapes");
  await btn("Cancel");
  assert.equal((await cart("Later")).recordings.length, 0);
  console.log("changed destination retained edits, cancel OK");
  await btn("File it…");
  await sel.selectOption("__new");
  await put("Park.wav", "Door");
  await make("Changed");
  await p.getByText(/Nothing was filed/).waitFor();
  assert.equal(await form.count(), 0);
  console.log("changed source blocked");
  await put("Walks/One.wav", "Door");
  await put("Walks/Two.wav", "Park");
  await btn("Refresh Inbox");
  await p.getByRole("button", { name: /File all 2 together/ }).press("Enter");
  await inputs.first().fill("Morning");
  await sel.selectOption("__new");
  await make("Collection");
  await form.waitFor();
  assert.equal(await sel.inputValue(), "Collection");
  assert.equal(await inputs.first().inputValue(), "Morning");
  await narrow();
  await btn("File all 2");
  await p.waitForFunction(() => document.querySelector("#ibRes").innerText.includes("Filed all 2"));
  await ready();
  assert.equal((await cart("Collection")).recordings.length, 2);
  console.log("PASS Inbox changed source blocked, batch resumed and committed");
  await p.locator("#inbox .trail a").first().click();
  await p.reload();
  await p.locator(".hm-card").filter({ hasText: "Field Notes" }).first().dblclick();
  await p.waitForSelector("#director:visible");
  if (await p.locator("#olMenu").isVisible()) await p.click("#olMenu");
  await p.locator("#dvRail .srow").filter({ hasText: "Organize with AI" }).click();
  const ta = p.locator(".sh-answer"),
    use = p.locator(".sh-out button.primary");
  await ta.fill("SECTION Walks\nITEM ? | r-0001");
  await p.waitForSelector("#shapeErrors");
  assert(await use.isDisabled());
  assert.deepEqual(await cart("Field Notes"), original);
  await shot("invalid");
  await ta.fill(
    "SECTION Walks\nITEM Sun | r-0001\nSTART HERE Sun\nSTART HERE Door\nNAME r-1 |\nNAME r-0001 | Sunrise",
  );
  await p.getByText(/START HERE appears twice/).waitFor();
  assert(await use.isDisabled());
  await shot("conflicts");
  for (const term of ["Start with Door", "No title", "Sunrise"])
    await p
      .locator(".sh-out button")
      .filter({ hasText: "Remove suggestion" })
      .and(p.locator('[aria-label*="' + term + '"]'))
      .press("Enter");
  assert(await use.isEnabled());
  assert(!(await ta.inputValue()).includes("NAME"));
  assert.deepEqual(await cart("Field Notes"), original);
  console.log("PASS selectively declined conflicts");
  await ta.fill("BRIEF Walkers | ? |\nSECTION First light\nITEM Gate | r-0001");
  await use.waitFor();
  assert(await use.isEnabled());
  await p.getByText("See the whole new shape").click();
  const review = await p.getByLabel("Proposed organization").inputValue();
  console.log("brief", review.split("\n").slice(0, 4));
  assert(!review.includes("?"));
  await narrow();
  await shot("review");
  await use.click();
  await p.getByRole("button", { name: "Undo organization" }).waitFor();
  const now = await cart("Field Notes");
  assert.equal(now.brief.for, "Walkers");
  assert.equal(now.collection.sections[0].items[0].id, original.collection.sections[0].items[0].id);
  assert.deepEqual(now.recordings, original.recordings);
  await btn("Undo organization");
  await p.waitForFunction(() => !document.body.innerText.includes("Undo organization"));
  assert.deepEqual(await cart("Field Notes"), original);
  console.log("PASS proposal rejected, corrected, applied and undone");
  assert.deepEqual(errors, []);
  await context.close();
}

// A fictional long daily edition with independent books and pictures.
async function illustrated(b, base, shots) {
  const F = require("../verger/test/fixtures");
  const m = structuredClone(F.pictured),
    files = {};
  m.title = "The Illustrated Journey";
  m.id = "journey";
  m.tracks = [];
  m.steps = [];
  m.collection.sections = [];
  m.library = [{ id: "page-a", title: "Guide", blocks: [{ t: "p", text: "A fictional guide." }] }];
  for (let i = 0; i < 1510; i++) {
    const id = "chapter-" + i,
      src = "audio/" + id + ".wav",
      book = Math.floor(i / 25);
    if (i % 250 === 0) m.collection.sections.push({ title: "Part " + (1 + i / 250), items: [] });
    if (i % 25 === 0)
      m.collection.sections
        .at(-1)
        .items.push({ id: "book-" + book, title: "Book " + (book + 1), tracks: [], picture: "book-one" });
    m.collection.sections.at(-1).items.at(-1).tracks.push(id);
    m.tracks.push({ id, title: "Chapter " + (i + 1), src, seconds: 1 + (i % 8) / 100, picture: "book-one" });
    files[src] = F.wav(m.tracks.at(-1).seconds);
    if (i % 5 === 0)
      m.steps.push({
        id: "day-" + i,
        label: "Day " + (i / 5 + 1),
        title: "Reading " + (i / 5 + 1),
        group: i < 750 ? "p1" : "p2",
        tracks: [],
        blocks: [{ t: "p", text: "Source text " + i }],
        panels: F.pictured.steps[0].panels,
      });
    m.steps.at(-1).tracks.push(id);
  }
  m.steps[0].tracks.reverse();
  m.collection.doors = [
    { id: "lists", title: "Selections", item: "reading", items: "readings" },
    { id: "books", title: "Every book", item: "book", items: "books" },
  ];
  for (const sec of m.collection.sections) sec.door = "books";
  m.collection.sections.push({
    door: "lists",
    title: "Selections",
    items: [{ id: "extra", title: "Two chapters", tracks: ["chapter-100", "chapter-2"] }],
  });
  m.tracks[10].unit = "Chapter 11";
  m.tracks[11].unit = "Chapter 11";
  for (const p of m.pictures) {
    files[p.src] = F.png(90, 120, p.seed);
    files[p.square] = F.png(64, 64, p.seed);
  }
  for (let i = 0; i < 145; i++) {
    const id = "plate-" + i,
      src = "pictures/" + id + ".png";
    files[src] = F.png(40, 60, i);
    m.pictures.push({ id, src, title: "Plate " + i, source: "Generated", licence: "Synthetic fixture" });
    m.steps[i].picture = id;
  }
  const zip = {
    name: "Illustrated.verger.zip",
    mimeType: "application/zip",
    buffer: F.zip({ "verger.json": JSON.stringify(m), ...files }),
  };
  const p = await b.newPage({ serviceWorkers: "block", viewport: { width: 1280, height: 850 } });
  globalThis.page = p;
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(18000);
  await p.addInitScript(() => {
    window.showDirectoryPicker = () => navigator.storage.getDirectory();
  });
  const button = (name) => p.getByRole("button", { name, exact: true }).first().click(),
    rail = (name) => p.locator("#dvRail .srow").filter({ hasText: name }).first().click();

  const open = async () => {
    await p.goto(base);
    await p.click("#toExisting");
    await p.setInputFiles("#recover input[type=file]", zip);
    await button("Make it a cartridge I can edit");
  };
  await open();
  await p
    .locator("#recover")
    .getByText(/Copying [1-9][0-9]+ of/)
    .waitFor();
  await button("Cancel copy");
  await p.getByText(/Copy cancelled/).waitFor();
  const homes = await p.evaluate(async () => {
    let n = [];
    for await (const k of (await navigator.storage.getDirectory()).keys())
      if (k.endsWith("(from its file)")) n.push(k);
    return n;
  });
  assert.deepEqual(homes, []);
  console.log("PASS recovery cancel leaves zero projects");
  await open();
  await p.waitForSelector("#dvRail .srow", { timeout: 120000 });
  assert.equal(await p.evaluate(() => WH.cart.recordings.length), 1510);
  await rail("Pictures");
  await button("Edit artwork");
  const pic = p.getByLabel("Picture", { exact: true }),
    save = p.getByRole("button", { name: "Save picture" });
  for (const width of [1280, 390]) {
    await p.setViewportSize({ width, height: 844 });
    const r = await p.evaluate(async () => {
      const field = document.querySelector('[aria-label="Picture"]'),
        button = [...document.querySelectorAll("button")].find((b) => b.textContent === "Save picture");
      const real = window.sourceFile;
      let go;
      const lock = new Promise((r) => (go = r));
      window.sourceFile = async (...args) => {
        await lock;
        return real(...args);
      };
      field.focus();
      field.selectedIndex = field.selectedIndex === 1 ? 2 : 1;
      field.dispatchEvent(new Event("change"));
      const top = () => button.getBoundingClientRect().top + scrollY,
        y = top();
      const img = document.querySelector("#dvSheet img");
      const shown = new Promise((resolve) => {
        const observer = new MutationObserver(() => {
          if (!img.hidden) {
            observer.disconnect();
            resolve();
          }
        });
        observer.observe(img, { attributes: true });
      });
      go();
      await Promise.race([
        shown,
        new Promise((_, reject) => setTimeout(() => reject(Error("Picture never appeared")), 5000)),
      ]);
      window.sourceFile = real;
      return {
        before: y,
        after: top(),
        focus: document.activeElement === field,
        shown: !!document.querySelector("#dvSheet img:not([hidden])"),
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    console.log(width, r);
    assert.equal(r.before, r.after);
    assert(r.focus && r.shown);
    assert(r.overflow <= 1);
    if (shots) await p.screenshot({ path: shots + "/art-" + width + ".png" });
  }
  console.log("PASS artwork layout and focus at both widths");
  if (await p.isVisible("#olMenu")) await p.click("#olMenu");
  await rail("The collection");
  const find = p.getByPlaceholder("Find a title or section");
  await find.fill("Book 60");
  const row = p.locator("[data-shelf-id]:visible").first();
  await row.getByText("Edit chapters").click();
  await p.getByLabel("Book title", { exact: true }).fill("Moonrise");
  await button("Save book");
  await p.waitForFunction(() => document.activeElement.dataset.shelfId === "book-59", {}, { timeout: 45000 });
  console.log(
    "PASS renamed book found and focused after query stopped matching",
    await p.evaluate(() => document.activeElement.getBoundingClientRect().top),
  );
  if (shots) await p.screenshot({ path: shots + "/book60.png" });

  assert.deepEqual(errors, []);
  await p.close();
}
