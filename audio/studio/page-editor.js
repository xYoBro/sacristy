/* ---------- one page editor, for every page a cartridge has (page-editor.js) ----------
   A library page, a step's own page, a workout's page: each is written here the same way, a paragraph at a
   time, with the phone beside it showing what the listener will read. A page is Verger blocks (FORMAT.md).
   Each block is a row: what kind it is, then its words. Pictures are copied into the cartridge (Source/pages)
   and placed between the words, each with an optional line under it. Blocks made elsewhere that have no row
   here (a table of days, a passage) are kept just as they are, and can still be moved or taken out.

   pageEditor(box, {
     name, nameLabel, nameOff,       // the page's name (left out when nameOff)
     blocks,                         // what it holds now
     full,                           // offer every kind (a library file), or only what a Markdown page holds
     links: [[to, title]],           // pages a "Link to a page" row can point to, if any
     extra: [elements],              // more choices under the page (a checkbox), Remove and so on
     save: async ({ name, blocks }) => why | "",   cancel: () => {} })
   Pictures: written to Source/pages/<file> in the cartridge's folder; a block's src is pages/<file>. */
const PE_KINDS = [
  ["p", "Paragraph", "md"], ["lead", "Opening line", "full"], ["h", "Heading", "md"], ["prayer", "Set apart", "md"],
  ["ul", "List", "md"], ["ol", "Numbered steps", "md"], ["questions", "Questions", "md"], ["note", "Note, small", "full"],
  ["source", "Where it's from", "full"], ["facts", "Facts, label and value", "full"], ["image", "Picture", "md"], ["link", "Link to a page", "md"]];
const PE_LINES = new Set(["ul", "ol", "questions"]), PE_TEXT = new Set(["p", "lead", "h", "prayer", "note", "source"]);
const PE_HINT = { p: "", lead: "A line set larger, to open the page.", h: "A heading starts a new part of the page.", prayer: "Set apart, for a poem, a pledge or lines to learn by heart.",
  ul: "One a line.", ol: "One a line. They're numbered for you.", questions: "One a line.", note: "Small, set under what it's about.", source: "Small: where the words come from.",
  facts: "One a line, as Label: what it says." };

// Markdown for a page kept as a file (Source/pages/*.md), from its blocks. Only kinds a Markdown page holds.
function peMarkdown(blocks) {
  const out = [], rel = (s) => String(s || "").replace(/^pages\//, "");
  for (const b of blocks) {
    if (b.t === "h") out.push("## " + b.text);
    else if (b.t === "prayer") out.push(String(b.text).split("\n").map((l) => "> " + l).join("\n"));
    else if (b.t === "ul") out.push(b.items.map((x) => "- " + x).join("\n"));
    else if (b.t === "ol") out.push(b.items.map((x, k) => `${k + 1}. ${x}`).join("\n"));
    else if (b.t === "questions") out.push(b.items.map((x) => "? " + x).join("\n"));
    else if (b.t === "image") out.push(`![${String(b.alt || "").replace(/[[\]]/g, "")}](${encodeURI(rel(b.src))}${b.caption ? ` "${String(b.caption).replace(/"/g, "”")}"` : ""})`);
    else if (b.t === "link") out.push(`[${b.text}](${b.to})`);
    else if (b.text) out.push(String(b.text).split("\n").join("  \n"));
  }
  return out.join("\n\n");
}

// The phone's view of a page: the same order and weight Verger gives each block.
function pePhoneHTML(blocks, url) {
  const e = phEsc, il = (t) => e(t).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\*([^*]+)\*/g, "<i>$1</i>").replace(/\n/g, "<br>");
  return blocks.map((b) => {
    switch (b.t) {
      case "p": return `<p class="ph-p" style="color:var(--vi)">${il(b.text)}</p>`;
      case "lead": return `<p class="ph-p" style="font:400 18px/1.4 var(--serif);color:var(--vi)">${il(b.text)}</p>`;
      case "h": return `<div class="ph-h" style="font-size:19px;margin:16px 0 4px">${e(b.text)}</div>`;
      case "prayer": return `<div class="ph-pr">${il(b.text)}</div>`;
      case "ul": case "ol": return `<${b.t} class="ph-ol">${(b.items || []).map((x) => `<li>${il(x)}</li>`).join("")}</${b.t}>`;
      case "questions": return (b.items || []).map((x) => `<p class="ph-q">${il(x)}</p>`).join("");
      case "note": case "source": return `<p class="ph-cap" style="margin:6px 0">${il(b.text)}</p>`;
      case "facts": return (b.items || []).map(([k, v]) => `<div class="ph-r"><span>${e(k)}</span><i>${il(v)}</i></div>`).join("");
      case "image": { const u = url(b.src); return `<div class="ph-img">${u ? `<img src="${e(u)}" alt="">` : "Picture"}</div>${b.caption ? `<p class="ph-cap">${il(b.caption)}</p>` : ""}`; }
      case "link": return `<p class="ph-p" style="color:var(--va)">→ ${e(b.text)}</p>`;
      case "weekday": return `<p class="ph-cap">${e(b.heading || "A set for each day of the week")}</p>`;
      default: return `<p class="ph-cap">${e(b.ref || b.title || "Kept as it is")}</p>`;
    }
  }).join("") || `<p class="ph-cap">Nothing on the page yet.</p>`;
}

function pageEditor(box, o) {
  box.innerHTML = ""; box.classList.add("pe");
  const rows = JSON.parse(JSON.stringify(o.blocks || [])), urls = new Map(), links = o.links || [];
  const kinds = PE_KINDS.filter(([k, , m]) => (o.full || m === "md") && (k !== "link" || links.length));
  const editor = dvEl("div", "pe-edit"), side = dvEl("aside", "pe-side"), phone = dvEl("div", "phone pe-phone");
  side.append(dvEl("div", "label", "On the phone"), phone, dvEl("p", "hint small", "As the listener reads it. It changes as you write."));
  box.append(editor, side);
  let nm = null, at = -1;   // at: the row last worked in; new rows go under it
  if (!o.nameOff) { editor.append(dvEl("div", "label", o.nameLabel || "Its name")); nm = dvEl("input", "dv-input"); nm.value = o.name || ""; nm.placeholder = "Its name, as the list shows it"; editor.append(nm); nm.oninput = () => draw(); }
  const list = dvEl("div", "pe-blocks"); editor.append(list);
  const urlOf = (src) => {
    if (!src) return null; if (urls.has(src)) return urls.get(src);
    urls.set(src, null);
    readFile("Source/" + src).then((d) => {
      const u = URL.createObjectURL(new Blob([d])); urls.set(src, u); draw();
      for (const th of list.querySelectorAll(".pe-thumb")) if (th.dataset.src === src) { th.textContent = ""; th.append(Object.assign(dvEl("img"), { src: u, alt: "" })); }
    }, () => {});
    return null;
  };
  const draw = () => { phone.innerHTML = `<div class="ph-in">${nm ? `<div class="ph-h">${phEsc(nm.value || "Its name")}</div>` : ""}${pePhoneHTML(rows, urlOf)}</div>`; };
  const textOf = (b) => (PE_LINES.has(b.t) ? (b.items || []).join("\n") : b.t === "facts" ? (b.items || []).map((x) => x.join(": ")).join("\n") : b.text || "");
  const setText = (b, v) => {
    if (PE_LINES.has(b.t)) { b.items = v.split("\n").map((x) => x.trim()).filter(Boolean); delete b.text; }
    else if (b.t === "facts") { b.items = v.split("\n").map((x) => x.trim()).filter(Boolean).map((x) => { const i = x.indexOf(":"); return i < 0 ? [x, ""] : [x.slice(0, i).trim(), x.slice(i + 1).trim()]; }); delete b.text; }
    else { b.text = b.t === "h" ? v.replace(/\s+/g, " ") : v; delete b.items; }
  };
  const grow = (ta) => { ta.style.height = "auto"; ta.style.height = Math.max(46, ta.scrollHeight + 2) + "px"; };
  function render() {
    list.innerHTML = "";
    rows.forEach((b, i) => {
      const r = dvEl("div", "pe-b"), head = dvEl("div", "pe-bh"), known = kinds.some(([k]) => k === b.t);
      if (known) {
        const sel = dvEl("select", "pe-kind");
        for (const [k, label] of kinds) if (k !== "image" || b.t === "image") if (b.t !== "image" || k === "image") sel.append(Object.assign(dvEl("option", "", label), { value: k }));
        sel.value = b.t; sel.disabled = b.t === "image" || b.t === "link";
        sel.onchange = () => { const v = textOf(b); b.t = sel.value; if (b.t === "link") { b.to = links[0][0]; b.text = links[0][1]; } else setText(b, v); render(); };
        head.append(sel);
      } else head.append(dvEl("span", "pe-kept", "Made elsewhere, kept as it is"));
      const tools = dvEl("span", "pe-tools");
      const tool = (t, title, go, off) => { const x = dvEl("button", "pe-t", t); x.type = "button"; x.title = title; x.disabled = !!off; x.onclick = go; tools.append(x); };
      tool("↑", "Move up", () => { [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; at = i - 1; render(); }, i === 0);
      tool("↓", "Move down", () => { [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]]; at = i + 1; render(); }, i === rows.length - 1);
      tool("Take out", "Take this out of the page", () => { rows.splice(i, 1); at = Math.min(i, rows.length - 1); render(); });
      head.append(tools); r.append(head);
      if (b.t === "image") {
        const pic = dvEl("div", "pe-pic"), th = dvEl("div", "pe-thumb"), u = urlOf(b.src); th.dataset.src = b.src;
        if (u) th.append(Object.assign(dvEl("img"), { src: u, alt: "" })); else th.textContent = String(b.src || "").replace(/^pages\//, "");
        const cap = dvEl("input", "dv-input"); cap.placeholder = "A line under it (optional)"; cap.value = b.caption || "";
        cap.oninput = () => { if (cap.value.trim()) b.caption = cap.value.trim(); else delete b.caption; b.alt = cap.value.trim() || VergerPages.titleOf(b.src); draw(); };
        cap.onfocus = () => (at = i);
        const w = dvEl("div"); w.append(dvEl("div", "pe-h", "The line under it"), cap); pic.append(th, w); r.append(pic);
      } else if (b.t === "link") {
        const sel = dvEl("select", "pe-kind"); for (const [to, title] of links) sel.append(Object.assign(dvEl("option", "", `→ ${title}`), { value: to }));
        sel.value = b.to; sel.onchange = () => { b.to = sel.value; b.text = (links.find((x) => x[0] === sel.value) || [, ""])[1]; draw(); };
        r.append(sel, dvEl("div", "pe-h", "Opens that page. A long guide can be split into pages linked like this."));
      } else if (known) {
        if (PE_HINT[b.t]) r.append(dvEl("div", "pe-h", PE_HINT[b.t]));
        const ta = dvEl("textarea", "pe-ta"); ta.value = textOf(b); ta.rows = 2;
        ta.placeholder = b.t === "h" ? "A heading" : PE_LINES.has(b.t) || b.t === "facts" ? "One a line" : "Write here.";
        ta.oninput = () => { setText(b, ta.value); grow(ta); draw(); at = i; }; ta.onfocus = () => (at = i);
        if (b.t === "h") ta.onkeydown = (e) => { if (e.key === "Enter") e.preventDefault(); };
        r.append(ta); setTimeout(() => grow(ta), 0);
      } else r.append(dvEl("div", "pe-h", `${b.t === "weekday" ? "A set for each day of the week" : b.t === "passage" ? `A passage: ${b.ref || ""}` : `A ${b.t} block`}. Change it in the file it came from.`));
      list.append(r);
    });
    if (!rows.length) list.append(dvEl("p", "hint", "Nothing on the page yet. Add a paragraph or a picture below."));
    draw();
  }
  const addRow = (b) => { const k = at >= 0 && at < rows.length ? at + 1 : rows.length; rows.splice(k, 0, b); at = k; render(); const ta = list.children[k] && list.children[k].querySelector("textarea, input"); if (ta) ta.focus(); };
  const adds = dvEl("div", "pe-add");
  const add = (label, make) => { const a = dvEl("button", "btn small", label); a.type = "button"; a.onclick = make; adds.append(a); };
  add("+ Paragraph", () => addRow({ t: "p", text: "" }));
  add("+ Heading", () => addRow({ t: "h", text: "" }));
  add("+ Set apart", () => addRow({ t: "prayer", text: "" }));
  add("+ List", () => addRow({ t: "ul", items: [] }));
  add("+ Questions", () => addRow({ t: "questions", items: [] }));
  if (links.length) add("+ Link to a page", () => addRow({ t: "link", to: links[0][0], text: links[0][1] }));
  const pick = dvEl("label", "btn small pe-addpic"), fi = dvEl("input"); fi.type = "file"; fi.accept = "image/png,image/jpeg,image/webp,image/gif"; fi.multiple = true;
  pick.append(document.createTextNode("+ Add a picture"), fi); adds.append(pick);
  fi.onchange = async () => {
    for (const f of [...fi.files]) {
      const file = await pePutPicture(f); if (!file) continue;
      addRow({ t: "image", src: "pages/" + file, alt: VergerPages.titleOf(file) });
    }
    fi.value = "";
  };
  editor.append(adds, dvEl("p", "hint small pe-tip", "Two stars around words make them bold: **like this**. One star makes them italic. Pictures are copied into the cartridge; the ones on your Mac stay where they are."));
  for (const x of o.extra || []) editor.append(x);
  const err = dvEl("div", "ederr hidden"), row = dvEl("div", "edrow"), ok = dvEl("button", "btn primary", "Save"), no = dvEl("button", "btn", "Cancel");
  row.append(ok, no); for (const x of o.after || []) row.append(x); editor.append(err, row);
  no.onclick = () => o.cancel && o.cancel();
  ok.onclick = async () => {
    const blocks = rows.filter((b) => (b.t === "image" ? b.src : b.t === "link" ? b.to : PE_LINES.has(b.t) || b.t === "facts" ? (b.items || []).length : PE_TEXT.has(b.t) ? String(b.text || "").trim() : true))
      .map((b) => (PE_TEXT.has(b.t) ? Object.assign(b, { text: String(b.text).replace(/\s+$/, "").replace(/^\s+/, "") }) : b));
    const name = nm ? nm.value.replace(/\s+/g, " ").trim() : "";
    const say = (m) => { err.textContent = m; err.classList.remove("hidden"); };
    if (nm && !name) return say("Give the page a name.");
    if (!blocks.length) return say("Write what the page says, or add a picture.");
    ok.disabled = true; ok.textContent = "Saving…";
    let why; try { why = await o.save({ name, blocks }); } catch (e) { why = e.message || String(e); }
    if (why) { say(why); ok.disabled = false; ok.textContent = "Save"; }
  };
  render();
  setTimeout(() => { const f = nm && !nm.value ? nm : list.querySelector("textarea"); if (f) f.focus(); at = -1; }, 0);   // nothing chosen yet: new rows go at the end
  if (o.protectDraft) {
    const snapshot = () => JSON.stringify([nm.value,rows,...Array.from(editor.querySelectorAll("input,textarea,select"), el => el.type === "checkbox" ? el.checked : el.value)]);
    const initial = snapshot();
    activeEdit = {field:nm, container:box, save:ok, cancel:no.onclick, changed:() => initial !== snapshot()};
  }
  return { blocks: () => rows };
}
// A picture from the Mac, copied into the cartridge's Source/pages under a name of its own. Returns that name.
async function pePutPicture(f) {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type) && !/\.(jpe?g|png|webp|gif)$/i.test(f.name)) { toast(`${f.name} isn't a picture Verger shows (JPEG, PNG, WebP or GIF).`); return null; }
  if (f.size > 8e6) toast(`${f.name} is large (${(f.size / 1e6).toFixed(0)} MB). It will make the cartridge bigger; a smaller copy works as well on a phone.`);
  const ext = (f.name.match(/\.[^.]+$/) || [".png"])[0].toLowerCase();
  const stem = f.name.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9._ -]/g, "").replace(/\s+/g, " ").trim() || "Picture";
  const data = new Uint8Array(await f.arrayBuffer()), same = (a) => a.length === data.length && a.every((x, i) => x === data[i]);
  let name = stem + ext, n = 2, had;
  // the same picture added again is used again, not copied twice; another picture with its name gets a number
  while ((had = await readFile("Source/pages/" + name).catch(() => null))) { if (same(had)) return name; name = `${stem} ${n++}${ext}`; }
  await writeFile("Source/pages/" + name, data);
  return name;
}
