<h1 align="center">Sacristy</h1>

<p align="center"><b>Read it aloud once. They hear it a step at a time, for years.</b></p>

<p align="center">
  <img src="docs/pictures/sacristy.png" width="100%"
       alt="Sacristan, the studio: a laptop showing the cartridge being worked on, its next step, and the library below. Verger, the player: a phone showing a day ready to play.">
</p>

<p align="center">
  <a href="https://xyobro.github.io/sacristy/reference.html"><b>Read the guide</b></a>
  &nbsp;·&nbsp;
  <a href="https://xyobro.github.io/verger/">Open Verger, the player</a>
  &nbsp;·&nbsp;
  <a href="https://xyobro.github.io/sacristy/make/">Open Sacristan, the studio</a>
</p>

<br>

Some things are meant to be gone through slowly: a course, a book read aloud at bedtime, an audiobook in
chapters, a year of daily readings, the family's own recordings, a training program. Sacristy is for the person who makes one of these for
the people they love, in their own voice, and wants it heard well, one step at a time, long after it was made.

It is two small apps and one kind of file.

- **Sacristan, the studio.** In Chrome on a computer, with a mic. Write each step, read it aloud one short part at a
  time, keep or redo each take, and press Finish. It cleans, joins and levels the recordings and packs them.
  Or start from recordings you already have.
- **Verger, the player.** On a phone. It plays one step at a time and opens the next when it's time.
- **A cartridge, the thing you hand over.** One file, ending in `.verger.zip`, that holds a whole course or book.
  Listeners only ever need that file and Verger.

## Why it's made this way

- **Read aloud by a person.** As you record, Sacristan keeps a signed record of each take and packs it into the
  cartridge, so anyone can [check](https://xyobro.github.io/sacristy/check/) that the recordings came in live and
  weren't changed afterwards.
- **By hand first.** Every step can be done by hand. Where an LLM can help, it's marked Optional, with the by-hand
  way beside it.
- **One step at a time.** A daily cartridge opens one day each day. Missing days is fine: the next step waits, with
  no count of what was missed.
- **Nothing to sign up for.** No server, no account, no ads. Nothing you load is ever uploaded, and it plays
  offline with the screen locked.
- **Built to outlast its maker.** A cartridge is a plain zip of MP3s and one text file. Years from now, with no apps
  at all, it still opens on any computer.
- **Free, and always will be.** MIT license.

## Start here

**To listen**, on an iPhone or iPad:

1. Open [Verger](https://xyobro.github.io/verger/) in Safari, then Share › **Add to Home Screen**.
2. Put a cartridge on the phone, by AirDrop or from Files. Or tap **Try a sample**.
3. Tap **Load a cartridge**, pick it, and press play.

**To make one**, in Google Chrome on a computer with a mic (about ten minutes for a first, one-day cartridge):

1. Open [Sacristan](https://xyobro.github.io/sacristy/make/) and press **Set up Sacristy**. It makes one folder,
   Sacristy, for your work and your finished cartridges.
2. Press **+ New cartridge** and pick **A script**. Write the first reading, and read it aloud a part at a time.
3. Press **Finish**, then **Open in Verger**.

The [guide](https://xyobro.github.io/sacristy/reference.html) walks through every task with pictures: recordings you already
have, a book you've read aloud, pictures, backups, and what to do when something goes wrong.

## Going deeper

*Optional. None of this is needed to make or play a cartridge.*

- **[What it's for](https://github.com/xYoBro/verger/blob/main/VISION.md)**: the idea behind the whole suite, and
  the rules that keep it that way.
- **[How it works inside](docs/HOW-IT-WORKS.md)**: the folders, Made by hand, how updates reach you, building and
  testing.
- **[The finish line](docs/FINISH-LINE.md)**: what it must always do, and the test that proves each part.
- **[Cartridge format](cartridges/README.md)**: what a cartridge holds, for anyone who wants to make one another way.
- **[Verger](https://github.com/xYoBro/verger)**: the player's own repository.

## Thanks

Made by xYoBro and Claude. If it helped you and you'd like to say thanks,
[a tip on Ko-fi](https://ko-fi.com/xyobro) helps pay for the tools it's built with.

MIT, with no warranty (see `LICENSE`). The bundled MP3 encoder, lamejs, is LGPL-3.0 and ships unchanged:
`audio/studio/vendor/README.md`.
