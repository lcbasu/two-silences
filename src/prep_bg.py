"""Cut real South African recordings into 15-minute background windows (15 x 25 dB).

A window is 15 consecutive whole minutes (dur 55-65 s, gaps <= 90 s) from one station.
Windows are sampled without overlap; up to MAX_PER_STATION per station so big stations don't dominate.
"""
import sys
from pathlib import Path
import numpy as np, pandas as pd

BANDS = ["31.6","39.8","50.1","63.1","79.4","100","125.9","158.5","199.5","251.2","316.2","398.1","501.2","631","794.3",
         "1000","1258.9","1584.9","1995.3","2511.9","3162.3","3981.1","5011.9","6309.6","7943.3"]
COLS = [f"TOL_{b}" for b in BANDS]
MAX_PER_STATION = int(sys.argv[1]) if len(sys.argv) > 1 else 6000
rng = np.random.default_rng(0)

out_x, out_st, out_t = [], [], []
for f in sorted(Path("data/sa/acoustics").glob("*.parquet")):
    df = pd.read_parquet(f, columns=["site", "t", "dur"] + COLS).sort_values("t").reset_index(drop=True)
    df = df[(df.dur >= 55) & (df.dur <= 65)].reset_index(drop=True)
    t = pd.to_datetime(df.t).astype("int64") // 10**9
    gap = np.diff(t.to_numpy(), prepend=t.iloc[0] - 60)
    brk = np.cumsum(gap > 90)                      # new run when a gap exceeds 90 s
    X = df[COLS].to_numpy(np.float32)
    starts = []
    for _, idx in pd.Series(np.arange(len(df))).groupby(brk):
        idx = idx.to_numpy()
        for s in range(0, len(idx) - 14, 15):      # non-overlapping windows inside a run
            starts.append(idx[s])
    starts = np.array(starts)
    if len(starts) > MAX_PER_STATION:
        starts = rng.choice(starts, MAX_PER_STATION, replace=False)
    W = np.stack([X[s:s + 15] for s in starts]) if len(starts) else np.zeros((0, 15, 25), np.float32)
    ok = np.isfinite(W).mean(axis=(1, 2)) >= 0.8   # keep windows with at most 20% missing cells
    W = W[ok]
    site = df.site.iloc[0]
    out_x.append(W); out_st += [site] * len(W); out_t += list(df.t.iloc[starts[ok]].astype(str))
    print(f"{site:22s} windows {len(W):6d}  median dB {np.nanmedian(W) if len(W) else float('nan'):.1f}")
np.savez_compressed("out/bg.npz", x=np.concatenate(out_x), station=np.array(out_st), t=np.array(out_t))
print("total", sum(len(x) for x in out_x))
