"""Train on simulated mixtures; validate with whole stations and whole passages held out.

usage: train.py [n_train] [--submit]
"""
import sys, json
import numpy as np, pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor as HGB
from sim import simulate
from features import feats, physics_share

N = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else 120000
rng = np.random.default_rng(42)
bg = np.load("out/bg.npz", allow_pickle=True); BG, ST = bg["x"], bg["station"]
ps = np.load("out/passages.npz", allow_pickle=True); TR, UID = list(ps["traj"]), ps["uid"]
stations = np.unique(ST); uids = np.unique(UID)
def fit(X, y):
    return HGB(learning_rate=0.06, max_iter=600, max_leaf_nodes=63, min_samples_leaf=50, l2_regularization=1.0,
               max_features=0.5, random_state=0).fit(X, y)

# 5 folds: each holds out 2 stations and 20% of passage clips
st_folds = np.array_split(rng.permutation(stations), 5)
u_perm = rng.permutation(uids); u_folds = np.array_split(u_perm, 5)
res = []
for k in range(5):
    tr_b = np.where(~np.isin(ST, st_folds[k]))[0]; va_b = np.where(np.isin(ST, st_folds[k]))[0]
    tr_t = np.where(~np.isin(UID, u_folds[k]))[0]; va_t = np.where(np.isin(UID, u_folds[k]))[0]
    if len(tr_t) == 0 or len(va_t) == 0: tr_t = va_t = np.arange(len(UID))  # smoke test only
    Xtr, ytr, _ = simulate(N // 2, BG, TR, rng, bg_idx=tr_b, tr_idx=tr_t)
    Xva, yva, _ = simulate(6000, BG, TR, rng, bg_idx=va_b, tr_idx=va_t)
    m = fit(feats(Xtr), ytr)
    p = np.clip(m.predict(feats(Xva)), 0, 1)
    rm = float(np.sqrt(np.mean((p - yva) ** 2))); ph = float(np.sqrt(np.mean((np.clip(physics_share(Xva, 10), 0, 1) - yva) ** 2)))
    c = float(np.sqrt(np.mean((yva.mean() - yva) ** 2)))
    res.append(dict(fold=k, held_stations=list(map(str, st_folds[k])), score=1 - rm, physics=1 - ph, constant=1 - c))
    print(json.dumps(res[-1]))
print("mean score", np.mean([r["score"] for r in res]), "physics", np.mean([r["physics"] for r in res]))
json.dump(res, open("out/cv.json", "w"), indent=1)

if "--submit" in sys.argv:
    X, y, _ = simulate(N, BG, TR, rng)
    m = fit(feats(X), y)
    t = pd.read_csv("data/Test.csv", dtype={"ID": str})
    A = t.drop(columns="ID").to_numpy(np.float32).reshape(-1, 15, 25)
    s = np.clip(m.predict(feats(A)), 0, 1)
    sub = pd.DataFrame({"ID": t.ID, "share_added_vessel": s, "score_added_vessel": s})
    sub.to_csv("out/submission_gbm.csv", index=False);
    print("wrote out/submission_gbm.csv", sub.shape, "mean share", s.mean())
