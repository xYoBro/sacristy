# Sacristan redesign: Organize my recordings

The redesign from FABLE-SACRISTAN.md. Everything Sacristan did before still works the same way;
this adds one calm route for someone who has recordings and no idea about audio, file names or cartridges.

## The new route, step by step

Home opens with **Organize my recordings** (also in the top bar beside Inbox and + New cartridge).

1. **Bring them in.** Add recordings, or use what's already waiting in Studio › Inbox. Each one is listed with a
   play button. Adding copies files into the Inbox; originals stay where they were. **Still to record?** (folded,
   optional) gives six plain tips for recording on a phone or laptop first.
2. **One question.** "Who is this for, and what is it?" Skippable. Then the maker picks a helper (below) and
   sees, in plain words, what stays on this computer and what would leave it. **Arrange them myself** sits
   beside **Help me organize this**, so the by-hand way is always there.
3. **Arrange.** An editable draft: name, the first line listeners read, how it's heard (By date, Like a book,
   A guided series, Browse freely), sections, order, titles, dates. Anything the helper wasn't sure of waits
   under **Not sure yet** and stays in the Inbox unless moved into a section. Sections can be moved, joined,
   added, removed or asked about again on their own; a recording can be left out. Asking again keeps every change the maker made.
   **New section from here** splits a section in two at any recording, and **Undo** takes back the last change
   (up to 40 of them) until Review is pressed. A phone sketch on the right shows what a listener sees, as they edit.
4. **Review.** Every change listed before anything happens: what's made, what's filed, what stays.
5. **Done.** The cartridge's file name, where it goes (Sacristy › Cartridges), and the next steps:
   pictures (optional), look it over, **Finish and pack**, and how to open it in Verger.

Nothing is deleted. Originals move to Studio › Inbox › Filed only on the Review press, and the arrangement is
written to Source/organized.json so the cartridge's Help can show "How it was arranged".

## The helpers

All four answer the same question and go through the same checks (`Producer.readAnswer`): answers that name a
recording that isn't there, repeat one, or don't parse are refused, and nothing a helper says can file, rename
or delete anything.

- **On this computer** (default): rules over names, dates, numbers and written notes. No AI, no network.
- **Chrome's built-in AI**: Chrome's own on-device model, where that Chrome has it. Nothing leaves.
- **Claude, with your own key**: the key is typed by the maker and kept only in that browser; no key is in the
  page. Sends names, dates, lengths and any words written down, never the audio. Uses Claude Opus 5.5 with
  Anthropic's server-side fallback switched on, so a declined request is retried on another Claude model.
- **Copy and paste with any AI**: the maker sees every word of the question before it goes anywhere.

## Find pictures for me

Every Pictures page (all four kinds) now opens with **Find pictures for me**: Claude, with the same key the maker
keeps for Organize, suggests one public-domain Commons picture for each part and the cover. The page says what is
sent (the cartridge's name and its parts' names, and what the maker wrote about the artist) and shows the exact
text under "See exactly what would be sent". The answer goes through the same `Pictures.readAnswer` check as a
pasted one, joins the picks, and nothing is fetched until **Get the pictures**, which still keeps only public
domain and CC0. Without a key, the copy-and-paste way and choosing by hand sit right below.

## How this was made, with AI help

- What a helper suggested and the maker accepted is noted in Source: `organized.json` (Organize) and
  `helped.json` (pictures: which AI and how many, nothing more).
- A cartridge with a signed record gets a line in `Made by hand/How this was made.txt` naming the AI, what it
  suggested, how much the maker kept, and that it made no recording and changed no sound. Sacristan's own rules and
  work by hand are not counted as AI help. No prompt, path, key or private note goes in.
- A cartridge of recordings brought in from files (Organize, Inbox, readings) now carries `How this was made.txt`
  at its top: the recordings are unverified at capture, how many there are, and the same AI-help line. Verger
  still shows its "How this was made" page only for a signed record, so this file is read by unzipping.

## Plainer words elsewhere

- The collection's "doors" are now **ways in**, edited as labeled fields instead of a pipe-separated line.
- The microphone step no longer assumes a podcast mic ("Pick the microphone you'll read into").
- Home's first line says what Verger is: "the listening app for phones".
- The shape prompt that goes to an LLM speaks of "ways in", keeping DOOR only as its keyword.
- Help's reference names the new route ("Arrange new recordings with help") and shows "How it was arranged".

## Tests

- `bash tools/test.sh` runs everything, including `audio/studio/test/organize-studio.test.js` (the whole route
  in jsdom: by hand, with a helper, asking again, adding to an existing cartridge, failures and stops).
- `CHROME=/path/to/chrome node tools/organize-smoke.js` walks the route in real Chrome with made-up tones in
  browser storage (no microphone, no private files) and checks nothing is requested from any other address.
  `SHOTS=/some/folder` saves a picture of each step.
- `node tools/browser-smoke.js` as before.

## Limits, as of this change

- Claude, Chrome's built-in model and Find pictures for me have not been tried live: no key was used and no
  private material sent. They are tested against a stand-in that answers in Claude's shape.
- Renaming in the draft changes the title listeners see, not the file names on disk (the originals keep their
  names in Inbox › Filed, so nothing is lost or broken; a real rename would touch the maker's files).
- Verger's own "How this was made" page shows only a signed record; the AI-help line and the note for recordings
  brought in from files are in the cartridge but seen by unzipping it (showing them needs a Verger change).
- "Already filed" detection compares length and size, so an edited copy can look new.
- The first line listeners read isn't rewritten after manual moves; the maker edits it.
- Undo lasts while the tab is open, and ends at Review.
