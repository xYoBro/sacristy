/* Media: reads a recording a piece at a time, so a recording of any length can be finished and listened to
   without holding all of it in memory.

   Media.open(file) looks at the file's own layout and returns a reader, or null for a kind of file it doesn't
   read in pieces (those are decoded whole by the browser, as before):
     .m4a / .mp4 / .mov with AAC        decoded by the browser's own decoder (WebCodecs), a few seconds at a time
     .m4a with Apple Lossless (ALAC)    decoded here, in JavaScript, bit for bit (Chrome can't open ALAC itself)
     .wav (PCM 8/16/24/32-bit, float)   read straight from the file
   reader = { kind, sampleRate, channels, frames, seconds, read(start, n) -> Promise<Float32Array> }
   read gives n frames from frame start, mixed to one channel, at the recording's own sample rate; past the end it
   gives silence. Nothing is written, and the file is never changed.

   The ALAC decoder follows Apple's open-source reference decoder (ALACDecoder.cpp, ag_dec.c, dp_dec.c,
   matrix_dec.c; Apache License 2.0), translated line by line, with the same 32-bit integer arithmetic. */
const Media = (() => {
  const str4 = (u, o) => String.fromCharCode(u[o], u[o + 1], u[o + 2], u[o + 3]);
  const be32 = (u, i) => ((u[i] << 24) | (u[i + 1] << 16) | (u[i + 2] << 8) | u[i + 3]) >>> 0;
  async function bytes(file, a, b) { return new Uint8Array(await file.slice(a, b).arrayBuffer()); }
  class Unreadable extends Error { constructor(why, m) { super(m || why); this.why = why; } }

  /* ---------- MP4 / M4A / MOV: the boxes ---------- */
  function boxes(u, a, b) {
    const out = [], dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    for (let p = a; p + 8 <= b; ) {
      let size = dv.getUint32(p), head = 8;
      const type = str4(u, p + 4);
      if (size === 1) { if (p + 16 > b) break; size = Number(dv.getBigUint64(p + 8)); head = 16; } else if (size === 0) size = b - p;
      if (size < head || p + size > b) break;
      out.push({ type, a: p + head, b: p + size });
      p += size;
    }
    return out;
  }
  const kid = (u, box, type) => (box ? boxes(u, box.a, box.b).find((x) => x.type === type) : null);
  const down = (u, box, ...types) => { for (const t of types) box = kid(u, box, t); return box; };
  function findIn(u, a, b, type) {   // a child box by name anywhere in [a, b), for boxes that nest in different ways
    for (let i = a; i + 4 <= b; i++) if (str4(u, i) === type && i >= 4) {
      const size = be32(u, i - 4);
      if (size >= 8 && i - 4 + size <= b) return { a: i + 4, b: i - 4 + size };
    }
    return null;
  }
  async function topLevel(file) {   // where each top-level box is, reading only their headers
    const at = {};
    for (let p = 0, k = 0; p + 8 <= file.size && k < 100000; k++) {
      const h = await bytes(file, p, Math.min(file.size, p + 16)), dv = new DataView(h.buffer);
      let size = dv.getUint32(0), head = 8;
      const type = str4(h, 4);
      if (size === 1) { size = Number(dv.getBigUint64(8)); head = 16; } else if (size === 0) size = file.size - p;
      if (size < head || !/^[\x20-\x7e]{4}$/.test(type)) break;
      if (!at[type]) at[type] = { at: p, head, size, short: p + size > file.size };
      if (p + size > file.size) break;
      p += size;
    }
    return at;
  }
  function esdsConfig(u, a, b) {   // the AudioSpecificConfig in an esds box
    let p = a + 4;   // version and flags
    const len = () => { let n = 0; for (let k = 0; k < 4; k++) { const c = u[p++]; n = (n << 7) | (c & 0x7f); if (!(c & 0x80)) break; } return n; };
    while (p < b) {
      const tag = u[p++], n = len();
      if (tag === 3) { p += 2; const fl = u[p++]; if (fl & 0x80) p += 2; if (fl & 0x40) p += 1 + u[p]; if (fl & 0x20) p += 2; }
      else if (tag === 4) p += 13;
      else if (tag === 5) return u.slice(p, p + n);
      else p += n;
    }
    return null;
  }
  function sampleTable(u, stbl) {
    const stts = kid(u, stbl, "stts"), stsz = kid(u, stbl, "stsz"), stsc = kid(u, stbl, "stsc"), stco = kid(u, stbl, "stco"), co64 = kid(u, stbl, "co64");
    if (!stts || !stsz || !stsc || !(stco || co64)) throw new Unreadable("tables");
    const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    const fixed = dv.getUint32(stsz.a + 4), n = dv.getUint32(stsz.a + 8), size = new Uint32Array(n);
    for (let i = 0; i < n; i++) size[i] = fixed || dv.getUint32(stsz.a + 12 + 4 * i);
    const start = new Float64Array(n + 1);
    for (let k = 0, i = 0, ne = dv.getUint32(stts.a + 4); k < ne; k++) {
      const c = dv.getUint32(stts.a + 8 + 8 * k), d = dv.getUint32(stts.a + 12 + 8 * k);
      for (let j = 0; j < c && i < n; j++, i++) start[i + 1] = start[i] + d;
    }
    const nco = dv.getUint32((stco || co64).a + 4), chunk = (c) => (stco ? dv.getUint32(stco.a + 8 + 4 * c) : Number(dv.getBigUint64(co64.a + 8 + 8 * c)));
    const off = new Float64Array(n), nsc = dv.getUint32(stsc.a + 4);
    let i = 0;
    for (let k = 0; k < nsc; k++) {
      const first = dv.getUint32(stsc.a + 8 + 12 * k) - 1, per = dv.getUint32(stsc.a + 12 + 12 * k);
      const last = k + 1 < nsc ? dv.getUint32(stsc.a + 8 + 12 * (k + 1)) - 1 : nco;
      for (let c = first; c < last && i < n; c++) { let o = chunk(c); for (let j = 0; j < per && i < n; j++, i++) { off[i] = o; o += size[i]; } }
    }
    if (i < n) throw new Unreadable("tables");
    return { n, size, off, start };
  }
  async function openMp4(file, top) {
    if (!top.moov || top.moov.short) throw new Unreadable("unfinished");
    const u = await bytes(file, top.moov.at, top.moov.at + top.moov.size), moov = { a: top.moov.head, b: top.moov.size };
    const mvhd = kid(u, moov, "mvhd"), movieTs = mvhd ? be32(u, mvhd.a + (u[mvhd.a] === 1 ? 20 : 12)) : 0;
    let trak = null;
    for (const t of boxes(u, moov.a, moov.b)) if (t.type === "trak") { const h = down(u, t, "mdia", "hdlr"); if (h && str4(u, h.a + 8) === "soun") { trak = t; break; } }
    if (!trak) throw new Unreadable("nosound");
    const mdia = kid(u, trak, "mdia"), mdhd = kid(u, mdia, "mdhd"), ts = be32(u, mdhd.a + (u[mdhd.a] === 1 ? 20 : 12));
    const stbl = down(u, mdia, "minf", "stbl"), stsd = kid(u, stbl, "stsd");
    if (!stsd) throw new Unreadable("tables");
    const entry = boxes(u, stsd.a + 8, stsd.b)[0];
    if (!entry) throw new Unreadable("tables");
    const q = entry.a, ver = (u[q + 8] << 8) | u[q + 9], kidsAt = q + 28 + (ver === 1 ? 16 : ver === 2 ? 36 : 0);
    const chans0 = (u[q + 16] << 8) | u[q + 17];
    const tab = sampleTable(u, stbl);
    // an edit list says where the sound starts (AAC carries a little encoder warm-up) and how long it lasts
    let skip = 0, keep = Infinity;
    const elst = down(u, trak, "edts", "elst");
    if (elst) {
      const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), v1 = u[elst.a] === 1, ne = dv.getUint32(elst.a + 4), w = v1 ? 20 : 12;
      for (let k = 0; k < ne; k++) {
        const e = elst.a + 8 + k * w, dur = v1 ? Number(dv.getBigUint64(e)) : dv.getUint32(e), mt = v1 ? Number(dv.getBigInt64(e + 8)) : dv.getInt32(e + 4);
        if (mt >= 0) { skip = mt; if (dur && movieTs) keep = (dur * ts) / movieTs; break; }
      }
    }
    const end = Math.min(tab.start[tab.n], skip + keep);
    if (entry.type === "alac") {
      const c = findIn(u, kidsAt, entry.b, "alac");
      if (!c) throw new Unreadable("alac", "ALAC: the file has no Apple Lossless settings in it");
      const at = c.b - c.a >= 28 ? c.a + 4 : c.a, cfg = alacConfig(u, at);
      const dec = alacDecoder(cfg);
      tab.ts = ts;
      const r = mp4Reader(file, tab, ts, cfg.sampleRate, cfg.numChannels, skip, end, "m4a-alac", (pk) => dec(file, tab, pk.i0, pk.i1));
      // the moments it couldn't read (each about a tenth of a second, silent in what it gave), in seconds from the start
      r.unread = () => [...dec.bad.values()].map((t) => Math.max(0, t - skip / ts)).sort((a, b) => a - b);
      // the whole recording, every channel kept apart (for splitting into lossless pieces)
      r.everyChannel = async () => {
        const off = Math.round((skip * cfg.sampleRate) / ts);
        return (await dec.chans(file, tab, 0, tab.n)).map((ch) => ch.slice(off, off + r.frames));
      };
      return r;
    }
    if (entry.type === "mp4a") {
      const e = findIn(u, kidsAt, entry.b, "esds"), asc = e && esdsConfig(u, e.a, e.b);
      if (!asc || !asc.length) throw new Unreadable("codec");
      let aot = asc[0] >> 3, fi = ((asc[0] & 7) << 1) | (asc[1] >> 7);
      if (aot === 31) { aot = 32 + (((asc[0] & 7) << 3) | (asc[1] >> 5)); fi = (asc[1] >> 1) & 15; }
      const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
      if (typeof AudioDecoder === "undefined") throw new Unreadable("nodecoder");
      const probe = await aacDecode({ codec: `mp4a.40.${aot}`, asc, ch: chans0 || 1, rate: RATES[fi] || ts }, file, tab, ts, 0, Math.min(tab.n, 3));
      return mp4Reader(file, tab, ts, probe.rate, probe.channels, skip, end, "m4a-aac", (pk) => aacDecode({ codec: `mp4a.40.${aot}`, asc, ch: probe.channels, rate: probe.rate }, file, tab, ts, pk.i0, pk.i1));
    }
    throw new Unreadable("codec", entry.type);
  }
  async function packets(file, tab, i0, i1) {   // the bytes of samples i0 .. i1-1, as one read where they sit together
    const out = [];
    let a = i0;
    while (a < i1) {
      let b = a + 1, span = tab.size[a];
      while (b < i1 && tab.off[b] === tab.off[b - 1] + tab.size[b - 1] && span < 32e6) { span += tab.size[b]; b++; }
      const u = await bytes(file, tab.off[a], tab.off[a] + span);
      for (let i = a, p = 0; i < b; i++) { out.push(u.subarray(p, p + tab.size[i])); p += tab.size[i]; }
      a = b;
    }
    return out;
  }
  function mp4Reader(file, tab, ts, rate, channels, skip, end, kind, decode) {
    const frames = Math.max(0, Math.floor(((end - skip) * rate) / ts));
    const at = (t) => { let lo = 0, hi = tab.n; while (lo < hi) { const m = (lo + hi) >> 1; if (tab.start[m + 1] <= t) lo = m + 1; else hi = m; } return lo; };   // sample holding media time t
    async function read(start, n) {
      const out = new Float32Array(Math.max(0, n));
      const s = Math.max(0, start), e = Math.min(frames, start + n);
      if (e <= s) return out;
      const t0 = skip + (s * ts) / rate, t1 = skip + (e * ts) / rate;
      const i0 = Math.max(0, at(t0) - (kind === "m4a-aac" ? 2 : 0)), i1 = Math.min(tab.n, at(t1 - 1e-9) + 1);   // AAC needs two packets before to warm up
      const d = await decode({ i0, i1 }), base = Math.round((tab.start[i0] * rate) / ts);
      const off = Math.round((t0 * rate) / ts) - base;
      for (let i = 0, j = off, k = s - start; k < out.length && i < e - s; i++, j++, k++) if (j >= 0 && j < d.length) out[k] = d[j];
      return out;
    }
    return { kind, sampleRate: rate, channels, frames, seconds: frames / rate, read };
  }
  async function aacDecode(c, file, tab, ts, i0, i1) {
    const data = await packets(file, tab, i0, i1), outs = [];
    let err = null;
    const dec = new AudioDecoder({ output: (a) => outs.push(a), error: (e) => (err = e) });
    dec.configure({ codec: c.codec, sampleRate: c.rate, numberOfChannels: c.ch, description: c.asc });
    for (let i = 0; i < data.length; i++) dec.decode(new EncodedAudioChunk({ type: "key", timestamp: Math.round(((tab.start[i0 + i] - tab.start[i0]) / ts) * 1e6), data: data[i] }));
    await dec.flush().catch((e) => (err = err || e));
    try { dec.close(); } catch (e) {}
    if (err && !outs.length) throw new Unreadable("decode", String(err && err.message || err));
    const rate = outs.length ? outs[0].sampleRate : c.rate, channels = outs.length ? outs[0].numberOfChannels : c.ch;
    let total = 0; for (const a of outs) total = Math.max(total, Math.round((a.timestamp / 1e6) * rate) + a.numberOfFrames);
    const mono = new Float32Array(total), tmp = new Float32Array(outs.reduce((m, a) => Math.max(m, a.numberOfFrames), 0));
    for (const a of outs) {
      const at = Math.round((a.timestamp / 1e6) * rate), nf = a.numberOfFrames, nc = a.numberOfChannels;
      for (let ch = 0; ch < nc; ch++) {
        a.copyTo(tmp, { planeIndex: ch, format: "f32-planar", frameCount: nf });
        for (let i = 0; i < nf; i++) mono[at + i] += tmp[i] / nc;
      }
      a.close();
    }
    return Object.assign(mono, { rate, channels });
  }

  /* ---------- Apple Lossless ---------- */
  function alacConfig(u, c) {
    return { frameLength: be32(u, c), compatibleVersion: u[c + 4], bitDepth: u[c + 5], pb: u[c + 6], mb: u[c + 7], kb: u[c + 8],
      numChannels: u[c + 9], maxRun: (u[c + 10] << 8) | u[c + 11], maxFrameBytes: be32(u, c + 12), avgBitRate: be32(u, c + 16), sampleRate: be32(u, c + 20) };
  }
  const sign = (i) => (i > 0 ? 1 : i < 0 ? -1 : 0);
  function rd(b, n) {   // n bits, most significant first; n <= 25
    if (!n) return 0;
    const p = b.pos, v = ((be32(b.u, p >>> 3) << (p & 7)) >>> 0) >>> (32 - n);
    b.pos = p + n;
    return v;
  }
  function streamBits(u, off, nb) {   // getstreambits
    const i = off >>> 3, s = off & 7, load1 = be32(u, i);
    let r;
    if (nb + s > 32) { r = ((load1 << s) >>> 0) >>> (32 - nb); r = (r | (u[i + 4] >>> (8 - (nb + s - 32)))) >>> 0; }
    else r = load1 >>> (32 - nb - s);
    return nb >= 32 ? r : (r & ~(0xffffffff << nb)) >>> 0;
  }
  function dynGet(u, pos, m, k) {   // dyn_get: returns the value; pos in u.at
    let t = pos, sl = (be32(u, t >>> 3) << (t & 7)) >>> 0, pre = Math.clz32(~sl), r;
    if (pre >= 9) { t += 9; sl = (sl << 9) >>> 0; r = sl >>> 16; t += 16; }
    else {
      t += pre + 1; sl = (sl << (pre + 1)) >>> 0;
      const v = k ? sl >>> (32 - k) : 0;
      t += k; r = pre * m + v - 1;
      if (v < 2) { r -= v - 1; t -= 1; }
    }
    u.at = t;
    return r >>> 0;
  }
  function dynGet32(u, pos, m, k, maxbits) {   // dyn_get_32bit
    let t = pos, sl = (be32(u, t >>> 3) << (t & 7)) >>> 0, r = Math.clz32(~sl);
    if (r >= 9) { r = streamBits(u, t + 9, maxbits); t += 9 + maxbits; }
    else {
      t += r + 1;
      if (k !== 1) {
        sl = (sl << (r + 1)) >>> 0;
        const v = sl >>> (32 - k);
        t += k - 1; r = r * m;
        if (v >= 2) { r += v - 1; t += 1; }
      }
    }
    u.at = t;
    return r;
  }
  function dynDecomp(b, pc, num, maxSize, mb0, pb, kb, maxrun) {   // dyn_decomp (adaptive Golomb-Rice)
    const u = b.u, wb = (1 << kb) - 1, maxPos = b.end;
    let pos = b.pos, mb = mb0, zmode = 0, c = 0;
    while (c < num) {
      if (pos >= maxPos) throw new Unreadable("decode", "ALAC: ran off the end of a frame");
      let k = 31 - Math.clz32((mb >>> 9) + 3);
      if (k > kb) k = kb;
      const m = (1 << k) - 1;
      let n = dynGet32(u, pos, m, k, maxSize); pos = u.at;
      const nd = n + zmode, del = ((nd + 1) >>> 1) * (nd & 1 ? -1 : 1);
      pc[c++] = del;
      mb = ((Math.imul(pb, nd) >>> 0) + mb - ((Math.imul(pb, mb) >>> 0) >>> 9)) >>> 0;
      if (n > 0xffff) mb = 0xffff;
      zmode = 0;
      if (((mb << 2) >>> 0) < 512 && c < num) {
        zmode = 1;
        const kk = Math.clz32(mb) - 24 + ((mb + 16) >>> 6), mz = ((1 << kk) - 1) & wb;
        n = dynGet(u, pos, mz, kk); pos = u.at;
        if (c + n > num) throw new Unreadable("decode", "ALAC: too many zeros");
        for (let j = 0; j < n; j++) pc[c++] = 0;
        if (n >= 65535) zmode = 0;
        mb = 0;
      }
    }
    b.pos = pos;
  }
  function unpc(pc1, out, num, coefs, active, chanbits, den) {   // unpc_block (the adaptive predictor)
    const cs = 32 - chanbits, half = den > 0 ? 1 << (den - 1) : 0;
    out[0] = pc1[0];
    if (active === 0) { if (pc1 !== out) for (let j = 1; j < num; j++) out[j] = pc1[j]; return; }
    if (active === 31) { for (let j = 1; j < num; j++) out[j] = ((pc1[j] + out[j - 1]) << cs) >> cs; return; }
    for (let j = 1; j <= active && j < num; j++) out[j] = ((pc1[j] + out[j - 1]) << cs) >> cs;
    const lim = active + 1;
    for (let j = lim; j < num; j++) {
      const top = out[j - lim];
      let sum = 0;
      for (let k = 0; k < active; k++) sum = (sum + Math.imul(coefs[k], out[j - 1 - k] - top)) | 0;
      let del = pc1[j], del0 = del;
      const sg = sign(del);
      del = (del + top + (((sum + half) | 0) >> den)) | 0;
      out[j] = (del << cs) >> cs;
      if (sg > 0) {
        for (let k = active - 1; k >= 0; k--) {
          const dd = top - out[j - 1 - k], s = sign(dd);
          coefs[k] -= s; del0 -= (active - k) * ((s * dd) >> den);
          if (del0 <= 0) break;
        }
      } else if (sg < 0) {
        for (let k = active - 1; k >= 0; k--) {
          const dd = top - out[j - 1 - k], s = sign(dd);
          coefs[k] += s; del0 -= (active - k) * ((-s * dd) >> den);
          if (del0 >= 0) break;
        }
      }
    }
  }
  function alacDecoder(cfg) {
    if (![16, 20, 24, 32].includes(cfg.bitDepth) || !cfg.frameLength || cfg.frameLength > 65536 || !cfg.numChannels) throw new Unreadable("alac", `ALAC: settings this decoder doesn't know (${cfg.bitDepth}-bit, ${cfg.numChannels} channels, frames of ${cfg.frameLength})`);
    const FL = cfg.frameLength, pred = new Int32Array(FL), mixU = new Int32Array(FL), mixV = new Int32Array(FL), shift = new Uint16Array(2 * FL);
    const cU = new Int16Array(32), cV = new Int16Array(32), scale = 1 / Math.pow(2, cfg.bitDepth - 1);
    function params(b) {   // mode, denominator shift, pb factor and coefficients of one channel
      let h = rd(b, 8); const mode = h >> 4, den = h & 15;
      h = rd(b, 8); return { mode, den, pbf: h >> 5, num: h & 31 };
    }
    function coefs(b, p, into) { for (let i = 0; i < p.num; i++) into[i] = rd(b, 16); }   // Int16Array keeps the sign
    function channel(b, p, cf, into, num, chanBits) {
      dynDecomp(b, pred, num, chanBits, cfg.mb, Math.floor((cfg.pb * p.pbf) / 4), cfg.kb, cfg.maxRun);
      if (p.mode === 0) unpc(pred, into, num, cf, p.num, chanBits, p.den);
      else { unpc(pred, pred, num, null, 31, chanBits, 0); unpc(pred, into, num, cf, p.num, chanBits, p.den); }
    }
    function frame(data) {   // one packet -> {n, chans: [Int32Array]} at full bit depth
      const u = new Uint8Array(data.length + 8); u.set(data);
      const b = { u, pos: 0, end: data.length * 8 }, chans = [], NC = cfg.numChannels;
      let num = FL;
      // As Apple's decoder does: stop once every channel is decoded, so bits after the sound (an encoder's padding, or
      // anything else) are never read as more sound.
      for (let guard = 0; guard < 64 && chans.length < NC; guard++) {
        if (b.pos + 3 > b.end) break;
        const tag = rd(b, 3);
        if (tag === 7) break;   // END
        if (tag === 0 || tag === 3 || tag === 1) {   // SCE, LFE (one channel) or CPE (a pair)
          const pair = tag === 1;
          if (pair && chans.length + 2 > NC) break;   // a pair with no room for it: the rest are silent, as Apple's decoder leaves them
          rd(b, 4);
          if (rd(b, 12) !== 0) throw new Unreadable("decode", "ALAC: bad element header");
          const hb = rd(b, 4), partial = hb >> 3, bs = (hb >> 1) & 3, esc = hb & 1;
          if (bs === 3) throw new Unreadable("decode", "ALAC: bad shift");
          let chanBits = cfg.bitDepth - bs * 8 + (pair ? 1 : 0), sh = bs;
          if (partial) { num = ((rd(b, 16) << 16) | rd(b, 16)) >>> 0; if (num > FL || num < 1) throw new Unreadable("decode", "ALAC: bad frame length"); }
          let mixBits = 0, mixRes = 0, shiftAt = 0;
          if (!esc) {
            mixBits = rd(b, 8); mixRes = (rd(b, 8) << 24) >> 24;
            const pU = params(b); coefs(b, pU, cU);
            let pV = null; if (pair) { pV = params(b); coefs(b, pV, cV); }
            if (bs) { shiftAt = b.pos; b.pos += bs * 8 * num * (pair ? 2 : 1); }
            channel(b, pU, cU, mixU, num, chanBits);
            if (pair) channel(b, pV, cV, mixV, num, chanBits);
          } else {
            chanBits = cfg.bitDepth; sh = 0;
            const s = 32 - chanBits, ex = chanBits - 16;
            const one = () => (chanBits <= 16 ? (rd(b, chanBits) << s) >> s : ((rd(b, 16) << 16) >> s) | rd(b, ex));
            for (let i = 0; i < num; i++) { mixU[i] = one(); if (pair) mixV[i] = one(); }
          }
          if (sh) {
            const sb = { u, pos: shiftAt }, w = sh * 8;
            if (pair) for (let i = 0; i < 2 * num; i += 2) { shift[i] = rd(sb, w); shift[i + 1] = rd(sb, w); }
            else for (let i = 0; i < num; i++) shift[i] = rd(sb, w);
          }
          const w = sh * 8;
          if (!pair) {
            const o = new Int32Array(num);
            for (let i = 0; i < num; i++) o[i] = sh ? (mixU[i] << w) | shift[i] : mixU[i];
            chans.push(o);
          } else {
            const l = new Int32Array(num), r = new Int32Array(num);
            for (let j = 0; j < num; j++) {
              let a = mixU[j], v = mixV[j];
              if (mixRes) { a = (a + v - (Math.imul(mixRes, v) >> mixBits)) | 0; v = (a - v) | 0; }
              if (sh) { a = (a << w) | shift[2 * j]; v = (v << w) | shift[2 * j + 1]; }
              l[j] = a; r[j] = v;
            }
            chans.push(l, r);
          }
        } else if (tag === 4) {   // DSE: data to skip
          rd(b, 4); const al = rd(b, 1); let n = rd(b, 8); if (n === 255) n += rd(b, 8);
          if (al) b.pos = (b.pos + 7) & ~7;
          b.pos += n * 8;
        } else if (tag === 6) {   // FIL: fill to skip
          let n = rd(b, 4); if (n === 15) n += rd(b, 8) - 1;
          b.pos += n * 8;
        } else throw new Unreadable("decode", `ALAC: element ${tag} isn't supported`);
      }
      if (!chans.length) throw new Unreadable("decode", "ALAC: a frame with no sound in it");
      while (chans.length < NC) chans.push(new Int32Array(chans[0].length));   // channels a frame leaves out are silent
      return { n: chans[0].length, chans };
    }
    /* A frame that can't be read is not the end of the recording: like a player, it's silent for as long as the file's
       table says that frame lasts, and it's counted (decode.bad: packet number -> seconds), so the quality report can
       say where. If most of what's asked for can't be read, it's no ALAC this decoder understands: that's an error. */
    const bad = new Map();
    function frames(data, tab, i0) {
      const parts = []; let total = 0, failed = 0, why = "";
      for (let k = 0; k < data.length; k++) {
        let f;
        try { f = frame(data[k]); }
        catch (e) {
          const i = i0 + k, len = Math.max(0, Math.round(((tab.start[i + 1] - tab.start[i]) * cfg.sampleRate) / (tab.ts || cfg.sampleRate)));
          f = { n: len, chans: Array.from({ length: cfg.numChannels }, () => new Int32Array(len)) };
          bad.set(i, tab.start[i] / (tab.ts || cfg.sampleRate)); failed++; why = why || e.message;
        }
        parts.push(f); total += f.n;
      }
      if (failed && failed > data.length / 2 && failed >= 3) throw new Unreadable("decode", why);
      return { parts, total };
    }
    async function decode(file, tab, i0, i1) {   // samples i0 .. i1-1, one channel, as floats
      const data = await packets(file, tab, i0, i1), { parts, total } = frames(data, tab, i0);
      const mono = new Float32Array(total);
      let p = 0;
      for (const f of parts) {
        const nc = f.chans.length, s = scale / nc;
        for (const ch of f.chans) for (let i = 0; i < f.n; i++) mono[p + i] += ch[i] * s;
        p += f.n;
      }
      return mono;
    }
    async function chans(file, tab, i0, i1) {   // samples i0 .. i1-1, every channel, as floats
      const data = await packets(file, tab, i0, i1), { parts, total } = frames(data, tab, i0);
      const nc = parts.reduce((m, f) => Math.max(m, f.chans.length), 0), out = [];
      for (let c = 0; c < nc; c++) out.push(new Float32Array(total));
      let p = 0;
      for (const f of parts) { for (let c = 0; c < f.chans.length; c++) { const ch = f.chans[c], o = out[c]; for (let i = 0; i < f.n; i++) o[p + i] = ch[i] * scale; } p += f.n; }
      return out;
    }
    decode.frame = frame; decode.chans = chans; decode.bad = bad;
    return decode;
  }

  /* ---------- WAV ---------- */
  async function openWav(file) {
    const head = await bytes(file, 0, Math.min(file.size, 12));
    const rf64 = str4(head, 0) === "RF64";
    let fmt = null, dataAt = -1, dataSize = 0, big = 0;
    for (let p = 12, k = 0; p + 8 <= file.size && k < 1000; k++) {
      const h = await bytes(file, p, Math.min(file.size, p + 8)), id = str4(h, 0), size = (h[4] | (h[5] << 8) | (h[6] << 16) | (h[7] << 24)) >>> 0;
      if (id === "ds64") { const d = await bytes(file, p + 8, p + 8 + 28), dv = new DataView(d.buffer); big = Number(dv.getBigUint64(8, true)); }
      if (id === "fmt ") fmt = await bytes(file, p + 8, p + 8 + Math.min(size, 40));
      if (id === "data") { dataAt = p + 8; dataSize = rf64 && size === 0xffffffff ? big : size; if (!dataSize || dataAt + dataSize > file.size) dataSize = file.size - dataAt; break; }
      p += 8 + size + (size & 1);
    }
    if (!fmt || dataAt < 0) throw new Unreadable("wav");
    const dv = new DataView(fmt.buffer);
    let tag = dv.getUint16(0, true);
    const ch = dv.getUint16(2, true), rate = dv.getUint32(4, true), align = dv.getUint16(12, true), bits = dv.getUint16(14, true);
    if (tag === 0xfffe && fmt.length >= 26) tag = dv.getUint16(24, true);
    const bps = bits / 8;
    if (!ch || !rate || align !== ch * bps || !((tag === 1 && [8, 16, 24, 32].includes(bits)) || (tag === 3 && [32, 64].includes(bits)))) throw new Unreadable("wavkind");
    const frames = Math.floor(dataSize / align);
    async function read(start, n) {
      const out = new Float32Array(Math.max(0, n)), s = Math.max(0, start), e = Math.min(frames, start + n);
      if (e <= s) return out;
      const u = await bytes(file, dataAt + s * align, dataAt + e * align), d = new DataView(u.buffer), g = 1 / ch;
      for (let i = 0, k = s - start; i < e - s; i++, k++) {
        let v = 0;
        for (let c = 0; c < ch; c++) {
          const o = i * align + c * bps;
          v += tag === 3 ? (bits === 32 ? d.getFloat32(o, true) : d.getFloat64(o, true))
            : bits === 16 ? d.getInt16(o, true) / 32768 : bits === 24 ? ((u[o] | (u[o + 1] << 8) | (u[o + 2] << 16)) << 8 >> 8) / 8388608
            : bits === 32 ? d.getInt32(o, true) / 2147483648 : (u[o] - 128) / 128;
        }
        out[k] = v * g;
      }
      return out;
    }
    return { kind: "wav", sampleRate: rate, channels: ch, frames, seconds: frames / rate, read };
  }

  async function open(file) {
    if (!file || !file.size) return null;
    const h = await bytes(file, 0, Math.min(file.size, 12));
    if (h.length >= 12 && (str4(h, 0) === "RIFF" || str4(h, 0) === "RF64") && str4(h, 8) === "WAVE") return openWav(file);
    if (h.length >= 8 && ["ftyp", "moov", "mdat", "wide", "free", "skip"].includes(str4(h, 4))) return openMp4(file, await topLevel(file));
    return null;
  }
  // The whole recording at one channel, at its own rate (for short ones, and for Apple Lossless Chrome can't open).
  async function whole(r) { return r.read(0, r.frames); }
  // The quality report's line for moments a recording's file couldn't give (each silent where it was), or "".
  function unreadNote(times) {
    if (!times || !times.length) return "";
    const clock = (t) => { t = Math.floor(t); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60; return `${h ? h + ":" + String(m).padStart(2, "0") : m}:${String(s).padStart(2, "0")}`; };
    const at = times.slice(0, 8).map(clock).join(", ") + (times.length > 8 ? `, and ${times.length - 8} more` : "");
    return `${times.length === 1 ? "A moment" : `${times.length} moments`} of the file couldn't be read, so ${times.length === 1 ? "it is" : "they are"} silent (each about a tenth of a second): at ${at}. Worth a listen there.`;
  }

  return { open, whole, unreadNote, Unreadable, alacConfig, alacDecoder, boxes, inside: { sampleTable, packets, kid, down, findIn } };
})();
if (typeof module !== "undefined") module.exports = Media;
