# Packing a cartridge from the command line

Verger is the phone player (a separate, open-source project, the `verger/` submodule). It carries no
material of its own. A cartridge goes onto each phone as one zip, `<title>.verger.zip`. Sacristan's Finish writes it;
this packs a cartridge of scripts from the command line, as a backup: its steps, library and verse-numbered text, and its
finished MP3s. Sacristan packs every other kind, and a cartridge's pages, pictures and Made by hand record.

    python3 pack/build.py --cartridge PATH/cartridge.json                       # text only
    python3 pack/build.py --cartridge PATH/cartridge.json --audio "Studio/Sources/<cartridge>/Finished"     # plus every finished MP3

With no `--cartridge` it packs `cartridges/example`. The zip is named for its title, in the folder
you run it from (or `--out PATH`).

On the phone: put the zip in iCloud Drive, open Verger, Load a cartridge. Later recordings can be
added one at a time; a file is filed under the step whose id is in its name, e.g. `SP-D02.mp3`.
Loading a newer packed cartridge keeps each phone's place and its added recordings.

- `build.py` reads the cartridge: its `scripts.txt` (steps, aims, readings, questions), its library
  (an optional tab of reference pages), and its verse-numbered text, if it names one, for each reading passage.
  With `--qc DIR` each step also gets its recording's length, dates and timeline.
- The packed-cartridge format is documented in Verger's `FORMAT.md`.
