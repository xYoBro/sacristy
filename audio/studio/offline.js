/* ---------- the offline copy: Sacristy (offline copy) in the Cartridges folder ----------
   When Sacristan runs from its web address, it keeps a copy of itself, of Verger and of the guides in the folder
   it opened, so everything still opens with no internet and no web address. It writes a file only when it has changed,
   and only ever inside "Sacristy (offline copy)", plus Start Here.html and READ ME FIRST.txt at the top. Recordings,
   sources and cartridges are never touched. The Mac helpers (.command) are left alone: a browser can't make them runnable. */
const OFFLINE_DIR = "Sacristy (offline copy)";
const OFFLINE = /*OFFLINE_FILES*/null;   // filled in by build.py: { verger: [Verger's files], files: [[to, from]] }
async function refreshOffline(lib) {
  if (!OFFLINE || !lib || location.protocol !== "https:" || typeof fetch !== "function") return 0;
  const base = new URL("./", location.href);
  const get = async (paths) => {
    for (const p of paths) { try { const r = await fetch(new URL(p, base), { cache: "no-cache" }); if (r.ok) return new Uint8Array(await r.arrayBuffer()); } catch (e) {} }
    return null;
  };
  const same = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
  let off = null, n = 0;
  const put = async (top, path, bytes) => {
    if (!bytes) return;
    let d = top ? lib : (off = off || await lib.getDirectoryHandle(OFFLINE_DIR, { create: true }));
    const bits = path.split("/");
    for (const b of bits.slice(0, -1)) d = await d.getDirectoryHandle(b, { create: true });
    const name = bits[bits.length - 1];
    try { if (same(new Uint8Array(await (await (await d.getFileHandle(name)).getFile()).arrayBuffer()), bytes)) return; } catch (e) {}
    const w = await (await d.getFileHandle(name, { create: true })).createWritable(); await w.write(bytes); await w.close(); n++;
  };
  // the player first: from this site's own copy of Verger, or Verger's own address beside it
  for (const p of OFFLINE.verger) await put(false, "Verger/" + p, await get(["verger/" + p, "../verger/" + p]));
  for (const [to, from] of OFFLINE.files) await put(to.startsWith("../"), to.replace(/^\.\.\//, ""), await get([from]));
  const link = (url) => new TextEncoder().encode(`<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n\t<key>URL</key>\n\t<string>${url}</string>\n</dict>\n</plist>\n`);
  await put(false, "Open Sacristan.webloc", link(base.href));
  await put(false, "Open Verger.webloc", link(new URL("../verger/", base).href));
  await put(false, "Sacristan.html", await get(["index.html"]));   // last: a copy that's whole only once the rest is in
  return n;
}
