"""Finish the same synthetic days with the page's code (finish.js, in node) and the Mac script (process.py), and compare.
    python3 parity.py [workdir]"""
import json, os, subprocess, sys, tempfile
from pathlib import Path
import numpy as np, soundfile as sf
HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
work = Path(sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp(prefix="parity-"))
subprocess.run([sys.executable, str(HERE / "make_takes.py"), str(work)], check=True)
os.environ["SACRISTY_AUDIO"] = str(work)
sys.path.insert(0, str(REPO / "audio" / "pipeline"))
import process as P  # noqa: E402
import pyloudnorm as pyln  # noqa: E402
data = P.build(P.CARTRIDGE)
cfg = P.load_cfg(data)
ok = True
for n in (0, 1, 10):
    d, qc, wav, mp3 = P.master(n, data, cfg)
    py = sf.read(wav, dtype="float64")[0]
    out = work / f"js-{n}.f32"
    subprocess.run(["node", str(HERE / "run_js.js"), str(work), str(n), str(out)], check=True)
    js = np.fromfile(out, dtype=np.float32).astype(np.float64)
    jq = json.loads(Path(str(out) + ".json").read_text())
    m = min(len(py), len(js))
    diff = js[:m] - py[:m]
    rel = 20 * np.log10(np.sqrt(np.mean(diff ** 2)) / np.sqrt(np.mean(py[:m] ** 2)))
    meter = pyln.Meter(P.SR)
    lj, lp = meter.integrated_loudness(js), meter.integrated_loudness(py)
    print(f"{d['id']}: length {len(js)} vs {len(py)}  difference {rel:.1f} dB below the signal  max {np.max(np.abs(diff)):.2e}")
    print(f"   loudness {lj:.2f} vs {lp:.2f} LUFS  true peak {jq['truePeakDb']} vs {qc['truePeakDb']}  silences {jq['silenceFloorDb']} vs {qc['silenceFloorDb']}")
    print(f"   noise reduction {[s['noiseReduction'] for s in jq['sessions'].values()]} vs {[s['noiseReduction'] for s in qc['sessions'].values()]}")
    print(f"   redo {jq['redo']} vs {qc['redo']}")
    print(f"   recording facts {'the same' if jq['recording'] == qc['recording'] else 'DIFFER'} ({len(qc['recording']['timeline'])} timeline events)")
    print(f"   words a minute while speaking {[x['wpm'] for x in jq['parts']]} vs {[x['wpm'] for x in qc['parts']]}")
    print(f"   warnings {jq['warnings']}")
    print(f"   fixed {jq['fixed']}")
    if jq["fixed"] != qc["fixed"]:
        print("   fixed differ:\n    js:", jq["fixed"], "\n    py:", qc["fixed"])
    same_w = jq["warnings"] == [w for w in qc["warnings"] if not w.startswith("The MP3 peaks")]
    if not same_w:
        print("   warnings differ:\n    js:", jq["warnings"], "\n    py:", qc["warnings"])
    good = len(js) == len(py) and rel < -60 and abs(lj - lp) < 0.05 and jq["redo"] == qc["redo"] and same_w and jq["recording"] == qc["recording"] and jq["fixed"] == qc["fixed"]
    print("   PARITY", "ok" if good else "FAILED")
    ok &= good
sys.exit(0 if ok else 1)
