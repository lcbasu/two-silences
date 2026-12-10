"""VTUAD strict-interval vessel clips -> minute-level 25-band power trajectories (linear, uncalibrated).

Uses the organisers' reference conversion (starter notebook minute_band_power). To get more trajectories
from short clips, minutes are also computed with a 20 s offset. Output: list of (minutes, 25) arrays + labels.
"""
import sys, csv
from pathlib import Path
import numpy as np, soundfile as sf
from scipy.signal import periodogram
from concurrent.futures import ProcessPoolExecutor

def minute_band_power(samples, fs):
    seg = int(2 * fs); minutes = samples.size // (30 * seg)
    if minutes == 0: return None
    s = samples[:minutes * 30 * seg].reshape(-1, seg)
    f, psd = periodogram(s, fs=fs, window="hann", detrend="constant", return_onesided=True, scaling="density", axis=1)
    centres = 10.0 ** (1.5 + 0.1 * np.arange(25)); df = f[1] - f[0]
    p = np.full((len(s), 25), np.nan)
    for b, c in enumerate(centres):
        lo, hi = c / 10**0.05, c * 10**0.05; m = (f >= lo) & (f < hi)
        if hi <= fs / 2 and m.any(): p[:, b] = psd[:, m].sum(axis=1) * df
    return p.reshape(minutes, 30, 25).mean(axis=1)

def one(path):
    x, fs = sf.read(path, dtype="float64", always_2d=True)
    x = x[:, 0]; out = []
    for off in (0, 20):                            # two phase offsets per clip
        p = minute_band_power(x[int(off * fs):], int(fs))
        if p is not None and np.isfinite(p).all() and len(p) >= 2: out.append(p.astype(np.float32))
    return path.stem, out

if __name__ == "__main__":
    lab = {r["clip_uid"]: (r["label"], r["split"]) for r in csv.DictReader(open("data/vtuad/clip_acoustic_stats.csv"))}
    files = sorted(Path("data/vtuad/wav").rglob("*.wav")) if Path("data/vtuad/wav").exists() else []
    files = [f for f in files if "/vessel/" in str(f)] if len(sys.argv) < 2 else sorted(Path(sys.argv[1]).rglob("*.wav"))
    trajs, labels, uids = [], [], []
    with ProcessPoolExecutor(8) as ex:
        for stem, outs in ex.map(one, files, chunksize=4):
            uid = next((u for u in lab if u in stem), stem)
            for p in outs: trajs.append(p); labels.append(lab.get(uid, ("?", "?"))[0]); uids.append(uid)
    np.savez_compressed("out/passages.npz", traj=np.array(trajs, dtype=object), label=np.array(labels), uid=np.array(uids))
    print(len(files), "clips ->", len(trajs), "trajectories; minutes:", np.percentile([len(t) for t in trajs], [0, 50, 100]))
