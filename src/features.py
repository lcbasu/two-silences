"""Window features: raw shape (per-window normalised dB) + physics excess-over-floor estimates."""
import numpy as np

def physics_share(X, q=10):
    """Energy above each band's own quiet floor (q-th percentile over minutes), as a share of total."""
    L = 10 ** (X / 10)
    floor = np.nanpercentile(L, q, axis=1, keepdims=True)
    exc = np.clip(L - floor, 0, None)
    tot = np.nansum(L, axis=(1, 2)); e = np.nansum(exc, axis=(1, 2))
    return np.where(tot > 0, e / tot, 0.0)

def feats(X):
    n = len(X)
    med = np.nanmedian(X, axis=(1, 2), keepdims=True)
    Z = np.nan_to_num(X - med, nan=-99.0).reshape(n, -1)               # 375 shape features
    L = 10 ** (X / 10)
    f = [Z, med.reshape(n, 1)]
    for q in (0, 10, 25, 50):
        f.append(physics_share(X, q)[:, None])
    bmin = np.nanmin(X, axis=1); bmax = np.nanmax(X, axis=1); bmed = np.nanmedian(X, axis=1)
    f += [np.nan_to_num(bmax - bmin, nan=0), np.nan_to_num(bmed - bmin, nan=0), np.nan_to_num(bmed - med[:, 0], nan=0)]
    broad = 10 * np.log10(np.nansum(L, axis=2))                         # broadband dB per minute
    f += [broad - np.nanmin(broad, axis=1, keepdims=True), (np.nanmax(broad, 1) - np.nanmin(broad, 1))[:, None],
          np.isnan(X).mean(axis=(1, 2))[:, None]]
    return np.nan_to_num(np.concatenate(f, axis=1).astype(np.float32), nan=0.0, posinf=0.0, neginf=0.0)
