# Cartridges

A cartridge is one thing to go through: its material, its recordings, and the one file Verger plays
(`<title>.verger.zip`, the cartridge packed for the phone). **+ New cartridge** on Sacristan's Home starts any of
four kinds, and each has its section below:

- **Words you write, then read aloud** (scripts): the path just below, then [cartridge.json](#cartridgejson) and [scripts.txt](#scriptstxt).
- **A book you've already recorded** (readings): [Readings](#readings-recordings-made-before-sacristan).
- **A training program** (workouts): [Workouts](#workouts-training-days-made-from-a-lifting-program).
- **Recordings you already have** (family audio, game nights, talks): [Recordings](#recordings-one-file-for-everything-cartridgejson-version-2).

Every kind can carry [pictures](#pictures). `example/` holds an introduction and two days: the smallest cartridge
of scripts that works.

## The path

1. **Write** `cartridge.json`, and `scripts.txt` in its `Source` folder, in a new folder in
   `Studio/Sources`. **+ New cartridge** on Sacristan's Home makes both and opens the first step to write;
   or write them by hand, or with an LLM ([WRITE-WITH-AN-LLM.md](WRITE-WITH-AN-LLM.md)).
2. **Open** it in Sacristan (https://xyobro.github.io/sacristy/make/, or `make/index.html` in your copy of this repository, in Chrome): press **Open my folders**, pick your Sacristy folder, then pick the cartridge. It checks the
   cartridge as it opens: anything that must be fixed (two steps with one number, a heading it can't read, a
   step with nothing to say, two silences in a row) is listed, and it won't record until it's fixed.
   For the full report, with what's worth a look too (timing, a missing aim, a part too long to read in one
   take): `python3 audio/pipeline/course_data.py <cartridge folder> --check`.
3. **Record and Finish** in Sacristan. Takes save into the cartridge's `takes/`; Finish writes each step's
   MP3 into its `Finished/` and packs the cartridge for Verger, `<title>.verger.zip`, at the top of the Cartridges folder.
4. **Play** the zip in Verger on the phone.

Edit a cartridge any time on its own page in Sacristan, the **director's view**, which opens when you open the cartridge: every step by group,
each piece in place (what it's for, the recording part by part, what's around it, notes for you), and steps
added, moved or removed. Every change is checked before it's saved; the earlier `scripts.txt` is kept in
`Source/Older versions`. When a recorded part's words change, that part alone is marked to record again, and
its old take stays beside it. Moving a step takes its takes and MP3 with it; removing one sets its takes aside
in `takes/Set aside`, never deleted. Editing the text files by hand still works: Sacristan reads the folder
fresh each time it opens, and a step whose script changed after it was recorded says so. But a hand edit that adds
or removes a part in a recorded step leaves its takes under the old part numbers, so for that use **Bring in from
outside** (at the foot of the list on the left, above Help): choose the edited `scripts.txt` (and `library.json` with it, to replace the library
too) and press **See what it changes**. Sacristan checks it, lists step by step what it changes and how many parts each recorded step will need,
and saves nothing until **Bring it in**. Then each step follows the one with the same number, and each recorded
part follows its words (`Director.bringIn`), like any change made in the view.

Nothing else changes per cartridge: the code reads everything below.

## Folder

    Studio/Sources/<name>/
    ├── cartridge.json    what the cartridge is and what it calls things
    ├── Source/
    │   ├── scripts.txt   every step's script
    │   ├── library.json  optional: reference pages (set texts, how-tos), in Verger's library format
    │   ├── pages/        optional: a step's own pages and their pictures, written in Sacristan or by hand, for @page
    │   ├── Older versions/  earlier scripts.txt, kept by the director's view at every change
    │   ├── <bible>.tsv   optional: a verse-numbered text, for a reading panel per step
    │   └── pictures.tsv, Pictures/  optional: the cartridge's pictures (see Pictures)
    ├── takes/            Sacristan's raw recordings: the kept take per part, as FLAC, once a step is finished
    ├── Made by hand/     the signed record of how each recording was made, packed into the cartridge
    ├── Finished/         the MP3s and Quality report.html
    └── <title> - MP3s/   the same MP3s, numbered in folders, for any music player

Sacristan writes the packed cartridge, `<title>.verger.zip`, to the top of the `Cartridges` folder, and the same MP3s
as numbered folders to `Studio/Sources/<cartridge>/<title> - MP3s/`, beside the recordings they came from.
Each build replaces the file in place, then removes older copies of the same cartridge beside it: the old short name
(`EX.verger.zip`) and numbered copies iCloud or Finder leave ("BIB.verger 2.zip"). The extension stays `.verger.zip`
on purpose: every computer opens a zip, and a phone's file picker only offers types it knows. Verger knows a
cartridge by the `id` inside, so the file name can change without losing anyone's place.

Paths in `cartridge.json` are relative to the folder (`"scripts": "Source/scripts.txt"`).

## cartridge.json

```json
{
  "cartridge": 1,
  "id": "short-pause",
  "code": "SP",
  "title": "A Short Pause",
  "narrator": "Your name",
  "language": "en",
  "genre": "Spoken Word",
  "pace": "free",
  "scripts": "Source/scripts.txt",
  "words": { "step": "Day", "steps": "Days", "group": "Week", "groups": "Weeks" },
  "intro": "Before you start",
  "end": { "title": "That's the week.", "text": "Every day is still here." },
  "bellSeconds": 6,
  "kbps": 64
}
```

| Field | | |
|---|---|---|
| `cartridge` | required | Always `1`. |
| `id` | | The cartridge's id in Verger. Letters, digits, `-`. Defaults to the code in lower case. Never change it once people use it: Verger keeps their place by it. |
| `code` | required | 2 to 4 capital letters. Starts every file name and id (`SP-D01`). |
| `title` | required | The album name in every MP3, the cartridge's title in Verger, and its file name (`<title>.verger.zip`, characters no computer allows taken out). |
| `narrator` | | The voice. Written as the MP3's artist. |
| `language` | | Two-letter code (`en`). Written as the MP3's language. |
| `genre` | | Default `Spoken Word`. |
| `pace` | | `daily`: one step a day, the next opens tomorrow. `free` (default): all open. |
| `seek` | | Whether a listener can drag around Verger's circle to go back and forward, and skip ahead. `nowhere`: heard straight through (going back 15 seconds still works). `anywhere`: free to move. `shelf`: only on a reading cartridge's Books tab, while each day is heard through. Default: heard straight through for a daily pace, free for any pace, and `shelf` for a reading cartridge. Set it under **Name and pace** › Moving through. |
| `scripts` | required | The scripts file. |
| `library` | | The file of reference pages (`"Source/library.json"`), a Verger `library` array. A step's `@guide` links to one by id or title. |
| `bible` | | A verse-numbered text, such as a scripture or a classic (`"Source/<bible>.tsv"`), tab-separated, one verse a line: `book, abbreviation, book number, chapter, verse, text`. With it, each step's `@lectio` becomes a reading panel. The key keeps its first name; any text in this shape works. |
| `words` | | What things are called: `step`, `steps`, `group`, `groups`, `library`, `libraryTitle`. Defaults: Step, Steps, Section, Sections, Library. Sacristan and Verger use these words everywhere they'd say "day" or "stage". The `step` word is also how headings are read (`=== DAY 7` is step 7 when `step` is `Day`). They can be changed later, under **Name and pace › Words it uses**: the headings change with them, and ids and folders keep their first letters (kept as `idLetters`), so recordings stay put and phones keep their place. |
| `intro` | | The label for a step 0 (an introduction before step 1). |
| `readingPanel` | | `{title, moves, end}`: the reading panel's name and its guided steps, like Read, Stay, Speak, Rest. |
| `afterPanel` | | The name of the questions panel. Default `Afterwards`. |
| `end` | | `{title, text}` that Verger shows when every step is done. |
| `shelf` | | A word or two for the kind of cartridge, like Family, Stories, Training or Faith, or a shelf of your own (see Verger's FORMAT.md, "Shelf names"). A phone holding cartridges on two or more shelves groups them by it; set it under **Name and pace** › Shelf. |
| `prayers` | | Openings of set texts said the same way each time (a prayer, a pledge, a poem known by heart). A line that starts with one is marked for the narrator. |
| `levelCheck` | | The line Sacristan asks the narrator to read for the level check. Default: the opening of step 1's longest part. |
| `bellSeconds` | | How long each bell rings. Default 6. |
| `kbps` | | MP3 bit rate. Default 64 (mono speech). |

## scripts.txt

Plain text, one step after another. Blank lines don't matter.

    === DAY 1 | Arriving | Week 1: Beginning | 2
    @aim Sit down and stay for one minute.
    @reflect What pulled at you to get up?|What was it like to stay?
    * bell
    Day 1. Arriving.
    Sit where your back can be straight without straining. Let your hands rest.
    ~ 0:10
    Today has one task: stay.
    ~ 1:00
    Carry this into your day: you showed up.
    * bell

**Heading:** `=== label | title | group | minutes`

- `label`: `DAY 7` (the `step` word and a number). Anything else, like `BEFORE DAY 1`, is the introduction, step 0.
- `title`: the step's theme, a few words.
- `group`: `Week 1: Beginning` (any word, the number, a colon, the name). The introduction can leave it blank-ish (`Orientation`) and files with the first group.
- `minutes`: how long the step should run. `--check` holds the script to it (within 20%, at 130 words a minute).

**Fields** (any order, right after the heading):

| | |
|---|---|
| `@aim` | One sentence: what the step is for. Shown in Verger and written into the MP3. Required. |
| `@reflect` | Questions for afterwards, separated by `\|`. |
| `@lectio` | A passage in the cartridge's verse-numbered text (`Gita 2:47`, `Mark 4:35-40`), when it has a `bible`. |
| `@sources` | What the script quotes, for the record. Not shown. |
| `@guide` | A library page to link from the step, by id or title. Several: `@guide Rosary\|Confession`. |
| `@carry` | A line to carry into the day, if you want it kept apart from the script. |
| `@text` | For a step to **read** instead of record: one paragraph per `@text` line. A step with `@text` and no script has nothing to record; Verger shows the words and a Done button. |
| `@page` | A page of the step's own, from `Source/pages`: `@page How to sit.md`. Its first `# heading` is its name; pictures beside it (`![A chair](chair.png)`) go into the cartridge with it. Add `\| after` to the one page that opens when the recording ends, in place of the questions. Pages are written the way Verger's own tools read them (`tools/pages.js`). |
| `@note` | A reading note for the narrator (`Heli is said HEE-lye.`). Shown in Sacristan only, and changing it doesn't mark the step as changed. |

**The script:**

| | |
|---|---|
| `* bell` | A bell. |
| `~ m:ss` | A silence that long. |
| any other line | Spoken, one sentence or a few. Text in `"double quotes"` is a quotation, shown in Sacristan as such. |

Every run of spoken lines between two bells or silences is one **part**: one take in Sacristan.
That's why every edit falls inside a silence, where it can't be heard. Keep a part under about 140
words so it can be read cleanly in one go; break a long one with a short `~ 0:03`.

The step's **version** is a hash of its text (notes left out). When a script changes after it was
recorded, Sacristan says so.

## What Finish writes into every MP3

Title, album, artist, album artist, track (`7/90`), disc number (`1/9`, the group; the MP3 tag's own name), grouping, genre, year,
language, length, encoder, the aim (comment), the whole script (lyrics), and these named fields:

| | |
|---|---|
| `CARTRIDGE`, `STEP_ID`, `SCRIPT_VERSION` | Which cartridge, which step, which script it was read from. |
| `RECORDED`, `FINISHED` | When the kept takes were recorded (a date, or a range), and when it was finished. |
| `LOUDNESS_LUFS`, `REPLAYGAIN_TRACK_GAIN`, `REPLAYGAIN_TRACK_PEAK` | Its loudness, for players that even out volume. |
| `TIMELINE` | Where each bell, spoken part and silence falls, in seconds: `[{"k":"bell","at":0.75,"s":6},{"k":"voice","part":1,"at":6.75,"s":9.61},{"k":"quiet","at":16.36,"s":9.4},…]`. |

The packed cartridge gets the same facts per step under `recording` (`seconds`, `recorded`, `finished`,
`loudnessLUFS`, `timeline`), and the cartridge's `narrator`, `language` and `genre` under `meta`.
Verger ignores what it doesn't use yet, so a player can grow into them.

## Readings: recordings made before Sacristan

Some cartridges are recordings that already exist, read along a plan, such as a long book, a set of
classics or a scripture read over a year. There is no mic and no takes. `cartridge.json` has a `readings` section in place of
`scripts`, and Sacristan opens it on one screen with one button, **Finish and pack**.

    Studio/Sources/A year of classics/
    ├── cartridge.json    with "readings": where the recordings and the three lists are
    ├── Source/
    │   ├── books.tsv     the books in order: name, how the files name it, how the plan names it, section, chapters
    │   ├── plan.tsv      one line a day: day, period, readings ("Moby-Dick 1-2; Walden 1"), a question for afterwards
    │   ├── splits.tsv    chapters the plan reads over two days: verse count, and optionally where to cut (m:ss)
    │   └── lists.tsv     optional: the lists that open the shelf, one entry a line: list, title, readings
    ├── Chapters/         the recordings, one file per chapter, in any folders ("Moby-Dick 1.m4a", "Walden 2_1-7.m4a")
    ├── Finished/         finished.json (what's done) and Quality report.html
    └── <title> - MP3s/   every chapter as a plain MP3, by book, and a playlist a day in The Year/

```json
"readings": {
  "recordings": "Chapters",
  "books": "Source/books.tsv", "plan": "Source/plan.tsv", "splits": "Source/splits.tsv",
  "lists": "Source/lists.tsv",
  "shelfWord": "Books", "shelfTitle": "Every book, any time",
  "translation": "Penguin Classics", "recorded": "2024",
  "moves": [["Recall", "Which word or line stays with you?"], ["Ponder", "Turn the question over."], ["Rest", "Sit quietly for a moment."]]
}
```

**Starting one.** Home › **+ New cartridge** › Start from: **A book you've already recorded**. Name it, choose the folder of
recordings, say how many chapters a day. Sacristan reads the books and chapters from the file names: "Moby-Dick 1" is
chapter 1 of Moby-Dick, "Bartleby" a book of one file, "Walden 2_1-7" verses (or paragraphs) 1 to 7 of a chapter
recorded in parts, "Moby-Dick 0_ Etymology" a prologue. Books go in the order their files sort, so number the folders
("01 Moby-Dick", "02 Walden"); a numbered folder above the books names a shelf section ("02 American Classics"). A file named any other
way is listed and left out; rename it and choose the folder again. The recordings are copied into `Chapters/` (the
folder chosen is never changed), with `Source/books.tsv` and a first `Source/plan.tsv` in book order, each book its own
period. Then change the days in the Director's view and Finish and pack.

**Finish and pack** finishes every recording once with `Finish.chapter` (the same cleanup as a recorded day, tuned
for a long reading: taps and handling trimmed, room tone evened, quiet strays in pauses taken out, -18 LUFS, peaks
under -3 dB), writes each as a plain MP3 in `Studio/Sources/<cartridge>/<title> - MP3s/<NN Book>/`, adds a playlist a
day in `The Year/`, then packs `<title>.verger.zip` with two doors: the days, one a day in the plan's order (each
day plays its readings in a row, then a short guided panel with that day's question; its steps are the cartridge's
`readings.moves`, e.g. Recall / Ponder / Rest), and
the **Books** shelf, where any book plays any time and keeps its own place.

**The days** are made in the same **Director's view**. On the left, the days by period; click one to see each
day's readings, what they play and its question. **Edit** changes a day's readings and question, checked as you type;
a change that would leave the plan needing a fix (a chapter with no recording, a reading it can't read) isn't saved.
New days go at the end (**+ Add Day N** under the last period) and only the last day can be taken out, so no phone's
day changes number. **+ New period** starts one after the last; **Start a new period here** splits one at a day; naming
a period like the one before it joins the two. They're kept in `Source/plan.tsv` (day, period, readings, question,
a tab between), the earlier file in Source › Older versions. **Name and pace** › Moving through sets how a listener
moves through it (`seek`).

**Ask an LLM.** **Bring in from outside** opens Write it with an LLM, which writes a prompt for questions for the days (a period's
or every day's), the whole plan again (say what to change, like "spread it over 90 days"), or a list for the shelf.
The prompt names every recording there is and the one shape to answer in. **Copy the prompt**, paste it into Claude or
any LLM, and paste its whole answer back. Every line is checked against the recordings as it's pasted; **Use it**
saves only an answer that plays, and keeps the earlier file in Source › Older versions.

**Lists** (optional). The shelf can open with lists before the books, like Favourites, Sea stories or Short reads. Make them in
Sacristan: on the cartridge's page press **+ New list** under The shelf, and add entries, each a title and its
readings as the plan writes them ("Moby-Dick 135", "Walden 2; Walden 18"). Each entry is checked against the recordings as
it's typed: what it plays, what isn't recorded yet, or why it can't be read. They're kept in `Source/lists.tsv` (list,
title, readings, a tab between), the earlier file in Source › Older versions. An entry plays the very same tracks as
its books and days, so a chapter heard anywhere is ticked everywhere; a divided chapter plays the pieces it covers.
Until a listener has played anything from the shelf, Verger opens it on **Start here**: the first entry of the
first list, so put the best way in at the top.

**Pictures** (optional). A reading cartridge can carry one picture for each book and one for itself, all by one artist
so they look like one set. Press **Pictures**, near the top of the list on the left: write the artist (say, Gustave Doré's
engravings) and **Copy the prompt** for an LLM, which suggests one public-domain picture from Wikimedia Commons for each
book, with a reason. Paste its whole answer back and press **Use these**; each book shows as a card to keep or
**Change** (paste another Commons page, or choose a picture from this Mac). **By hand**, at the bottom, walks through it
without an LLM. **Get the pictures** fetches only pictures marked public domain or CC0, and turns anything else away
with the reason. They're kept in `Source/pictures.tsv` (for, picture, file, why, artist, year, licence, source, focus)
and `Source/Pictures/`; pack the cartridge again to put them in it. On the phone a book's picture shows at the top of
its page, in the player's circle and on the lock screen; a book without one uses the cartridge's. A cartridge without
pictures looks exactly as before.

With lists, the shelf stands behind two doors, **Selections** (the lists) and **Every book** (the books in order),
each list or group of books folded to one row. A chapter recorded in pieces counts as one chapter there.
To change them, open **Name and pace** › **The Books tab**: which door comes first, each
door's name, or **One list** (no doors, everything open). It's kept in `cartridge.json` as `readings.doors`, where the
words a door counts its rows in can be changed too:

```json
"doors": [ { "holds": "lists", "title": "Selections", "item": "reading", "items": "readings" },
           { "holds": "books", "title": "Every book", "item": "book", "items": "books" } ]
```

`"doors": false` is one list. Left out, it's the two doors above.

When the top says **Update the cartridge**, press it: nothing is finished twice, the cartridge is only packed again.

- The recordings are only read. A recording is finished again only when its file changes (new size or date), when
  its cut in `splits.tsv` changes, or when its MP3 goes missing. **Stop for now** keeps everything done so far.
- A chapter read over two days is cut at the longest pause near where the verses divide (by the verse count, in
  proportion). The quality report lists each cut with the verse to listen for. To move one, write the moment in
  `splits.tsv`'s last column and press Finish and pack again.
- A file that won't open is named in the result and the report, with the reason read from its bytes (empty, never
  finished saving, another codec); the rest still packs. Apple Lossless (as Voice Memos saves) Sacristan reads
  itself (`audio/studio/media.js`, a port of Apple's own decoder, checked sample for sample). A frame it can't read is left silent for its own length (about a tenth of a second)
  and the report says where, so you can listen there; a file that's mostly unreadable fails with its reason. For a file the Mac can
  open but Sacristan can't, `tools/Make readable copies.command` (in your copy of this repository) writes a 24-bit WAV
  at `<cartridge>/Readable copies/<same path>.wav`, and Finish uses it. The recording itself is never touched.
- A recording over 20 minutes (a game session of hours, say) is read from its file and finished two minutes at a
  time, never held whole, so it fits in the computer's memory: the same recipe and loudness, joined into one MP3 with
  no seam (`Finish.long`; `test/long.test.js` holds it to the whole-recording recipe). It takes a while, about a tenth
  of the recording's length; the line under the bar says how far it has got.
- What the quality report flags (checks version 2): clipping only at 100+ full-scale samples; "may be cut off" only
  when a sustained sound (300 ms+, mostly 12 dB over the room, peaking 25 dB over it) runs into the end, so a phone's
  stop tap doesn't count; a noisy room only above -40 dB before cleaning; MP3 peaks only above -1 dBTP (the master is
  held at -3.2 dBTP, and MP3 encoding overshoots by 1 to 2 dB, which is normal; AES TD1008 gives -1 dBTP for lossy
  files). Older entries are re-judged on the next run without finishing them again.
- Tests: `node audio/studio/test/readings.test.js` (the plan and the files) and, with jsdom,
  `node audio/studio/test/readings-studio.test.js /tmp/S.html` (the screen, end to end, with stand-in audio).

## Pictures

Every kind of cartridge can carry pictures, all by one artist so they look like one set, and every kind has the same
**Pictures** page, near the top of the list on the left (for workouts, the **Pictures** button on its screen). A
course gets one picture for each stage, shown in the circle while each of its days plays; a reading cartridge one for
each book and one for itself; a recordings cartridge one for each item in its collection (or each step, with no collection); a
workouts cartridge one for each workout, shown on every session of it. **By hand** walks through choosing them without
an LLM; **Copy the prompt** asks an LLM to suggest one public-domain picture from Wikimedia Commons for each, with a
reason. **Get the pictures** fetches only pictures marked public domain or CC0. They're kept in `Source/pictures.tsv`
and `Source/Pictures/`, and packed into the cartridge as `pictures/<id>.jpg`. The reading cartridge section above
walks through it step by step.

## Workouts: training days made from a lifting program

A workouts cartridge has no recordings. Its days are made from a program, and Verger walks through each one:
Start, each set, a timed rest with a bell, the next set. Only what to do and how long to rest is taken; progression
and logging stay with Liftosaur. `example-workouts/` is a worked example.

    Example Workouts/
      cartridge.json                 "workouts": "Source/program.liftoscript"
      Source/program.liftoscript     the program, pasted from Liftosaur (or written by hand)
      Source/workouts.txt            the plain copy: Sacristan writes it again from the program each time
      Source/pages/Breathing.md      a page shown during rests ("/// page: Breathing.md" above an exercise)

cartridge.json takes `"advance": "tap"` (wait for a tap after each rest, the default) or `"auto"` (go on by itself),
and `"rest"` in seconds for sets that don't say (120). One exercise can differ: `60s|30s auto` on a timed set.

A program written as one week of alternating days (Day A, Day B) can be written out as a run of workouts:
`"sessions": 36` takes the days in turn (A, B, A, B…) until there are 36, and `"perWeek": 3` (the default) puts three
in each week, so 12 weeks. Each week is named by its days ("Day A, Day B, Day A"); set `"words"` to
`{"step": "Session", "steps": "Sessions"}` to count them as sessions. Packing again after the program changes keeps
every place, because the ids stay the same. The plain file stays the program itself, not the written-out run.

To start one, Home › **+ New cartridge** › **A training program**. Name it, paste the Liftoscript (or write
the days by hand in the same shape), and Sacristan shows what it read as you paste. It makes the folder in Sources with
`cartridge.json` and `Source/program.liftoscript`, then opens the cartridge.

In Sacristan the cartridge opens on its own screen: the days, **Edit the workouts** (the program, or the plain file
when the program is gone) and **Pack for Verger**. If the program is ever lost, the plain file stands in; once it is
edited by hand it becomes the source and cartridge.json is changed to say so. The format is in Verger:
`verger/FORMAT.md` ("Workouts") and `verger/tools/liftoscript.js`, which Sacristan uses straight from the submodule.

Tests: `node audio/studio/test/workouts.test.js` (the program, the plain file, Verger's check) and
`node audio/studio/test/workouts-studio.test.js /tmp/S.html` (the screen, in jsdom).

## Recordings: one file for everything (cartridge.json version 2)

For recordings that aren't a book: family audio, game nights, talks, whether already made or spoken here. The whole cartridge is one
file, `cartridge.json` with `"cartridge": 2`: Verger's own fields (as in `verger/FORMAT.md`) plus what only the
maker needs (the brief, where each recording came from). Nothing else describes it, so the director's view can edit
all of it, and it packs the same way every time. Cartridges of scripts, readings and workouts keep their own files and screens.

    Home life/
      cartridge.json                     the one file
      Recordings/<section>/<date title>.<ext>   each filed recording, copied in exactly as it was, never changed
      Source/Older versions/             cartridge.json before a change (one a minute)
      Finished/finished.json, Quality report.html
      Home life - MP3s/<section>/        the finished MP3s, for any player

    {
      "cartridge": 2, "id": "home-life", "code": "HL", "title": "Home life", "start": "recordings",
      "shelf": "Family", "pace": "free", "seek": "anywhere",
      "brief": { "for": "The kids", "why": "To hear us as we were", "way": "An open collection, any order" },
      "words": { "step": "Step", "steps": "Steps", "group": "Part", "groups": "Parts", "library": "Library" },
      "groups": [], "steps": [], "library": [],
      "collection": { "word": "Recordings", "doors": [], "sections": [
        { "title": "2026", "items": [ { "id": "i-0001", "title": "First snow", "date": "2026-12-10", "tracks": ["r-0001"] } ] } ] },
      "end": { "title": "", "text": "" },
      "recordings": [ { "id": "r-0001", "file": "Recordings/2026/2026-12-10 First snow.m4a", "title": "First snow",
        "date": "2026-12-10", "from": "Inbox/2026-12-10 First snow.m4a", "filed": "2026-12-14T21:40:00Z" } ],
      "next": { "r": 2, "i": 2, "s": 1, "g": 1, "p": 1 }
    }

- **Ids** (`r-0001` a recording, `i-` a shelf item, `s-` a step, `g-` a part, `p-` a library page) are given once and
  never reused, so a phone keeps its place however the cartridge is rearranged.
- **Steps** and **groups** are the path, as in Verger. A step's `tracks` name recordings; a step with none shows Done.
  Its questions afterwards are a panel `{ "id": "after", "after": true, "blocks": [{ "t": "questions", "items": [...] }] }`.
- **collection** is the collection: recordings to play any time, on their own tab. With no steps, the cartridge is a collection alone: Verger opens on it. (Not to be mixed up with `shelf`, the shelf in the phone's Cartridges list.)
- **library** is Verger's library (pages and First letters).
- When packed, only finished recordings go in; a step, item or section with nothing finished is left off the phone.
- **A recording still to be made** has `"draft": true`, its `words` if there are any, and no `file` yet. It's read in Record;
  its takes are in `takes/<its id>/`. Once read, `draft` and `words` go, `file` names the joined recording, `"how": "voice"`
  says how it was made, and the words are in the `.txt` beside it. Recorded again, `file` is the new one and
  `earlierFiles` lists the ones before, which stay in their folder.

**The way in.** + New cartridge › **A collection**, with its shelf (one of the starters, one already in use, a new one, or None).
Then put recordings in `Studio/Inbox` and press **Inbox** on Sacristan's home page. Each one is shown with its
date and length; ▶ Hear it plays it. **File it…** asks the cartridge, the title and the date (both read from the
file name: `2026-12-10 First snow.m4a`, `20261210_First_snow.m4a`) and the section (empty means its year). A folder
dropped in is a batch: **File all together** files every one in a section named for the folder. Filing copies the
recording in, reads it back, saves `cartridge.json`, then copies the original to `Inbox/Filed/`, reads that back too,
and only then takes it out of the Inbox. Nothing is deleted. A recording still only in iCloud is listed with Finder's
Download Now; one Chrome can't play (Apple Lossless, as Voice Memos saves) is filed as it is, and Finish and pack,
**Write down the words** and **Split** read it themselves. A long recording is listened to ten minutes at a time,
read from its file a piece at a time.

**A recording's words.** A plain `.txt` with the recording's name, beside it (`2026-12-10 First snow.txt`), holds
what it says. It is never listed in `cartridge.json` and nothing requires it: it is a help for sorting and naming, and
words typed by hand or made by any program count the same. Filing carries it along (into `Recordings/` and
`Inbox/Filed/`). **Write down the words** in the Inbox makes one on the computer with Whisper (the engine in
`sacristan/listen/`, the model fetched once): each line is `[h:mm:ss] what was said`, under two lines saying where it
came from. A long recording is heard in pieces of about ten minutes cut at pauses, kept as it goes, so Stop or a
closed window picks up at the next piece; the file is written only when the whole recording is done, and never over
one that is there. Code: `audio/studio/listen.js` (pure) and `listen-studio.js`; tests `listen-studio.test.js`
(jsdom) and `listen-chrome.test.js` (Chrome).

**Sorting.** The Inbox's **Sort with an LLM** card writes one prompt (the join rule, each cartridge's `brief` and
way through, each recording's words) and reads the LLM's answer, in this shape:

    CARTRIDGE Game nights                       a new cartridge, or one with an empty brief
    SHELF Stories                               (new ones)
    BRIEF The kids and friends | To hear their games again | An open collection, by campaign

    FILE 2026-12-10 Game night.m4a              one block per recording, its name as listed
    TO Game nights › Bug Hunt                   cartridge › section (no section: its year)
    TITLE Session 4: The derelict
    DATE 2026-12-10                             (optional)
    WHY Same players and campaign.

A recording that holds several things gets `PART <from> <to> | <cartridge › section> | <title>` lines instead of TO
and TITLE (or `PART <from> <to> | leave out`), covering it from 0:00:00 to `end` with no gaps or overlaps; `MIXED
<what>` asks for all its words; `KEEP <why>` leaves it. Only one-file cartridges take recordings; the others are
named in the prompt as closed. A brief is written only where it was empty. A split piece is a 24-bit FLAC at the
recording's own rate and channels, cut at the longest pause near each time; laid end to end the pieces are the
original sample for sample, checked by reading each back before it's filed. Its entry in `recordings` keeps
`"from"` (the original, now in `Inbox/Filed/`) and `"cut": { "from": 0, "to": 612.48 }` in seconds (`"to": null`
is the end). Code: `audio/studio/sort.js` (pure) and `sort-studio.js`; tests `sort.test.js`, `sort-studio.test.js`.

**Shaping.** **Shape it with an LLM** writes one prompt (the patterns: archive, series, book, daily course, path
and shelf; the cartridge now; each recording by id with its date, length and opening words) and reads an answer in
this shape, the same lines it uses to show the cartridge now:

    CARTRIDGE Game nights        SHELF Stories        PACE free        MOVING anywhere
    BRIEF Who it's for | Why | The way through         WORDS Session | Sessions | Campaign | Recordings | Rules
    PART Bug Hunt                                      a group on the path
    STEP Arrival | r-0001                              its recordings by id, or Done for none
    AIM / READ / ASK / CARRY / LINK <library page>     around the step
    PAGE Before you listen | 2 moves  TEXT ...  MOVE Read | Once, slowly.
    SECTION Bug Hunt                  ITEM Arrival | r-0001 | 2026-11-02 | a note        START HERE Arrival
    LIBRARY How to play  TEXT ...     NAME r-0004 | Summer stories                     END Title | Words
    DOOR Selections | reading | readings                 two or more ways into a big shelf
    FIRST LETTERS                                      on a LIBRARY page: a text said by heart   

Steps and items keep their ids when their recordings (or else their titles) match; a path or collection the answer
leaves out is taken off, with a warning. The maker's checklist (Brief, Path, Around each step, Collection, Check, Finish
and pack) is on the director's view's Help page, and its next step shows as a red Next line in the list. Code: `audio/studio/shape.js` (pure) and `shape-studio.js`;
tests `shape.test.js` and `whole-studio.test.js`.

Its page has the same outline as every kind: This cartridge, Name and pace, Pictures; The path, The collection, The
library, each with + Add; Recordings; then Bring in from outside (Shape it with an LLM) and Help. The top bar holds
the one next step: Open the Inbox, **Finish and pack** (each recording once, the same cleanup as a reading), or
Update the cartridge. Each place says one guide line, and
the rest is on Help (`director-help.js`). Every change is checked before it's saved.

Code: `audio/studio/whole.js` (the file, pure), `whole-studio.js` (the screen, the Inbox, filing),
`whole-director.js` (the five places). Tests: `node audio/studio/test/whole.test.js` and
`node audio/studio/test/whole-studio.test.js /tmp/S.html` (the Inbox to the packed cartridge, in jsdom).
