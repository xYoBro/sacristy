"""Synthesize the course bell: a soft struck bowl, made here so we own it outright.

Partials follow the inharmonic ratios of a small singing bowl. Each partial is a
slightly detuned pair, which gives the slow shimmer a real bowl has.
"""
import numpy as np, soundfile as sf, sys

SR = 48000


def bell(sr=SR, f0=233.0, length=10.0, seed=7):
    rng = np.random.default_rng(seed)
    t = np.arange(int(sr * length)) / sr
    partials = [  # ratio, level, decay seconds, beat Hz
        (1.00, 1.00, 6.5, 0.55),
        (2.71, 0.42, 4.2, 0.9),
        (5.02, 0.16, 2.4, 1.4),
        (7.98, 0.06, 1.4, 1.9),
    ]
    y = np.zeros_like(t)
    for r, a, d, beat in partials:
        f = f0 * r
        ph = rng.uniform(0, 2 * np.pi, 2)
        env = np.exp(-t / d)
        y += a * env * 0.5 * (np.sin(2 * np.pi * (f - beat / 2) * t + ph[0]) + np.sin(2 * np.pi * (f + beat / 2) * t + ph[1]))
    # soft mallet: a very short, darkened noise tap
    n = int(sr * 0.012)
    tap = rng.standard_normal(n) * np.hanning(2 * n)[n:] * 0.05
    tap = np.convolve(tap, np.ones(24) / 24, mode="same")
    y[:n] += tap
    attack = int(sr * 0.006)
    y[:attack] *= np.linspace(0, 1, attack)
    fade = int(sr * 1.5)
    y[-fade:] *= np.linspace(1, 0, fade) ** 2
    return (y / np.max(np.abs(y)) * 0.5).astype(np.float32)


if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "bell.wav"
    sf.write(out, bell(), SR, subtype="PCM_24")
    print("wrote", out)
