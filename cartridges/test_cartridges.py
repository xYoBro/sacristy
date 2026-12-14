"""Every cartridge here checks clean and packs for Verger; the one generic Sacristan page builds.
    python3 cartridges/test_cartridges.py"""
import json, os, subprocess, sys, tempfile, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# The verger submodule (or VERGER=path): its tools/check.js is the one cartridge check.
VERGER = Path(os.environ.get("VERGER", ROOT / "verger"))
VERGER = VERGER if (VERGER / "tools/check.js").exists() else None
if not VERGER: print("note: verger/ is empty (git submodule update --init), so Verger's cartridge check was skipped")
ok = True


def run(*a, **kw):
    return subprocess.run([sys.executable, *map(str, a)], capture_output=True, text=True, **kw)


for cj in sorted(ROOT.glob("cartridges/*/cartridge.json")):
    cart = json.loads(cj.read_text())
    if "readings" in cart:   # recordings made before Sacristan (the Bible): no scripts; its plan and files are checked in node
        r = subprocess.run(["node", ROOT / "audio/studio/test/readings.test.js"], capture_output=True, text=True)
        good = r.returncode == 0 and "FAIL" not in r.stdout and "PASS" in r.stdout
        print("PASS" if good else "FAIL", cart["code"], "plan, books and files resolve (readings.test.js)", (r.stdout + r.stderr)[-300:] if not good else ""); ok &= good
        continue
    if "workouts" in cart:   # training days made from a lifting program: no recordings; built and checked in node
        r = subprocess.run(["node", ROOT / "audio/studio/test/workouts.test.js"], capture_output=True, text=True)
        good = r.returncode == 0 and "FAIL" not in r.stdout and "PASS" in r.stdout
        print("PASS" if good else "FAIL", cart["code"], "program builds into days and passes the checks (workouts.test.js)", (r.stdout + r.stderr)[-300:] if not good else ""); ok &= good
        continue
    tmp = Path(tempfile.mkdtemp())
    r = run(ROOT / "audio/pipeline/course_data.py", cj, "--check")
    good = r.returncode == 0
    print("PASS" if good else "FAIL", cart["code"], "checks clean:", (r.stdout.strip().splitlines() or [r.stderr.strip()[-200:]])[-1]); ok &= good
    r = run(ROOT / "pack/build.py", "--cartridge", cj, "--audio", tmp / "none", "--qc", tmp / "none", "--out", tmp / "d.zip")
    man = json.loads(zipfile.ZipFile(tmp / "d.zip").read("verger.json")) if r.returncode == 0 else {}
    good = man.get("id") == cart["id"] and man.get("title") == cart["title"] and all(s["id"].startswith(cart["code"] + "-") for s in man["steps"])
    print("PASS" if good else "FAIL", cart["code"], f"packs: {len(man.get('steps', []))} steps", r.stderr[-300:]); ok &= good
    if VERGER and man:   # the one cartridge check, from Verger: what Verger itself would turn away or show wrong
        r = subprocess.run(["node", VERGER / "tools/check.js", tmp / "d.zip"], capture_output=True, text=True)
        good = r.returncode == 0
        print("PASS" if good else "FAIL", cart["code"], "passes Verger's cartridge check:", (r.stdout.strip().splitlines() or [r.stderr.strip()[-200:]])[-1]); ok &= good

# Sacristan is one page for every cartridge: it reads the folder it's opened on, so it builds once, with none inside.
tmp = Path(tempfile.mkdtemp())
r = run(ROOT / "audio/studio/build.py", tmp / "S.html", env={**os.environ, "SACRISTY_LAME_STUB": "1"})
good = r.returncode == 0 and (tmp / "S.html").exists() and ('"code":"%s"' % json.loads((ROOT / "cartridges/example/cartridge.json").read_text())["code"]) not in (tmp / "S.html").read_text()
print("PASS" if good else "FAIL", "the generic Sacristan page builds", r.stderr[-300:]); ok &= good

# The page GitHub Pages serves (sacristan/index.html) is built from the sources here: it must match a fresh build.
r = run(ROOT / "audio/studio/build.py", tmp / "index.html", env={k: v for k, v in os.environ.items() if k != "SACRISTY_LAME_STUB"})
good = r.returncode == 0 and (tmp / "index.html").read_bytes() == (ROOT / "sacristan/index.html").read_bytes()
print("PASS" if good else "FAIL", "sacristan/index.html is up to date (if not: python3 audio/studio/build.py, and commit it)"); ok &= good

# A broken cartridge: the check names what must be fixed (Sacristan shows the same list and won't record).
bad = Path(tempfile.mkdtemp())
(bad / "cartridge.json").write_text(json.dumps({"cartridge": 1, "code": "BX", "title": "Broken", "scripts": "scripts.txt"}))
(bad / "scripts.txt").write_text("=== DAY 1 | A | Week 1: X | 1\n* bell\n~ 0:10\n~ 0:10\n=== DAY 2 | B | Week 1: X | 1\nHello.\n")
r = run(ROOT / "audio/pipeline/course_data.py", bad / "cartridge.json", "--check")
good = r.returncode == 1 and "Only one heading can be the introduction" in r.stdout and "nothing to say" in r.stdout and "two silences" in r.stdout
print("PASS" if good else "FAIL", "a broken cartridge fails the check with plain reasons"); ok &= good

# Readings a Bible-in-a-year cartridge needs: whole chapters, chapter ranges, ranges across chapters.
sys.path.insert(0, str(ROOT / "pack"))
import build as disc  # noqa: E402
FIX = Path(os.environ.get("SACRISTY_FIXTURES", ROOT / "cartridges"))   # a Bible text lives with the real cartridges
drb = disc.load_drb(FIX / "ndc/Source/drb.tsv") if (FIX / "ndc/Source/drb.tsv").exists() else None
want = {"Genesis 1–2": [("Genesis 1", 31), ("Genesis 2", 25)], "Matthew 5:3–6:4": [("Matthew 5:3–48", 46), ("Matthew 6:1–4", 4)],
        "Romans 8:14–16, 26–27": [("Romans 8:14–16, 26–27", 5)]} if drb else {}
if not drb: print("note: no Bible text in SACRISTY_FIXTURES, so the readings check was skipped")
for ref, exp in want.items():
    got = [(p["ref"], sum(1 for v in p["verses"] if v)) for p in disc.parse_lectio(ref, drb)[0]]
    good = got == exp
    print("PASS" if good else "FAIL", f"reading {ref}: {got}"); ok &= good
sys.exit(0 if ok else 1)
