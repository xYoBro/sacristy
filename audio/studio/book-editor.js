// Each approved recording has its own immutable file. One manifest write selects
// the whole revision. An interrupted import cannot add half a book to the plan.
async function rdBookFiles(root, readings, files) {
  for (const a of readings.catalog?.audio || []) {
    if (!/^Source\/_imports\/[a-f0-9-]+\.[a-z0-9]+$/i.test(a.path)) throw Error("Invalid chapter path.");
    try {
      const handle = await (
        await (await root.getDirectoryHandle("Source")).getDirectoryHandle("_imports")
      ).getFileHandle(a.path.split("/").pop());
      const f = await handle.getFile();
      if (
        f.size === a.size &&
        (f.lastModified === a.modified ||
          Finish.crcEnd(Finish.crc32(new Uint8Array(await f.arrayBuffer()))) === a.crc)
      )
        files.push({
          handle,
          imported: true,
          path: a.path,
          name: a.name,
          size: f.size,
          mtime: f.lastModified,
        });
    } catch (e) {
      if (!missingFile(e)) throw e;
    }
  }
  return files;
}
function bookButton(label, action, primary = false) {
  const b = dvEl("button", "btn" + (primary ? " primary" : ""), label);
  b.type = "button";
  b.onclick = action;
  return b;
}
function bookPanel(title, afterSave = () => rdvRender(false)) {
  const d = dvEl("dialog", "draft-choice books-edit"),
    root = state.root;
  d.setAttribute("aria-label", title);
  const note = dvEl("p", "meta"),
    form = dvEl("div"),
    actions = dvEl("div", "edrow");
  note.setAttribute("role", "status");
  const cancel = bookButton("Cancel", () => d.close());
  d.append(dvEl("h2", "", title), form, note, actions);
  actions.append(cancel);
  d.oncancel = (e) => {
    if (rdv.busy) e.preventDefault();
  };
  d.onclose = () => d.remove();
  d.addEventListener("keydown", (e) => e.stopPropagation());
  document.body.append(d);
  function field(where, label, value = "", tag = "input") {
    const l = dvEl("label", "", label),
      input = dvEl(tag, "dv-input");
    input.setAttribute("aria-label", label);
    input.value = value;
    l.append(input);
    where.append(l);
    return input;
  }
  function submit(label, run) {
    actions.prepend(
      bookButton(
        label,
        async () => {
          if (rdv.busy || state.busy || root !== state.root) return;
          rdv.busy = true;
          form.inert = actions.inert = true;
          note.textContent = "Checking this change…";
          try {
            await run();
            d.close();
            await afterSave();
            const target = state.workouts ? $("wkSettings") : $("dvSheet").querySelector("h1");
            if (target) {
              if (!state.workouts) target.tabIndex = -1;
              target.focus();
            }
            toast("Draft saved. Finish to update the listening copy.");
          } catch (e) {
            note.textContent = e.message || String(e);
            note.scrollIntoView({ block: "nearest" });
          } finally {
            rdv.busy = form.inert = actions.inert = false;
          }
        },
        true,
      ),
    );
  }
  return { d, form, actions, note, field, submit };
}
async function bookCommit(change, pending = []) {
  const root = state.root,
    before = await rdText("cartridge.json"),
    next = JSON.parse(before);
  const current = JSON.stringify;
  if (
    next.id !== RD.cart.id ||
    current(next.readings) !== current(RD.cart.readings) ||
    next.title !== RD.cart.title ||
    (next.pace || "daily") !== RD.cart.pace
  )
    throw Error("The project changed. Reopen it before saving.");
  change(next);
  const R = next.readings;
  for (const [key, path] of [
    ["plan", R.plan],
    ["books", R.books],
    ["lists", rdListsPath()],
  ])
    if ((await sourceText(root, path, "")) !== RD.text[key])
      throw Error("The " + key + " changed. Reopen before saving.");
  const files = await rdBookFiles(root, R, await rdList(await dir(R.recordings, false), R.recordings, false));
  for (const { asset, file } of pending) files.push({ ...asset, imported: true, mtime: 0 });
  const trial = Readings.resolve(next, RD.text, files);
  if (trial.errors.length) throw Error(trial.errors[0]);
  if (new Set(trial.tracks.map((t) => t.id)).size !== trial.tracks.length)
    throw Error("Two chapters would share an ID.");
  for (const rec of RD.r.recordings)
    if (!rec.file.imported && !trial.recordings.some((r) => r.key === rec.key))
      throw Error("Check the source folder for " + rec.file.name + " before saving.");
  const refs = (r) => JSON.stringify([r.days.map((x) => x.tracks), r.lists.map((x) => x.tracks)]);
  if (refs(trial) !== refs(RD.r))
    throw Error("This would change scheduled or selected readings. Check the book name and references.");
  for (const { asset, file } of pending) {
    let decoded;
    try {
      decoded = await new OfflineAudioContext(1, 1, 24000).decodeAudioData(await file.arrayBuffer());
    } catch {
      throw Error("Cannot decode " + file.name + ". Choose another recording.");
    }
    if (!decoded.length) throw Error("Empty recording: " + file.name);
    if (state.root !== root) throw Error("Reopen the project before saving.");
    asset.crc = Finish.crcEnd(Finish.crc32(new Uint8Array(await file.arrayBuffer())));
    await writeFile(asset.path, file);
    const stored = await sourceFile(root, asset.path);
    if (stored.size !== file.size) throw Error("Incomplete audio copy. Try again.");
    asset.modified = stored.lastModified;
  }
  if (root !== state.root || before !== (await rdText("cartridge.json")))
    throw Error("Source changed. Reopen before saving.");
  await writeFile("Source/Older versions/books " + dvStamp() + ".json", before);
  await writeFile("cartridge.json", JSON.stringify(next, null, 2) + "\n");
  Object.assign(RD.cart, next);
  navPaint();
  DATA.title = CFG.album = next.title;
  DISC_NAME = cartFile(next);
  document.title = "Sacristan · " + next.title;
  $("cartTitle").textContent = next.title;
  await rdResolve();
  await rdCheckFiles();
}
function bookSettings(sh) {
  sh.append(
    bookButton("Edit name and pace", () => {
      const { d, form, field, submit } = bookPanel("Name and pace");
      const title = field(form, "Cartridge title", RD.cart.title);
      const pace = field(form, "Reading plan", "", "select");
      pace.add(new Option("One per day", "daily"));
      pace.add(new Option("Any pace", "free"));
      pace.value = RD.cart.pace;
      form.append(
        dvEl(
          "p",
          "meta",
          "Books remain open any time. Renaming creates a new ZIP name on the next pack. The project folder and earlier ZIP stay in place.",
        ),
      );
      submit("Save changes", () =>
        bookCommit((c) => {
          if (!title.value.trim() || !pace.value) throw Error("Enter a title and choose a pace.");
          if (c.title !== title.value.trim()) c.readings.outputTitle ||= c.title;
          c.title = title.value.trim();
          c.pace = pace.value;
        }),
      );
      d.showModal();
    }),
    bookButton("Earlier versions", bookHistory),
  );
}
async function bookHistory() {
  const { d, form, field, submit, note } = bookPanel("Earlier versions");
  d.showModal();
  try {
    const folder = await dir("Source/Older versions", false);
    const files = [];
    for await (const [name, h] of folder.entries())
      if (h.kind === "file" && /^(books .*\.json|(lists|plan) .*\.tsv)$/.test(name))
        files.push(await h.getFile());
    if (!files.length) throw Error("No earlier books, plans or selections yet.");
    const pick = field(form, "Restore only this part", "", "select"),
      preview = dvEl("pre");
    files.sort((a, b) => b.lastModified - a.lastModified).forEach((f, i) => pick.add(new Option(f.name, i)));
    form.append(
      preview,
      dvEl(
        "p",
        "meta",
        "Restore replaces the chosen part of this draft. The current version is kept. Books includes the cartridge title, pace and chapter choices. The ZIP stays unchanged.",
      ),
    );
    const read = async () => files[+pick.value].text();
    pick.onchange = async () => {
      const i = pick.value,
        s = await read();
      if (i !== pick.value) return;
      if (files[i].name.startsWith("books ")) {
        const c = JSON.parse(s);
        preview.textContent = [
          c.title,
          c.pace,
          ...Object.values(c.readings.catalog?.books || {}).map((b) =>
            [b.title, b.section, ...Object.values(b.titles || {})].join(" · "),
          ),
          ...(c.readings.catalog?.audio || []).map((a) => a.name),
        ].join("\n");
      } else preview.textContent = s;
    };
    await pick.onchange();
    submit("Restore version", async () => {
      const f = files[+pick.value],
        s = await f.text();
      if (f.name.startsWith("books ")) {
        const old = JSON.parse(s);
        await bookCommit((c) => {
          if (c.id !== old.id) throw Error("Different cartridge.");
          c.title = old.title;
          c.pace = old.pace || "daily";
          c.readings.catalog = old.readings.catalog;
          c.readings.outputTitle = old.readings.outputTitle;
        });
        return;
      }
      const key = f.name.startsWith("lists ") ? "lists" : "plan";
      const path = key === "lists" ? rdListsPath() : RD.cart.readings.plan;
      const trial = Readings.resolve(RD.cart, { ...RD.text, [key]: s }, RD.files);
      if (
        trial.errors.length ||
        (key === "lists" &&
          (trial.lists.length !== Readings.parseLists(s).length || trial.lists.some((x) => x.missing.length)))
      )
        throw Error(trial.errors[0] || "Check missing recordings before restoring.");
      if ((await sourceText(state.root, path, "")) !== RD.text[key])
        throw Error("Source changed. Reopen first.");
      await writeFile("Source/Older versions/" + key + " " + dvStamp() + ".tsv", RD.text[key]);
      await writeFile(path, s);
      RD.text[key] = s;
      RD.r = trial;
      rdv.P = Readings.parsePlan(RD.text.plan);
      rdv.L = Readings.groupLists(RD.text.lists);
      rdv.per = rdv.list = 0;
      rdv.edit = rdv.ask = null;
    });
  } catch (e) {
    note.textContent = missingFile(e) ? "No earlier versions yet." : e.message;
  }
}
function bookEditor(book, preview = false, recovered = null) {
  const data = recovered || RD.r;
  const R = recovered ? {} : RD.cart.readings;
  const { d, form, field, submit, note, actions } = bookPanel(
    preview ? "Preview chapters" : book ? "Edit book" : "New book",
    recovered?.refresh,
  );
  const catalog = structuredClone(R.catalog || { books: {}, audio: [] });
  const n = book?.n ?? Math.max(0, ...data.books.map((b) => b.n)) + 1;
  const edit = (catalog.books[n] ||= {});
  const originalTitle = edit.title || (R.chapters && book === data.books[0] ? RD.cart.title : book?.name);
  const siblings = data.books.map((b) => b.n);
  const order = [...new Set([...(catalog.order || []), ...siblings, n])];
  const records = data.recordings.filter((r) => r.b === book);
  const rows = records.map((r) => ({
    r,
    key: r.key,
    ch: r.ch,
    part: r.part,
    title: r.pieces.map((p) => p.title).join(" · "),
  }));
  const rank = (row) => (edit.order?.includes(row.key) ? edit.order.indexOf(row.key) : Infinity);
  rows.sort((a, b) => rank(a) - rank(b));
  let last = Math.max(0, ...records.map((r) => r.ch));
  let title, section, placement, hidden;
  if (!preview) {
    title = field(form, "Book title", originalTitle || "");
    if (!recovered) {
      section = field(form, "Section", book?.section || "");
      const options = dvEl("datalist");
      options.id = "bookSections";
      for (const name of new Set(RD.r.books.map((b) => b.section).filter(Boolean)))
        options.append(new Option(name, name));
      section.setAttribute("list", options.id);
      form.append(options);
      placement = field(form, "Shelf position", "", "select");
      placement.add(new Option(book ? "Keep position" : "End of section", ""));
      for (const b of RD.r.books)
        if (b !== book)
          placement.add(new Option("Before " + (catalog.books[b.n]?.title || b.name), String(b.n)));
      if (book) {
        hidden = field(form, "Take off the shelf · keep recordings and plan");
        hidden.type = "checkbox";
        hidden.checked = !!edit.hidden;
      }
    }
    form.append(
      dvEl(
        "p",
        "meta",
        recovered
          ? "This book uses its own chapter order. New audio becomes an imported MP3. Replacing a shared track here leaves its other uses intact. The ZIP stays unchanged until you pack."
          : "Shelf order leaves the plan unchanged. Replacing audio also updates any readings that use it. Earlier versions stay available. The ZIP changes only on Finish.",
      ),
    );
  }
  const list = dvEl("div"),
    player = dvEl("audio");
  player.controls = true;
  player.hidden = true;
  player.preload = "metadata";
  form.append(player, list);
  let url,
    ticket = 0,
    recorder,
    stream,
    requesting = false,
    stopping = false;
  function stop() {
    if (recorder?.state === "recording") {
      stopping = true;
      recorder.stop();
    }
    stream?.getTracks().forEach((t) => t.stop());
  }
  d.addEventListener("close", () => {
    stop();
    ticket++;
    player.pause();
    player.removeAttribute("src");
    if (url) URL.revokeObjectURL(url);
  });
  async function play(row) {
    const seq = ++ticket;
    try {
      const file = row.file || (await row.r.file.handle.getFile());
      if (seq !== ticket || !d.open) return;
      if (url) URL.revokeObjectURL(url);
      player.src = url = URL.createObjectURL(file);
      player.hidden = false;
      player.setAttribute("aria-label", "Preview " + row.title);
      await player.play();
    } catch {
      note.textContent = "Could not play this recording. Check the file or choose another.";
    }
  }
  function add(file) {
    const ch = ++last;
    rows.push({ file, ch, part: "", key: n + "|" + ch + "|", title: file.name.replace(/\.[^.]+$/, "") });
  }
  function draw(focus) {
    list.replaceChildren();
    rows.forEach((row, i) => {
      const block = dvEl("div", "chapter-row"),
        bar = dvEl("div", "edrow");
      const label = "Chapter " + row.ch + (row.part ? " · " + row.part : "");
      block.setAttribute("role", "group");
      block.setAttribute("aria-label", label);
      const name = row.file?.name || row.r.file.name;
      block.append(
        dvEl("strong", "", label),
        dvEl("p", "meta", row.file && row.r ? row.r.file.name + " → " + name : name),
      );
      if (preview || row.r?.pieces.length > 1) block.append(dvEl("p", "", row.title));
      else {
        const input = field(block, "Chapter title", row.title);
        input.oninput = () => (row.title = input.value);
      }
      const listen = bookButton("Preview", () => play(row));
      listen.setAttribute("aria-label", "Preview " + label);
      bar.append(listen);
      if (!preview) {
        for (const [delta, text] of [
          [-1, "Earlier"],
          [1, "Later"],
        ]) {
          const button = bookButton(text, () => {
            rows.splice(i, 1);
            rows.splice(i + delta, 0, row);
            draw(row);
            note.textContent = label + " is now number " + (i + delta + 1) + " on the shelf.";
          });
          button.disabled = !rows[i + delta];
          button.setAttribute("aria-label", text + " · " + label);
          bar.append(button);
        }
        const pick = dvEl("input");
        pick.type = "file";
        pick.hidden = true;
        pick.accept = "audio/*";
        pick.onchange = () => {
          if (pick.files[0]) {
            row.file = pick.files[0];
            draw(row);
          }
        };
        bar.append(
          pick,
          bookButton("Replace audio", () => pick.click()),
        );
        if (row.file)
          bar.append(
            bookButton(row.r ? "Keep original" : "Remove from draft", () => {
              if (row.r) delete row.file;
              else {
                rows.splice(i, 1);
                last = Math.max(0, ...rows.map((x) => x.ch));
              }
              draw();
            }),
          );
      }
      block.append(bar);
      list.append(block);
      if (focus === row) listen.focus();
    });
  }
  if (!preview) {
    const picker = field(form, "Add chapters from audio files");
    picker.type = "file";
    picker.multiple = true;
    picker.accept = "audio/*";
    picker.onchange = () => {
      for (const f of picker.files) add(f);
      picker.value = "";
      draw();
    };
    const record = bookButton("Record a chapter", async () => {
      if (recorder?.state === "recording") {
        stop();
        return;
      }
      if (requesting || stopping) return;
      requesting = true;
      record.disabled = true;
      try {
        player.pause();
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!d.open) {
          stop();
          return;
        }
        const parts = [];
        recorder = new MediaRecorder(stream);
        recorder.ondataavailable = (e) => {
          if (e.data.size) parts.push(e.data);
        };
        recorder.onstop = () => {
          stop();
          stopping = false;
          record.textContent = "Record a chapter";
          if (!d.open) return;
          const ext = recorder.mimeType.includes("mp4") ? "m4a" : "webm";
          if (parts.length) {
            add(new File(parts, "Chapter " + (last + 1) + "." + ext, { type: recorder.mimeType }));
            draw(rows.at(-1));
          }
          note.textContent = "Recording stopped. Preview before saving.";
        };
        recorder.start();
        record.textContent = "Stop recording";
        note.textContent = "Recording a chapter…";
      } catch {
        stop();
        note.textContent = "Microphone unavailable. Choose a local audio file or try again.";
      } finally {
        requesting = false;
        record.disabled = false;
      }
    });
    if (window.MediaRecorder && navigator.mediaDevices?.getUserMedia)
      form.append(
        record,
        dvEl("p", "meta", "Recording uses your microphone. These chapters carry no signed reading proof."),
      );
    submit("Save book", async () => {
      if (requesting || stopping || recorder?.state === "recording") throw Error("Stop recording first.");
      const name = title.value.trim().replace(/\s+/g, " ");
      if (!name || /[;|\t]/.test(name)) throw Error("Enter a book title without separators.");
      if (!rows.length || rows.some((row) => !row.title.trim()))
        throw Error("Add at least one recording and give each chapter a title.");
      if (recovered) return recovered.save(name, rows);
      if (
        RD.r.books.some(
          (b) =>
            b !== book &&
            [b.name, ...b.plan, catalog.books[b.n]?.title].some(
              (x) => x?.toLowerCase() === name.toLowerCase(),
            ),
        )
      )
        throw Error("That name belongs to another book. Choose a distinct title.");
      if (!book) edit.created = name;
      if (!book && Pictures.isCover(name)) throw Error("Choose a name distinct from the cartridge cover.");
      if (edit.title && edit.title !== name) (edit.aliases ||= []).push(edit.title);
      edit.title = name;
      edit.section = section.value.trim();
      edit.hidden = !!hidden?.checked;
      if (placement.value) {
        const target = RD.r.books.find((b) => b.n === +placement.value);
        if (target.section !== edit.section)
          throw Error("Choose a book in the same section or keep the default position.");
        order.splice(order.indexOf(n), 1);
        order.splice(order.indexOf(target.n), 0, n);
      }
      catalog.order = order;
      edit.order = rows.map((row) => row.key);
      edit.titles = Object.fromEntries(rows.map((row) => [row.key, row.title.trim()]));
      const pending = [];
      for (const { file, key, ch, part } of rows)
        if (file) {
          const ext = file.name.match(/\.[a-z0-9]+$/i)?.[0] || ".audio";
          const asset = {
            key,
            book: n,
            ch,
            part,
            name: file.name,
            size: file.size,
            path: "Source/_imports/" + crypto.randomUUID() + ext,
          };
          catalog.audio = catalog.audio.filter((a) => a.key !== key);
          catalog.audio.push(asset);
          pending.push({ asset, file });
        }
      await bookCommit((c) => {
        c.readings.catalog = catalog;
      }, pending);
    });
  } else actions.firstChild.textContent = "Close";
  draw();
  d.showModal();
}

// Match pictures against the stable source name even after a shelf rename.
function bookPictures() {
  const aliases = new Map(
    RD.r.books.map((b, i) => [
      b.name,
      RD.cart.readings.catalog?.books?.[b.n]?.title ||
        (i === 0 && RD.cart.readings.chapters ? RD.cart.title : b.name),
    ]),
  );
  return PIC.rows.map((row) => (aliases.has(row.for) ? { ...row, for: aliases.get(row.for) } : row));
}

function refreshRecovered() {
  whv.edit = null;
  whv.ask = null;
  whvRender(false);
  checkImported();
}
async function saveCollectionRevision(c, prior, root) {
  if (
    whv.busy ||
    state.busy ||
    root !== state.root ||
    WH.cart !== prior ||
    JSON.stringify(JSON.parse(await sourceText(root, "cartridge.json"))) !== JSON.stringify(prior)
  )
    throw Error("Source changed. Reopen this project first.");
  const why = await whvSave(c);
  if (why) throw Error(why);
}
function recoveredBook(k, j = -1) {
  const prior = WH.cart,
    root = state.root,
    sec = prior.collection.sections[k],
    item = sec.items[j];
  const book = item ? { name: item.title, n: 1 } : undefined;
  const recordings = (item?.tracks || []).map((id, i) => {
    const rec = whvRec(id);
    return {
      b: book,
      key: String(i),
      id,
      ch: i + 1,
      pieces: [{ title: rec.title }],
      file: { name: rec.file.split("/").pop(), handle: { getFile: () => sourceFile(root, rec.file) } },
    };
  });
  async function save(title, rows) {
    const c = structuredClone(prior),
      dest = c.collection.sections[k];
    if (dest.items.some((x, i) => i !== j && x.title === title && title !== item?.title))
      throw Error("Choose a distinct title in this section.");
    const target = item ? dest.items[j] : { id: Whole.newId(c, "i") };
    if (!item) dest.items.push(target);
    target.title = title;
    target.tracks = [];
    for (const row of rows) {
      let rec = c.recordings.find((x) => x.id === row.r?.id);
      if (row.file) {
        const raw = await row.file.arrayBuffer();
        let decoded;
        try {
          decoded = await new OfflineAudioContext(1, 1, Finish.SR).decodeAudioData(raw.slice(0));
        } catch {
          throw Error("Cannot decode " + row.file.name);
        }
        const token = crypto.randomUUID(),
          file = "Recordings/Recovered/" + token + ".mp3",
          name = "audio/" + token + ".mp3";
        const mono = new Float32Array(decoded.length);
        for (let i = 0; i < decoded.numberOfChannels; i++) {
          const samples = decoded.getChannelData(i);
          for (let t = 0; t < mono.length; t++) mono[t] += samples[t] / decoded.numberOfChannels;
        }
        const mp3 = new Uint8Array(await new Blob(await Finish.mp3(mono, 96)).arrayBuffer());
        if (root !== state.root) throw Error("Project changed. Reopen before saving.");
        await writeFile("Source/_imports/" + token + ".original", new Uint8Array(raw));
        await writeFile(file, mp3);
        const crc = Finish.crcEnd(Finish.crc32(mp3));
        c.importedEdition.files.push({ name, file, size: mp3.length, crc });
        rec = {
          id: Whole.newId(c, "r"),
          file,
          title: row.title.trim(),
          imported: true,
          track: { id: "chapter-" + token, src: name, seconds: decoded.duration },
        };
        c.recordings.push(rec);
      } else if (rec.title !== row.title.trim()) {
        if (Whole.usedBy(prior, rec.id).length > 1)
          throw Error("Shared title. Rename it in Recordings to update all uses, or keep its current name.");
        rec.title = row.title.trim();
      }
      target.tracks.push(rec.id);
    }
    // Keep retired media on disk for history, out of the next listening ZIP.
    for (const id of item?.tracks || [])
      if (!Whole.usedBy(c, id).length) {
        const old = c.recordings.find((r) => r.id === id);
        if (!old) continue;
        c.recordings = c.recordings.filter((r) => r.id !== id);
        if (!c.recordings.some((r) => r.track.src === old.track.src))
          c.importedEdition.files = c.importedEdition.files.filter((f) => f.name !== old.track.src);
      }
    await saveCollectionRevision(c, prior, root);
    whv.returnItem=target.id;
  }
  bookEditor(book, false, { recordings, books: book ? [book] : [], save, refresh: refreshRecovered });
}
async function recoveredHistory() {
  const root = state.root,
    prior = WH.cart;
  const { d, form, field, note, submit } = bookPanel("Earlier versions", refreshRecovered);
  d.showModal();
  try {
    const folder = await dir("Source/Older versions", false),
      files = [];
    for await (const [name, h] of folder.entries())
      if (/^cartridge .*\.json$/.test(name)) files.push(await h.getFile());
    if (!files.length) throw Error("No earlier versions yet.");
    const pick = field(form, "Earlier draft", "", "select"),
      preview = dvEl("p");
    files.sort((a, b) => b.lastModified - a.lastModified).forEach((f, i) => pick.add(new Option(f.name, i)));
    form.append(
      preview,
      dvEl(
        "p",
        "meta",
        "Restore the whole draft, including artwork and order. The current draft is kept. The listening ZIP stays unchanged.",
      ),
    );
    const read = async () => JSON.parse(await files[+pick.value].text());
    pick.onchange = async () => {
      const c = await read();
      preview.textContent =
        c.title + " · " + c.recordings.length + " tracks · " + c.steps.length + " readings";
    };
    await pick.onchange();
    submit("Restore draft", async () => {
      const c = await read();
      if (c.id !== prior.id || c.importedEdition?.original !== prior.importedEdition.original)
        throw Error("This draft belongs to another cartridge.");
      Recovery.validate(c);
      for (const a of c.importedEdition.files)
        if ((await sourceFile(root, a.file)).size !== a.size)
          throw Error("Check " + a.file + " before restoring.");
      await saveCollectionRevision(c, prior, root);
    });
  } catch (e) {
    note.textContent = missingFile(e) ? "No earlier versions yet." : e.message;
  }
}

// Use each editor's own review and validation path for historical text.
function priorTextButton(label, matches, choose) {
  return bookButton(label, async () => {
    const root = state.root;
    const { d, form, field, note, actions } = bookPanel(label);
    d.showModal();
    try {
      const folder = await dir("Source/Older versions", false),
        files = [];
      for await (const [name, h] of folder.entries())
        if (h.kind === "file" && matches(name)) files.push(await h.getFile());
      if (!files.length) throw Error("No earlier versions here yet.");
      const pick = field(form, "Earlier version", "", "select"),
        preview = dvEl("pre");
      files
        .sort((a, b) => b.lastModified - a.lastModified)
        .forEach((f, i) => pick.add(new Option(f.name, i)));
      form.append(preview);
      let selection;
      const use = bookButton(
        "Review this version",
        async () => {
          if (!selection || state.root !== root) return;
          try {
            use.disabled = true;
            await choose(selection);
            d.close();
          } catch (e) {
            note.textContent = e.message;
            use.disabled = false;
          }
        },
        true,
      );
      actions.prepend(use);
      pick.onchange = async () => {
        const f = files[+pick.value];
        selection = null;
        use.disabled = true;
        const text = await f.text();
        if (f !== files[+pick.value]) return;
        preview.textContent = text;
        selection = { name: f.name, text };
        use.disabled = false;
      };
      await pick.onchange();
    } catch (e) {
      note.textContent = missingFile(e) ? "No earlier versions here yet." : e.message;
    }
  });
}
function workoutSettings() {
  const { d, form, field, submit } = bookPanel("Name and pace", () => showWorkouts());
  const title = field(form, "Cartridge title", WK.cart.title);
  const pace = field(form, "Schedule", "", "select");
  pace.add(new Option("Any pace", "free"));
  pace.add(new Option("One per day", "daily"));
  pace.value = WK.cart.pace;
  form.append(
    dvEl(
      "p",
      "meta",
      "The schedule controls when days open. Renaming creates a new ZIP name at the next pack.",
    ),
  );
  submit("Save changes", async () => {
    const before = await rdText("cartridge.json"),
      c = JSON.parse(before);
    if (c.id !== WK.cart.id || c.title !== WK.cart.title) throw Error("Source changed. Reopen this workout.");
    if (!title.value.trim() || !pace.value) throw Error("Enter a title and choose a schedule.");
    if (c.title !== title.value.trim()) c.renamedInStudio = true;
    c.title = title.value.trim();
    c.pace = pace.value;
    await writeFile("Source/Older versions/cartridge " + dvStamp() + ".json", before);
    await writeJSON("cartridge.json", c);
    WK.cart = CART = Workouts.settings(c);
    DATA.title = c.title;
    DISC_NAME = cartFile(c);
    document.title = "Sacristan · " + c.title;
    $("cartTitle").textContent = c.title;
  });
  d.showModal();
}
async function arrangementHistory() {
  const root = state.root,
    prior = WH.cart;
  const { d, form, field, submit, note } = bookPanel("Earlier arrangements", () => whvRender(false));
  d.showModal();
  try {
    const folder = await dir("Source/Older versions", false),
      versions = [];
    for await (const [name, h] of folder.entries())
      if (h.kind === "file" && /^cartridge .*\.json$/.test(name)) versions.push(await h.getFile());
    if (!versions.length) throw Error("No earlier arrangements yet.");
    const pick = field(form, "Arrangement", "", "select"),
      description = dvEl("pre");
    versions
      .sort((a, b) => b.lastModified - a.lastModified)
      .forEach((f, i) => pick.add(new Option(f.name, i)));
    const read = async () => JSON.parse(await versions[+pick.value].text());
    form.append(
      description,
      dvEl(
        "p",
        "meta",
        "Restore only the collection and its placements. The path, recordings and ZIP stay unchanged. Newly placed recordings may become unplaced. The current arrangement is kept.",
      ),
    );
    pick.onchange = async () => {
      const c = await read();
      description.textContent =
        (c.collection?.sections || [])
          .map((s) => s.title + "\n" + s.items.map((i) => "  " + i.title).join("\n"))
          .join("\n") || "Empty collection";
    };
    await pick.onchange();
    submit("Restore arrangement", async () => {
      const old = await read(),
        c = structuredClone(prior);
      if (old.id !== c.id || old.importedEdition || !old.collection)
        throw Error("Choose a collection from this cartridge.");
      c.collection = old.collection;
      c.removedPlacements = old.removedPlacements || [];
      const known = new Map(prior.recordings.map((r) => [r.id, r.file]));
      const referenced = c.collection.sections
        .flatMap((s) => s.items)
        .concat(c.removedPlacements.map((r) => r.item));
      if (
        referenced.some((i) =>
          i.tracks.some(
            (id) => !known.has(id) || known.get(id) !== old.recordings.find((r) => r.id === id)?.file,
          ),
        )
      )
        throw Error("An earlier recording is unavailable. Review the current recordings first.");
      await saveCollectionRevision(c, prior, root);
    });
  } catch (e) {
    note.textContent = missingFile(e) ? "No earlier arrangements yet." : e.message;
  }
}
