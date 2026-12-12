"""Apply the trained model to the pre-registered event periods (prereg/PREREGISTRATION.md).

For each comparison: every 15-min window from one recorder in two date ranges -> model share per window ->
daily means -> difference of period means (B minus A) with a day-block bootstrap 95% CI. Same for two
controls: received energy 63-251 Hz and wind/wave band 2-8 kHz (daily median dB).
Writes out/events.json and out/events_daily.csv.

usage: python -m two_silences.events
"""

import json
import pickle
from pathlib import Path

import numpy as np
import pandas as pd

from .background import cut
from .bands import BANDS, COLS
from .features import feats

SHIP = [BANDS.index(b) for b in ("63.1", "79.4", "100", "125.9", "158.5", "199.5", "251.2")]
WIND = [BANDS.index(b) for b in ("1995.3", "2511.9", "3162.3", "3981.1", "5011.9", "6309.6", "7943.3")]
MIN_WINDOWS_PER_DAY = 8  # a day needs >= 2 h of windows
MIN_DAYS = 3

TESTS = [
    dict(
        id="P1",
        name="Richards Bay strike",
        file="01_Richards_Bay.parquet",
        recorder="7005_Richards_Bay_7005.1.24000",
        A=("2022-10-06", "2022-10-20", "strike"),
        B=("2022-10-21", "2022-11-03", "after"),
    ),
    dict(
        id="P2A",
        name="St Croix switch A",
        file="05_St_Croix_Island.parquet",
        recorder="URN.StCroix.2022_6509.1.24000",
        A=("2024-06-01", "2024-09-30", "halt Jun-Sep 2024"),
        B=("2023-06-01", "2023-09-30", "active Jun-Sep 2023"),
    ),
    dict(
        id="P2B",
        name="St Croix switch B (month-matched)",
        file="05_St_Croix_Island.parquet",
        recorder="URN_8321_8321.1.12000",
        A=("2024-05-01", "2024-09-30", "halt May-Sep 2024"),
        B=("2025-05-01", "2025-09-30", "resumed May-Sep 2025"),
    ),
]


def band_db(W, idx):
    L = 10 ** (W[:, :, idx] / 10)
    return 10 * np.log10(np.nanmean(np.nansum(L, axis=2), axis=1))


def boot(dA, dB, rng, n=5000):
    a, b = np.asarray(dA), np.asarray(dB)
    diffs = [rng.choice(b, len(b)).mean() - rng.choice(a, len(a)).mean() for _ in range(n)]
    return float(b.mean() - a.mean()), [float(np.percentile(diffs, 2.5)), float(np.percentile(diffs, 97.5))]


def main() -> None:
    model = pickle.loads(Path("out/model.pkl").read_bytes())  # our own artifact from two_silences.train
    rng = np.random.default_rng(7)
    res, daily_rows = [], []
    for T in TESTS:
        df = pd.read_parquet(Path("data/sa/acoustics") / T["file"], columns=["recorder", "t", "dur", *COLS])
        df = df[df.recorder == T["recorder"]]
        W, t = cut(df)
        share = np.clip(model.predict(feats(W)), 0, 1) if len(W) else np.array([])
        d = pd.DataFrame(
            {"day": t.dt.floor("D"), "share": share, "ship_db": band_db(W, SHIP), "wind_db": band_db(W, WIND)}
        )
        out = dict(id=T["id"], name=T["name"], recorder=T["recorder"])
        for key, (lo, hi, lab) in (("A", T["A"]), ("B", T["B"])):
            m = (d.day >= lo) & (d.day <= hi)
            g = (
                d[m]
                .groupby("day")
                .agg(
                    share=("share", "mean"),
                    ship_db=("ship_db", "median"),
                    wind_db=("wind_db", "median"),
                    n=("share", "size"),
                )
            )
            g = g[g.n >= MIN_WINDOWS_PER_DAY]
            out[key] = dict(
                label=lab,
                days=len(g),
                windows=int(g.n.sum()) if len(g) else 0,
                share=float(g.share.mean()) if len(g) else None,
            )
            for day, r in g.iterrows():
                daily_rows.append(dict(test=T["id"], period=lab, day=str(day.date()), **r.to_dict()))
            out[key + "_daily"] = g
        if out["A"]["days"] >= MIN_DAYS and out["B"]["days"] >= MIN_DAYS:
            for col in ("share", "ship_db", "wind_db"):
                out[col + "_diff_B_minus_A"] = boot(out["A_daily"][col], out["B_daily"][col], rng)
        del out["A_daily"], out["B_daily"]
        res.append(out)
        print(json.dumps(out))
    Path("out/events.json").write_text(json.dumps(res, indent=1))
    pd.DataFrame(daily_rows).to_csv("out/events_daily.csv", index=False)


if __name__ == "__main__":
    main()
