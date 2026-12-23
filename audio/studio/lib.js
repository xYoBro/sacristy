// Pure helpers: no browser APIs, so they can be tested outside the page.
const Lib = (() => {
  const db = (x) => (x > 0 ? 20 * Math.log10(x) : -120);

  // WAV, mono PCM. bits 16 (TPDF dithered) or 24.
  function encodeWav(samples, sr, bits) {
    const bps = bits / 8, n = samples.length;
    const buf = new ArrayBuffer(44 + n * bps), v = new DataView(buf);
    const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    str(0, "RIFF"); v.setUint32(4, 36 + n * bps, true); str(8, "WAVE");
    str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * bps, true); v.setUint16(32, bps, true); v.setUint16(34, bits, true);
    str(36, "data"); v.setUint32(40, n * bps, true);
    let o = 44;
    if (bits === 24) {
      for (let i = 0; i < n; i++, o += 3) {
        let x = Math.round(Math.max(-1, Math.min(1, samples[i])) * 8388607);
        if (x < 0) x += 16777216;
        v.setUint8(o, x & 255); v.setUint8(o + 1, (x >> 8) & 255); v.setUint8(o + 2, (x >> 16) & 255);
      }
    } else {
      for (let i = 0; i < n; i++, o += 2) {
        const d = Math.random() - Math.random();
        const x = Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767 + d);
        v.setInt16(o, Math.max(-32768, Math.min(32767, x)), true);
      }
    }
    return new Uint8Array(buf);
  }

  // The same file in pieces, for a recording too long to hold whole: its header for n samples, then 24-bit samples.
  function wavHeader(n, sr, bits) {
    const u = encodeWav(new Float32Array(0), sr, bits), v = new DataView(u.buffer), size = n * bits / 8;
    if (36 + size > 4294967295) throw new Error("That's too long for one recording. Make it in two.");
    v.setUint32(4, 36 + size, true); v.setUint32(40, size, true); return u;
  }
  const pcm24 = (samples) => encodeWav(samples, 48000, 24).subarray(44);

  // Reads the mono PCM WAVs this page writes (and any plain PCM WAV).
  function decodeWav(u8) {
    const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let o = 12, sr = 48000, bits = 16, ch = 1, data = null, len = 0;
    while (o + 8 <= u8.length) {
      const id = String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
      const size = v.getUint32(o + 4, true);
      if (id === "fmt ") { ch = v.getUint16(o + 10, true); sr = v.getUint32(o + 12, true); bits = v.getUint16(o + 22, true); }
      if (id === "data") { data = o + 8; len = size; break; }
      o += 8 + size + (size & 1);
    }
    const bps = bits / 8, frames = Math.floor(len / bps / ch), out = new Float32Array(frames);
    for (let i = 0; i < frames; i++) {
      const p = data + i * bps * ch;
      if (bits === 24) {
        let x = u8[p] | (u8[p + 1] << 8) | (u8[p + 2] << 16);
        if (x & 0x800000) x -= 16777216;
        out[i] = x / 8388608;
      } else out[i] = v.getInt16(p, true) / 32768;
    }
    return { sr, samples: out };
  }


  // FLAC, mono, 24-bit: lossless, about half the size of a WAV of the same take. Every player and Chrome reads it.
  // The samples are the same integers the WAV would hold, so a take reads back exactly as it was saved.
  const toInt24 = (samples) => { const q = new Int32Array(samples.length); for (let i = 0; i < q.length; i++) q[i] = Math.round(Math.max(-1, Math.min(1, samples[i])) * 8388607); return q; };
  const crc8t = (() => { const t = new Uint8Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 255 : (c << 1) & 255; t[n] = c; } return t; })();
  const crc16t = (() => { const t = new Uint16Array(256); for (let n = 0; n < 256; n++) { let c = n << 8; for (let k = 0; k < 8; k++) c = c & 0x8000 ? ((c << 1) ^ 0x8005) & 0xffff : (c << 1) & 0xffff; t[n] = c; } return t; })();
  const crc8 = (u, a, b) => { let c = 0; for (let i = a; i < b; i++) c = crc8t[c ^ u[i]]; return c; };
  const crc16 = (u, a, b) => { let c = 0; for (let i = a; i < b; i++) c = ((c << 8) & 0xffff) ^ crc16t[(c >> 8) ^ u[i]]; return c; };
  function Bits(size) {
    let buf = new Uint8Array(size), pos = 0, acc = 0, n = 0;
    const grow = () => { const b = new Uint8Array(buf.length * 2); b.set(buf); buf = b; };
    const self = {
      put(v, w) { // w <= 32, v unsigned
        while (w > 0) { const take = Math.min(w, 8 - n), sh = w - take; acc = (acc << take) | ((v >>> sh) & ((1 << take) - 1)); n += take; w = sh; v = sh ? v & (sh >= 32 ? 0xffffffff : (2 ** sh) - 1) : 0;
          if (n === 8) { if (pos >= buf.length) grow(); buf[pos++] = acc; acc = 0; n = 0; } }
      },
      unary(q) { while (q >= 24) { self.put(0, 24); q -= 24; } self.put(1, q + 1); },
      align() { if (n) self.put(0, 8 - n); },
      get pos() { return pos; }, bytes() { return buf.subarray(0, pos); },
    };
    return self;
  }
  const zig = (x) => (x >= 0 ? 2 * x : -2 * x - 1);
  function riceCost(res, a, b) { let s = 0; for (let i = a; i < b; i++) s += zig(res[i]); const n = b - a; let k = 0; while (k < 30 && (n << (k + 1)) < s) k++; return k; }
  // encodeFlac(samples, sr) for one channel; encodeFlac([left, right, …], sr) for several, each kept as it is
  // (independent channels), so every channel reads back exactly.
  function encodeFlac(samples, sr) {
    const chs = (Array.isArray(samples) ? samples : [samples]).map((x) => (x instanceof Int32Array ? x : toInt24(x))), NC = chs.length, N = chs[0].length, BS = 4096;
    if (NC < 1 || NC > 8 || chs.some((x) => x.length !== N)) throw new Error("FLAC: 1 to 8 channels of the same length");
    const out = Bits(Math.max(1024, Math.ceil(N * NC * 2.2)));
    out.put(0x664c6143, 32);                                  // fLaC
    out.put(0x80, 8); out.put(34, 24);                        // STREAMINFO, the last header block
    out.put(BS, 16); out.put(BS, 16); out.put(0, 24); out.put(0, 24);
    out.put(sr, 20); out.put(NC - 1, 3); out.put(23, 5); out.put(Math.floor(N / 2 ** 32), 4); out.put(N >>> 0, 32);
    for (let i = 0; i < 4; i++) out.put(0, 32);               // MD5 unknown
    const res = new Int32Array(BS);
    for (let f = 0, start = 0; start < N; f++, start += BS) {
      const n = Math.min(BS, N - start);
      const h0 = out.pos;
      out.put(0xfff8, 16);
      out.put(n === BS ? 12 : 7, 4); out.put(0, 4);           // block size: 4096, or 16-bit (n-1) at the end
      out.put(NC - 1, 4); out.put(6, 3); out.put(0, 1);       // independent channels (mono: one), 24-bit
      if (f < 0x80) out.put(f, 8); else if (f < 0x800) { out.put(0xc0 | (f >> 6), 8); out.put(0x80 | (f & 63), 8); }
      else if (f < 0x10000) { out.put(0xe0 | (f >> 12), 8); out.put(0x80 | ((f >> 6) & 63), 8); out.put(0x80 | (f & 63), 8); }
      else { out.put(0xf0 | (f >> 18), 8); out.put(0x80 | ((f >> 12) & 63), 8); out.put(0x80 | ((f >> 6) & 63), 8); out.put(0x80 | (f & 63), 8); }
      if (n !== BS) out.put(n - 1, 16);
      { const b = out.bytes(); out.put(crc8(b, h0, out.pos), 8); }
      for (const q of chs) {
      const x = q.subarray(start, start + n);
      // the best fixed predictor (order 0 to 4)
      let order = 0, best = Infinity;
      for (let o = 0; o <= Math.min(4, n - 1); o++) {
        let s = 0;
        for (let i = o; i < n; i++) s += Math.abs(o === 0 ? x[i] : o === 1 ? x[i] - x[i - 1] : o === 2 ? x[i] - 2 * x[i - 1] + x[i - 2] : o === 3 ? x[i] - 3 * x[i - 1] + 3 * x[i - 2] - x[i - 3] : x[i] - 4 * x[i - 1] + 6 * x[i - 2] - 4 * x[i - 3] + x[i - 4]);
        if (s < best) { best = s; order = o; }
      }
      let allSame = true; for (let i = 1; i < n; i++) if (x[i] !== x[0]) { allSame = false; break; }
      if (allSame) { out.put(0, 8); out.put(x[0] & 0xffffff, 24); }
      else {
        out.put(0, 1); out.put(8 | order, 6); out.put(0, 1);
        for (let i = 0; i < order; i++) out.put(x[i] & 0xffffff, 24);
        for (let i = order; i < n; i++) res[i] = order === 0 ? x[i] : order === 1 ? x[i] - x[i - 1] : order === 2 ? x[i] - 2 * x[i - 1] + x[i - 2] : order === 3 ? x[i] - 3 * x[i - 1] + 3 * x[i - 2] - x[i - 3] : x[i] - 4 * x[i - 1] + 6 * x[i - 2] - 4 * x[i - 3] + x[i - 4];
        let po = 0; while (po < 4 && n % (2 << po) === 0 && (n >> (po + 1)) > order) po++;   // 2^po partitions
        out.put(1, 2); out.put(po, 4);                           // Rice, 5-bit parameters
        const parts = 1 << po, pl = n >> po;
        for (let p = 0; p < parts; p++) {
          const a = p === 0 ? order : p * pl, b = (p + 1) * pl, k = riceCost(res, a, b);
          out.put(k, 5);
          for (let i = a; i < b; i++) { const u = zig(res[i]); out.unary(Math.floor(u / 2 ** k)); if (k) out.put(u % 2 ** k, k); }
        }
      }
      }
      out.align();
      { const b = out.bytes(); out.put(crc16(b, h0, out.pos), 16); }
    }
    return out.bytes().slice();
  }
  function decodeFlac(u8) {
    let p = 0, acc = 0, n = 0;
    const bit = () => { if (n === 0) { acc = u8[p++]; n = 8; } n--; return (acc >> n) & 1; };
    const get = (w) => { let v = 0; for (let i = 0; i < w; i++) v = v * 2 + bit(); return v; };
    const sget = (w) => { const v = get(w); return v >= 2 ** (w - 1) ? v - 2 ** w : v; };
    const unary = () => { let q = 0; while (!bit()) q++; return q; };
    const align = () => { n = 0; };
    if (String.fromCharCode(...u8.subarray(0, 4)) !== "fLaC") throw new Error("not a FLAC file");
    p = 4; let sr = 48000, bps = 16, total = 0, ch = 1;
    for (let last = 0; !last;) {
      last = u8[p] >> 7; const type = u8[p] & 127, len = (u8[p + 1] << 16) | (u8[p + 2] << 8) | u8[p + 3]; p += 4;
      if (type === 0) { sr = (u8[p + 10] << 12) | (u8[p + 11] << 4) | (u8[p + 12] >> 4); ch = ((u8[p + 12] >> 1) & 7) + 1; bps = (((u8[p + 12] & 1) << 4) | (u8[p + 13] >> 4)) + 1; total = (u8[p + 13] & 15) * 2 ** 32 + ((u8[p + 14] << 24) >>> 0) + (u8[p + 15] << 16) + (u8[p + 16] << 8) + u8[p + 17]; }
      p += len;
    }
    const outs = []; let got = 0; const scale = 2 ** (bps - 1);
    const all = new Float32Array(total || 0), more = [];
    while (p + 2 < u8.length) {
      if (u8[p] !== 0xff || (u8[p + 1] & 0xfe) !== 0xf8) { p++; continue; }
      n = 0; get(16); const bsc = get(4), src = get(4), cha = get(4), ssc = get(3); get(1);
      let x = get(8); if (x & 0x80) { let extra = x >= 0xfc ? 5 : x >= 0xf8 ? 4 : x >= 0xf0 ? 3 : x >= 0xe0 ? 2 : 1; while (extra--) get(8); }
      const bs = bsc === 1 ? 192 : bsc <= 5 ? 576 << (bsc - 2) : bsc === 6 ? get(8) + 1 : bsc === 7 ? get(16) + 1 : 256 << (bsc - 8);
      if (src === 12) get(8); else if (src === 13 || src === 14) get(16);
      get(8);
      const bits = ssc === 0 ? bps : [0, 8, 12, 0, 16, 20, 24, 32][ssc];
      const nch = cha < 8 ? cha + 1 : 2;
      const chans = [];
      for (let c = 0; c < nch; c++) {
        const sb = (cha === 8 && c === 1) || (cha === 9 && c === 0) || (cha === 10 && c === 1) ? bits + 1 : bits;
        get(1); const t = get(6); let wasted = 0; if (bit()) { wasted = 1; while (!bit()) wasted++; }
        const w = sb - wasted, y = new Int32Array(bs);
        const residual = (order) => {
          const meth = get(2), pbits = meth ? 5 : 4, po = get(4), parts = 1 << po;
          for (let q = 0, i = order; q < parts; q++) {
            const k = get(pbits), cnt = (bs >> po) - (q === 0 ? order : 0);
            if (k === (meth ? 31 : 15)) { const eb = get(5); for (let j = 0; j < cnt; j++) y[i++] = eb ? sget(eb) : 0; }
            else for (let j = 0; j < cnt; j++) { const u = unary() * 2 ** k + get(k); y[i++] = u % 2 ? -(u + 1) / 2 : u / 2; }
          }
        };
        if (t === 0) { const v = sget(w); y.fill(v); }
        else if (t === 1) for (let i = 0; i < bs; i++) y[i] = sget(w);
        else if (t >= 8 && t <= 12) {
          const o = t - 8; for (let i = 0; i < o; i++) y[i] = sget(w); residual(o);
          for (let i = o; i < bs; i++) y[i] += o === 0 ? 0 : o === 1 ? y[i - 1] : o === 2 ? 2 * y[i - 1] - y[i - 2] : o === 3 ? 3 * y[i - 1] - 3 * y[i - 2] + y[i - 3] : 4 * y[i - 1] - 6 * y[i - 2] + 4 * y[i - 3] - y[i - 4];
        } else if (t >= 32) {
          const o = t - 31; for (let i = 0; i < o; i++) y[i] = sget(w);
          const prec = get(4) + 1, shift = sget(5), coef = []; for (let i = 0; i < o; i++) coef.push(sget(prec));
          residual(o);
          for (let i = o; i < bs; i++) { let s = 0; for (let j = 0; j < o; j++) s += coef[j] * y[i - 1 - j]; y[i] += Math.floor(s / 2 ** shift); }
        } else throw new Error("unknown FLAC subframe");
        if (wasted) for (let i = 0; i < bs; i++) y[i] *= 2 ** wasted;
        chans.push(y);
      }
      let a = chans[0];
      if (cha === 8) { a = chans[0]; } else if (cha === 9) { a = chans[0].map((s, i) => s + chans[1][i]); }
      else if (cha === 10) { a = chans[0].map((m, i) => { const s = chans[1][i], mm = m * 2 + (s & 1); return (mm + s) >> 1; }); }
      align(); p += 2;   // footer CRC
      if (cha > 0 && cha < 8 && total) for (let c = 1; c < nch; c++) { const o = more[c - 1] || (more[c - 1] = new Float32Array(total)); for (let i = 0; i < bs && got + i < total; i++) o[got + i] = chans[c][i] / scale; }
      for (let i = 0; i < bs && got < all.length; i++) all[got++] = a[i] / scale;
      if (!total) outs.push(Float32Array.from(a, (v) => v / scale));
    }
    const samples = total ? all.subarray(0, got) : Float32Array.from(outs.flatMap((o) => [...o]));
    return { sr, samples, channels: [samples, ...more.map((o) => o.subarray(0, got))] };   // channels: every one, the first is samples
  }
  // Any take on disk, WAV or FLAC.
  const decodeAudio = (u8) => (u8[0] === 0x66 && u8[1] === 0x4c && u8[2] === 0x61 && u8[3] === 0x43 ? decodeFlac(u8) : decodeWav(u8));

  // Level analysis. Speech level is measured on 20 ms frames well above the noise.
  function analyse(samples, sr, noiseDb) {
    const f = Math.round(sr * 0.02), frames = [];
    let peak = 0;
    for (let i = 0; i < samples.length; i++) { const a = Math.abs(samples[i]); if (a > peak) peak = a; }
    for (let i = 0; i + f <= samples.length; i += f) {
      let s = 0; for (let j = i; j < i + f; j++) s += samples[j] * samples[j];
      frames.push(Math.sqrt(s / f));
    }
    const sorted = frames.slice().sort((a, b) => a - b);
    const floor = noiseDb != null ? noiseDb : db(sorted[Math.floor(sorted.length * 0.1)] || 0);
    const top = db(sorted[sorted.length - 1] || 0);
    // Speech frames: within 30 dB of the loudest frame, and clear of the room noise when we know it.
    // A noisy or spoiled room tone must not hide the voice: frames within 12 dB of the loudest always count.
    const gateDb = noiseDb != null ? Math.min(Math.max(noiseDb + 12, top - 30), top - 12) : top - 30;
    const gate = Math.pow(10, gateDb / 20);
    let e = 0, k = 0;
    for (const r of frames) if (r > gate) { e += r * r; k++; }
    const speechDb = k ? db(Math.sqrt(e / k)) : -120;
    const tail = frames.slice(-8), tailDb = tail.length ? db(Math.max(...tail)) : -120;
    let clips = 0;
    for (let i = 0; i < samples.length; i++) if (Math.abs(samples[i]) >= 0.989) clips++;
    return { peakDb: db(peak), speechDb, floorDb: floor, tailDb, clips, speechS: (k * f) / sr, durS: samples.length / sr };
  }

  // CRC32 and a stored (uncompressed) zip: WAV barely compresses anyway.
  const table = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = table[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function zip(files) {
    const enc = new TextEncoder(), parts = [], central = [];
    let off = 0;
    for (const f of files) {
      const name = enc.encode(f.name), data = f.data, crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, 0, true); h.setUint16(12, 0x21, true); h.setUint32(14, crc, true);
      h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), name, data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint16(10, 0, true); c.setUint16(12, 0, true); c.setUint16(14, 0x21, true); c.setUint32(16, crc, true);
      c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true);
      c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), name);
      off += 30 + name.length + data.length;
    }
    const csize = central.reduce((a, b) => a + b.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, csize, true); e.setUint32(16, off, true);
    return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: "application/zip" });
  }

  const pad = (n, w = 2) => String(n).padStart(w, "0");
  function sessionId(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`;
  }
  const takeName = (partId, t) => `${partId}-T${pad(t)}.flac`;
  const clock = (s) => { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${pad(s % 60)}`; };

  return { db, encodeWav, wavHeader, pcm24, decodeWav, encodeFlac, decodeFlac, decodeAudio, toInt24, analyse, crc32, zip, sessionId, takeName, clock, pad };
})();
if (typeof module !== "undefined") module.exports = Lib;
