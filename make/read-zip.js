async function readZip(file) {
  const size = file.size, tailLen = Math.min(size, 65557);
  const tail = new DataView(await file.slice(size - tailLen).arrayBuffer());
  let eocd = -1;
  for (let i = tailLen - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("That file isn't a cartridge.");
  const n = tail.getUint16(eocd + 10, true), cdSize = tail.getUint32(eocd + 12, true), cdOff = tail.getUint32(eocd + 16, true);
  if (cdOff === 0xffffffff || n === 0xffff) throw new Error("That cartridge is too large. Keep it under 4 GB.");
  if(cdSize>33554432||cdOff+cdSize>size)throw Error("Invalid or oversized ZIP directory.");
  const cd = new DataView(await file.slice(cdOff, cdOff + cdSize).arrayBuffer());
  const dec = new TextDecoder(), out = Object.create(null);
  for (let i = 0, p = 0; i < n; i++) {
    if (cd.getUint32(p, true) !== 0x02014b50) throw new Error("That cartridge is damaged.");
    const method = cd.getUint16(p + 10, true), csize = cd.getUint32(p + 20, true);
    const nlen = cd.getUint16(p + 28, true), elen = cd.getUint16(p + 30, true), clen = cd.getUint16(p + 32, true), lho = cd.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(cd.buffer, p + 46, nlen));
    if (out[name]) throw Error("Duplicate file in cartridge: " + name);
    if (!name.endsWith("/")) out[name] = { method, csize, lho, crc: cd.getUint32(p + 16, true), size: cd.getUint32(p + 24, true) };
    p += 46 + nlen + elen + clen;
  }
  return out;
}
const TYPES = { mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf", txt: "text/plain" };
const typeOf = (name) => TYPES[(name.split(".").pop() || "").toLowerCase()] || "application/octet-stream";
const zipTable = Uint32Array.from({ length: 256 }, (_, v) => {
  for (let i = 0; i < 8; i++) v = (v >>> 1) ^ (v & 1 ? 0xedb88320 : 0);
  return v;
});
async function entryBlob(file, name, e) {
  const lh = new DataView(await file.slice(e.lho, e.lho + 30).arrayBuffer());
  const start = e.lho + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
  const raw = file.slice(start, start + e.csize);
  if (![0, 8].includes(e.method)) throw Error("Unsupported compression");
  const bytes = new Uint8Array(await (e.method === 0 ? raw : new Response(raw.stream().pipeThrough(new DecompressionStream("deflate-raw")))).arrayBuffer());
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = zipTable[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  if (bytes.length !== e.size || ((crc ^ 0xffffffff) >>> 0) !== e.crc) throw Error("Damaged file: " + name);
  return new Blob([bytes], { type: typeOf(name) });
}
