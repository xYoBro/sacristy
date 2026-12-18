# Astra-Fixes implementation and rollout plan

Base revisions are Sacristy ad4b695 and Verger 3a78313. Work on Astra-Fixes in both repositories. Ship four dependent increments together after integration testing. Keep the original applications, local storage keys, cartridge version 1, private working folders and ordinary MP3 output compatible. Never upload personal material.

## 1. Protect the recordings

1. Separate a missing manifest from damaged JSON and denied reads. Check existing file names before creating a take. Keep the previous manifest and all performances, even on a successful Finish. Report interrupted moves and unreferenced or missing files with paths. Never guess which performance to keep.
2. Check expected finished media and page assets before replacing a course. Abort on read failure, checksum mismatch or classic ZIP size limits. Preserve plain copies when a pack fails. Keep intentional work in progress possible and report omissions.
3. Provide local archive inspection, a verified independent copy and restore to a new empty destination. Hash every file, keep an inventory, reject nested targets and check the destination before declaring success. Include both Studio and Cartridges. Document recovery after interruptions.
4. Exercise malformed manifests, duplicate filenames, failed copies and incomplete packs on disposable fixtures. Verify the previous usable data survives.

## 2. Protect the listener

1. Stage ZIP entries separately, check integrity, then commit the manifest and media together. Test a read failure during replacement, a successful retry and a corrupt file. Keep loose media support and progress.
2. Scope worker cleanup and navigation caching to each app. Test offline fallback, guide navigation and overlapping caches. Verify upstream replay fix and hide locked reading blocks.
3. Carry permanent course identities through Director edits independently of numbered recording paths. Seed existing identities from the pre-edit course, allocate fresh identities on insertion, preserve original places and prevent reuse. Test insert, remove, reorder and the 99 to 100 transition.
4. Show installed version, media completeness and storage usage. Preserve place exports. Exercise resume, a second listening journey and reopening saved progress. Test in Chromium with disposable data. Record physical phone checks separately.

## 3. Complete the studio

1. Build a course overview from the existing recording state. Distinguish partial, recorded, finished, flagged, approved and packed. Show the next action and readiness without blocking draft packs.
2. Review the actual MP3 beside script and quality findings. Link to original takes, compare repairs, support review notes and explicit approval. Invalidate approval after edits or another Finish. Report changes since packing. Keep the existing phone preview.
3. Give status messages accessible announcements. Exercise review, note persistence, rejection, approval and invalidation. Keep generated HTML synchronized with source.

## 4. Expand what can be kept

1. Verify the upstream Inbox, dated shelf-only collections, pictures and phone preview. Document how to make a family archive and add material. Keep daily, sequence, reading plan and archive workflows distinct.
2. Remember reading position on long pages. Allow a fresh journey without losing the previous one. Provide a way back and an export. Test these independently of daily locking.
3. Produce an offline preservation bundle with both apps, format, documentation, samples, validation tools and checksums. Keep private material separate. Verify the bundle after extraction.
4. Pin build dependencies and include regression coverage in the release gate. Document phone, audio and restore checks requiring real hardware.

## Release operations

Run tools/test.sh with public fixtures, generated file comparisons, targeted failure tests and browser checks. Inspect diffs for personal material. Push both feature branches. Verify remote main has not diverged. Publish Verger through its main branch first, then Sacristy with the tested submodule revision through its Pages workflow. Check both deployed pages and workers against the tested files. Stop on a failing gate. Roll back with a forward revert of the affected commits and submodule pin, preserving existing data and never force pushing. Keep independent backups before opening real projects. No automatic user archive migrations during deployment.
