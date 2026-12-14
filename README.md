# Sacristy

Sacristy is a small suite for making guided audio "cartridges" and playing them:

- **Sacristan** (this repo) is the studio. It runs in Chrome on a laptop: you read each step of a script into a
  mic, keep or redo each take, and press Finish. It cleans and levels the recording and packs a cartridge,
  `<title>.verger.zip`. It is served at **https://xyobro.github.io/sacristy/**.
- **Verger** (the `verger/` submodule, its own repo) is the player. It runs on a phone, and plays any well-formed
  cartridge one step at a time: a course, a book read aloud, a year of readings. It is served at
  **https://xyobro.github.io/verger/**.

What the suite is for, and the rules that keep it that way: [verger/VISION.md](verger/VISION.md).

## Two things, kept apart

| | What | Where | Backed up by |
|---|---|---|---|
| **The apps** | Sacristan, Verger, the guides | this repo, served by GitHub Pages | git |
| **Your cartridges** | scripts, recordings, finished MP3s, the `.verger.zip` files | one folder of your own, called `Cartridges` | you (it's the one folder to back up) |

Nothing here holds anyone's recordings or scripts, and nothing in the `Cartridges` folder is code. Updating
the apps never touches a cartridge.

### The Cartridges folder

    Cartridges/
    ├── Start Here.html              how it all works, and how to pick it back up after a break
    ├── READ ME FIRST.txt
    ├── <title>.verger.zip           the cartridges, ready for a phone (one per cartridge)
    ├── MP3s for any player/<title>/ the same recordings as plain numbered MP3s
    ├── Sources/<title>/             each cartridge's cartridge.json, scripts, takes and Finished folder
    └── Sacristy (offline copy)/     Sacristan, Verger, the guides and the Mac helpers, for use with no internet

Open Sacristan from its web address and pick the `Cartridges` folder once. Each time it opens the folder from
the web address, it refreshes `Sacristy (offline copy)` and the two guides at the top, writing only what
changed (`audio/studio/offline.js`). It never touches recordings, sources or cartridges.

## Updating

Push to `main`. GitHub Pages serves the new `index.html`; Sacristan's service worker (`sw.js`) fetches the page
fresh whenever there's internet and keeps the last good copy otherwise, so the installed app updates itself.

- `index.html` is built, not written: `python3 audio/studio/build.py` (after
  `git submodule update --init`). Commit it with the change that caused it.
- To move Verger forward: `git -C verger pull origin main`, rebuild, commit the new submodule pointer.
  Verger's own address doesn't change; its offline copy in each Cartridges folder follows on the next open.

## What's here

| Folder | Holds |
|---|---|
| `audio/studio/` | Sacristan's source: the page (`sacristan.src.html`), the cartridge reader, Finish, the readings studio, the director's view, the offline copy, and the tests |
| `audio/pipeline/` | The same finishing in Python, for batch rebuilds, checked against the page |
| `cartridges/` | What a cartridge is and its formats, a prompt for drafting one with an LLM, and a small example (`example/`) |
| `pack/` | Packs a cartridge from the command line, the backup for Sacristan's Finish |
| `folder/` | `Start Here.html`, `READ ME FIRST.txt` and `Make readable copies.command`, the files that go in the Cartridges folder |
| `verger/` | The player, as a submodule |

## Tests

    git submodule update --init
    cd audio/studio && cp lib.js test/ && SACRISTY_LAME_STUB=1 python3 build.py /tmp/S.html
    node test/playback.test.js /tmp/S.html new /tmp/out.json      # and the other test/*.test.js
    python3 cartridges/test_cartridges.py

The tests need `jsdom` (`npm install jsdom`). Several run against a long real cartridge, which isn't in this repo:
point `SACRISTY_FIXTURES` at a folder holding one (`ndc/`, a daily course; `bible/`, a readings cartridge) to
run them. Without it they run on the example, or skip with a note.

## Credits and license

Made by xYoBro and Claude.

MIT, with no warranty (see `LICENSE`). The bundled MP3 encoder, lamejs, is LGPL-3.0 and ships unchanged:
`audio/studio/vendor/README.md`.
