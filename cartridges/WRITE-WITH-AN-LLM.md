# Writing a cartridge with an LLM

Design the experience first: Verger's `DESIGN.md` (in this repository at `verger/DESIGN.md`, also linked from the guide) has the
patterns, the brief and a prompt for the design itself. This page is for the next step, writing scripts to record.

Any capable LLM (Claude, ChatGPT, Gemini) can draft a cartridge. Paste the prompt below, fill in the
brief at the top, and attach `cartridges/example/Source/scripts.txt`
so it sees the format in use.

Then save its two files into a new cartridge folder (`cartridge.json`, and `scripts.txt` in `Source/`), run the check, and fix what it lists:

    python3 audio/pipeline/course_data.py <cartridge folder> --check

(Sacristan runs the same check when it opens the folder, and lists anything that must be fixed.)

Read every script aloud before recording. The model drafts; you decide what goes on the cartridge.
For anything it quotes (a sacred text, a poem, a speech), check the words against the source.

---

## The prompt

```
I'm making a guided audio course that I will record myself, one short track a day. Write it as
two plain-text files in the exact formats below.

THE BRIEF
- Title:
- What it's for, in one or two sentences:
- Who it's for:
- How many steps, and what a step is (a day, a session, a week):
- How the steps are grouped (stages, weeks, parts) and how many groups:
- Minutes per step (they can grow over the course):
- Tone and tradition (and what to avoid):
- Sources it may quote, and which translation:
- Narrator's name:
- Language:

FILE 1: cartridge.json
{
  "cartridge": 1,
  "id": "<lowercase-words-with-dashes>",
  "code": "<2 to 4 capital letters>",
  "title": "<title>",
  "narrator": "<name>",
  "language": "<two-letter code>",
  "genre": "Spoken Word",
  "pace": "daily",                       // or "free" if any step can be done any time
  "scripts": "Source/scripts.txt",
  "words": { "step": "Day", "steps": "Days", "group": "Stage", "groups": "Stages" },   // whatever fits: Day/Month, Session/Week
  "intro": "Before Day 1",
  "afterPanel": "Afterwards",
  "end": { "title": "<a short closing line>", "text": "<one sentence>" },
  "prayers": [ "<the opening words of any set text the scripts say the same way each time, like a prayer or a pledge>" ],
  "bellSeconds": 6,
  "kbps": 64
}
Write plain JSON, without the // comments.

FILE 2: scripts.txt
One block per step, in order. An optional introduction comes first as step 0.

=== DAY 1 | <theme, 1 to 4 words> | Stage 1: <stage name> | <minutes>
@aim <one sentence: what this step is for>
@reflect <question>|<question>
@sources <what this step quotes, with the translation>
@lectio <a reading to show beside the step, like Gita 2:47 or Mark 4:35–40; only if I give you a verse-numbered text file>
@guide <the title of a reference page to link, or several split by |; only if I give you a library>
* bell
<spoken lines>
~ 0:10
<spoken lines>
~ 3:00
<spoken lines>
* bell

Rules for the format:
- The heading has exactly four fields split by " | ". The first is the step word and its number
  (DAY 7). For an introduction use "BEFORE DAY 1" and any group text, like "Orientation".
- The group field is "<group word> <number>: <name>". Number groups from 1.
- "* bell" is a bell. "~ m:ss" is a silence of that length (minutes:seconds, seconds always two
  digits). Every other line is spoken.
- Open and close every step with "* bell". Never put two silences in a row.
- Put "double quotes" around any quotation, word for word from the named source.
- An optional "@note" line under the heading is a pronunciation or reading note for me, not spoken.
- A step to read rather than record has no bells, silences or spoken lines: only "@text <paragraph>"
  lines, one per paragraph, under its heading and @aim.
- A page of the step's own (a how-to, a map): "@page <file name>.md", and give me that file too, as
  Markdown starting with "# <its name>". Add " | after" to at most one page per step: it opens when the
  recording ends.

Rules for the writing (this is read aloud, by one person, alone in a room):
- Write for the ear: short sentences, plain words, one idea at a time. Say it the way a calm,
  kind person talks, with contractions. No headings, lists, stage directions or emoji in spoken lines.
- Each run of spoken lines between two bells or silences is recorded as one take. Keep every run
  under 140 words; split a longer one with a short silence (~ 0:03).
- Time each step to its minutes: speech runs at about 130 words a minute; silences and bells
  (6 seconds each) count as written. Aim within 10% of the heading's minutes.
- Use silence on purpose: short pauses (~ 0:05 to 0:20) to let a line land, and one or two longer
  ones (1 to 5 minutes) for the practice itself. Before a long silence, say how long it is and what
  to do in it. After it, a short line to come back.
- Repeat the same opening and closing shape every step, so the listener knows the way. Let each
  step add one new thing.
- Never claim what the listener feels. Never promise results.
- If a step needs a reference page (a set text, a how-to), say so in a note to me at the end.

Give me cartridge.json, then scripts.txt, each in its own code block, then a short list of anything
you were unsure of or that I should check (quotes, facts, pronunciations).
```

---

## After it answers

- Run `--check`. Fix everything under "Must fix" (Sacristan won't record until you do). Under
  "Worth a look", fix timing by adding or trimming silence first; it changes the feel least.
- Make sure every quotation is word for word. The model can misquote with confidence.
- Read three steps aloud from the page before recording anything. If a line is hard to say,
  rewrite it now: Sacristan will show it to you exactly as written.
- Put `cartridge.json` in a new folder in `Studio/Sources`, and `scripts.txt` in a `Source` folder beside it. In Sacristan, press Open my folders, pick Sacristy, then pick the cartridge: Sacristan checks it again and lists anything that must be fixed.
  Page files go in `Source/pages`. From then on, fix and reshape it in Sacristan's director's view.
  To bring a whole new `scripts.txt` from the model into a cartridge you've already recorded, use
  **Bring in from outside**, on the cartridge's page rather than copying the file over: it keeps the takes with their words.
