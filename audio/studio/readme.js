/* ---------- READ ME FIRST.txt, the one plain file at the top of Cartridges (and of the studio folder, its own) ----------
   When Sacristan runs from its web address, it keeps READ ME FIRST.txt in the folder it opened up to date, so that
   anyone who finds the folder, years from now and with no apps, can tell what is in it. It writes that one file only
   when it has changed, and nothing else: the Cartridges folder holds the cartridges and their sources, never app code.
   (The apps themselves live on GitHub; a copy for use with no internet is a clone of the Sacristy repo.) */
const README = /*README_TEXT*/null;   // filled in by build.py from folder/READ ME FIRST.txt
// always: write it even from a local copy (a folder just made here). text: the studio folder has its own.
async function refreshReadme(lib, always = false, text = README) {
  if (!text || !lib || (!always && location.protocol !== "https:")) return 0;
  const bytes = new TextEncoder().encode(text);
  try {
    const f = await (await lib.getFileHandle("READ ME FIRST.txt")).getFile(), old = new Uint8Array(await f.arrayBuffer());
    if (old.length === bytes.length && old.every((b, i) => b === bytes[i])) return 0;
  } catch (e) {}
  const w = await (await lib.getFileHandle("READ ME FIRST.txt", { create: true })).createWritable(); await w.write(bytes); await w.close();
  return 1;
}
