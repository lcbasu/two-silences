"""Public VTUAD vessel clips -> minute x 25-band power trajectories (linear, uncalibrated).

Uses the organisers' reference conversion (starter notebook `minute_band_power`). Short clips give few
minutes, so each clip is converted twice: from 0 s and from a 20 s offset.

usage: python -m two_silences.passages [wav_root]
"""

import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import periodogram

from .bands import FREQ, N_BANDS

SEGMENT_S = 2  # periodogram segment length, seconds
SEGMENTS_PER_MINUTE = 30
OFFSETS_S = (0, 20)


def minute_band_power(samples: np.ndarray, fs: int) -> np.ndarray | None:
    """Mean band power per whole minute, shape (minutes, 25). None if shorter than a minute."""
    seg = SEGMENT_S * fs
    minutes = samples.size // (SEGMENTS_PER_MINUTE * seg)
    if minutes == 0:
        return None
    s = samples[: minutes * SEGMENTS_PER_MINUTE * seg].reshape(-1, seg)
    f, psd = periodogram(s, fs=fs, window="hann", detrend="constant", return_onesided=True, scaling="density", axis=1)
    df = f[1] - f[0]
    p = np.full((len(s), N_BANDS), np.nan)
    for b, c in enumerate(FREQ):
        lo, hi = c / 10**0.05, c * 10**0.05
        m = (f >= lo) & (f < hi)
        if hi <= fs / 2 and m.any():
            p[:, b] = psd[:, m].sum(axis=1) * df
    return p.reshape(minutes, SEGMENTS_PER_MINUTE, N_BANDS).mean(axis=1)


def convert(path: Path) -> tuple[str, list[np.ndarray]]:
    x, fs = sf.read(path, dtype="float64", always_2d=True)
    x = x[:, 0]
    out = []
    for off in OFFSETS_S:
        p = minute_band_power(x[int(off * fs) :], int(fs))
        if p is not None and np.isfinite(p).all() and len(p) >= 2:
            out.append(p.astype(np.float32))
    return path.stem, out


def main(root: Path = Path("data/vtuad/wav"), out: Path = Path("out/passages.npz")) -> None:
    files = sorted(f for f in root.rglob("*.wav") if f.parent.name == "vessel")
    trajs, uids = [], []
    with ProcessPoolExecutor(8) as ex:
        for stem, outs in ex.map(convert, files, chunksize=4):
            trajs += outs
            uids += [stem] * len(outs)  # one clip id per source file: folds never split a clip
    out.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(out, traj=np.array(trajs, dtype=object), uid=np.array(uids))
    lengths = [len(t) for t in trajs]
    print(
        len(files),
        "clips ->",
        len(trajs),
        "trajectories; minutes min/median/max:",
        np.percentile(lengths, [0, 50, 100]),
    )


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else Path("data/vtuad/wav"))
