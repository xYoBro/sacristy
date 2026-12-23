# The finish line

What Sacristy has to do to count as finished, and the test that proves each part. A change that makes one of these
untrue isn't finished, whatever else it adds.

## The promise

Someone with no technical knowledge can make a cartridge from nothing, in their own voice, and hand it to someone they
love. That person plays it a step at a time, for years. Neither of them ever loses a recording or a place.

## One studio

There is one studio, Sacristan, at `make/`. It has two sides: **Desk**, where a cartridge is written and arranged, and
**Record**, where it's read aloud. Everything is made, opened, changed and packed there.

| Job | Proved by |
|---|---|
| Set up from nothing, and find the work again after a break | `tools/loops.js`, `folders.test.js` |
| Write a script, read it aloud, keep or redo, finish, pack | `playback.test.js`, `director.test.js`, `tools/loops.js` |
| Record something new straight into a collection, and record it again | `tools/voice-journey.js`, `whole.test.js` |
| Turn a book already read aloud into a reading plan and a shelf of books | `readings-studio.test.js`, `tools/update-journey.js` |
| File loose recordings from the Inbox, by hand or with help | `sort-studio.test.js`, `organize-studio.test.js`, `tools/organize-smoke.js` |
| Make workouts, with rest pages | `workouts-studio.test.js`, `tools/loops.js` |
| Add pages, questions and pictures | `director.test.js`, `pictures-studio.test.js`, `tools/loops.js` |
| Carry the signed record of how it was made, and check it | `madebyhand.test.js`, `check.test.js`, `verger-record.test.js`, `tools/voice-journey.js` |
| Hear the packed copy in Verger with one press | `tools/loops.js` |
| Open any kind made in the studio as it was before (Classic Studio), change it, pack it | `tools/update-journey.js` |
| Bring in a work made in the short-lived Desk, with every take | `desk-import.test.js`, `tools/desk-import-journey.js` |
| Make a new cartridge from only a finished `.verger.zip` | `tools/loops.js`, `catalog.test.js` |
| Tell a draft from one that's ready to share, at a glance | `tools/standing-journey.js`, `tools/edition.test.js` |
| Keep a checked copy of everything on a drive, and bring it back on a new computer | `tools/safe-copy-journey.js`, `safecopy.test.js` |

## What an update may never do

Listeners are often children, on phones nobody will debug. So:

| Rule | Proved by |
|---|---|
| A cartridge's id, its days' ids and its recordings' ids stay the same through any edit | `whole.test.js`, `director.test.js`, `tools/update-journey.js` |
| Days done stay done, the day lock holds, and the place in a recording is kept unless that recording itself changed | `verger/test/update.test.js`, `tools/update-journey.js` |
| Cartridges packed by any earlier version still open | `verger/test/`, and the frozen earlier studio in `tools/update-journey.js` |
| A new copy goes in whole or not at all | `verger/test/storage.test.js` |

## What may never be lost

| Rule | Proved by |
|---|---|
| No original, take or earlier version is deleted or written over | `tools/update-journey.js` compares every file by its bytes |
| A file brought in is copied and read back before the original moves, and the original is kept | `sort-studio.test.js`, `tools/loops.js` |
| A full disk, a folder Chrome may no longer write to, or a tab closed midway: it says so in plain words, what was there is still there, and it carries on afterwards | `tools/failure-journey.js`, `tools/voice-journey.js` |
| A damaged, cut short or wrong ZIP is turned away and leaves nothing behind | `tools/failure-journey.js` |
| The last good packed copy survives a failed pack | `tools/failure-journey.js` |
| A safe copy never changes Sacristy, never loses what it replaces, and never says it's finished when it isn't | `tools/safe-copy-journey.js` |
| The last good apps still open, promptly, whatever a network does: a sign-in page in their place, an error, a page cut short, silence | `tools/offline-journey.js`, `verger/test/offline.test.js` |
| The apps can be kept without this site: one download, unpacked and compared at every publish | `tools/preserve.py` |

## How it should feel

- A listener only ever sees Verger. Nothing in it names the studio or leads there (`verger/test/phone.test.js`).
- A person who has never seen it can always tell what to press next. One main button on each screen.
- Every step an AI can help with has a way to do it by hand, put first.
- Any faith or none, any family, any use: examples, help and guides stay neutral. The names stay.
- It says "material" for what a cartridge holds, and "recording" only for sound.
- What went wrong is said in a sentence a person can act on, never in the browser's own words (`sayWhy`).

## Why it's built this way

**One engine, not two.** Sacristy 2.0 had two studios: Desk, new and good to look at, and Classic Studio, which could do
everything. The choice was to add Classic's abilities to Desk, or give Classic Desk's looks and its best ideas. Classic's
engine had 1,100 checks behind it, already read every existing cartridge, and had finished real recordings. Rewriting it
on Desk's storage would have put every recording and every listener's place through a conversion for no gain a person
could see. So the engine is Classic's, unchanged in how it reads, finishes and packs; the look, the Desk and Record
sides and speaking straight into a collection came from Desk. Works made in Desk are brought in once, take by take.

**The old studio stays, but nobody is sent to it.** `sacristan/` goes straight to `make/`. `sacristan/classic.html` is
the earlier studio exactly as it was, frozen: a way back if a cartridge ever won't open, and what the update test makes
its "before" cartridges with. It reads the same folders. Don't edit it.

**A new title rewrites the tag, not the sound.** Titles are part of an MP3's tag. Finishing a recording again because
its name changed took hours on a long book, so a rename now rewrites only the tag.

**Long spoken recordings are kept as WAV.** Under twenty minutes a recording is saved as FLAC. Longer ones are written
a piece at a time as 24-bit WAV, the same sound, because an hour of audio doesn't fit in memory at once.

## What tests can't prove

These need a person, a real device, or real recordings. They were not checked by the tests above.
[The phone test](PHONE-TEST.md) walks through the ones that matter most, in about twenty minutes.

- An iPhone or iPad with the screen locked, a call coming in, or Bluetooth dropping.
- An Android phone's own Back button. (Tested in Chrome's own history, not on a phone.)
- A real microphone, and whether the finished sound pleases the ear.
- A real folder in iCloud Drive, where files can be away in the cloud, and a real drive on a cable.
- Chrome's built-in model, and suggestions from Claude with a key.

## Before each release

1. `tools/test.sh`, then `CHROME=/path/to/chrome node tools/release-journeys.js`. GitHub runs both again on every push
   to `main`, and publishes only if both are green.
2. For anything new: name the screen it starts from, what it saves, the way back and how to undo it. Add its outcome to
   `tools/release-journeys.js`, so a control that disappears fails the release.
3. If a screen changed, run `tools/pictures.js`, look at each picture, and check the guide still says what's there.
4. Ask someone who didn't write it to look for what's wrong with it.
