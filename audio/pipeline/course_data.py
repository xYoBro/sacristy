"""Turn a cartridge (cartridge.json + scripts.txt) into the data Sacristan, the pipeline and the packed cartridge share.

    python3 course_data.py <cartridge folder | cartridge.json | scripts.txt> [out.json]

A scripts.txt alone is read with the example cartridge's settings (cartridges/example/cartridge.json).
Sacristan reads cartridges itself, with cartridge.js (the same rules in JavaScript; a test keeps the two in step).
The formats are in cartridges/README.md.

Every spoken run between two non-spoken items (a bell or a silence) is one "part". Parts are what get
recorded, one take at a time, so every edit point falls inside a silence, where it can't be heard.
"""
import hashlib, json, re, sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
DEFAULT_CARTRIDGE = REPO / "cartridges" / "example" / "cartridge.json"
# What a cartridge calls things when it doesn't say. ("Part" is taken: a part is one take in Sacristan.)
WORDS = {"step": "Step", "steps": "Steps", "group": "Section", "groups": "Sections", "library": "Library"}


def slug(s):
    s = re.sub(r"[^A-Za-z0-9 ]+", "", s).strip()
    return re.sub(r"\s+", "-", s)


def load_cartridge(path=None):
    """cartridge.json (or the folder that holds it) with its file paths made absolute and defaults filled in."""
    p = Path(path or DEFAULT_CARTRIDGE).resolve()
    if p.is_dir():
        p = p / "cartridge.json"
    c = json.loads(p.read_text(encoding="utf-8-sig"))
    for k in ("scripts", "library", "bible"):
        if c.get(k):
            c[k] = str((p.parent / c[k]).resolve())
    for k in ("code", "title"):
        if not c.get(k):
            raise SystemExit(f"{p.name}: needs a \"{k}\".")
    c.setdefault("id", c["code"].lower())
    c["words"] = {**WORDS, **c.get("words", {})}
    c.setdefault("narrator", "")
    c.setdefault("language", "en")
    c.setdefault("genre", "Spoken Word")
    c.setdefault("pace", "free")
    c.setdefault("prayers", [])
    c.setdefault("bellSeconds", 6)
    c.setdefault("kbps", 64)
    c["_path"] = str(p)
    return c


def mark_line(text, prayers):
    """Split a line into spans: plain text and quoted text."""
    spans = []
    pos = 0
    for m in re.finditer(r'"[^"]+"', text):
        if m.start() > pos:
            spans.append(["t", text[pos:m.start()]])
        spans.append(["q", m.group(0)])
        pos = m.end()
    if pos < len(text):
        spans.append(["t", text[pos:]])
    kind = "prayer" if prayers and text.startswith(tuple(prayers)) else ("quote" if any(s[0] == "q" for s in spans) else "say")
    return {"text": text, "kind": kind, "spans": spans}


def parse(path, cart):
    code, W = cart["code"], cart["words"]
    days, cur = [], None
    for raw in open(path, encoding="utf-8-sig"):
        line = raw.rstrip("\n")
        if line.startswith("=== "):
            f = [x.strip() for x in line[4:].split("|")]
            if len(f) != 4:
                raise SystemExit(f"{path}: a heading needs four fields, label | title | group | minutes: {line}")
            head, theme, group, target = f
            num = re.match(rf"{re.escape(W['step'])}\s+(\d+)$", head, re.I)   # "DAY 7"; anything else is the introduction
            n = int(num.group(1)) if num else 0
            g = re.match(r"\S+ (\d+): (.+)", group)
            cur = dict(n=n, id="", label=head, title=(cart.get("intro") or head.title()) if n == 0 else f"{W['step']} {n}",
                       theme=theme, stage=int(g.group(1)) if g else None, stageName=g.group(2).strip() if g else "",
                       target=int(target), aim="", reflect=[], lectio="", sources="", guide="", carry="",
                       notes=[], items=[], _text=[])
            days.append(cur)
            continue
        if cur is None or not line.strip():
            continue
        if line.startswith("@note "):        # a reading note for the narrator; not part of the script's version
            cur["notes"].append(line[6:].strip())
            continue
        cur["_text"].append(line)
        if line.startswith("@"):
            k, v = line[1:].split(" ", 1)
            if k == "reflect":
                cur["reflect"] = v.split("|")
            elif k in ("aim", "lectio", "sources", "guide", "carry"):
                cur[k] = v
            elif k == "text":     # a step to read, not hear (Sacristan packs these; see cartridges/README.md)
                cur.setdefault("text", []).append(v.strip())
            elif k == "page":     # a page of its own from Source/pages
                f = [x.strip() for x in v.split("|")]
                cur.setdefault("pages", []).append({"file": f[0], "after": len(f) > 1 and f[1] == "after"})
            continue
        if line.startswith("* bell"):
            cur["items"].append({"t": "bell", "s": cart["bellSeconds"]})
        elif line.startswith("~ "):
            m, s = line[2:].split(":")
            cur["items"].append({"t": "sil", "s": int(m) * 60 + int(s)})
        else:
            if not cur["items"] or cur["items"][-1]["t"] != "part":
                cur["items"].append({"t": "part", "lines": []})
            cur["items"][-1]["lines"].append(mark_line(line, cart["prayers"]))
    # a step with no group (an introduction) files with the group of the step after it
    for i in range(len(days) - 1, -1, -1):
        if days[i]["stage"] is None:
            nxt = next((d for d in days[i + 1:] if d["stage"] is not None), None)
            days[i]["stage"], days[i]["stageName"] = (nxt["stage"], nxt["stageName"]) if nxt else (1, W["group"] + " 1")
    width = max(2, len(str(max([d["n"] for d in days] or [0]))))
    IL = cart.get("idLetters") or {}   # the letters kept from the words it was made with (see cartridge.js)
    sl, gl = (IL.get("step") or W["step"])[:1].upper(), (IL.get("group") or W["group"])[:1].upper()
    for d in days:
        d["id"] = f"{code}-{sl}{d['n']:0{width}d}"
        k = 0
        for it in d["items"]:
            if it["t"] == "part":
                k += 1
                it["p"] = k
                it["id"] = f"{d['id']}-P{k:02d}"
                it["words"] = sum(len(l["text"].split()) for l in it["lines"])
        d["parts"] = k
        d["folder"] = f"{gl}{d['stage']}_{slug(d['stageName'])}/{sl}{d['n']:0{width}d}"
        d["name"] = f"{d['id']}_{slug(d['theme'])}"
        d["version"] = hashlib.sha1("\n".join(d.pop("_text")).encode()).hexdigest()[:10]
    return days


def build(path=None):
    """path: a cartridge folder or its cartridge.json, or a scripts.txt (read with the default cartridge)."""
    if path and (str(path).endswith(".json") or Path(path).is_dir()):
        cart = load_cartridge(path)
    else:
        cart = load_cartridge()
        if path:
            cart["scripts"] = str(Path(path).resolve())
    days = parse(cart["scripts"], cart)
    stages = {}
    for d in days:
        stages.setdefault(d["stage"], d["stageName"])
    pub = {k: v for k, v in cart.items() if not k.startswith("_") and k not in ("scripts", "library", "bible")}
    return {"course": cart["code"], "title": cart["title"], "cartridge": pub,
            "stages": [{"n": k, "name": v} for k, v in sorted(stages.items())],
            "days": days}


WPM = 130          # the pace the scripts are written for
PART_WORDS = 140   # a part longer than this is hard to read in one clean take


def check(data):
    """Lint a cartridge before anyone records it. Returns (errors, warnings).
    Errors break the cartridge, so building a page stops on them. Warnings are worth a look but can be recorded."""
    err, warn = [], []
    ids = [d["id"] for d in data["days"]]
    intros = [d for d in data["days"] if d["n"] == 0]
    if len(set(ids)) != len(ids) and len(intros) <= 1:
        err.append("Two steps have the same number: " + ", ".join(sorted({i for i in ids if ids.count(i) > 1})))
    if len(intros) > 1:
        step = data["cartridge"]["words"]["step"]
        err.append(f"Only one heading can be the introduction, but these don't read \"{step.upper()} n\": "
                   + ", ".join(d["label"] for d in intros) + f". Headings use the cartridge's word for a step (words.step is \"{step}\").")
    if not data["days"]:
        err.append("No steps found. Each one starts with a heading line (see cartridges/README.md).")
    for d in data["days"]:
        where = f"{d['id']} ({d['theme']})"
        if not d["items"] and d.get("text"):
            continue
        if not d["items"]:
            err.append(f"{where}: no script under the heading.")
            continue
        if not any(it["t"] == "part" for it in d["items"]):
            err.append(f"{where}: nothing to say.")
        for a, b in zip(d["items"], d["items"][1:]):
            if a["t"] == "sil" and b["t"] == "sil":
                err.append(f"{where}: two silences in a row; join them.")
                break
        if re.fullmatch(r"What this .+ is for, in a sentence\.", d["aim"]):
            d["aim"] = ""   # the starting line of a new step, never changed
        words = sum(it.get("words", 0) for it in d["items"] if it["t"] == "part")
        est = (words / WPM * 60 + sum(it["s"] for it in d["items"] if it["t"] != "part")) / 60
        if d["target"] and not 0.8 <= est / d["target"] <= 1.2:
            warn.append(f"{where}: runs about {est:.1f} min at {WPM} words a minute; the heading says {d['target']}.")
        for pg in d.get("pages", []):
            if not pg["file"]:
                err.append(f"{where}: @page needs a file name from Source/pages.")
        if sum(1 for pg in d.get("pages", []) if pg["after"]) > 1:
            err.append(f"{where}: only one page can open when it ends.")
        for it in d["items"]:
            if it["t"] == "part" and it["words"] > PART_WORDS:
                warn.append(f"{where}: part {it['p']} is {it['words']} words. Break it with a short silence (~ 0:03) so it can be read in one take.")
    return err, warn


def report(data, err, warn):
    """The check's summary, as printed by --check and by the page build."""
    mins = sum(d["target"] for d in data["days"])
    lines = [f"{data['title']}: {len(data['days'])} steps, {sum(d['parts'] for d in data['days'])} parts to record, about {mins // 60} h {mins % 60} min in all."]
    lines += ["Must fix:"] + [" - " + p for p in err] if err else []
    lines += ["Worth a look:"] + [" - " + p for p in warn] if warn else []
    if not err:
        lines.append("Ready to record.")
    return "\n".join(lines)


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--check"]
    data = build(args[0] if args else None)
    if "--check" in sys.argv:
        err, warn = check(data)
        print(report(data, err, warn))
        sys.exit(1 if err else 0)
    out = args[1] if len(args) > 1 else None
    s = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    if out:
        open(out, "w", encoding="utf-8").write(s)
    print(len(data["days"]), "steps,", sum(d["parts"] for d in data["days"]), "parts")
