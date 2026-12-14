# Sacristy

Sacristy is a small suite for making guided audio "cartridges" and playing them. A plain-language tour of the whole
system, for picking it back up after a break: [guide.html](guide.html) (https://xyobro.github.io/sacristy/guide.html).
What the suite is for, and the rules that keep it that way: [verger/VISION.md](verger/VISION.md).

## The model

Three things, each in one place, and each with one job.

| | What it is | Where it lives | How it updates | Backed up by |
|---|---|---|---|---|
| **Sacristan** | The studio. Chrome on a laptop: read each step into a mic, keep or redo each take, press Finish. It cleans and levels the recordings and packs the cartridge. | This repo. Served at **https://xyobro.github.io/sacristy/** | Every push to `main` that passes every check goes live. The page fetches itself fresh whenever there's internet (`sw.js`) | GitHub |
| **Verger** | The player. A phone plays any well-formed cartridge, a step at a time. | Its own repo, served at **https://xyobro.github.io/verger/**. Pinned here as the `verger/` submodule, which Sacristan builds against | Every day the newest Verger is tried here; it is pinned, and published with Sacristan, only when every check passes | GitHub |
| **Cartridges** | Your data: scripts, recordings, finished MP3s and the packed `.verger.zip` files. | One folder of your own, called `Cartridges` (iCloud Drive) | Only Sacristan writes to it, and only when you record or finish. No app update touches it | You. It's the one folder to back up |

So a backup is two things: the `Cartridges` folder, and GitHub (which already keeps the apps). A copy of this repo
on your laptop (`~/Code/sacristy`) is the offline spare: open its `index.html` in Chrome with no internet, and
`verger/index.html` for the player. Bring it up to date with `git pull --recurse-submodules`.

### The Cartridges folder

    Cartridges/
    ├── READ ME FIRST.txt                 what this folder is, kept current by Sacristan
    ├── <title>.verger.zip                each cartridge, ready for a phone
    └── Sources/<cartridge>/              one folder per cartridge
        ├── cartridge.json, Source/       what it is, its scripts or plan
        ├── takes/, Chapters/             the recordings themselves
        ├── Finished/                     the finished MP3s and the quality report
        └── <title> - MP3s/               the same, as plain numbered MP3s for any player

Open Sacristan and pick the `Cartridges` folder once. Nothing else goes in it: no app, no guide, no copy of code.
Sacristan refuses a folder still in the older layout (with app folders in it) and says to run
`tools/Tidy Cartridges.command` once, which moves files without deleting any and checks the count and size before
and after.

## How a change reaches you

1. A change is pushed to `main` (or, each morning, a newer Verger is found).
2. GitHub runs every check (`tools/test.sh`, from `.github/workflows/publish.yml`).
3. Only if all of it is green: a newer Verger is pinned, and the site is published to GitHub Pages.
4. The next time Sacristan opens with internet, it is the new version. Your cartridges are not touched.

If a check fails, nothing is published and the site keeps the last version that passed. The run shows red in the
repo's Actions tab.

One-time setting, in the repo on GitHub: **Settings › Pages › Build and deployment › Source: GitHub Actions**.

## What's here

| Folder | Holds |
|---|---|
| `index.html` | Sacristan, built (never edit it by hand) |
| `guide.html` | How it all works: the plain-language guide Sacristan links to |
| `audio/studio/` | Sacristan's source: the page (`sacristan.src.html`), the cartridge reader, Finish, the readings studio, the director's view, and the tests |
| `audio/pipeline/` | The same finishing in Python, for batch rebuilds, checked against the page |
| `cartridges/` | What a cartridge is and its formats, a prompt for drafting one with an LLM, and two small examples |
| `pack/` | Packs a cartridge from the command line, the backup for Sacristan's Finish |
| `folder/` | `READ ME FIRST.txt`, the one file Sacristan keeps in the Cartridges folder |
| `tools/` | `test.sh` (every check), `Tidy Cartridges.command` (one-time move to this layout), `Make readable copies.command` (Mac helper for recordings Chrome can't open) |
| `verger/` | The player, as a submodule |

## Building and testing

    git clone --recurse-submodules https://github.com/xYoBro/sacristy.git
    npm install jsdom fake-indexeddb
    python3 audio/studio/build.py        # writes index.html; commit it with the change that caused it
    tools/test.sh                        # every check; GREEN or RED at the end

The tests run on public fixtures in `audio/studio/test/fixtures/`: a long daily course with its words scrambled,
and a readings cartridge. To run them on real cartridges, point `SACRISTY_FIXTURES` at a folder holding your own
`course/` and `readings/` (with `readings-files.txt` for the full plan check). `tools/golden.txt` records how the
fixtures read and pack; after a change you meant to make, `tools/test.sh --approve` writes it again. Verger's
screen and phone tests need Chrome and run on their own (`verger/test/look.test.js`).

## Credits and license

Made by xYoBro and Claude.

MIT, with no warranty (see `LICENSE`). The bundled MP3 encoder, lamejs, is LGPL-3.0 and ships unchanged:
`audio/studio/vendor/README.md`.
