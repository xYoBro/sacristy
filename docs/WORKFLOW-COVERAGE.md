# Functional release review

*For whoever changes the code. To use the apps, start with the [front page](https://xyobro.github.io/sacristy/).*

Start with the things people want to do. A list generated from visible buttons cannot detect a missing button.

For each release reconcile the guide and Help, the supported objects in the source and ZIP formats, and the expectations below. For each added capability name the starting screen, visible control and keyboard path, saved result, way back and correction. Add a test starting from the public entry point and a required outcome in tools/release-journeys.js. Review both directions. Each promised action needs a reachable control or a documented boundary. Each control must deliver its promise. Mark untested states explicitly. Block release on a missing promised path, silent loss, a false success or an inaccessible essential operation.

Run tools/test.sh and then CHROME=/path/to/chrome node tools/release-journeys.js with the candidate Verger checkout and npm dependencies installed. The suite publish workflow runs both before pinning and publishing. SHOTS can point to an existing local screenshot directory. The runner checks each browser script separately for required outcomes, skipped or failed assertions, timeouts and nonzero exits. Keep the expected outcomes independent of the rendered UI. A new feature still needs a reviewer to add its intended outcomes.

## Inventory and evidence

B means browser automation in the suite publish gate for representative paths. T means components or format checks in tools/test.sh. V means additional browser checks under verger/test, run separately. R means review manually on the target environment. A row can have multiple kinds of evidence. No row implies all combinations have automated tests.

| Surface | Expected loop | Coverage and boundaries |
|---|---|---|
| Sacristy | Listen, Make, Open to edit, Help, return from both apps, check a ZIP | B entry, help and checker. R production paths, anchor focus and history. |
| Library | Cancel setup, choose folder, create, reopen, disconnect, reconnect, find a moved project | T folders, B synthetic setup and reload. R real filesystem permissions and wrong parent. |
| Native Books | Every book → + New book → add audio → Save book → reopen → edit, move, take off shelf, restore, Finish → Verger | B plus T catalog. Shelf order is independent of the daily plan. Source names and earlier files survive. |
| Chapters | Preview, record or import, correct invalid file, change title/order or replace, cancel and recover | B playback, denial, bad input, order and save. T references. R live capture, device interruption and audible result. |
| Reading plan and Selections | Edit daily entries, choose recordings, append a day, change a list, return to Earlier versions, restore | T readings-studio, B draft restore sample. Append or remove the last day to preserve day numbers. R full list and plan permutations. |
| Name and pace | Rename or change pacing, save, reload, pack and inspect the listener identity | B native, script and workout samples. T edition, playback. R time-zone changes. |
| Recovered ZIP | Preview supported edition, create separate copy, open The collection, add book or Edit chapters, repack | B recovered audio comparison, T whole-studio. R unsupported ZIP guidance and interrupted destination writes. No masters, proof or listener history recovered. |
| Pictures | Inspect actual and inherited art, change crop or assignment, clear, save and repack | B crop and preview, T pictures, V pictures. R large text and all assignment targets. |
| Scripts and recordings | Write, save, import or record, keep/change takes, correct mistakes, finish partial or complete, review earlier scripts | B import, label guards, rollback, earlier review, partial, completion and rename. T director, madebyhand. R real microphone and device loss. |
| Inbox | Refresh, create destination without losing edits, cancel, reject changed file, file single or group, verify originals | B Inbox and organize-smoke, T sort-studio. R real folder changes during save. |
| Assisted review | Inspect prompt, review synthetic answer, reject conflicts, edit, apply and undo | B organization with stable recording IDs, T shape and organize-studio. R script proposal choices. No external model needed. |
| Recording collections | Arrange sections, chapter order, ways in and start item, remove placement, restore earlier arrangement | B ways in and organization, T whole-studio. R restore after later changes. Restoring an arrangement must preserve underlying audio. |
| Workouts and pages | Change pace, edit workout and rest page, clear and restore page, pack, open at rest, skip or finish | B Studio, T workouts, V workout. R external authoring dialects. |
| Pack and verify | Check stale state, finish, open exact ZIP paused, update, retry failed import, verify provenance | B direct and manual loads, checker, rollback and progress. T archive and golden files. R interrupted physical writes. |
| Verger storage | Load small and large ZIPs, reconnect, reject wrong file, preserve previous edition and place | B rollback and offline, V file-mode, storage, restart and continuity. R platform-specific permissions. |
| Verger listening | Today vs Books, find a long title, open without playing, play, pause, resume, next, replay, back, clear search | B search, daily lock and progress, T playback, V phone and nav. R physical phone, lock screen, audible output and screen reader. |

## Evidence to retain

Use fictional fixtures. For every changed path record empty, one and many states where applicable. Compare a clean run with cancel, invalid input, correction, reload and a later edit. Check the actual source, exported bytes, stable IDs, listener position and untouched earlier edition. A toast alone is insufficient. Record viewport, key sequence, focus after exit, network requests and test command. Exercise desktop and 390 px, zoom, dark mode and keyboard. Keep device and assistive technology results separate. Give an independent reviewer goals without the sequence of controls.

## Regression cases from the independent 8823 audit

The release runner requires these additional outcomes even if the corresponding control disappears.

- Import audio from Inbox, see an unselected byte-identical duplicate and recover a filed copy. Compare the recovered audio and Filed bytes against the input.
- Save a book and filter by title. In a 1,510-track recovery, rename book 60 so it no longer matches the search. Confirm the renamed row regains focus.
- Cancel an in-progress recovery and verify no partial project remains. Retry from the same ZIP.
- Delay artwork loading at 390 and 1280 CSS pixels. The Save button must retain its vertical position and the picker must keep focus.
- Create a workout from the first exercise without pasting text. Add, move, remove and reopen. Exercise the advanced source path in the Studio component tests.
- Create a rest page from the exercise. Cancel the assignment while keeping the saved page. Restore an earlier workout and open the named packed edition paused from the result.
- Cancel a 1,659-entry update during staging. Compare the prior installed edition, saved progress and media count. Cancellation ends before the atomic installation starts.

Verger's separate continuity and workout tests also check saved ZIP descriptions and decode the generated rest sound. A decoded waveform does not establish audibility through a physical output.
