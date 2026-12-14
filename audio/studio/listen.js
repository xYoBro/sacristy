/* ---------- the words of a recording, kept as plain text (pure: no page, no files) ----------
   A recording's words are kept in a plain text file beside it, with the same name: "2026-12-10 First snow.txt" beside
   "2026-12-10 First snow.m4a". That file is the whole of the arrangement. Sacristan can write it (Listen), but any
   other way of getting the words counts the same: another transcriber, a copy out of Voice Memos, or typed by hand.
   Nothing later (sorting, splitting, shaping) needs more than that text, so no tool is ever needed to read it.

   The words Sacristan writes look like this, a line for each stretch of speech with the time it starts:
     Words of "2026-12-10 First snow.m4a", written down by Sacristan on 2026-12-14 with Whisper large-v3-turbo, on this computer.
     Names may be spelled wrong. Correct anything here by hand; Sacristan never writes over this file.

     [0:00:04] It's snowing, come and look.
     [0:00:09] Can we go out?
   A line without a time is fine too (a hand-written file): it just has no time. */
const Listen = (() => {
  const SR = 16000;            // what the speech model listens at
  const PIECE = 600;           // a long recording is listened to ten minutes at a time, so it can stop and carry on
  const pad = (n) => String(n).padStart(2, "0");
  function clock(s) { s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`; }
  // "2026-12-10 First snow.m4a" › "2026-12-10 First snow.txt"
  const wordsName = (name) => String(name).replace(/\.[^./]+$/, "") + ".txt";
  const isWords = (name) => /\.txt$/i.test(name) && !/^\./.test(name);

  // Where to cut a long recording into pieces: near every PIECE seconds, at the quietest half second within 15 seconds
  // either side, so a cut falls in a pause and not in a word. Returns the start of each piece, in samples.
  function cuts(x, sr = SR, piece = PIECE) {
    const out = [0], win = Math.round(sr / 2), hop = Math.round(sr / 10), reach = 15 * sr;
    for (let at = piece * sr; at < x.length - 60 * sr; at += piece * sr) {
      const seen = [];
      for (let i = Math.max(out[out.length - 1] + 60 * sr, at - reach); i <= Math.min(x.length - win, at + reach); i += hop) {
        let e = 0; for (let j = i; j < i + win; j += 4) e += x[j] * x[j];
        seen.push([i + (win >> 1), e]);
      }
      // the quietest half second; any about as quiet (real silence is never quite zero) counts the same, and of
      // those the one nearest the mark wins
      const low = seen.reduce((m, s) => Math.min(m, s[1]), Infinity), near = low * 1.5 + (win / 4) * 1e-8;
      let best = at, gap = Infinity;
      for (const [mid, e] of seen) if (e <= near && Math.abs(mid - at) < gap) { best = mid; gap = Math.abs(mid - at); }
      out.push(best);
    }
    return out;
  }
  // Is there anything to hear in it at all? (The model makes words up out of silence.)
  function quiet(x) { let m = 0; for (let i = 0; i < x.length; i += 16) { const a = Math.abs(x[i]); if (a > m) m = a; } return m < 0.003; }

  // The model's stretches of speech › lines with times from the start of the whole recording. A stretch the model
  // repeats over and over (it does, in long silences) is kept once.
  const NOISE = /^[\s.…♪*-]*$|^\s*[\[(](music|silence|blank_audio|no speech|inaudible)[\])]\s*$/i;
  function lines(chunks, offset = 0) {
    const out = [];
    for (const c of chunks || []) {
      const text = String(c.text || "").replace(/\s+/g, " ").trim();
      if (!text || NOISE.test(text)) continue;
      const t = (c.timestamp && isFinite(c.timestamp[0]) ? c.timestamp[0] : 0) + offset;
      const last = out[out.length - 1];
      if (last && last.text === text) continue;
      out.push({ t: Math.round(t * 10) / 10, text });
    }
    return out;
  }
  // The whole file, ready to save.
  function text(name, ls, { day, model }) {
    const head = `Words of "${name}", written down by Sacristan on ${day} with ${model}, on this computer.\n` +
      "Names may be spelled wrong. Correct anything here by hand; Sacristan never writes over this file.\n";
    return head + "\n" + (ls.length ? ls.map((l) => `[${clock(l.t)}] ${l.text}`).join("\n") : "(No words were heard in it.)") + "\n";
  }
  // Any words file, Sacristan's or not, read back: lines with a time where they have one. The heading lines go.
  function read(s) {
    const out = [];
    for (const raw of String(s || "").replace(/^﻿/, "").split(/\r?\n/)) {
      const l = raw.trim(); if (!l) continue;
      if (/^Words of ".*", written down by /.test(l) || /^Names may be spelled wrong\./.test(l)) continue;
      const m = /^\[(\d+):(\d{2}):(\d{2})\]\s*(.*)$/.exec(l);
      if (m) out.push({ t: +m[1] * 3600 + +m[2] * 60 + +m[3], text: m[4] }); else out.push({ t: null, text: l });
    }
    return out;
  }
  return { SR, PIECE, clock, wordsName, isWords, cuts, quiet, lines, text, read };
})();
if (typeof module !== "undefined") module.exports = Listen;
