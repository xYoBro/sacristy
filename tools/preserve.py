"""Build a portable offline distribution from tracked application files only."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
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

def build(target):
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
        hashes = inventory(tree)
        with zipfile.ZipFile(target, "x", zipfile.ZIP_DEFLATED) as z:
            z.writestr("SHA256.json", json.dumps(hashes, sort_keys=True, indent=2))
            for name in hashes:
                z.write(tree / name, "Sacristy/" + name)
        unpack = Path(tmp) / "unpack"
        with zipfile.ZipFile(target) as z:
            z.extractall(unpack)
        compare(unpack / "Sacristy", json.loads((unpack / "SHA256.json").read_text()))
        print(f"Verified {len(hashes)} files in {target}")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    build(parser.parse_args().output)
