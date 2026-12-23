"""Local Sacristy archive checks. Only create new destinations, never modify sources.
Reads and restores the safe copies Sacristan makes too (audio/studio/safecopy.js): the two share one layout."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sys
import unicodedata

# Files a computer leaves about by itself, such as Finder's .DS_Store. safecopy.js passes over the same ones.
JUNK = re.compile(r"(\.DS_Store|\._.*|\.localized|Icon\r|Thumbs\.db|desktop\.ini|\.Trashes|\.Spotlight-V100|\.fseventsd|\.TemporaryItems)$|.*\.crswap$", re.I)


def inventory(root):
    result = {}
    def stop(error):
        raise error
    for parent, dirs, files in os.walk(root, onerror=stop):
        dirs[:] = [d for d in dirs if not JUNK.match(d)]
        files = [f for f in files if not JUNK.match(f)]
        for name in dirs + files:
            path = Path(parent) / name
            if path.is_symlink() or not (path.is_file() or path.is_dir()):
                raise ValueError(f"Unsupported link or special file: {path}")
            if path.is_dir():
                continue
            digest = hashlib.sha256()
            with path.open("rb") as f:
                for chunk in iter(lambda: f.read(1024 * 1024), b""):
                    digest.update(chunk)
            result[path.relative_to(root).as_posix()] = digest.hexdigest()
    if not result:
        raise ValueError(f"No files found in {root}")
    return result


def inspect(root):
    issues = []
    for path in root.rglob("*"):
        if path.name.startswith(".moving ") or path.name == "pending-edit.json":
            issues.append(f"Interrupted edit: {path}")
        if not path.is_dir() or "takes" not in path.relative_to(root).parts:
            continue
        if {"Set aside", "_sessions"} & set(path.parts):
            continue
        audio = {p.name for p in path.iterdir() if p.suffix.lower() in (".wav", ".flac")}
        manifest = path / "manifest.json"
        if not (audio or manifest.exists()):
            continue
        try:
            record = json.loads(manifest.read_text(encoding="utf8"))
            parts = record["parts"]
            known = {t["file"] for e in [*parts.values(), *record.get("setAside", [])] for t in e["takes"]}
            for e in parts.values():
                if e.get("keep") and e["keep"] not in {t["file"] for t in e["takes"]}:
                    issues.append(f"Unknown selected take in {manifest}")
            for name in sorted(known - audio):
                issues.append(f"Missing: {path / name}")
            for name in sorted(audio - known):
                issues.append(f"Unlisted: {path / name}")
        except (OSError, ValueError, TypeError, KeyError, AttributeError) as error:
            issues.append(f"Check {manifest}: {error}")
    return issues


def compare(root, expected):
    found = inventory(root)
    spelled = lambda names: {unicodedata.normalize("NFC", k): v for k, v in names.items()}   # some drives spell é another way
    mine, expected = spelled(found), spelled(expected)
    changed = [k for k in mine.keys() | expected.keys() if mine.get(k) != expected.get(k)]
    if changed:
        raise ValueError("Verification failed for " + ", ".join(sorted(changed)))
    return found


def verified(root):
    expected = json.loads((root / "SHA256.json").read_text(encoding="utf8"))
    if not isinstance(expected, dict) or (root / "Sacristy").is_symlink():
        raise ValueError("Invalid backup")
    return compare(root / "Sacristy", expected)


def copy_new(src, dst, restore=False):
    src, dst = src.resolve(), dst.resolve()
    if dst == src or src in dst.parents or dst.exists():
        raise ValueError("Choose a new destination outside the source")
    expected = verified(src) if restore else inventory(src)
    source = src / "Sacristy" if restore else src
    target = dst if restore else dst / "Sacristy"
    if not restore:
        dst.mkdir()
    shutil.copytree(source, target, symlinks=True, ignore=lambda _, names: [n for n in names if JUNK.match(n)])
    compare(target, expected)
    compare(source, expected)
    if not restore:
        (dst / "SHA256.json").write_text(json.dumps(expected, sort_keys=True, indent=2), encoding="utf8")
        verified(dst)
    return expected


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["inspect", "backup", "verify", "restore"])
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path, nargs="?")
    args = parser.parse_args()
    if not args.source.is_dir():
        parser.error("Select a source folder")
    if args.action == "inspect":
        result = inventory(args.source)
        issues = inspect(args.source)
        if issues:
            raise ValueError("\n".join(issues))
    elif args.action == "verify":
        result = verified(args.source)
    else:
        if not args.destination:
            parser.error("Provide a new destination folder")
        result = copy_new(args.source, args.destination, args.action == "restore")
    print(f"{args.action} complete. Checked {len(result)} files.")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, shutil.Error) as error:
        sys.exit(f"Stopped. Do not use a partial copy. {error}")
