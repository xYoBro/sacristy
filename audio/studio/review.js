// Review belongs to the private take manifest. Approve only this script and render.
function reviewed(d, m = state.manifests[d.id]) {
  return !!m?.finishedAt && m.review?.approved === m.finishedAt && m.review.version === d.version &&
    !m.review.issue && dayStatus(d).cls === "sent";
}
async function saveReview(d, changes) {
  const m = state.manifests[d.id];
  if (state.busy || dv.busy || !m) throw Error("Finish the current operation first.");
  const review = { ...m.review, ...changes };
  if (review.issue || changes.keepPauses != null) review.approved = null;
  if (changes.approved) {
    if (dayStatus(d).cls !== "sent" || review.issue || !m.finishedAt) throw Error("Resolve the recording issues before approval.");
    const bytes = await readFile("Finished/" + d.folder.split("/")[0] + "/" + d.name + ".mp3");
    if (!bytes.length || (m.qc?.bytes && bytes.length !== m.qc.bytes) || (m.qc?.crc != null && Finish.crcEnd(Finish.crc32(bytes)) !== m.qc.crc)) throw Error("Finish this recording again before approval.");
    review.approved = m.finishedAt;
    review.version = d.version;
  }
  const next = { ...m, review };
  if (changes.keepPauses != null && changes.keepPauses !== !!m.review?.keepPauses) next.finishedAt = null;
  await writeJSON(manPath(d), next);
  Object.assign(m, next);
  try { await writeReport(); } catch (err) { toast("Review saved. Could not update the quality report."); }
}
function courseSummary() {
  const days = DAYS.filter(d => d.parts);
  if (!days.length) return "";
  const counts = new Map();
  for (const d of days) {
    const m = state.manifests[d.id];
    const label = reviewed(d) ? "listened to" : m?.review?.issue ? "needing another go" :
      ({ fin: "finished", rec: "recorded", again: "to finish again", half: "partial", redo: "to redo" })[dvDot(d)] || "to record";
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  return " " + [...counts].map(([label,n]) => n + " " + label).join(" · ") + ".";
}
function reviewPanel(sh, d, m) {
  if (!m?.finished) return;
  const section = dvEl("details", "piece listen-review"), q = m.qc || {}, r = m.review || {};
  section.open = !dv.edit && (!!r.issue || dv.listen === d.id); dv.listen = null;
  section.append(dvEl("summary", "", reviewed(d) ? "Listened to · sounds good" : r.issue ? "Needs another go" : "Listen back (optional)"));
  const action = (text, run) => {
    const button = dvEl("button", "btn", text);
    button.onclick = async () => {
      button.disabled = true;
      try { await run(); } catch (err) { toast(sayWhy(err), 6000); }
      finally { button.disabled = false; }
    };
    section.append(button, " ");
  };
  const update = async changes => { await saveReview(d, changes); await dvRender(); };
  if (m.finishedAt && !finishProblem(d)) {
    section.append(dvEl("p","meta","Hear it as your listener will. If something sounds off, leave yourself a note, or read that part again."));
    action("Play finished recording", () => hearFinished(d));
    for (const message of [...(q.warnings || []), ...(q.fixed || [])]) {
      section.append(dvEl("p", "meta", message));
      for (const [,min,sec] of message.matchAll(/\b(\d+):([0-5]\d)\b/g))
        action("Listen at "+min+":"+sec, () => hearFinished(d, Math.max(0,60*Number(min)+Number(sec)-2)));
    }
    for (const item of q.redo || []) section.append(dvEl("p", "dv-warn", "Part " + item.part + " · " + item.why));
    for (const part of partsOf(d)) {
      const t = q.recording?.timeline?.find(e => e.k === "voice" && e.part === part.p);
      const keep = m.parts[part.id]?.keep;
      section.append(dvEl("p", "meta cue", "Part " + part.p + " · " + part.lines.map(l => l.text).join(" ")));
      if (keep) action("The take you kept", () => dvHearTake(d, part, keep));
      if (t) action("The same part, finished", () => hearFinished(d, Math.max(0, t.at - 2)));
    }
    if (q.fixed?.length || r.keepPauses) action(r.keepPauses ? "Clean the pauses next time" : "Leave the pauses as they were read",
      async () => { await saveReview(d, {keepPauses: !r.keepPauses}); await dvRender(); toast("Press Finish to make it again this way."); });
  }
  const note = dvEl("textarea");
  note.placeholder = "A note to yourself. It stays in your studio.";
  note.setAttribute("aria-label", note.placeholder);
  note.value = r.note || "";
  note.style.cssText = "display:block;width:100%;margin:16px 0;padding:12px;font:inherit";
  section.append(note);
  action(r.issue ? "It's fine now" : "Needs another go", () => update({ note: note.value, issue: !r.issue }));
  action("Save note", () => update({ note: note.value }));
  if (dayStatus(d).cls === "sent" && !r.issue)
    action(reviewed(d) ? "Not sure after all" : "Sounds good", () => update({ note: note.value, approved: !reviewed(d) }));
  const next = DAYS.slice(dv.di+1).concat(DAYS.slice(0,dv.di)).find(x => x.parts && state.manifests[x.id]?.finishedAt && !reviewed(x));
  if (next && dayStatus(d).cls === "sent" && !r.issue && !reviewed(d))
    action("Sounds good, next one", async () => {
      await saveReview(d, { note: note.value, approved: true });
      dv.di = DAYS.indexOf(next); dvGo({});
    });
  sh.append(section);
}

function releaseSteps() {
  return Object.fromEntries(DAYS.map((d, i) => [CART.stepIds?.[d.id] || d.id,
    Cartridge.sha1(JSON.stringify([DISC.steps[i], state.manifests[d.id]?.finishedAt || null]))]));
}
async function showRelease(sh, packed) {
  const key = state.root.name, steps = releaseSteps(), sig = dvSig();
  const {last} = await receipt(state.root);
  if (!dv.built || state.root.name !== key || sig !== dvSig()) return;
  const changed = DAYS.filter(d => {
    const id = CART.stepIds?.[d.id] || d.id;
    return last?.steps[id] !== steps[id];
  });
  const removed = Object.keys(last?.steps || {}).filter(id => !(id in steps)).length;
  const status = dvEl("details", "piece");
  status.id = "releaseStatus";
  status.append(dvEl("summary", "", (sig === packed ? "Packed" : "Changes to pack") +
    (last ? " · Last packed " + new Date(last.at).toLocaleString() : " · No local history")));
  status.append(dvEl("p", "meta", changed.map(d => d.title).join(", ") || "No changed steps"));
  if (removed) status.append(dvEl("p", "meta", removed + " removed"));
  sh.querySelector("#releaseStatus")?.remove();
  sh.append(status);
}
