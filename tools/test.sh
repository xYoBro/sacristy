#!/bin/bash
# Every check in one go. Green means: the page builds, every test passes, every cartridge checks clean,
# and the cartridges read and pack exactly as before (tools/golden.txt).
#
#   tools/test.sh              from the repo root (needs python3, node and: npm i jsdom fake-indexeddb)
#   tools/test.sh --approve    after a change you meant to make: write the new tools/golden.txt
#
# Tests use the public fixtures in audio/studio/test/fixtures (a scrambled long course and a readings
# cartridge). Point SACRISTY_FIXTURES at a folder with your own course/ and readings/ to run them on real
# cartridges; the golden check is then skipped, since it is about the public fixtures.
# Verger's screen and phone tests, and the listener in real Chrome (audio/studio/test/listen-chrome.test.js), need
# Chrome and run on their own.
set -u
cd "$(dirname "$0")/.."; R=$PWD; S=$R/audio/studio; T=$S/test
O=$(mktemp -d); trap 'rm -rf "$O"; rm -f "$T/lib.js"' EXIT
fail=0; pass=0
say() { echo "$1"; }
# Each test runs on its own, several at once (as many as this computer has processors); results are told in order.
names=(); max=$(nproc 2>/dev/null || sysctl -n hw.ncpu 2>/dev/null || echo 2)
run() {   # run <name> <command...>
  local name=$1; shift; names+=("$name")
  while [ "$(jobs -rp | wc -l)" -ge "$max" ]; do sleep 0.05; done
  ( "$@" > "$O/$name.txt" 2>&1; echo $? > "$O/$name.code" ) &
}
results() {   # counts PASS/FAIL lines; a non-zero exit is a failure too
  wait
  local name code p f
  for name in "${names[@]}"; do
    code=$(cat "$O/$name.code" 2>/dev/null || echo 99)
    p=$(grep -c '^PASS' "$O/$name.txt"); f=$(grep -c '^FAIL' "$O/$name.txt"); pass=$((pass + p))
    if [ "$code" -ne 0 ] || [ "$f" -ne 0 ]; then fail=$((fail + 1)); say "FAIL $name ($p pass, $f fail, exit $code)"; grep '^FAIL' "$O/$name.txt" | head -5; tail -3 "$O/$name.txt"
    else say "ok   $name ($p pass$(grep -q '^SKIP' "$O/$name.txt" && echo ', skipped'))"; fi
  done
}

[ -f verger/tools/check.js ] || { echo "verger/ is empty: git submodule update --init"; exit 1; }
FIX=${SACRISTY_FIXTURES:-$T/fixtures}; export SACRISTY_FIXTURES=$FIX VERGER_REPO=$R/verger VERGER=$R/verger

cp "$S/lib.js" "$T/lib.js"
SACRISTY_LAME_STUB=1 python3 "$S/build.py" "$O/S.html" > "$O/build.txt" 2>&1 || { echo "FAIL build"; cat "$O/build.txt"; exit 1; }
python3 "$S/build.py" "$O/real.html" > /dev/null 2>&1 || { echo "FAIL build (with the real encoder)"; exit 1; }
cmp -s "$O/real.html" make/index.html || { echo "FAIL make/index.html is out of date: run python3 audio/studio/build.py and commit it"; fail=$((fail + 1)); }
python3 "$S/build_check.py" "$O/check.html" > /dev/null 2>&1 || { echo "FAIL build (the checker page)"; exit 1; }
cmp -s "$O/check.html" check/index.html || { echo "FAIL check/index.html is out of date: run python3 audio/studio/build_check.py and commit it"; fail=$((fail + 1)); }

cd "$T"
run playback node playback.test.js "$O/S.html" new "$O/pb.json"
run readings-studio node readings-studio.test.js "$O/S.html"
run pictures-studio node pictures-studio.test.js "$O/S.html"
run director node director.test.js "$O/S.html"
run readme node readme.test.js "$O/S.html"
run workouts-studio node workouts-studio.test.js "$O/S.html"
run whole-studio node whole-studio.test.js "$O/S.html"
run nav node nav.test.js "$O/S.html"
run listen-studio node listen-studio.test.js "$O/S.html"
run sort-studio node sort-studio.test.js "$O/S.html"
run organize-studio node organize-studio.test.js "$O/S.html"
run folders node folders.test.js "$O/S.html"
run check node check.test.js "$O/check.html"
run readings node readings.test.js
for t in stray trim chapter workouts whole sort shape media long pictures madebyhand verger-record producer safecopy; do run "$t" node "$t.test.js"; done
cd "$R/verger"
for t in check liftoscript pages; do run "verger-$t" node "test/$t.test.js"; done
for t in shelf tracks keepup doors replay shelfalone made; do run "verger-$t" node "test/$t.test.js" index.html; done
cd "$R"
run cartridges python3 cartridges/test_cartridges.py
run archive python3 tools/archive_test.py
run edition node tools/edition.test.js
run offline-copy sh -c "python3 tools/preserve.py $O/offline.zip && echo PASS the offline copy holds every app and page, and unpacks byte for byte"
run desk-import node "$T/desk-import.test.js"
run catalog node tools/catalog.test.js
results

# The cartridges read and pack exactly as before: what Sacristan reads from each, and what pack/build.py packs.
digest() {   # digest <cartridge folder> <name>
  node "$T/cartridge_dump.js" "$1" 2000-01-01 | md5sum | cut -c1-32 | sed "s/^/read $2 /"
  python3 pack/build.py --cartridge "$1/cartridge.json" --audio "$O/none" --qc "$O/none" --out "$O/$2.zip" > /dev/null &&
    python3 -c 'import json,sys,zipfile,hashlib; m=json.loads(zipfile.ZipFile(sys.argv[1]).read("verger.json")); m["version"]="2000-01-01"; print(hashlib.md5(json.dumps(m,sort_keys=True).encode()).hexdigest())' "$O/$2.zip" | sed "s/^/pack $2 /"
}
if [ "$FIX" = "$T/fixtures" ]; then
  { digest cartridges/example example; digest "$FIX/course" course; } | awk '{print $1, $2, $3}' > "$O/golden.txt"
  if [ "${1:-}" = "--approve" ]; then cp "$O/golden.txt" tools/golden.txt; say "ok   golden (new tools/golden.txt written)"
  elif diff tools/golden.txt "$O/golden.txt" > "$O/golden.diff"; then say "ok   golden (cartridges read and pack exactly as before)"
  else fail=$((fail + 1)); say "FAIL golden: a cartridge now reads or packs differently"; cat "$O/golden.diff"; fi
fi

echo; if [ $fail -eq 0 ]; then echo "GREEN: $pass checks passed"; else echo "RED: $fail failed ($pass checks passed)"; exit 1; fi
