"""Synthetic room noise and voice for the finishing tests (seeded, so every run is the same)."""
import numpy as np
from scipy.signal import lfilter, butter, sosfilt

SR = 48000
rng = np.random.default_rng(3)


def room(n, level_db=-58):
    w = rng.standard_normal(n)
    b = [0.049922035, -0.095993537, 0.050612699, -0.004408786]
    a = [1, -2.494956002, 2.017265875, -0.522189400]
    p = lfilter(b, a, w)
    p *= 10 ** (level_db / 20) / np.sqrt(np.mean(p ** 2))
    t = np.arange(n) / SR
    return (p + 10 ** ((level_db - 9) / 20) * np.sin(2 * np.pi * 60 * t)).astype(np.float32)


FORM = [butter(2, [f * 0.8, f * 1.2], btype="bandpass", fs=SR, output="sos") for f in (500, 1500, 2500)]


def voice(words, wpm=130, f0=110):
    """Syllable-shaped bursts of a buzzy source (110 Hz: the narrator; higher: a child) through three formant bands."""
    dur = words / wpm * 60
    n = int(dur * SR)
    t = np.arange(n) / SR
    f0 = f0 * (1 + 0.08 * np.sin(2 * np.pi * 0.3 * t))
    src = np.sign(np.sin(2 * np.pi * np.cumsum(f0) / SR)) * 0.5 + 0.1 * rng.standard_normal(n)
    y = sum(sosfilt(s, src) * g for s, g in zip(FORM, (1.0, 0.5, 0.25)))
    env = np.zeros(n)
    pos = 0
    while pos < n:
        L = int(rng.uniform(0.12, 0.25) * SR)
        env[pos: pos + L] = np.hanning(min(L, n - pos))[: max(0, min(L, n - pos))]
        pos += L + int(rng.uniform(0.02, 0.08) * SR)
        if rng.random() < 0.08:
            pos += int(rng.uniform(0.3, 0.6) * SR)
    y = y * env
    return (y / np.max(np.abs(y)) * 0.35).astype(np.float32)

