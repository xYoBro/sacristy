# Keeping a working copy

## Applications

Keep a copy of the software alongside an independent backup of your personal folder. The front page has them as one download, made and checked by every publish: https://xyobro.github.io/sacristy/offline/Sacristy-apps.zip. Its READ ME FIRST.txt says which versions it holds, and `offline/version.json` beside it has its SHA-256. Sacristan puts the same file on the drive with each safe copy. To make one from a full Git checkout with Verger present, run `python3 tools/preserve.py ../Sacristy-offline.zip`. It writes a new ZIP and checks it after extraction. It includes application files and public examples. Personal projects are backed up separately. Extract the ZIP and open `Sacristy/index.html` for the guide, `Sacristy/make/index.html` in Chrome for the studio, or `Sacristy/verger/index.html` for playback. Use the Load button to choose `verger/samples/a-short-pause.zip` manually. Online picture search, speech model downloads and some embedded previews need a connection or local server. Plain numbered MP3s remain playable independently.

## Recordings

**Make a safe copy**, on Sacristan's first screen, is the way to do this. Choose a drive the first time; after that it's one press. A synced folder isn't a backup, since it syncs mistakes too. Two drives, one of them kept elsewhere, are better than one.

On the drive, `Sacristy safe copy` holds:

| | |
|---|---|
| `Sacristy/` | The whole folder as it is now, file for file |
| `Earlier/<date and time>/` | What a later copy replaced, or no longer found in Sacristy. Of each packed `.verger.zip`, which can be packed again, only one earlier one is kept, in `Earlier/Packed before` |
| `SHA256.json` | Every file's fingerprint |
| `Safe copy.json` | When it was made and last checked in full, and each file's size and date then |
| `Sacristy apps.zip` | The studio and the player |

Only new and changed files are copied. Each is read back and compared as it's written. Every thirty days the same press also reads the whole copy again, and puts right from Sacristy any file the drive has spoiled. A file that can't be read, most often one still only in iCloud, is named, and the copy isn't called finished until it's there. Nothing in Sacristy is ever changed. **Check a copy** reads every file on a drive again on its own. **Bring one back**, or **Open existing…** then **Bring back a safe copy** on a new computer, makes a new Sacristy folder from it and checks each file. With no Sacristan at all, copy the `Sacristy` folder from the drive. Code: `audio/studio/safecopy.js`. Test: `tools/safe-copy-journey.js`.

### By hand, or by script

`tools/archive.py` does the same job from a terminal, with a full dated copy each time, and it can verify and restore the copies Sacristan makes. Stop recording, close Sacristan and download any cloud-only files first. Python 3 is required.

```sh
python3 tools/archive.py inspect "/path/to/Sacristy"
python3 tools/archive.py backup "/path/to/Sacristy" "/Volumes/Backup/Sacristy-2026-12-18"
python3 tools/archive.py verify "/Volumes/Backup/Sacristy-2026-12-18"
python3 tools/archive.py restore "/Volumes/Backup/Sacristy-2026-12-18" "/path/to/Recovered Sacristy"
```

Choose a new destination each time. The tool refuses existing or nested destinations and links. Keep SHA256.json beside the copied folder. Verification covers every file's bytes. It cannot determine whether your source recordings were complete or pleasing. Inspect the restored folder, open it in Sacristan, listen to samples and rebuild a draft before relying on it. If copying stops, leave the source untouched and retry to a fresh folder.

If inspection reports a problem, first preserve the current folder under a separate name. Compare unlisted files and manifest.json.previous to the last good copy. A pending-edit.json file records a Director edit that stopped before it finished. Sacristan won't open that cartridge until it's undone: open it from Home and press Undo the edit, which puts the script, settings and every recording back as they were before that edit. If Undo says it can't, keep any .moving files. Restore a known good copy separately and reconcile later takes there before continuing. Never delete the marker to force an uncertain project open.

## Reviewing and sharing

On a written course, open a finished step and expand Review recording. Compare each original with the finished join, keep a private note, flag a problem or approve the recording. Keeping sounds in pauses disables automatic removal of stray sounds in that step. A new Finish needs fresh approval. The draft ZIP can contain unapproved recordings. Check the overview, the quality report and the phone preview before sharing. Use Director to insert, move or delete steps so listeners keep their place. An imported replacement script matches by number. Reorder in Director before importing external changes.

For family recordings, use New cartridge, choose existing recordings, and file the Studio Inbox into collection sections. Keep dates on the items and add pictures from Pictures. Leave the path empty for a shelf alone. For a book with a plan use readings. For a written sequence choose free pace, or daily for one step per day.

## Listening

In Verger open Cartridges and choose Cartridge details and journeys. Check the installed version, packed media size and recording count. A new journey saves your current journey on this device. Resume any saved journey there. Send my place exports the active journey. Export each journey separately before changing phones or clearing browser data. Import into a fresh journey to keep histories separate. The recording backup does not include progress stored in the browser. Reading position uses the scroll distance and may vary with text size or screen width.

## Device checks

[The phone test](PHONE-TEST.md) is the short version of this, start to finish. Beyond it, check Bluetooth disconnect, overnight unlock, VoiceOver, larger text and place transfer to a second device. On the recording Mac, test the microphone and compare the original and finished quiet speech on headphones. Repeat the backup and restore exercise after moving to a new device.
