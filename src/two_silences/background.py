"""Cut real South African recordings into 15-minute background windows (15 minutes x 25 bands, dB).

A window is 15 consecutive whole-minute observations (duration 55-65 s, gaps <= 3 h) from one recorder.
Windows never overlap; at most `max_per_station` per station so big stations do not dominate.

usage: python -m two_silences.background [max_per_station]
"""

import sys
from pathlib import Path

import numpy as np
import pandas as pd

from .bands import COLS, N_MINUTES

MIN_FINITE = 0.8  # keep windows with at most 20% missing cells
# Duty-cycled recorders (e.g. 12 min on, 48 min off) still form windows: the organisers state that
# "minute positions are relative to the window, not observation timestamps". Longer gaps end a run.
MAX_GAP_S = 3 * 3600


def window_starts(t: pd.Series, dur: pd.Series) -> np.ndarray:
    """Row indices where a run of N_MINUTES consecutive whole minutes starts (non-overlapping)."""
    t = pd.to_datetime(t)
    secs = (t - t.iloc[0]).dt.total_seconds().to_numpy()  # unit-safe: pandas 3 stores microseconds
    runs = np.cumsum(np.diff(secs, prepend=secs[0] - 60) > MAX_GAP_S)
    starts: list[int] = []
    for run in np.unique(runs):
        idx = np.flatnonzero(runs == run)
        starts += [int(idx[k]) for k in range(0, len(idx) - N_MINUTES + 1, N_MINUTES)]
    return np.array(starts, dtype=np.int64)


def cut(df: pd.DataFrame) -> tuple[np.ndarray, pd.Series]:
    """All valid windows from one recorder's rows. Returns (windows, start times)."""
    df = df[(df.dur >= 55) & (df.dur <= 65)].sort_values("t").reset_index(drop=True)
    if len(df) < N_MINUTES:
        return np.zeros((0, N_MINUTES, len(COLS)), np.float32), pd.Series([], dtype="datetime64[ns]")
    starts = window_starts(df.t, df.dur)
    x = df[list(COLS)].to_numpy(np.float32)
    w = (
        np.stack([x[s : s + N_MINUTES] for s in starts])
        if len(starts)
        else np.zeros((0, N_MINUTES, len(COLS)), np.float32)
    )
    ok = np.isfinite(w).mean(axis=(1, 2)) >= MIN_FINITE
    return w[ok], pd.to_datetime(df.t.iloc[starts[ok]]).reset_index(drop=True)


def main(max_per_station: int = 6000, root: Path = Path("data/sa/acoustics"), out: Path = Path("out/bg.npz")) -> None:
    rng = np.random.default_rng(0)
    xs, stations, times = [], [], []
    for f in sorted(root.glob("*.parquet")):
        df = pd.read_parquet(f, columns=["site", "recorder", "t", "dur", *COLS])
        site = df.site.iloc[0]
        w, t = zip(*(cut(g) for _, g in df.groupby("recorder")), strict=True)
        w, t = np.concatenate(w), pd.concat(t, ignore_index=True)
        if len(w) > max_per_station:
            keep = rng.choice(len(w), max_per_station, replace=False)
            w, t = w[keep], t.iloc[keep]
        xs.append(w)
        stations += [site] * len(w)
        times += list(t.astype(str))
        print(f"{site:22s} windows {len(w):6d}  median dB {np.nanmedian(w) if len(w) else float('nan'):.1f}")
    out.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(out, x=np.concatenate(xs), station=np.array(stations), t=np.array(times))
    print("total", sum(len(x) for x in xs))


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 6000)
