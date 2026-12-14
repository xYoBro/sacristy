"""Make realistic fake studio packages (kokoro voice + room noise + hum) to test the pipeline."""
import io, json, os, sys, zipfile, datetime
from pathlib import Path
import numpy as np, soundfile as sf
from scipy.signal import resample_poly, lfilter
sys.path.insert(0, "/home/user/audio/pipeline")
from course_data import build
from kokoro_onnx import Kokoro

SR = 48000
rng = np.random.default_rng(7)
k = Kokoro("/tmp/kokoro.onnx", "/tmp/voices.bin")


ROOM_DB = float(__import__("os").environ.get("ROOM_DB", "-57"))


def room(n, level_db=None):
    level_db = ROOM_DB if level_db is None else level_db
    w = rng.standard_normal(n)
    b = [0.049922035, -0.095993537, 0.050612699, -0.004408786]
    a = [1, -2.494956002, 2.017265875, -0.522189400]
    p = lfilter(b, a, w)
    p *= 10 ** (level_db / 20) / np.sqrt(np.mean(p ** 2))
    t = np.arange(n) / SR
    hum = 10 ** ((ROOM_DB - 9) / 20) * (np.sin(2 * np.pi * 60 * t) + 0.5 * np.sin(2 * np.pi * 120 * t + 1))
    return (p + hum).astype(np.float32)


def say(text):
    y, sr = k.create(text, voice="am_michael", speed=0.88, lang="en-us")
    return resample_poly(y, SR, sr).astype(np.float32)


def wav16(y):
    b = io.BytesIO(); sf.write(b, np.clip(y, -1, 1), SR, subtype="PCM_16", format="WAV"); return b.getvalue()


def package(d, sid, out):
    files = {}
    parts = [i for i in d["items"] if i["t"] == "part"]
    man = {"id": d["id"], "day": d["n"], "title": d["title"], "theme": d["theme"], "stage": d["stage"],
           "stageName": d["stageName"], "folder": d["folder"], "scriptVersion": d["version"], "parts": {}}
    for i, p in enumerate(parts):
        speech = say(" ".join(l["text"] for l in p["lines"])) * 10 ** ((rng.uniform(-2, 2)) / 20) * 0.5
        lead, tail = rng.uniform(0.6, 1.4), rng.uniform(0.8, 1.6)
        n = int((lead + tail) * SR) + len(speech)
        y = room(n)
        a = int(lead * SR); y[a:a + len(speech)] += speech
        f = f"{p['id']}-T01.wav"
        files[f"{d['id']}/{f}"] = wav16(y)
        man["parts"][p["id"]] = {"takes": [{"n": 1, "file": f, "session": sid, "at": datetime.datetime.now().isoformat(),
                                             "durS": n / SR}], "keep": f}
        print(d["id"], p["id"], f"{len(speech)/SR:.1f}s", flush=True)
    files[f"{d['id']}/manifest.json"] = json.dumps(man, indent=2).encode()
    files[f"_sessions/{sid}/roomtone.wav"] = wav16(room(30 * SR))
    files[f"_sessions/{sid}/session.json"] = json.dumps({"id": sid, "noiseFloorDb": -57}).encode()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_STORED) as z:
        for name, data in files.items():
            z.writestr(name, data)


data = build(str(Path(os.environ.get("SACRISTY_FIXTURES", Path(__file__).resolve().parents[2] / "cartridges")) / "ndc" / "cartridge.json"))
for n in map(int, sys.argv[2:]):
    d = next(x for x in data["days"] if x["n"] == n)
    package(d, "2026-12-08_1500", f"{sys.argv[1]}/{d['id']}_takes.zip")
