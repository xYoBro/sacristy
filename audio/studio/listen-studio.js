/* ---------- Listen: writing down the words of the Inbox's recordings, on this computer (listen.js, listen/worker.js) ----------
   A helper, never a need. The words go in a plain text file beside each recording, with its name (Listen.wordsName),
   and that file is all that anything later reads. If the listener can't run here (no internet the first time, an old
   computer, the speech model's address gone), the Inbox and filing work exactly as they do without it, and words
   from anywhere else, in a .txt of the same name, count the same.
   Nothing is uploaded: the recording is read here, and the model runs in a worker inside this page. The model itself
   is downloaded once from Hugging Face and kept by Chrome. A long recording is read from its file and listened to ten minutes at a time, and
   what's done is kept, so Stop (or closing the window) loses at most the ten minutes in hand. */
const LS = { w: null, hello: null, ready: false, why: "", running: false, stop: false, seq: 0, wait: new Map(), speed: 0 };
const LS_LANG = "en";   // the language recordings are in; the model is told, so it never translates

function lsWhyNot() {
  if (location.protocol === "file:") return "Sacristan is open from a file on this Mac, and the listener only runs from its web address. Open Sacristan from the Sacristy front page.";
  if (typeof Worker === "undefined") return "This browser can't run the listener. Use Chrome.";
  return "";
}
// The worker, started once. Resolves with what this computer can run, or throws why it can't.
function lsStart() {
  if (LS.hello) return Promise.resolve(LS.hello);
  const why = lsWhyNot(); if (why) return Promise.reject(new Error(why));
  return new Promise((res, rej) => {
    let w;
    try { w = new Worker(new URL("../sacristan/listen/worker.js", location.href), { type: "module" }); } catch (e) { return rej(new Error("The listener couldn't start in this browser.")); }
    const t = setTimeout(() => { w.terminate(); rej(new Error("The listener didn't start. Is the internet on? It's needed the first time.")); }, 30000);
    w.onerror = (e) => { clearTimeout(t); try { e.preventDefault(); } catch (x) {} w.terminate(); LS.w = null; rej(new Error("The listener couldn't start. Is the internet on? It's needed the first time.")); };
    w.onmessage = (e) => {
      const m = e.data || {};
      if (m.type === "up") w.postMessage({ type: "hello" });
      else if (m.type === "hello") { clearTimeout(t); LS.w = w; LS.hello = m; w.onmessage = lsHeard; w.onerror = null; res(m); }
    };
  });
}
function lsHeard(e) {
  const m = e.data || {};
  if (m.type === "progress" && LS.onProgress) LS.onProgress(m);
  else if (m.type === "ready") { LS.ready = true; const p = LS.wait.get("load"); LS.wait.delete("load"); if (p) p.res(m); }
  else if (m.type === "words") { const p = LS.wait.get(m.id); LS.wait.delete(m.id); if (p) p.res(m.chunks); }
  else if (m.type === "error") { const k = m.during === "load" ? "load" : m.id, p = LS.wait.get(k); LS.wait.delete(k); if (p) p.rej(new Error(m.message)); }
}
async function lsLoad(onProgress) {
  const h = await lsStart();
  if (LS.ready) return h;
  LS.onProgress = onProgress;
  await new Promise((res, rej) => { LS.wait.set("load", { res, rej }); LS.w.postMessage({ type: "load", kind: h.kind }); });
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) {}   // so Chrome keeps the model
  return h;
}
function lsWords(audio) {
  const id = ++LS.seq;
  return new Promise((res, rej) => { LS.wait.set(id, { res, rej }); LS.w.postMessage({ type: "words", id, audio, language: LS_LANG }, [audio.buffer]); });
}
function lsQuit() { if (LS.w) LS.w.terminate(); LS.w = null; LS.hello = null; LS.ready = false; for (const p of LS.wait.values()) p.rej(new Error("Stopped.")); LS.wait.clear(); }

// A recording, read here at the model's rate, one channel.
async function lsDecode(x) {
  const ab = await (await x.handle.getFile()).arrayBuffer();
  let buf;
  try { buf = await new OfflineAudioContext(1, 1, Listen.SR).decodeAudioData(ab); }
  catch (e) { throw new Error("Sacristan can't open this one. If it's from Voice Memos, double-click Make readable copies (Sacristy repo › tools) and try again."); }
  const n = buf.numberOfChannels, out = new Float32Array(buf.length);
  if (n === 1) out.set(buf.getChannelData(0));
  else for (let c = 0; c < n; c++) { const ch = buf.getChannelData(c); for (let i = 0; i < out.length; i++) out[i] += ch[i] / n; }
  return out;
}
const lsKey = (x) => `listen:${x.path}|${x.size}|${x.mtime}`;

/* A long recording, or one Chrome can't open (Apple Lossless), is read from its file a piece at a time (media.js),
   never whole, so a session of hours fits in memory. The pieces are cut as Listen.cuts cuts: near every ten minutes,
   in the quietest half second within 15 seconds either side. */
const LS_LONG_S = 30 * 60;
async function lsReader(x) {
  let r = null;
  try { r = await Media.open(await x.handle.getFile()); } catch (e) { r = null; }   // not one it reads: Chrome tries it whole
  return r && (r.kind === "m4a-alac" || r.seconds > LS_LONG_S) ? r : null;
}
// seconds from..to of the recording, at the model's rate (a little either side is read, then cut off, so the edges are clean)
async function lsSpan(r, from, to) {
  const P = 0.05, a = Math.max(0, Math.floor((from - P) * r.sampleRate)), b = Math.min(r.frames, Math.ceil((to + P) * r.sampleRate));
  const y = Finish.resample(await r.read(a, b - a), r.sampleRate, Listen.SR), off = Math.round((from - a / r.sampleRate) * Listen.SR);
  return y.slice(off, off + Math.round((to - from) * Listen.SR));
}
async function lsCutsOf(r) {
  const SR = Listen.SR, len = Math.floor(r.seconds * SR), piece = Listen.PIECE * SR, out = [0], win = SR / 2, hop = SR / 10, reach = 15 * SR;
  for (let at = piece; at < len - 60 * SR; at += piece) {
    const i0 = Math.max(out[out.length - 1] + 60 * SR, at - reach), i1 = Math.min(len - win, at + reach);
    const w = await lsSpan(r, i0 / SR, (i1 + win) / SR), seen = [];
    for (let i = i0; i <= i1; i += hop) { let e = 0; for (let j = i - i0; j < i - i0 + win && j < w.length; j += 4) e += w[j] * w[j]; seen.push([i + (win >> 1), e]); }
    const low = seen.reduce((m, q) => Math.min(m, q[1]), Infinity), near = low * 1.5 + (win / 4) * 1e-8;
    let best = at, gap = Infinity;
    for (const [mid, e] of seen) if (e <= near && Math.abs(mid - at) < gap) { best = mid; gap = Math.abs(mid - at); }
    out.push(best);
  }
  return { at: out, len };
}
async function lsOneInPieces(x, r, say) {
  const key = `${lsKey(x)}|pieces`, secs = r.seconds;
  const kept = await kv.get(key).catch(() => null);
  const sofar = kept && kept.lines && kept.at ? kept : Object.assign({ done: 0, lines: [] }, await lsCutsOf(r));
  const { at, len } = sofar;
  for (let i = sofar.done; i < at.length; i++) {
    if (LS.stop) return false;
    const from = at[i], to = i + 1 < at.length ? at[i + 1] : len;
    say(from / Listen.SR, secs);
    const piece = await lsSpan(r, from / Listen.SR, to / Listen.SR), t0 = Date.now();
    if (!Listen.quiet(piece)) {
      const chunks = await lsWords(piece);
      sofar.lines = sofar.lines.concat(Listen.lines(chunks, from / Listen.SR));
      const took = (Date.now() - t0) / 1000; if (took > 0.5) LS.speed = ((to - from) / Listen.SR) / took;
    }
    sofar.done = i + 1;
    await kv.set(key, sofar);
  }
  await lsWrite(x, sofar.lines);
  await kv.set(key, null);
  return true;
}
// the text file beside the recording (never over one already there)
async function lsWrite(x, lines) {
  const name = Listen.wordsName(x.name);
  if (await hasFile(x.parent, name)) throw new Error(`${name} is already there, so it was left as it is.`);
  const wr = await (await x.parent.getFileHandle(name, { create: true })).createWritable();
  await wr.write(Listen.text(x.name, lines, { day: lsDay(), model: LS.hello.name })); await wr.close();
}
const lsDay = () => Whole.isoDay(Date.now());
const lsMin = (s) => `${fmtN(Math.max(1, Math.round(s / 60)))} min`;

// One recording: its words, ten minutes at a time, then the text file beside it (never over one already there).
async function lsOne(x, say) {
  const r = await lsReader(x);
  if (r) return lsOneInPieces(x, r, say);
  const samples = await lsDecode(x), secs = samples.length / Listen.SR, at = Listen.cuts(samples, Listen.SR, Listen.PIECE);
  const kept = await kv.get(lsKey(x)).catch(() => null), sofar = kept && kept.lines ? kept : { done: 0, lines: [] };
  for (let i = sofar.done; i < at.length; i++) {
    if (LS.stop) return false;
    const from = at[i], to = i + 1 < at.length ? at[i + 1] : samples.length;
    say(from / Listen.SR, secs);
    const piece = samples.slice(from, to), t0 = Date.now();
    if (!Listen.quiet(piece)) {
      const chunks = await lsWords(piece);
      sofar.lines = sofar.lines.concat(Listen.lines(chunks, from / Listen.SR));
      const took = (Date.now() - t0) / 1000; if (took > 0.5) LS.speed = ((to - from) / Listen.SR) / took;
    }
    sofar.done = i + 1;
    await kv.set(lsKey(x), sofar);
  }
  await lsWrite(x, sofar.lines);
  await kv.set(lsKey(x), null);
  return true;
}

/* ---------- the Words card at the top of the Inbox ---------- */
function lsPaint(L) {
  const box = $("ibWords"); if (!box) return;
  const todo = L.recs.filter((x) => !x.words);
  box.classList.toggle("hidden", !L.recs.length);
  if (!L.recs.length || LS.running) return;
  $("ibwBar").parentElement.classList.add("hidden");
  $("ibwStop").classList.add("hidden");
  if (!todo.length) { $("ibwLine").textContent = `Every recording here has its words.`; $("ibwGo").classList.add("hidden"); return; }
  const why = LS.why || lsWhyNot();
  $("ibwGo").classList.toggle("hidden", !!lsWhyNot());
  $("ibwGo").textContent = LS.why ? "Try again" : todo.length === 1 ? "Write down its words" : `Write down the words of all ${todo.length}`;
  $("ibwLine").textContent = why ? `${why} Filing works the same without words.`
    : `${todo.length === 1 ? "1 recording has" : `${fmtN(todo.length)} recordings have`} no words yet. Sacristan can write them down on this Mac, with nothing uploaded. They help sort recordings later; filing doesn't need them.`;
  $("ibwFirst").classList.toggle("hidden", !!why || LS.ready);
}
async function lsRun() {
  if (LS.running || state.busy) return;
  const todo = (WH.inbox ? WH.inbox.recs : []).filter((x) => !x.words);
  if (!todo.length) return;
  LS.running = true; LS.stop = false; LS.why = ""; state.busy = true;
  $("ibwGo").classList.add("hidden"); $("ibwFirst").classList.add("hidden"); $("ibwStop").classList.remove("hidden"); $("ibwStop").disabled = false;
  const bar = $("ibwBar"), line = $("ibwLine"); bar.parentElement.classList.remove("hidden"); bar.style.width = "0%";
  await whKeepAwake(true);
  let made = 0; const bad = [];
  try {
    line.textContent = "Starting the listener…";
    await lsLoad((p) => { if (p.total) { bar.style.width = `${(p.loaded / p.total) * 100}%`; line.textContent = `Getting the listener, once only: ${whMB(p.loaded)} of ${whMB(p.total)}. After this it works with no internet.`; } });
    for (let k = 0; k < todo.length && !LS.stop; k++) {
      const x = todo[k];
      try {
        const done = await lsOne(x, (at, secs) => {
          bar.style.width = `${((k + at / Math.max(1, secs)) / todo.length) * 100}%`;
          const left = LS.speed ? `, about ${hm((secs - at) / LS.speed)} left on it` : "";
          line.textContent = `Writing down ${fmtN(k + 1)} of ${fmtN(todo.length)}: ${x.name}, ${lsMin(at)} of ${lsMin(secs)}${left}. Keep this window open; the screen can dim.`;
        });
        if (done) made++;
      } catch (e) { if (!LS.stop) bad.push(`${x.name}: ${(e && e.message) || e}`); }
    }
  } catch (e) {
    const m = String((e && e.message) || e);
    LS.why = /fetch|network|internet/i.test(m) ? "The listener couldn't be downloaded. Is the internet on? It's needed the first time only." : `The listener couldn't start (${m.replace(/\.$/, "")}).`;
    lsQuit();
  } finally {
    LS.running = false; state.busy = false; await whKeepAwake(false);
  }
  const msg = LS.why ? { text: `${LS.why} Nothing was changed, and filing works the same without words.`, cls: "warn" }
    : LS.stop ? { text: `Stopped. ${made ? `${fmtN(made)} written down. ` : ""}What was done on the one in hand is kept; press Write down again to carry on.`, cls: "" }
    : { text: `${made === 1 ? "Its words are" : `The words of ${fmtN(made)} recordings are`} written down, each in a text file beside its recording.${LS.speed ? ` It listened about ${Math.max(1, Math.round(LS.speed))} times faster than the recordings play.` : ""}${bad.length ? `\n${bad.length === 1 ? "One" : bad.length} couldn't be done:\n${bad.map((b) => "• " + b).join("\n")}` : ""}`, cls: bad.length ? "warn" : "good" };
  await whInboxPaint(msg);
}
if ($("ibwGo")) {
  $("ibwGo").onclick = lsRun;
  $("ibwStop").onclick = () => { LS.stop = true; $("ibwStop").disabled = true; $("ibwLine").textContent = "Stopping after the ten minutes in hand…"; };
  window.addEventListener("beforeunload", (e) => { if (LS.running) { e.preventDefault(); e.returnValue = ""; } });
}
