"""Ablations on the same held-out-station folds, at a smaller training size.

Variants: full model; window-shape features only; physics (excess-over-floor) features only;
no augmentation (no spectral tilt, band jitter or time stretch).

usage: python -m two_silences.ablate [--n 40000]
"""

import argparse
import json
from pathlib import Path

import numpy as np

from . import train
from .features import feats
from .sim import PRIOR

N_SHAPE = 375  # first block of feats(): per-cell dB relative to the window median


def variants() -> dict:
    no_aug = dict(PRIOR, tilt=(0.0, 0.0), jitter_db=0.0, stretch=(1.0, 1.0))
    return {
        "full": (feats, PRIOR),
        "shape only": (lambda x: feats(x)[:, :N_SHAPE], PRIOR),
        "physics only": (lambda x: feats(x)[:, N_SHAPE : N_SHAPE + 5], PRIOR),
        "no augmentation": (feats, no_aug),
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=40_000)
    a = ap.parse_args()
    out = Path("out")
    bg = np.load(out / "bg.npz", allow_pickle=True)
    ps = np.load(out / "passages.npz", allow_pickle=True)
    res = {}
    for name, (fx, prior) in variants().items():
        rng = np.random.default_rng(train.SEED)  # same folds and draws for every variant
        cv = train.cross_validate(bg["x"], bg["station"], list(ps["traj"]), ps["uid"], a.n, rng, fx=fx, prior=prior)
        res[name] = {"mean": float(np.mean([r["score"] for r in cv])), "folds": [r["score"] for r in cv]}
        print(name, res[name]["mean"], flush=True)
    (out / "ablations.json").write_text(json.dumps(res, indent=1))


if __name__ == "__main__":
    main()
