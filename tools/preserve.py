"""Build a portable offline distribution from tracked application files only.
Every publish makes one (.github/workflows/publish.yml): the front page offers it as Sacristy-apps.zip, and Sacristan puts
it on the drive beside a safe copy. The same code always makes the same bytes, so its fingerprint only changes with it."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
import time
import zipfile
from archive import inventory, compare

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ("make/", "sacristan/", "shots/", "check/", "docs/", "cartridges/", "tools/", "folder/", "pack/", "audio/")
PLAYER = ("samples/", "tools/")
def include(folder, prefixes):
    names = subprocess.check_output(["git", "ls-files", "-z"], cwd=folder).decode().split("\0")
    for name in names:
        if not name or name.startswith(".") or "/test/" in name or name.startswith("test/"):
            continue
        if name.startswith(prefixes) or ("/" not in name and name != "verger"):
            src = folder / name
            if not src.is_file() or src.is_symlink():
                raise ValueError(name)
            yield src

def git(folder, *args):
    return subprocess.check_output(["git", *args], cwd=folder).decode().strip()

ABOUT = """SACRISTY, THE APPS

As of {day}. Everything here works with no internet. Nothing needs installing.

  To make or change a cartridge: open index.html in Google Chrome, then press Make one.
  To listen: open index.html, then press Listen, and load a .verger.zip.

If Safari opens instead of Chrome: right-click index.html, then Open With, then Google Chrome.
None of your own work is in this folder. That's in your Sacristy folder, wherever you keep it.

The code: sacristy {ours}, verger {verger}. Free to use, change and pass on, under the MIT license.
"""

def build(target, about=None):
    when = int(git(ROOT, "log", "-1", "--format=%ct"))
    day, stamp = time.strftime("%Y-%m-%d", time.gmtime(when)), time.gmtime(when)[:6]
    ours, verger = git(ROOT, "rev-parse", "--short=10", "HEAD"), git(ROOT / "verger", "rev-parse", "--short=10", "HEAD")
    with TemporaryDirectory() as tmp:
        tree = Path(tmp) / "Sacristy"
        for src in [*include(ROOT, PUBLIC), *include(ROOT / "verger", PLAYER)]:
            dst = tree / src.relative_to(ROOT)
            dst.parent.mkdir(exist_ok=True, parents=True)
            shutil.copyfile(src, dst)
        for required in ["index.html", "reference.html", "coast.svg", "make/index.html", "sacristan/classic.html", "verger/index.html", "verger/FORMAT.md",
                         "verger/samples/a-short-pause.zip", "verger/tools/check.js", "docs/RECOVERY.md"]:
            if not (tree / required).is_file():
                raise ValueError(required)
        (tree / "READ ME FIRST.txt").write_text(ABOUT.format(day=day, ours=ours, verger=verger), encoding="utf8")
        hashes = inventory(tree)
        with zipfile.ZipFile(target, "x") as z:
            def add(name, data):
                info = zipfile.ZipInfo(name, stamp)
                info.compress_type, info.external_attr = zipfile.ZIP_DEFLATED, 0o644 << 16
                z.writestr(info, data)
            add("SHA256.json", json.dumps(hashes, sort_keys=True, indent=2))
            for name in sorted(hashes):
                add("Sacristy/" + name, (tree / name).read_bytes())
        unpack = Path(tmp) / "unpack"
        with zipfile.ZipFile(target) as z:
            z.extractall(unpack)
        compare(unpack / "Sacristy", json.loads((unpack / "SHA256.json").read_text()))
        if about:
            data = Path(target).read_bytes()
            about.write_text(json.dumps({"version": f"{day} {ours}", "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data)}))
        print(f"Verified {len(hashes)} files in {target}")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--about", type=Path, help="also write its version, size and SHA-256 here, as JSON")
    args = parser.parse_args()
    build(args.output, args.about)
