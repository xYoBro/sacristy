# How Sacristy works inside

The reference for anyone changing or keeping up the code. To use the apps, start with the guide,
**https://xyobro.github.io/sacristy/reference.html** (`reference.html` here), which is kept current.
What the suite is for, and the rules that keep it that way: [VISION.md](https://github.com/xYoBro/verger/blob/main/VISION.md).
The short tour is the [README](../README.md).

## The model

Three things, each in one place, and each with one job.

**Sacristan, the studio.** Chrome on a laptop: read each step into a mic, keep or redo each take, press Finish. It
cleans and levels the recordings and packs the cartridge. It lives in this repo and is served at
https://xyobro.github.io/sacristy/make/. Every push to `main` that passes every check goes live; the page
fetches itself fresh whenever there's internet (`make/sw.js`). GitHub keeps it.

What the studio must be able to do, the test that proves each part, and why there is only one:
[The finish line](FINISH-LINE.md).

Sacristan's Home shows each cartridge as a card with its next step. **+ New cartridge** starts one of four kinds:
words you write, then read aloud (scripts); a book you've already recorded (readings); recordings you already have;
a training program (workouts). Each kind's files are in `cartridges/README.md`. Opening a cartridge opens its own
page, the director's view, with the same outline for every kind: This cartridge (what the phone will show, beside every list to work in),
Name and pace, Pictures; The path, The collection, The library; Bring in from outside, Help. Code:
`audio/studio/outline.js`.

Two words are kept apart. A cartridge's **shelf** is where it's filed in the phone's Cartridges list (Family,
Stories, Training, Faith or one of your own); it shows as **On the shelf** at the top of every page, with Edit. Its
**collection** is the recordings a listener can play any time, on their own tab. **Words it uses** (what a step and a
group are called) can be changed after a cartridge is made, under Name and pace: headings change, ids don't.

**Two sides, and old addresses.** An open cartridge has a **Desk** side (write and arrange) and a **Record** side (read
aloud), switched at the top. Sacristan used to be at `sacristan/`; that address goes straight on to `make/` and is kept
for good, because bookmarks and older READ ME FIRST files point there. Beside it, `sacristan/classic.html` is the studio
exactly as it was before the two sides, frozen as a way back. It reads and writes the same folders. Never edit it.

**Spoken straight into a collection.** **Record something new** saves a recording that has a name and a place but no
file yet (`draft` in `cartridge.json`), with its words, if any. It's read on the same Record screen as a script, a part
at a time, and its takes are kept in `takes/<its id>/`. When every part has a kept take they are joined, with the room's
own quiet between them, into one lossless file in `Recordings/`; from then on it's a recording like any other. Record it
again and there's a new file beside the first, under the same id. Code: `audio/studio/whole-voice.js`.

**Work made in Desk.** For a few days in December 2026 a separate app called Desk kept each work in a folder with a
`Sacristan.json`. Opening that folder offers to bring it in: a new cartridge is made in Studio with every take, picture
and page, checked byte for byte, and with the ids the Desk packed, so phones update in place. The old folder isn't
changed. Code: `audio/studio/desk-import.js`.

**Verger, the player.** A phone plays any well-formed cartridge, a step at a time. It has its own repo, served at
https://xyobro.github.io/verger/, and is pinned here as the `verger/` submodule, which Sacristan builds against.
Every day the newest Verger is tried here; it is pinned, and published with Sacristan, only when every check
passes. GitHub keeps it. Its own repo has its own checks before it publishes (`verger/test/all.js`). So Verger is at two
addresses. **/verger/ is the one to give people**, and the front page's Listen goes there. /sacristy/verger/ is the copy
Sacristan previews and opens, and stays for anyone who already has it. Each keeps its own offline copy (`sw.js`).

**Offline, and bad networks.** Each app's `sw.js` keeps the last good page and nothing else: a network's sign-in page, an
error, a redirect or a page cut short is recognised and passed over, and a silent network is waited for three or four
seconds. A page carries a mark its worker looks for; the tests fail if one is missing.

**Where a cartridge stands.** Beside its name, on Home and on its page: Draft, In part, Changed since packed, or Ready to
share. Only the last is green, and only when every recording is in the packed file and nothing has changed since. Code:
`standing` in `audio/studio/edition.js`.

**Your folders.** Scripts, recordings, finished MP3s and the packed `.verger.zip` files, in one folder of your own,
`Sacristy`, holding `Studio` and `Cartridges`. Only Sacristan writes to them, and only for something you press
(record, file, change, finish), besides keeping each READ ME FIRST current. No app update touches them. You keep them: it's the one folder to back up.

**Make a safe copy**, on Home, keeps both on a drive: the `Sacristy` folder, every file checked, and the apps
([RECOVERY.md](RECOVERY.md); code: `audio/studio/safecopy.js`). A copy of this repo on your laptop is another spare: open its `index.html` in Chrome with no internet; it links
to `make/index.html` and `verger/index.html`. Bring it up to date with `git pull --recurse-submodules`.

### The folders

    Sacristy/                               any name, any place; Sacristan makes it with Set up Sacristy
    ├── Studio/                             yours alone: don't share it
    │   ├── READ ME FIRST.txt               what this folder is; its first line is how Sacristan knows it
    │   ├── Inbox/                          new recordings, waiting to be filed
    │   │   ├── Filed/                      each original, moved here once its copy is in a cartridge and checked
    │   │   └── Left out/                   stretches of a split recording that went in no cartridge
    │   └── Sources/<cartridge>/            one folder per cartridge
    │       ├── cartridge.json, Source/     what it is, its scripts or plan (earlier versions in Source/Older versions)
    │       ├── takes/, Chapters/, Recordings/  the recordings themselves
    │       ├── Made by hand/               the signed record of how its recordings were made
    │       ├── Finished/                   the quality report, and for a cartridge of scripts its finished MP3s
    │       └── <title> - MP3s/             the same, as plain numbered MP3s for any player
    └── Cartridges/                         the one you share
        ├── READ ME FIRST.txt               for listeners, kept current by Sacristan
        └── <title>.verger.zip              each cartridge, ready for a phone

The first time, Sacristan's **Set up Sacristy** makes all three. After that, **Sacristy is the only folder anyone picks**:
Sacristan finds Studio and Cartridges inside it by what they hold (Studio's READ ME FIRST starts with the line
SACRISTY STUDIO), so a renamed one is still found. Nothing else goes in them: no app, no guide, no copy of code.

An older Cartridges folder that still holds the old app folders is turned away with a note to run
`tools/Tidy Cartridges.command` once, which moves files without deleting any and checks the count and size before
and after. Sacristan's one-time **Move** then brings Sources and Inbox out of it into Studio, copied and checked byte
for byte.

**Recordings already made** (family audio, game nights, talks) come in through `Inbox`. Drop them in (a folder of
them is a batch), open Sacristan's Inbox, and File each one: Sacristan copies it into the cartridge's `Recordings/`,
reads the copy back to check it, saves `cartridge.json`, then copies the original to `Inbox/Filed/`, checks that
too, and only then takes it out of the Inbox. Nothing is deleted. A recording's title and date come from its file
name (`2026-12-10 First snow.m4a`), and it goes in the collection under its year unless you name a section. Such a
cartridge keeps everything in one file, `cartridge.json` version 2 (see `cartridges/README.md`). It opens on its own
page, laid out like every cartridge's: Name and pace, The path, The collection, The library and Recordings. Cartridges of
scripts, readings and workouts keep their own files and screens.

**A recording's words** can be written down by Sacristan, on the computer: in the Inbox, press **Write down the
words**. The first time, Chrome downloads the listener (a speech model, up to 560 MB) and keeps it; after that it
works with no internet, and the recordings never leave the computer. Each recording's words are saved as a plain
`.txt` beside it, with the same name, and go with it when it's filed. That text file is the whole arrangement:
words typed by hand, or made by any other program, count the same, and nothing needs the listener. A long recording
is heard in pieces of about ten minutes, so it can be stopped and picks up where it left off. Sacristan never
writes over a words file, so corrections made by hand stay. The engine is kept unchanged in `sacristan/listen/`.

**Sorting with an LLM.** The Inbox's **Sort with an LLM** card copies one prompt: the rule for joining a cartridge
(same listeners and reason, same way through, same title; when unsure, a new one), every cartridge with its brief,
and each recording's words. Paste it into any LLM and paste its whole answer back. Sacristan checks every line, and
each recording then shows what was proposed: its cartridge and section and a title, a new cartridge (with its shelf
and brief), or Keep for later. **File them** files the whole ones. Nothing moves before that, and **Change** on any
one opens File it… with the proposal filled in. A cartridge that had no brief gets the one the LLM wrote; a brief you
wrote is never replaced. A recording that holds several things is split: **Find the pauses** moves each cut to the
longest pause near where the LLM put it (▶ Hear it plays five seconds either side, and a cut can be moved by
typing a time), then **Split it and file the parts** makes each stretch a lossless FLAC piece, reads it back and
checks it against the original sample for sample, and only then files it, with its own words. What's left out goes
to `Inbox/Left out/`, the original to `Inbox/Filed/`. When the first answer only says a recording holds several
things, its row has **Copy its whole words**, a second prompt with all of them. The answer's shape is in
`audio/studio/sort.js`. None of this needs an LLM: File it… does the same by hand.

**Getting around.** Every screen but Home opens with the same line at the top: the way there from Sacristan, as
names (Sacristan › Game nights › Inbox). The last name is where you are, in black; each name before it
goes back there, in red. So Sacristan always goes home, and the name just before this screen is always one step
back. The way is the way you came: the Inbox opened from a cartridge reads Sacristan › Game nights › Inbox. The
browser's Back button takes that same one step and stops at Home. While leaving would lose something (a take
recording, Finish running, a change being saved), the line says why instead of going. Home has **Continue** back to
the open cartridge; going home puts the mic down, so the next recording starts with the mic checks. The quality
report opens in its own tab, with **‹ Back to Sacristan** at its top. Code: `audio/studio/nav.js`; a screen with no
way back fails `test/nav.test.js`.

**Help, and the maker's checklist.** Every director's view ends its left-hand list with **Help**: how the screen
works (top bar, list, page), what each place holds, and the common questions, folded and marked Optional. Each place
itself says one guide line, ending in **More in Help**, then its parts marked Core or Optional. For a cartridge made
from recordings, Help also holds the **maker's checklist** (Brief › Path › Around each step › Collection › Check › Finish
and pack, one line lit), and the lit step shows as one small red **Next** line under its place in the list. Code:
`audio/studio/director-help.js`.

**Shaping with an LLM.** **Shape it with an LLM** (under **Bring in from outside**, at the foot of the
cartridge's list, or the button on Help's maker's checklist) copies one prompt: how a cartridge works and its usual patterns, the cartridge as it stands, and each recording by id with its date, length
and opening words. Paste the whole answer back and Sacristan checks every line and lists what changes before
anything is saved; **Use it** saves it, with the earlier file kept. The answer can set the name, shelf and brief, the
path (parts, steps, aims, readings, pages with guided moves, questions, links) and the shelf (sections, items, doors,
Start here), library pages and recording titles. Ids are kept, so places on phones hold; a brief you wrote is never
replaced, and what's written around a step stays unless the answer names it. Everything it makes can be changed by
hand afterwards: a step's pages with their moves, and which library pages a step points to, are edited on The path.
The answer's shape is in `audio/studio/shape.js`.


## Pictures

Every kind of cartridge can carry pictures, chosen on its **Pictures** page: by hand, or with an LLM's suggestions.
They come from Wikimedia Commons, public domain or CC0 only (**Get the pictures** turns anything else away with the
reason), and are kept in the cartridge's `Source/pictures.tsv` and `Source/Pictures/`. Packing puts them in the
cartridge as `pictures/<id>.jpg`. On the phone a picture shows at the top of its item's page, in the player's circle
and on the lock screen. How each kind uses them is in `cartridges/README.md`, Pictures. Code:
`audio/studio/pictures.js` (pure) and `pictures-studio.js`.

## Made by hand: the record of how recordings were made

As you record, Sacristan keeps a signed record of how each recording came to be, so anyone who gets a cartridge can
see it was read aloud by a person, not made up by a machine. Nothing about recording changes: you still press the
space bar, and the record is written in the background.

**What it writes.** One plain text file per cartridge, `Studio › Sources › <cartridge> › Made by hand ›
log.jsonl`, one line per thing that happened: the room tone at the start of a sitting, each take as it's saved
(when it started and stopped, the input's name, the words it reads and a print of its sound), each take set aside,
each step started over, what Finish did to make the MP3, and each packing. Every line carries the SHA-256 of the
line before it and an ECDSA P-256 signature from a key made once in Sacristan's browser, which can't be copied out.
Change, add or drop one line and the record no longer checks out.

**What travels.** When a cartridge is packed, its `.verger.zip` gets a `Made by hand/` folder: `log.jsonl`,
`key.txt` (the studio key's public half and its number) and `How this was made.txt` (the same in plain words).
A few kilobytes. Verger stores them with the rest and plays the cartridge exactly as before.

**Checking it.** [How this was made](https://xyobro.github.io/sacristy/check/) (`check/index.html`, built from
`audio/studio/check.src.html` by `audio/studio/build_check.py`) reads a cartridge in the browser, checks every
line, hashes every recording and says which ones the record covers. Nothing leaves the computer.
On a phone, Verger's **Cartridges › How this was made** (shown only when the cartridge carries a record) checks
every line and signature and says what the record shows; it doesn't hash the recordings, which is too heavy for a
phone, so matching each one stays on the check page. Verger keeps its own copy of the check, and
`audio/studio/test/verger-record.test.js` makes sure the two always agree.

**What it shows, and what it doesn't.** A record that checks out shows each recording came in live through the
named input, at the times written, with nothing changed afterwards but Finish's cleaning. It can't prove whose
voice it is, or what was in front of the input: a computer can play a made-up voice into an input. A key proves
only "the same studio"; to tie it to a person, the maker shares the key's number (it is in
`key.txt`), if they choose. A new browser or computer makes a new key, and the record says so with a new key line.

**What it doesn't cover.** Only recordings made in Sacristan since the record began. A cartridge with no record
(older takes, or recordings brought in from elsewhere) packs exactly as before, with no `Made by hand/` folder; a
recording finished from takes made before the record began is listed as such.

**Built to grow.** Each line also says what Content Credentials (C2PA) call it (`c2pa.created` with
`digitalCapture` for a take, `c2pa.edited` for Finish, `c2pa.published` for packing), so the record can be carried
into signed C2PA manifests inside the MP3s later, or tied to a person through a public key. Code:
`audio/studio/madebyhand.js` (the record, pure) and `madebyhand-studio.js` (keeping it as you record). A new Finish
version needs its plain-words line in `RECIPE`; `test/madebyhand.test.js` checks it.

## How a change reaches you

1. A change is pushed to `main` (or, each morning, a newer Verger is found).
2. GitHub runs every check (`tools/test.sh`, then `tools/release-journeys.js` in Chrome, from
   `.github/workflows/publish.yml`).
3. Only if all of it is green: a newer Verger is pinned, and the site is published to GitHub Pages.
4. The next time Sacristan opens with internet, it is the new version. Your cartridges are not touched.

If a check fails, nothing is published and the site keeps the last version that passed. The run shows red in the
repo's Actions tab.

One-time setting, in the repo on GitHub: **Settings › Pages › Build and deployment › Source: GitHub Actions**.

## What's here

| Folder | Holds |
|---|---|
| `README.md` | The short tour GitHub shows |
| `docs/` | This page, [the finish line](FINISH-LINE.md), [keeping a copy safe](RECOVERY.md), [Organize my recordings](ORGANIZE.md), and the README's picture |
| `index.html` | The front page: opens both apps, and what it all is (edited by hand) |
| `reference.html` | The guide: every task, step by step (edited by hand) |
| `shots/` | The pictures on the front page and in the guide, taken from the real apps by `tools/pictures.js` |
| `make/` | Sacristan, built (`index.html`, never edit it by hand), with its service worker |
| `sacristan/` | The old address: goes on to `make/`. `classic.html` is the earlier studio, frozen |
| `check/` | How this was made, built (`index.html`, never edit it by hand): reads a cartridge's Made by hand record |
| `sw.js`, `guide.html` | Left for old links: `sw.js` retires the service worker from when Sacristan lived at the top; `guide.html` and `make/guide.html` send you to the guide |
| `audio/studio/` | Sacristan's source: the page (`sacristan.src.html`), the cartridge reader, Finish, the readings studio, the director's view, and the tests |
| `audio/pipeline/` | The same finishing in Python, for batch rebuilds, checked against the page |
| `cartridges/` | What a cartridge is and its formats, a prompt for drafting one with an LLM, and two small examples |
| `pack/` | Packs a cartridge from the command line, the backup for Sacristan's Finish |
| `folder/` | The two `READ ME FIRST` files Sacristan keeps, one in Studio and one in Cartridges |
| `tools/` | `test.sh` (every check), `release-journeys.js` (every job, start to finish, in real Chrome), `Tidy Cartridges.command` (one-time clean-up of an older Cartridges folder; Sacristan's Move then does the rest), `Make readable copies.command` (Mac helper, a backstop for a recording Sacristan can't open) |
| `sacristan/listen/` | The listener that writes down a recording's words, kept unchanged (see its `README.md`) |
| `verger/` | The player, as a submodule |

## Building and testing

    git clone --recurse-submodules https://github.com/xYoBro/sacristy.git
    npm ci --ignore-scripts
    python3 audio/studio/build.py        # writes make/index.html; commit it with the change that caused it
    python3 audio/studio/build_check.py  # writes check/index.html, the same way
    tools/test.sh                        # every check; GREEN or RED at the end
    CHROME=/path/to/chrome node tools/release-journeys.js   # every job, from nothing to playing

The tests run on public fixtures in `audio/studio/test/fixtures/`: a long daily course with its words scrambled,
and a readings cartridge. To run them on real cartridges, point `SACRISTY_FIXTURES` at a folder holding your own
`course/` and `readings/` (with `readings-files.txt` for the full plan check). `tools/golden.txt` records how the
fixtures read and pack; after a change you meant to make, `tools/test.sh --approve` writes it again. Verger's
screen and phone tests need Chrome and run on their own (`verger/test/look.test.js`), and so does the listener's
(`CHROME=<path> node audio/studio/test/listen-chrome.test.js`, after `npm install puppeteer-core`).

## How the pages are set

The front page and Sacristan share one way of setting things, taken from how the best tabletop rulebooks and
old hand-lettered books teach a system without a teacher in the room:

- **Red is what you do; black is what it means.** Buttons, steps, what to press, and reading notes are red, as rubrics
  were in old manuscripts. Everything else is black. Red means nothing else (warnings and progress use other colors).
- **Core first, reference folded.** What everyone needs, in order, is open; the rest is behind a fold marked
  Optional, and can be skipped.
- **Find it by what you want to do.** Procedures start from the situation ("When you want to record"), not from the
  app's parts.
- **A loop is drawn as a loop.** The system is four steps round a circle (write, read aloud, finish, listen), with the
  Cartridges folder at the middle; a session in Sacristan shows its redo going back.
- **One idea to a section, with room around it.** Large serif heads, short lines with a bold lead-in, wide margins.
  Nothing on a screen that isn't needed there.
- **One way to get around.** The same line at the top of every screen says where you are and goes back, in the
  same place and the same words, as a book's running head does.
- **Words.** "Material" is whatever a cartridge holds; "recording" means audio and nothing else; "step" is one
  unit of it. Never "content".

Verger keeps its own look, which its screenshot tests hold in place.

## Credits and license

Made by xYoBro and Claude. Free, and always will be. If it helped you and you'd like to say thanks, [a tip on Ko-fi](https://ko-fi.com/xyobro) helps pay for the tools it's built with.

MIT, with no warranty (see `LICENSE`). The bundled MP3 encoder, lamejs, is LGPL-3.0 and ships unchanged, and the
Apple Lossless decoder in `media.js` is translated from Apple's (Apache-2.0): `audio/studio/vendor/README.md`.
Transformers.js (Apache-2.0) and ONNX Runtime Web (MIT) ship unchanged in `sacristan/listen/` (see its `README.md`).
