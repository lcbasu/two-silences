"""Synthetic mixtures: real SA background window + a scaled VTUAD passage trajectory.

Target = added passage energy / total mixture energy, summed in linear units over finite cells,
which is how the organisers define share_added_vessel. Priors are fixed here, before any submission.
"""

import numpy as np

from .bands import FREQ, N_BANDS, N_MINUTES

PRIOR = dict(p_zero=0.30, snr_db=(-25.0, 15.0), tilt=(-0.8, 0.8), jitter_db=1.5, stretch=(0.6, 2.0))
# Variant B, pre-declared in prereg/PREREGISTRATION.md before its public score.
PRIOR_B = dict(p_zero=0.10, snr_db=(-10.0, 25.0), tilt=(-0.8, 0.8), jitter_db=1.5, stretch=(0.8, 1.5))
PRIORS = {"A": PRIOR, "B": PRIOR_B}


def place(traj, rng, stretch):
    """Return a (15, 25) linear trajectory: crop or place a passage, with time stretch."""
    m = len(traj)
    k = max(2, round(m * rng.uniform(*stretch)))
    src = np.linspace(0, m - 1, k)
    t = np.stack([np.interp(src, np.arange(m), traj[:, b]) for b in range(N_BANDS)], axis=1)
    out = np.zeros((N_MINUTES, N_BANDS), np.float64)
    if k >= N_MINUTES:
        s = rng.integers(0, k - N_MINUTES + 1)
        out[:] = t[s : s + N_MINUTES]
    else:
        start = rng.integers(-k + 2, N_MINUTES - 1)  # may be cut at either edge
        for i in range(k):
            j = start + i
            if 0 <= j < N_MINUTES:
                out[j] = t[i]
    return out


def simulate(n, bg, trajs, rng, prior=PRIOR, bg_idx=None, tr_idx=None):
    bg_idx = np.arange(len(bg)) if bg_idx is None else bg_idx
    tr_idx = np.arange(len(trajs)) if tr_idx is None else tr_idx
    X = np.empty((n, N_MINUTES, N_BANDS), np.float32)
    y = np.zeros(n, np.float32)
    src = np.empty(n, np.int64)
    for i in range(n):
        b = rng.choice(bg_idx)
        src[i] = b
        W = bg[b].astype(np.float64)
        ok = np.isfinite(W)
        B = np.where(ok, 10 ** (W / 10), 0.0)
        if rng.random() < prior["p_zero"]:
            X[i] = W
            continue
        P = place(np.nan_to_num(trajs[rng.choice(tr_idx)], nan=0.0), rng, prior["stretch"])
        P *= (FREQ / 1000.0) ** rng.uniform(*prior["tilt"])
        P *= 10 ** (rng.normal(0, prior["jitter_db"], N_BANDS) / 10)
        P = np.where(ok, P, 0.0)
        if P.sum() <= 0:
            X[i] = W
            continue
        snr = 10 ** (rng.uniform(*prior["snr_db"]) / 10)  # added/background energy over the window
        P *= snr * B.sum() / P.sum()
        M = B + P
        X[i] = np.where(ok, np.round(10 * np.log10(M), 1), np.nan)
        y[i] = P.sum() / M.sum()
    return X, y, src
