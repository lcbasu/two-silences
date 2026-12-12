"""Train on simulated mixtures; validate with whole stations and whole passages held out.

usage: python -m two_silences.train [--n 120000] [--submit]
"""

import argparse
import json
import pickle
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor

from .bands import N_BANDS, N_MINUTES
from .features import feats, physics_share
from .sim import PRIOR, PRIORS, simulate

N_FOLDS = 5
N_VALID = 6000
SEED = 42


def fit(x: np.ndarray, y: np.ndarray) -> HistGradientBoostingRegressor:
    return HistGradientBoostingRegressor(
        learning_rate=0.06, max_iter=600, max_leaf_nodes=63, min_samples_leaf=50,
        l2_regularization=1.0, max_features=0.5, random_state=0,
    ).fit(x, y)  # fmt: skip


def rmse(p: np.ndarray, y: np.ndarray) -> float:
    return float(np.sqrt(np.mean((p - y) ** 2)))


def cross_validate(bg, st, trajs, uid, n: int, rng: np.random.Generator, fx=feats, prior=PRIOR) -> list[dict]:
    """Each fold holds out ~2 stations and 20% of passage clips; the score is 1 - RMSE."""
    st_folds = np.array_split(rng.permutation(np.unique(st)), N_FOLDS)
    uid_folds = np.array_split(rng.permutation(np.unique(uid)), N_FOLDS)
    res = []
    for k in range(N_FOLDS):
        tr_b, va_b = np.flatnonzero(~np.isin(st, st_folds[k])), np.flatnonzero(np.isin(st, st_folds[k]))
        tr_t, va_t = np.flatnonzero(~np.isin(uid, uid_folds[k])), np.flatnonzero(np.isin(uid, uid_folds[k]))
        x_tr, y_tr, _ = simulate(n // 2, bg, trajs, rng, prior=prior, bg_idx=tr_b, tr_idx=tr_t)
        x_va, y_va, _ = simulate(N_VALID, bg, trajs, rng, prior=prior, bg_idx=va_b, tr_idx=va_t)
        p = np.clip(fit(fx(x_tr), y_tr).predict(fx(x_va)), 0, 1)
        res.append({
            "fold": k,
            "held_stations": [str(s) for s in st_folds[k]],
            "score": 1 - rmse(p, y_va),
            "physics": 1 - rmse(np.clip(physics_share(x_va, 10), 0, 1), y_va),
            "constant": 1 - rmse(np.full_like(y_va, y_va.mean()), y_va),
        })  # fmt: skip
        print(json.dumps(res[-1]), flush=True)
    return res


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=120_000, help="training mixtures")
    ap.add_argument("--submit", action="store_true", help="fit on all data and write the submission CSV")
    ap.add_argument("--out", type=Path, default=Path("out"))
    ap.add_argument("--prior", choices=sorted(PRIORS), default="A", help="pre-declared simulator variant")
    a = ap.parse_args()
    rng = np.random.default_rng(SEED)
    bg = np.load(a.out / "bg.npz", allow_pickle=True)
    ps = np.load(a.out / "passages.npz", allow_pickle=True)
    trajs, uid = list(ps["traj"]), ps["uid"]
    prior = PRIORS[a.prior]
    res = cross_validate(bg["x"], bg["station"], trajs, uid, a.n, rng, prior=prior)
    print("mean score", np.mean([r["score"] for r in res]), "physics", np.mean([r["physics"] for r in res]))
    suffix = "" if a.prior == "A" else f"_{a.prior}"
    (a.out / f"cv{suffix}.json").write_text(json.dumps(res, indent=1))
    if a.submit:
        x, y, _ = simulate(a.n, bg["x"], trajs, rng, prior=prior)
        model = fit(feats(x), y)
        (a.out / f"model{suffix}.pkl").write_bytes(pickle.dumps(model))
        t = pd.read_csv("data/Test.csv", dtype={"ID": str})
        test = t.drop(columns="ID").to_numpy(np.float32).reshape(-1, N_MINUTES, N_BANDS)
        s = np.clip(model.predict(feats(test)), 0, 1)  # inference only: nothing is fitted on Test
        sub = pd.DataFrame({"ID": t.ID, "share_added_vessel": s, "score_added_vessel": s})
        sub.to_csv(a.out / f"submission{suffix}.csv", index=False)
        print("wrote", a.out / f"submission{suffix}.csv", sub.shape, "mean share", float(s.mean()))


if __name__ == "__main__":
    main()
