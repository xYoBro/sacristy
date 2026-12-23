"""Pack a cartridge for Verger: one zip that Verger loads on a phone.

    python3 pack/build.py [--cartridge cartridges/example/cartridge.json] [--audio DIR] [--out PATH]

Reads the cartridge (cartridge.json, its scripts.txt, and its library and Bible text if it names them).
Sacristan's Finish writes the same packed cartridge into the Cartridges folder by itself; this script is the backup.

Audio: every finished MP3 found under --audio whose name starts with a step id goes into the zip. Steps
without one are still listed; their recording can be added on the phone later, or the cartridge packed again. MP3s are
stored, not compressed, so the phone can read each one straight out of the zip. With --qc DIR, each step also
gets its recording's facts (length, dates, loudness, timeline) from the pipeline's QC reports.

The packed-cartridge format is documented in the Verger repo (FORMAT.md); cartridges in cartridges/README.md.
"""
import argparse, json, re, sys, zipfile
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "audio" / "pipeline"))
from course_data import build as build_course, load_cartridge, DEFAULT_CARTRIDGE  # noqa: E402

BOOK_ALIASES = {"Psalm": "Psalms"}


def load_drb(path):
    verses = {}
    for line in open(path, encoding="utf-8"):
        book, _abbr, _n, ch, v, text = line.rstrip("\n").split("\t")
        verses[(book, int(ch), int(v))] = text
    return verses


def verses_of(drb, b, ranges):
    verses = []
    for i, (c, a, z) in enumerate(ranges):
        if i:
            verses.append(None)  # a gap between ranges
        for v in range(a, z + 1):
            t = drb.get((b, c, v))
            if t is None:
                raise SystemExit(f"missing {b} {c}:{v}")
            verses.append([v, t])
    return verses


def parse_lectio(ref, drb):
    """'Romans 8:14–16, 26–27' -> passages with verse text; notes kept apart."""
    passages, notes = [], []
    book = None
    for seg in [s.strip() for s in ref.split(";")]:
        for m in re.finditer(r"\(([^)]*)\)", seg):
            notes.append(m.group(1))
        seg = re.sub(r"\s*\([^)]*\)", "", seg).strip()
        mb = re.match(r"^((?:[123] )?[A-Z][A-Za-z ]*?) (\d.*)$", seg)
        inherited = False
        if mb:
            book, rest = mb.group(1), mb.group(2)
        elif re.match(r"^\d", seg) and book:
            rest, inherited = seg, True
        else:
            if seg:
                notes.append(seg)
            continue
        b = BOOK_ALIASES.get(book, book)
        last_v = lambda ch: max([v for (bk, c, v) in drb if bk == b and c == ch] or [0]) or sys.exit(f"no text for {b} {ch}")
        span = re.match(r"^(\d+)(?::(\d+))?\s*[–-]\s*(\d+):(\d+)$", rest) or re.match(r"^(\d+)()\s*[–-]\s*(\d+)()$", rest)
        if span:  # across chapters: "1–3" or "5:1–7:29". Each chapter becomes its own passage.
            c1, v1, c2, v2 = int(span.group(1)), int(span.group(2) or 1), int(span.group(3)), span.group(4)
            for ch in range(c1, c2 + 1):
                a = v1 if ch == c1 else 1
                z = int(v2) if (ch == c2 and v2) else last_v(ch)
                whole = a == 1 and z == last_v(ch)
                passages.append({"ref": f"{book} {ch}" if whole else f"{book} {ch}:{a}–{z}", "verses": verses_of(drb, b, [(ch, a, z)])})
            continue
        if ":" not in rest:  # whole chapter
            ch = int(rest)
            ranges = [(ch, 1, last_v(ch))]
            label = f"{book} {ch}"
        else:
            ch_s, vs_s = rest.split(":", 1)
            ch = int(ch_s)
            ranges = []
            for part in vs_s.split(","):
                part = part.strip()
                if re.search(r"[–-]", part):
                    a, z = re.split(r"[–-]", part)
                    ranges.append((ch, int(a), int(z)))
                else:
                    ranges.append((ch, int(part), int(part)))
            label = rest if inherited else f"{book} {rest}"
        passages.append({"ref": label, "verses": verses_of(drb, b, ranges)})
    return passages, notes


def cap(s):
    return s[:1].upper() + s[1:]


def manifest(cartridge=None, qc=None):
    """verger.json for a cartridge. qc: {step id: QC report} adds each recording's length and timeline."""
    cart = load_cartridge(cartridge)
    course = build_course(cart["_path"])
    W = cart["words"]
    drb = load_drb(cart["bible"]) if cart.get("bible") else None
    library = json.load(open(cart["library"], encoding="utf-8")) if cart.get("library") else []
    by_title = {p["title"].lower(): p for p in library}
    by_id = {p["id"]: p for p in library}
    rp = cart.get("readingPanel") or {}
    steps = []
    for d in course["days"]:
        if d.get("text") or d.get("pages"):
            raise SystemExit(f"{d['id']}: steps to read and pages of their own (@text, @page) are packed by Sacristan, not this script.")
        panels = []
        if d["lectio"] and drb is not None:
            passages, notes = parse_lectio(d["lectio"], drb)
            ref = "; ".join(p["ref"] for p in passages)
            lectio = [{"t": "note", "text": cap(n) + "."} for n in notes]
            one = len(passages) == 1
            for p in passages:
                lectio.append({"t": "passage", "ref": "" if one else p["ref"], "verses": p["verses"]})
            panel = {"id": "lectio", "title": rp.get("title", "Reading"), "hint": ref, "heading": ref, "blocks": lectio}
            if rp.get("moves"):
                panel["guided"] = {"moves": rp["moves"], "dimLast": True, "end": rp.get("end", "Done")}
            panels.append(panel)
        if d["reflect"]:
            panels.append({"id": "after", "title": cart.get("afterPanel", "Afterwards"), "hint": f"{len(d['reflect'])} question{'' if len(d['reflect']) == 1 else 's'}", "after": True,
                           "blocks": [{"t": "questions", "items": [r.strip() for r in d["reflect"]]}]})
        step = {
            "id": d["id"],
            "label": d["title"],
            "short": str(d["n"]),
            "title": d["theme"],
            "group": None if d["n"] == 0 else str(d["stage"]),
            "aim": d["aim"],
            "audio": f"audio/{d['id']}.mp3",
            "minutes": d["target"],
            "panels": panels,
            "v": d["version"],
        }
        if d["carry"]:
            step["carry"] = d["carry"]
        if d["guide"]:   # one page, or several: @guide Rosary|Confession
            step["links"] = []
            for want in [x.strip() for x in d["guide"].split("|") if x.strip()]:
                g = by_id.get(want) or by_title.get(want.lower())
                if not g:
                    raise SystemExit(f"{d['id']}: @guide {want} is not a library page")
                step["links"].append({"text": g["title"], "to": "library:" + g["id"]})
        r = (qc or {}).get(d["id"])
        if r and r.get("recording"):
            if r["recording"].get("imported"):
                step["provenance"] = "imported"
            step["recording"] = r["recording"]   # built once, by the finishing code (finish.js / process.py)
        steps.append(step)
    man = {
        "verger": 1,
        "id": cart["id"],
        "title": cart["title"],
        "version": date.today().isoformat(),
        "pace": cart["pace"],
        "words": {k: W[k] for k in ("step", "steps", "group", "library") if k in W} | ({"libraryTitle": W["libraryTitle"]} if W.get("libraryTitle") else {}),
        "groups": [{"id": str(s["n"]), "title": cart["title"] if len(course["stages"]) == 1 and s["name"] == "First section" else s["name"]} for s in course["stages"]],
        "steps": steps,
        "meta": cartridge_meta(cart),
    }
    if library:
        man["library"] = library
    if cart.get("end"):
        man["end"] = cart["end"]
    if cart.get("shelf"):
        man["shelf"] = cart["shelf"]   # the kind of cartridge, for Verger's shelves
    return man


def cartridge_meta(cart):
    """Who made the cartridge and in what language: for cataloging. Verger ignores fields it doesn't know."""
    return {k: cart[k] for k in ("code", "narrator", "language", "genre") if cart.get(k)}



def cart_file(c):
    """The cartridge's file name, as Sacristan writes it: its title, safe on any computer ("The Bible.verger.zip")."""
    import unicodedata
    t = unicodedata.normalize("NFC", str(c.get("title") or ""))
    t = re.sub(r'[/\\:*?"<>|\x00-\x1f]', " ", t)
    t = re.sub(r"\s+", " ", t).strip()
    t = re.sub(r"[. ]+$", "", t)[:80]
    if not t or re.fullmatch(r"(con|prn|aux|nul|com\d|lpt\d)", t, re.I):
        t = c["code"]
    return t + ".verger.zip"

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cartridge", default=str(DEFAULT_CARTRIDGE))
    ap.add_argument("--audio", default=str(ROOT / "audio" / "release"))
    ap.add_argument("--qc", default=str(ROOT / "audio" / "qc"))
    ap.add_argument("--out")
    a = ap.parse_args()
    cart = load_cartridge(a.cartridge)
    qc = {f.stem: json.load(open(f)) for f in Path(a.qc).glob("*.json")} if Path(a.qc).exists() else {}
    man = manifest(a.cartridge, qc)
    stable = cart.get("stepIds", {})
    ids = sorted((s["id"] for s in man["steps"]), key=len, reverse=True)
    for step in man["steps"]:
        step["id"] = stable.get(step["id"], step["id"])
        step["audio"] = f"audio/{step['id']}.mp3"
    if len(set(s["id"] for s in man["steps"])) != len(ids):
        raise SystemExit("Duplicate step identities")
    found = {}
    for f in sorted(Path(a.audio).rglob("*.mp3")) if Path(a.audio).exists() else []:
        sid = next((i for i in ids if f.name.startswith(i)), None)
        if sid:
            found[sid] = f
    out = Path(a.out or cart_file(cart))
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".tmp")
    with zipfile.ZipFile(tmp, "w") as z:
        z.writestr("verger.json", json.dumps(man, ensure_ascii=False, separators=(",", ":")), compress_type=zipfile.ZIP_DEFLATED)
        for sid, f in sorted(found.items()):
            z.write(f, f"audio/{stable.get(sid, sid)}.mp3", compress_type=zipfile.ZIP_STORED)
    tmp.replace(out)
    print(f"{out}: {len(man['steps'])} steps, {len(found)} recordings, {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
