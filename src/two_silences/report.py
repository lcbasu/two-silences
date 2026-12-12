"""Numbers and figures for the write-up. Reads out/ artifacts; writes out/report.json and out/fig_*.png.

- per-station relative vessel activity (mean of window shares, day-block bootstrap 95% CI)
- per-station detection floor: smallest injected share whose median estimate clears the
  95th percentile of estimates on the same station's windows with nothing injected
- cross-validation by held-out stations against the physics and constant baselines
- the pre-registered two-silences comparisons (from two_silences.events)

usage: python -m two_silences.report
"""

import itertools
import json
import pickle
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.dates as mdates
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from .features import feats
from .sim import PRIOR, simulate

OUT = Path("out")
INK, MUTED, ACCENT = "#1d2433", "#8a8f99", "#1f6f8b"
plt.rcParams.update({
    "font.family": "serif", "font.size": 8, "axes.spines.top": False, "axes.spines.right": False,
    "axes.edgecolor": INK, "axes.labelcolor": INK, "xtick.color": INK, "ytick.color": INK, "figure.dpi": 200,
})  # fmt: skip
FLOOR_BINS = np.array([0.0, 0.02, 0.05, 0.1, 0.2, 0.3, 0.5, 0.7, 0.9])


def day_bootstrap(values: np.ndarray, days: np.ndarray, rng: np.random.Generator, n: int = 2000) -> list[float]:
    by_day = pd.Series(values).groupby(days).mean().to_numpy()
    means = [rng.choice(by_day, len(by_day)).mean() for _ in range(n)]
    return [float(np.percentile(means, 2.5)), float(np.percentile(means, 97.5))]


def station_activity(model, bg, rng) -> list[dict]:
    share = np.clip(model.predict(feats(bg["x"])), 0, 1)
    days = pd.to_datetime(pd.Series(bg["t"]), format="mixed").dt.floor("D").to_numpy()
    rows = []
    for st in np.unique(bg["station"]):
        m = bg["station"] == st
        rows.append({
            "station": str(st), "windows": int(m.sum()), "days": len(np.unique(days[m])),
            "activity": float(share[m].mean()), "ci": day_bootstrap(share[m], days[m], rng),
        })  # fmt: skip
    return rows


def detection_floor(model, bg, trajs, rng, n: int = 3000) -> list[dict]:
    rows = []
    for st in np.unique(bg["station"]):
        idx = np.flatnonzero(bg["station"] == st)
        prior = dict(PRIOR, p_zero=0.3)
        x, y, _ = simulate(n, bg["x"], trajs, rng, prior=prior, bg_idx=idx)
        p = np.clip(model.predict(feats(x)), 0, 1)
        alarm = float(np.percentile(p[y == 0], 95))
        floor = None
        for lo, hi in itertools.pairwise(FLOOR_BINS[1:]):
            m = (y >= lo) & (y < hi)
            if m.sum() >= 20 and np.median(p[m]) > alarm:
                floor = float(lo)
                break
        rmse = float(np.sqrt(np.mean((p - y) ** 2)))
        rows.append({"station": str(st), "false_alarm_level": alarm, "floor": floor, "rmse": rmse})
    return rows


def fig_events(events_daily: pd.DataFrame, events: list[dict]) -> None:
    for ev in events:
        d = events_daily[events_daily.test == ev["id"]].copy()
        if d.empty:
            continue
        d["day"] = pd.to_datetime(d.day)
        fig, axes = plt.subplots(3, 1, figsize=(6.3, 4.4), sharex=True)
        cols = [("share", "relative vessel activity\n(model, daily mean)"),
                ("ship_db", "received energy\n63-251 Hz, dB (baseline)"),
                ("wind_db", "wind/wave band\n2-8 kHz, dB (control)")]  # fmt: skip
        for ax, (c, lab) in zip(axes, cols, strict=True):
            for per, g in d.groupby("period"):
                colour = ACCENT if per == ev["A"]["label"] else MUTED
                g = g.set_index("day")[[c]].asfreq("D")  # missing days become gaps, never bridged by a line
                ax.plot(g.index, g[c], "o-", ms=2.5, lw=0.8, color=colour, label=per)
            ax.set_ylabel(lab, fontsize=7)
        handles, labels = axes[0].get_legend_handles_labels()
        axes[-1].xaxis.set_major_locator(mdates.AutoDateLocator(maxticks=8))
        axes[-1].xaxis.set_major_formatter(mdates.DateFormatter("%d %b %Y"))
        diff = ev.get("share_diff_B_minus_A")
        title = ev["name"]
        if diff:
            title += f"  ·  difference (B-A) {diff[0]:+.3f}, 95% CI [{diff[1][0]:+.3f}, {diff[1][1]:+.3f}]"
        axes[0].set_title(title, fontsize=8, loc="left", color=INK)
        fig.tight_layout(rect=(0, 0.05, 1, 1))
        fig.legend(handles, labels, frameon=False, fontsize=7, ncols=2, loc="lower center")
        fig.savefig(OUT / f"fig_event_{ev['id']}.png")
        plt.close(fig)


def fig_cv(cv: list[dict]) -> None:
    fig, ax = plt.subplots(figsize=(6.3, 2.2))
    x = np.arange(len(cv))
    for off, key, colour, lab in ((-0.25, "score", ACCENT, "model"), (0, "physics", INK, "excess-over-floor"),
                                  (0.25, "constant", MUTED, "constant")):  # fmt: skip
        ax.bar(x + off, [r[key] for r in cv], 0.25, color=colour, label=lab)
    ax.set_xticks(x, ["\n".join(s.split(" ", 1)[1] for s in r["held_stations"]) for r in cv], fontsize=6.5)
    ax.set_ylabel("1 - RMSE on held-out stations")
    ax.set_ylim(0, 1)
    ax.legend(frameon=False, ncols=3, fontsize=7)
    fig.tight_layout()
    fig.savefig(OUT / "fig_cv.png")
    plt.close(fig)


def fig_stations(act: list[dict], floor: list[dict], stations: pd.DataFrame) -> None:
    fl = {r["station"]: r for r in floor}
    fig, ax = plt.subplots(figsize=(6.3, 2.6))
    act = sorted(act, key=lambda r: r["activity"])
    y = np.arange(len(act))
    ax.errorbar([r["activity"] for r in act], y,
                xerr=np.array([[r["activity"] - r["ci"][0], r["ci"][1] - r["activity"]] for r in act]).T,
                fmt="o", color=ACCENT, ms=3, lw=0.8)  # fmt: skip
    labels = []
    for r in act:
        f = fl[r["station"]]["floor"]
        labels.append(f"{r['station'].split(' ', 1)[1]}  (floor {f:.2f})" if f is not None else
                      f"{r['station'].split(' ', 1)[1]}  (below floor)")  # fmt: skip
    ax.set_yticks(y, labels, fontsize=7)
    ax.set_xlabel("relative vessel activity (mean window share, 95% day-block CI); uncalibrated")
    fig.tight_layout()
    fig.savefig(OUT / "fig_stations.png")
    plt.close(fig)
    del stations


def main() -> None:
    rng = np.random.default_rng(11)
    model = pickle.loads((OUT / "model.pkl").read_bytes())  # our own artifact from two_silences.train
    bg = np.load(OUT / "bg.npz", allow_pickle=True)
    trajs = list(np.load(OUT / "passages.npz", allow_pickle=True)["traj"])
    cv = json.loads((OUT / "cv.json").read_text())
    act = station_activity(model, bg, rng)
    floor = detection_floor(model, bg, trajs, rng)
    report = {"cv": cv, "stations": act, "floor": floor}
    if (OUT / "events.json").exists():
        events = json.loads((OUT / "events.json").read_text())
        report["events"] = events
        fig_events(pd.read_csv(OUT / "events_daily.csv"), events)
    fig_cv(cv)
    fig_stations(act, floor, pd.read_csv("data/sa/stations.csv"))
    (OUT / "report.json").write_text(json.dumps(report, indent=1))
    print(json.dumps({"stations": act, "floor": floor}, indent=1))


if __name__ == "__main__":
    main()
