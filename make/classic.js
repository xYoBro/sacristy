// Cartridges made in Classic Studio, opened in Desk to look through and play.
// Desk reads them and writes nothing to them: their folders stay exactly as Classic Studio keeps them, so
// Classic Studio and the phones carry on as before. Changing them in Desk comes kind by kind, later.
// The reading parts (no page needed) run in Node too: tools/classic.test.js.
const Classic = (() => {
  const MARK = 'SACRISTY STUDIO'   // first line of the Studio folder's READ ME FIRST.txt (folder/Studio READ ME FIRST.txt)
  const text = async (dir, name) => { try { return await (await (await dir.getFileHandle(name)).getFile()).text() } catch { return null } }
  const sub = async (dir, name) => { try { return await dir.getDirectoryHandle(name) } catch { return null } }
  async function* dirs(dir) { for await (const [n, h] of dir.entries()) if (h.kind === 'directory' && !n.startsWith('.')) yield [n, h] }
  async function* files(dir) { for await (const [n, h] of dir.entries()) if (h.kind === 'file' && !n.startsWith('.')) yield [n, h] }
  const isStudio = async dir => ((await text(dir, 'READ ME FIRST.txt')) || '').startsWith(MARK)
  async function holdsZips(dir) { for await (const [n] of files(dir)) if (/\.verger\.zip$/i.test(n)) return true; return false }

  // Which of Classic Studio's four kinds a cartridge.json is.
  function kindOf(cart) {
    if (cart && cart.cartridge === 2) return 'recordings'
    if (cart && cart.readings) return 'readings'
    if (cart && (cart.workouts || cart.workout || cart.program)) return 'workouts'
    if (cart && cart.scripts) return 'scripts'
    return null
  }
  const KIND = { scripts: 'Written, then read aloud', readings: 'A recorded book with a reading plan', workouts: 'A training program', recordings: 'Recordings brought in' }

  // What a chosen folder is: one cartridge, the Studio, the Sacristy folder holding Studio and Cartridges, or Cartridges.
  // Studio and Cartridges are known by what they hold, never by name, as Classic Studio finds them (audio/studio/folders.js).
  async function place(dir) {
    if (await text(dir, 'cartridge.json') != null) return { is: 'cartridge', dir }
    if (await isStudio(dir)) return { is: 'studio', studio: dir, out: null }
    let studio = null, out = null
    for await (const [, h] of dirs(dir)) {
      if (!studio && await isStudio(h)) studio = h
      else if (!out && await holdsZips(h)) out = h
    }
    if (studio || out) return { is: 'home', studio, out }
    if (await holdsZips(dir)) return { is: 'out', studio: null, out: dir }
    return { is: null }
  }

  // The listening copy's manifest, from a .verger.zip (readZip and entryBlob: read-zip.js).
  async function manifest(file) {
    const entries = await readZip(file), e = entries['verger.json']
    if (!e || e.size > 12e6) throw Error('This file has no cartridge inside.')
    const m = JSON.parse(await (await entryBlob(file, 'verger.json', e)).text())
    if (m.verger !== 1 || typeof m.id !== 'string' || typeof m.title !== 'string') throw Error('This file has no cartridge inside.')
    return { m, entries }
  }
  const isDesk = m => !!(m && m.deskLayout)

  // Every cartridge Classic Studio made in this place: each source folder with its cartridge.json, and each
  // listening copy in Cartridges, joined by id. The newest copy wins when there are two of one id.
  async function list(where) {
    const found = new Map()
    const sources = where.studio && await sub(where.studio, 'Sources')
    if (sources) for await (const [n, h] of dirs(sources)) {
      const raw = await text(h, 'cartridge.json'); if (raw == null) continue
      let cart; try { cart = JSON.parse(raw.replace(/^\uFEFF/, '')) } catch { continue }
      const id = String(cart.id || n), kind = kindOf(cart)
      found.set(id, { id, title: String(cart.title || n), kind, folder: n, source: h, zip: null })
    }
    if (where.out) for await (const [n, h] of files(where.out)) {
      if (!/\.verger\.zip$/i.test(n)) continue
      let f, m; try { f = await h.getFile(); ({ m } = await manifest(f)) } catch { continue }
      if (isDesk(m)) continue
      const had = found.get(m.id) || { id: m.id, title: m.title, kind: null, folder: null, source: null, zip: null }
      if (!had.zip || had.zip.lastModified < f.lastModified) had.zip = f
      found.set(m.id, had)
    }
    return [...found.values()].sort((a, b) => a.title.localeCompare(b.title))
  }

  // What Desk shows: the cartridge's own words, its steps by group, its shelf by door and section, its pages.
  // entries (from readZip), when given, count only the recordings the copy really holds.
  function outline(m, entries = null) {
    const w = m.words || {}, word = (k, d) => String(w[k] || d)
    const tracks = new Map((m.tracks || []).map(t => [t.id, t]))
    const secs = ids => (ids || []).reduce((s, id) => s + (+(tracks.get(id) || {}).seconds || 0), 0)
    const groups = (m.groups || []).map(g => ({ id: String(g.id), title: String(g.title || ''), steps: [] }))
    const loose = { id: '', title: '', steps: [] }
    let open = null
    const steps = (m.steps || []).map((s, i) => ({
      label: String(s.label || word('step', 'Step') + ' ' + (i + 1)), title: String(s.title || ''), aim: String(s.aim || ''),
      group: s.group == null ? null : String(s.group),
      recordings: s.tracks ? s.tracks.length : s.audio && (!entries || entries[s.audio]) ? 1 : 0,
      minutes: s.tracks ? Math.round(secs(s.tracks) / 60) : +s.minutes || 0,
      pages: (s.panels || []).filter(p => !p.start).map(p => String(p.title || '')).filter(Boolean),
      walkthrough: (s.panels || []).some(p => p.start)
    }))
    // A step with no group joins the group after it (the last one if none follows), as Verger places it.
    for (let i = steps.length - 1; i >= 0; i--) { if (steps[i].group) open = steps[i].group; else steps[i].group = open }
    for (const s of steps) (groups.find(g => g.id === s.group) || (groups.length ? groups[groups.length - 1] : loose)).steps.push(s)
    const c = m.collection, doors = c ? (c.doors && c.doors.length ? c.doors : [{ id: '', title: '' }]) : []
    const shelf = doors.map((d, k) => ({
      title: String(d.title || ''),
      sections: (c.sections || []).filter(s => (doors.some(x => x.id === s.door) ? s.door : doors[0].id) === d.id).map(s => ({
        title: String(s.title || ''),
        items: (s.items || []).map(x => ({ title: String(x.title || ''), recordings: (x.tracks || []).length, minutes: Math.round(secs(x.tracks) / 60), date: String(x.date || '') }))
      }))
    })).filter(d => d.sections.length)
    return {
      id: m.id, title: m.title, pace: m.pace === 'daily' ? 'daily' : 'free', shelfName: String(m.shelf || ''),
      step: word('step', 'Step'), steps: word('steps', 'Steps'), group: word('group', 'Section'), groups: word('groups', w.group ? w.group + 's' : 'Sections'),
      groupsList: (groups.length ? groups : [loose]).filter(g => g.steps.length), count: steps.length,
      shelfWord: c ? String(c.word || 'Shelf') : '', shelfTitle: c ? String(c.title || '') : '', shelf,
      items: shelf.reduce((n, d) => n + d.sections.reduce((k, s) => k + s.items.length, 0), 0),
      library: (m.library || []).map(p => String(p.title || '')).filter(Boolean), libraryWord: word('library', 'Library'),
      recordings: (m.tracks || []).filter(x => !entries || entries[x.src]).length + (m.steps || []).filter(s => s.audio && (!entries || entries[s.audio])).length,
      pictures: (m.pictures || []).length, cover: m.cover && (m.pictures || []).find(p => p.id === m.cover) || null
    }
  }

  return { MARK, KIND, kindOf, place, manifest, isDesk, list, outline }
})()
if (typeof module !== 'undefined') module.exports = Classic

/* ---------- in the page: open one, show it in Desk's look, play it in Verger ---------- */
// (Only called from the page; in Node these are defined and never run.)
  var classicOpen = null   // {o: outline, file: the listening copy, entries, item: from Classic.list, cover: url}
  var classicFound = []    // what the last folder held

  // A folder that isn't a Desk work: find what Classic Studio made in it.
  async function openClassicPlace(d) {
    const where = await Classic.place(d)
    if (where.is === 'cartridge') return classicNeedsHome(d.name)
    if (!where.is) throw Error('Select the project folder itself. For a Studio folder or finished ZIP, use Classic Studio.')
    classicFound = await Classic.list(where)
    if (!classicFound.length) throw Error('There are no cartridges in this folder yet.')
    pop('Made in Classic Studio', classicFound.map((c, i) => row(c.title, classicNote(c), 'openClassic(' + i + ')')).join('') +
      '<p class=muted>Desk opens these to look through and play. To change one, open it in Classic Studio.</p>')
  }
  function classicNote(c) {
    return [c.kind ? Classic.KIND[c.kind] : 'Listening copy', c.zip ? 'Packed' : 'Not packed yet'].join(' · ')
  }
  function classicNeedsHome(name) {
    pop('Open the Sacristy folder', '<p>“' + esc(name) + '” is one cartridge made in Classic Studio. Choose the Sacristy folder that holds it, so Desk can find its listening copy too.</p>' +
      bar(btn('Choose the Sacristy folder', 'openFolder()', 'primary'), cancel()))
  }
  async function openClassic(i) {
    const c = classicFound[i]
    if (!c.zip) return pop(c.title, '<p>This cartridge hasn’t been packed yet, so there’s nothing to show or play here. Finish it in Classic Studio first.</p><a href="../sacristan/">Open Classic Studio</a>')
    try { const { m, entries } = await Classic.manifest(c.zip); await showClassic(m, c.zip, entries, c) } catch (e) { warn(e) }
  }
  // From a ZIP chosen on its own: the listening copy is all there is to read.
  async function showClassic(m, file, entries, item = null) {
    if (classicOpen && classicOpen.cover) URL.revokeObjectURL(classicOpen.cover)
    if (work) { halt(); bookmarks.set(work, selected); await persist() }
    const o = Classic.outline(m, entries)
    let cover = null
    if (o.cover && entries[o.cover.src]) try { cover = URL.createObjectURL(await entryBlob(file, o.cover.src, entries[o.cover.src])) } catch {}
    classicOpen = { o, file, entries, item, cover }
    if (modal.open) modal.close()
    work = null; drawClassic(); window.scrollTo(0, 0)
  }
  function closeClassic() { if (classicOpen && classicOpen.cover) URL.revokeObjectURL(classicOpen.cover); classicOpen = null; draw(); window.scrollTo(0, 0) }

  function drawClassic() {
    const { o, item, cover } = classicOpen, kind = item && item.kind ? Classic.KIND[item.kind] : 'Listening copy'
    document.title = o.title + ' · Sacristan'
    head.className = ''; head.inert = false
    head.innerHTML = btn('<svg viewBox="0 0 26 30" aria-hidden=true><path d="M1 4q6 -2 11 2v22q-5 -4 -11 -2zM14 6q5 -4 11 -2v22q-6 -2 -11 2z"/></svg>Sacristan', 'closeClassic()', 'brand bare') + bar(btn('All work', 'closeClassic()', 'bare'), btn('Open…', 'openWork()'))
    const count = (n, one, many) => n + ' ' + (n === 1 ? one : many).toLowerCase()
    const facts = [o.count ? count(o.count, o.step, o.steps) + (o.pace === 'daily' ? ', one a day' : '') : '', o.items ? count(o.items, 'item', 'items') + ' in ' + o.shelfWord : '', o.recordings ? count(o.recordings, 'recording', 'recordings') : ''].filter(Boolean).join(' · ')
    const mins = n => n ? (n >= 90 ? Math.round(n / 6) / 10 + ' hours' : n + ' min') : ''
    const stepRow = s => '<div class=row><span class=grow><b>' + esc(s.label + (s.title ? ' · ' + s.title : '')) + '</b><small>' + esc([s.aim, s.recordings > 1 ? s.recordings + ' recordings' : '', mins(s.minutes), s.pages.join(', '), s.walkthrough ? 'Walk-through' : ''].filter(Boolean).join(' · ')) + '</small></span></div>'
    const fold = (title, note, body, open) => '<details' + (open ? ' open' : '') + '><summary><span class=group>' + esc(title) + '</span><small>' + esc(note) + '</small></summary>' + body + '</details>'
    const plan = o.groupsList.map((g, k) => fold(g.title || o.steps, count(g.steps.length, o.step, o.steps), g.steps.map(stepRow).join(''), o.groupsList.length === 1 || k === 0)).join('')
    const shelf = o.shelf.map(d => (d.title ? '<h3>' + esc(d.title) + '</h3>' : '') + d.sections.map(s => fold(s.title || o.shelfWord, count(s.items.length, 'item', 'items'),
      s.items.map(x => '<div class=row><span class=grow><b>' + esc(x.title) + '</b><small>' + esc([x.date, x.recordings > 1 ? x.recordings + ' recordings' : '', mins(x.minutes)].filter(Boolean).join(' · ')) + '</small></span></div>').join(''), false)).join('')).join('')
    app.className = ''
    app.innerHTML = '<div class="home desk classic"><section class=resume><div>' + tag(esc(kind)) + '<h1>' + esc(o.title) + '</h1><p class=muted>' + esc(facts) + '</p>' +
      bar(btn('Open in Verger', 'classicToVerger()', 'primary'), '<a href="../sacristan/">Change it in Classic Studio</a>') + '</div>' +
      (cover ? '<img alt="" src="' + esc(cover) + '">' : '<img src="../coast.svg" alt="">') + '</section>' +
      (plan ? '<h2>' + esc(o.steps) + '</h2>' + plan : '') +
      (shelf ? '<h2>' + esc(o.shelfTitle || o.shelfWord) + '</h2>' + shelf : '') +
      (o.library.length ? '<h2>' + esc(o.libraryWord) + '</h2>' + o.library.map(t => '<div class=row><span class=grow><b>' + esc(t) + '</b></span></div>').join('') : '') +
      '<p class=muted>Shown from the listening copy, ' + esc(classicOpen.file.name) + '. Desk only reads it: nothing here changes the cartridge or anyone’s place on their phone.</p></div>'
  }

  // Hand the same file to Verger, the way Desk hands over its own listening copies (sendEdition, export.js).
  function classicToVerger() {
    const key = uuid(), file = classicOpen.file, win = window.open('../verger/?studio=' + key, '_blank')
    if (!win) return warn(Error('Allow a new tab, or choose this file in Verger yourself.'))
    function send(e) {
      if (e.origin !== location.origin || e.source !== win || e.data?.studioReady !== key) return
      window.removeEventListener('message', send)
      win.postMessage({ studioCopy: key, file }, location.origin)
    }
    window.addEventListener('message', send)
    setTimeout(() => window.removeEventListener('message', send), 22000)
  }
