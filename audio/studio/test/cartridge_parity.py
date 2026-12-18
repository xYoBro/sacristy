"""Sacristan reads cartridges with cartridge.js; the pipeline with course_data.py and pack/build.py.
This checks they read every cartridge here exactly the same: steps, parts, ids, folders, script versions,
the check's report and the Verger manifest. A different version would make Sacristan say a recorded day's
script changed when it didn't.
    python3 audio/studio/test/cartridge_parity.py [cartridge folder ...]"""
import json, os, subprocess, sys, tempfile, importlib.util
from datetime import date
from pathlib import Path
HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
sys.path.insert(0, str(REPO / "audio" / "pipeline"))
from course_data import build, check, report  # noqa: E402
spec = importlib.util.spec_from_file_location("disc_build", REPO / "pack" / "build.py")
disc = importlib.util.module_from_spec(spec); spec.loader.exec_module(disc)


def js(folder):
    out = subprocess.run(["node", str(HERE / "cartridge_dump.js"), str(folder), date.today().isoformat()], capture_output=True, text=True, check=True).stdout
    return json.loads(out)


def py(folder):
    data = build(str(folder))
    err, warn = check(data)
    man = disc.manifest(str(folder)) if not err else None
    return {"data": json.loads(json.dumps(data)), "disc": json.loads(json.dumps(man)) if man else None, "report": report(data, err, warn)}


def first_diff(a, b, at="$"):
    if type(a) != type(b):
        return f"{at}: {a!r:.80} vs {b!r:.80}"
    if isinstance(a, dict):
        for k in sorted(set(a) | set(b)):
            if k not in a or k not in b:
                return f"{at}.{k}: only in {'JS' if k in a else 'Python'}"
            d = first_diff(a[k], b[k], f"{at}.{k}")
            if d:
                return d
    elif isinstance(a, list):
        if len(a) != len(b):
            return f"{at}: {len(a)} items vs {len(b)}"
        for i, (x, y) in enumerate(zip(a, b)):
            d = first_diff(x, y, f"{at}[{i}]")
            if d:
                return d
    elif a != b:
        return f"{at}: {a!r:.120} vs {b!r:.120}"
    return None


def broken():
    """A cartridge the check must stop: both readers must say the same."""
    d = Path(tempfile.mkdtemp()) / "bx"
    (d / "Source").mkdir(parents=True)
    (d / "cartridge.json").write_text(json.dumps({"cartridge": 1, "code": "BX", "title": "Broken", "scripts": "Source/scripts.txt"}))
    (d / "Source" / "scripts.txt").write_text("=== DAY 1 | A | Week 1: X | 1\n* bell\n~ 0:10\n~ 0:10\n=== DAY 2 | B | Week 1: X | 1\r\nHello.  \r\n@aim x\n")
    return d


def renamed():
    """The example with its words changed after it was made (Director.renameWords): both readers keep its old id letters."""
    import shutil
    d = Path(tempfile.mkdtemp()) / "renamed"
    shutil.copytree(REPO / "cartridges" / "example", d)
    js_ = ("const D=require(process.argv[1]),fs=require('fs'),f=process.argv[2];const raw=JSON.parse(fs.readFileSync(f+'/cartridge.json','utf8'));"
           "const w=D.wordsCheck({step:'Session',group:'Part'}).words,t=fs.readFileSync(f+'/Source/scripts.txt','utf8');"
           "fs.writeFileSync(f+'/Source/scripts.txt',D.renameWords(t,raw,w).text);fs.writeFileSync(f+'/cartridge.json',JSON.stringify(D.withWords(raw,w),null,2));")
    subprocess.run(["node", "-e", js_, str(HERE.parent / "director.js"), str(d)], check=True)
    return d


FIX = Path(os.environ.get("SACRISTY_FIXTURES", REPO / "cartridges"))   # real cartridges, kept privately
folders = [Path(f) for f in sys.argv[1:]] or [*([FIX / "ndc"] if (FIX / "ndc").exists() else []), REPO / "cartridges" / "example", renamed(), broken()]
bad = 0
for f in folders:
    a, b = js(f), py(f)
    if "error" in a:
        print("FAIL", f.name, "JS could not read it:", a["error"]); bad += 1; continue
    d = first_diff(a, b)
    n = len(b["data"]["days"])
    print(("FAIL " + f.name + " " + d) if d else f"PASS {f.name}: the same {n} steps, versions, report and manifest"); bad += bool(d)
sys.exit(1 if bad else 0)
