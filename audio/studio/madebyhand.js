/* Made by hand: a signed record, kept as each recording is made, of how a cartridge's recordings came to be.
   This file is pure (no page, no folder): it makes and checks the record's lines and writes its plain summary.
   Sacristan keeps the record (madebyhand-studio.js); the checker page (check/index.html) reads it.

   The record is one plain text file, Made by hand/log.jsonl, one line per thing that happened, oldest first.
   Each line is a JSON object, and it ends with two fields that tie it down:
     "prev"  the SHA-256 of the whole line before it ("" on the first), so no line can be added, dropped or
             moved without the chain breaking;
     "sig"   an ECDSA P-256 / SHA-256 signature, base64url, over the line's own text up to ,"sig": with } put back.
   The studio's key is made once in the browser and can't be copied out of it. A "key" line carries its public
   half, signed by itself; every later line names it in "by".

   What a line says (what):
     key         a studio key starts signing here
     room tone   the room's quiet, recorded live at the start of a sitting
     recorded    one take, recorded live through the mic: when it started and stopped, its length, the mic,
                 the words it reads (their SHA-256) and the sound itself (see soundPrint)
     set aside   a take put aside to read again (only its number; the sound is never logged)
     started over  every take of a step set aside at once
     finished    Finish made a step's MP3: the recipe, what it took out, the takes and room tone that went in
                 (their sound prints) and the MP3 that came out (its SHA-256)
     packed      a cartridge was packed: every audio file in it and its SHA-256
   Each line also says, in "action" and "source", what Content Credentials (C2PA) call the same thing, so the
   record can be carried into that standard later without being redone.

   What it shows: each recording came in live through the named input in Sacristan, at the times written,
   and nothing changed it afterwards but the cleaning that is listed. What it can't show: whose voice it is,
   or what was in front of the input (a computer can play a made-up voice into one).
   And a key proves only "the same studio": to tie a studio to a person, the maker shares the key's number. */
const MadeByHand = (() => {
  "use strict";
  const DIR = "Made by hand", LOG = "log.jsonl", KEY = "key.txt", SUMMARY = "How this was made.txt";
  const CURVE = { name: "ECDSA", namedCurve: "P-256" }, SIGN = { name: "ECDSA", hash: "SHA-256" };
  const C2PA = {   // what the C2PA standard calls each line's kind (c2pa.org, actions and digital source types)
    "room tone": ["c2pa.created", "digitalCapture"], recorded: ["c2pa.created", "digitalCapture"],
    finished: ["c2pa.edited", null], packed: ["c2pa.published", null],
  };
  // What each version of Finish does, in plain words. A new Finish version needs its line here (test/madebyhand.test.js).
  const RECIPE = {
    3: ["rumble below 70 Hz filtered out", "the key's click trimmed from each take's start", "harsh s sounds softened",
      "taps and stray sounds in the pauses taken out", "the pauses joined with the room's own quiet",
      "leveled to -18 LUFS, with peaks kept under -3 dB", "saved as an MP3"],
  };
  const enc = new TextEncoder(), dec = new TextDecoder();
  const subtle = () => (globalThis.crypto && globalThis.crypto.subtle) || null;
  const can = () => !!subtle();
  const hex = (b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
  const b64u = (b) => { let s = ""; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  const unb64u = (s) => { const t = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)); const o = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) o[i] = t.charCodeAt(i); return o; };
  const bytes = (d) => (typeof d === "string" ? enc.encode(d) : d instanceof Uint8Array ? d : new Uint8Array(d));
  async function sha256(data) { return hex(await subtle().digest("SHA-256", bytes(data))); }

  /* A recording's sound print: the SHA-256 of its samples as 24-bit whole numbers, little-endian, channel after
     channel. It's taken from the file as Sacristan reads it back, so a take kept as WAV or later as FLAC has the
     same print: the print is of the sound, not of the file around it. */
  async function soundPrint(samples) {
    const chans = Array.isArray(samples) ? samples : [samples];
    const n = chans.reduce((a, c) => a + c.length, 0), out = new Uint8Array(n * 3);
    let k = 0;
    for (const c of chans) for (let i = 0; i < c.length; i++) {
      let v = c instanceof Int32Array ? c[i] : Math.round(Math.max(-1, Math.min(1, c[i])) * 8388607);
      if (v < 0) v += 16777216;
      out[k++] = v & 255; out[k++] = (v >> 8) & 255; out[k++] = (v >> 16) & 255;
    }
    return sha256(out);
  }

  /* ---------- keys ---------- */
  const pubJwk = (j) => ({ kty: "EC", crv: "P-256", x: j.x, y: j.y });
  async function keyId(jwk) { return (await sha256(`P-256:${jwk.x}:${jwk.y}`)).slice(0, 16); }
  const showId = (id) => String(id || "").toUpperCase().replace(/(.{4})(?=.)/g, "$1 ");   // "3F2A 91C0 7B11 04DE"
  // A new studio key: the private half can't be copied out (extractable: false); the public half is plain.
  async function newKey() {
    const pair = await subtle().generateKey(CURVE, false, ["sign", "verify"]);
    const jwk = pubJwk(await subtle().exportKey("jwk", pair.publicKey));
    return { privateKey: pair.privateKey, jwk, id: await keyId(jwk), made: new Date().toISOString() };
  }
  const importPub = (jwk) => subtle().importKey("jwk", pubJwk(jwk), CURVE, false, ["verify"]);

  /* ---------- lines ---------- */
  const SIG_RX = /^(.*),"sig":"([A-Za-z0-9_-]+)"\}$/;
  // The next line after prevLine ("" at the start): body is {what, ...}; n, at, action, source, by and prev are added.
  async function makeLine(body, prevLine, key, n, at = new Date().toISOString()) {
    const [action, source] = C2PA[body.what] || [];
    const obj = Object.assign({ n, at }, body);
    if (action && !obj.action) obj.action = action;
    if (source && !obj.source) obj.source = source;
    obj.by = key.id; obj.prev = prevLine ? await sha256(prevLine) : "";
    const text = JSON.stringify(obj);
    const sig = await subtle().sign(SIGN, key.privateKey, enc.encode(text));
    return text.slice(0, -1) + `,"sig":"${b64u(sig)}"}`;
  }
  const keyBody = (key) => ({ what: "key", key: key.jwk, made: key.made });
  const linesOf = (text) => String(text || "").split("\n").filter((l) => l.trim());

  /* Check a whole record: every line signed by a key it introduced, every line chained to the one before.
     Returns { ok, entries, keys: [ids], problems: [plain sentences] }. */
  async function verify(text) {
    const lines = linesOf(text), entries = [], problems = [], keys = new Map();
    let prev = "";
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i], at = `Line ${i + 1}`;
      let e; try { e = JSON.parse(line); } catch (err) { problems.push(`${at} isn't readable.`); break; }
      const m = SIG_RX.exec(line);
      if (!m) { problems.push(`${at} has no signature.`); break; }
      if (e.n !== i + 1) problems.push(`${at} is numbered ${e.n}: a line is missing or out of order.`);
      if (e.prev !== (prev ? await sha256(prev) : "")) problems.push(`${at} doesn't follow the line before it: something was added, taken out or changed.`);
      let pub = null;
      if (e.what === "key") {
        if (!e.key || e.by !== await keyId(e.key)) problems.push(`${at} brings in a key that doesn't match its number.`);
        else { try { pub = await importPub(e.key); keys.set(e.by, pub); } catch (err) { problems.push(`${at} brings in a key that can't be read.`); } }
      } else pub = keys.get(e.by) || null;
      if (!pub) { if (e.what !== "key") problems.push(`${at} is signed by a key the record never brought in.`); }
      else {
        let good = false;
        try { good = await subtle().verify(SIGN, pub, unb64u(m[2]), enc.encode(m[1] + "}")); } catch (err) {}
        if (!good) problems.push(`${at}'s signature doesn't match: the line was changed after it was signed.`);
      }
      entries.push(e); prev = line;
    }
    return { ok: !problems.length && entries.length > 0, entries, keys: [...keys.keys()], problems };
  }

  /* ---------- what a cartridge's files say ---------- */
  // Match each packed audio file to the record. files: [{ name, sha256 }] (as hashed from the cartridge itself).
  function account(entries, files) {
    const recorded = new Map(), finished = new Map();
    for (const e of entries) {
      if ((e.what === "recorded" || e.what === "room tone") && e.sound) recorded.set(e.sound, e);
      if (e.what === "finished" && e.mp3 && e.mp3.sha256) finished.set(e.mp3.sha256, e);
    }
    const out = { made: [], before: [], unknown: [] };   // made here from logged takes; made here from older takes; not made here
    for (const f of files) {
      const fin = finished.get(f.sha256);
      if (!fin) { out.unknown.push(f.name); continue; }
      const all = (fin.from || []).every((x) => recorded.has(x.sound));
      (all ? out.made : out.before).push(f.name);
    }
    return out;
  }

  const day = (iso) => { try { return new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }); } catch (e) { return String(iso).slice(0, 10); } };
  const plural = (n, one, many) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

  /* The plain-words summary that goes in the cartridge beside the record. files: the cartridge's audio, hashed. */
  function summary(entries, title, files, checker, help) {
    const takes = entries.filter((e) => e.what === "recorded"), aside = entries.filter((e) => e.what === "set aside").length;
    const over = entries.filter((e) => e.what === "started over").length;
    const keys = [...new Set(entries.filter((e) => e.what === "key").map((e) => e.by))];
    const parts = new Set(takes.map((t) => `${t.step}|${t.part}`)), steps = new Set(takes.map((t) => t.step));
    const mics = [...new Set(takes.map((t) => t.mic).filter(Boolean))];
    const secs = takes.reduce((a, t) => a + (t.seconds || 0), 0);
    const finishes = entries.filter((e) => e.what === "finished"), versions = [...new Set(finishes.map((e) => e.recipe))];
    const acc = account(entries, files || []);
    const L = [`How this was made`, title ? String(title) : "", ""];
    L.push(`Sacristan kept this record as each recording was made, and signed every line of it with this studio's key:`);
    L.push(`${keys.map(showId).join(", then ") || "(none)"}.`, "");
    if (takes.length) {
      const first = takes[0].started || takes[0].at, last = takes[takes.length - 1].started || takes[takes.length - 1].at, mins = Math.round(secs / 60);
      L.push(`- ${plural(takes.length, "take was", "takes were")} read aloud live through ${mics.length ? (mics.length === 1 ? `a microphone (${mics[0]})` : `microphones (${mics.join(", ")})`) : "a microphone"}, ` +
        `${plural(parts.size, "part", "parts")} of ${plural(steps.size, "step", "steps")}, ${day(first) === day(last) ? `on ${day(first)}` : `from ${day(first)} to ${day(last)}`}. ` +
        (mins < 1 ? `Under a minute of reading in all.` : `About ${plural(mins, "minute", "minutes")} of reading in all.`));
    }
    if (aside || over) L.push(`- ${aside ? `${plural(aside, "take was", "takes were")} set aside and read again` : ""}${aside && over ? ", and " : ""}${over ? `${plural(over, "step was", "steps were")} started over from the beginning` : ""}.`);
    if (finishes.length) {
      const v = versions.map((r) => { const n = +String(r).replace(/\D/g, ""); return RECIPE[n] ? RECIPE[n].join(", ") : r; });
      L.push(`- Finish cleaned each recording, the same way every time: ${v.join("; or, in older ones, ")}. Nothing else was changed. ` +
        `Anyone with the takes can run Finish again and hear the same sound.`);
    }
    if (files && files.length) {
      L.push(`- This cartridge holds ${plural(files.length, "recording", "recordings")}: ${acc.made.length.toLocaleString("en-US")} made in this record from start to end` +
        `${acc.before.length ? `, ${acc.before.length.toLocaleString("en-US")} finished here from takes made before the record began` : ""}` +
        `${acc.unknown.length ? `, ${acc.unknown.length.toLocaleString("en-US")} not made in Sacristan, so the record says nothing about ${acc.unknown.length === 1 ? "it" : "them"} (unverified at capture)` : ""}.`);
    }
    L.push(...helpLines(help));
    L.push("", "What this shows, and what it doesn't", "");
    L.push(`It shows that each recording came in live, in real time, through the input named above, at the times written, and that nothing changed it afterwards but the cleaning listed above. ` +
      `The takes themselves stay with the maker; each one's sound print is in the record, so they can be matched if anyone asks.`, "");
    L.push(`It can't show what was in front of the input. A computer can play a made-up voice into an input as well as a person can speak into one, so the input's name is worth a look: a microphone's name is what you'd expect.`, "");
    L.push(`It can't prove whose voice it is. No tool can do that yet. The key proves only that every line came from the same studio: to know whose studio it is, ask the maker for their key's number and compare it with the one above.`, "");
    if (checker) L.push(`To check this cartridge yourself, open ${checker} and choose the cartridge's .verger.zip file. Nothing leaves your computer.`, "");
    L.push(`The record itself is log.jsonl, beside this file: one line per take, in plain text. key.txt holds the studio's public key.`);
    return L.join("\n").replace(/\n{3,}/g, "\n\n") + "\n";
  }
  /* AI help the maker accepted, in plain words: what it helped with, which AI, and how much the maker kept.
     From Source/organized.json and Source/helped.json. Never what was sent, never a prompt, a path or a key.
     Sacristan's own suggestions (local) and work done by hand are not AI help and say nothing here. */
  const AI_NAME = { claude: "Claude, by Anthropic", chrome: "the AI built into Chrome", paste: "an AI the maker chose, whose answer the maker pasted in" };
  function helpLines(list) {
    const seen = (list || []).filter((x) => x && AI_NAME[x.helper]);
    if (!seen.length) return [];
    const bits = [], n = (k, one, many) => plural(k || 0, one, many);
    const org = seen.filter((x) => x.what === "organized" && x.suggested);
    for (const by of [...new Set(org.map((x) => x.helper))]) {
      const mine = org.filter((x) => x.helper === by), sug = mine.reduce((a, x) => a + (x.suggested || 0), 0);
      const kept = mine.reduce((a, x) => a + (x.accepted || 0), 0), changed = mine.reduce((a, x) => a + (x.edited || 0), 0);
      bits.push(`where ${n(sug, "recording goes", "recordings go")} and what ${sug === 1 ? "it is" : "they are"} called (${AI_NAME[by]}; the maker kept ${kept.toLocaleString("en-US")} as suggested and changed ${changed.toLocaleString("en-US")})`);
    }
    const pics = seen.filter((x) => x.what === "pictures" && x.suggested);
    if (pics.length) {
      const by = [...new Set(pics.map((x) => x.helper))], sum = (h) => pics.filter((x) => !h || x.helper === h).reduce((a, x) => a + (x.suggested || 0), 0);
      const from = by.length === 1 ? AI_NAME[by[0]] : by.map((h) => `${sum(h).toLocaleString("en-US")} from ${AI_NAME[h]}`).join("; ");
      bits.push(`which public-domain pictures to use, ${n(sum(), "suggestion", "suggestions")} in all (${from}); each was shown to the maker to keep or change before it was fetched`);
    }
    if (!bits.length) return [];
    return [`- An AI helped prepare this cartridge, and the maker chose what to keep. It suggested ${bits.join("; and ")}. ` +
      `It made no recording and changed no sound.`];
  }
  /* The plain note for a cartridge with no signed record: its recordings were brought in from files, so nothing
     here can say how they were recorded. It goes at the top of the cartridge as "How this was made.txt". */
  function note(title, count, help) {
    const L = [`How this was made`, title ? String(title) : "", ""];
    L.push(`The ${count === 1 ? "recording" : "recordings"} in this cartridge ${count === 1 ? "was" : "were"} brought into Sacristan from files. Sacristan didn't see ${count === 1 ? "it" : "them"} made, so nothing here can say how, when or by whom ${count === 1 ? "it was" : "they were"} recorded: ${count === 1 ? "it is" : "they are"} unverified at capture.`, "");
    if (count) L.push(`- This cartridge holds ${plural(count, "recording", "recordings")}. Sacristan's Finish cleaned and levelled each one the same way, then packed it.`);
    L.push(...helpLines(help));
    L.push("", `A cartridge whose recordings are read aloud in Sacristan carries a signed record of each take instead, in its "Made by hand" folder.`);
    return L.join("\n").replace(/\n{3,}/g, "\n\n") + "\n";
  }
  function keyText(entries) {
    const keys = entries.filter((e) => e.what === "key");
    return keys.map((e) => `Studio key ${showId(e.by)}\nMade ${day(e.made || e.at)}\nPublic key (JWK): ${JSON.stringify(e.key)}\n`).join("\n") ||
      "No studio key yet.\n";
  }

  return { DIR, LOG, KEY, SUMMARY, RECIPE, C2PA, can, sha256, soundPrint, keyId, showId, newKey, makeLine, keyBody, linesOf, verify, account, summary, helpLines, note, keyText, dec };
})();
if (typeof module !== "undefined") module.exports = MadeByHand;
