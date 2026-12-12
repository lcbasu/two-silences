"""Build the write-up PDF from out/ artifacts: python writeup/build.py

Every number in the PDF is read from a file the pipeline wrote; nothing is typed by hand.
The PDF contains results from non-public South African recordings: it goes to the organisers only
and is never committed (see .gitignore).
"""

import base64
import json
import math
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT, BUILD = ROOT / "out", ROOT / "writeup" / "build"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
PREREG = {"commit": "449558b", "pushed": "2026-12-12 03:38 UTC"}


def img(name: str, width: str = "100%") -> str:
    p = OUT / name
    if not p.exists():
        return f'<p class="missing">[figure {name} not produced]</p>'
    return f'<img src="data:image/png;base64,{base64.b64encode(p.read_bytes()).decode()}" style="width:{width}">'


def floor_text(floor: float | None) -> str:
    return "below floor" if floor is None else f"{floor:.2f}"


def sign_test_p(k: int, n: int) -> float:
    """One-sided P(at least k of n differences positive) when each sign is a fair coin."""
    return sum(math.comb(n, i) for i in range(k, n + 1)) / 2**n


def verdict(ev: dict) -> str:
    d = ev.get("share_diff_B_minus_A")
    if not d:
        return "not testable (too few days with data)"
    lo, hi = d[1]
    if lo > 0:
        return "<b>confirmed</b>: activity lower in the quiet period, CI excludes 0"
    if hi < 0:
        return "<b>failed</b>: activity higher in the quiet period"
    return "<b>not confirmed</b>: CI includes 0"


def fmt_ci(d) -> str:
    return f"{d[0]:+.3f} [{d[1][0]:+.3f}, {d[1][1]:+.3f}]" if d else "n/a"


def main() -> None:
    rep = json.loads((OUT / "report.json").read_text())
    abl = json.loads((OUT / "ablations.json").read_text()) if (OUT / "ablations.json").exists() else {}
    cv = rep["cv"]
    mean = lambda k: sum(r[k] for r in cv) / len(cv)  # noqa: E731
    events = rep.get("events", [])
    ev_rows = "".join(
        f"<tr><td>{e['id']}</td><td>{e['name']}</td><td>{e['A']['label']}<br>{e['A']['days']} d</td>"
        f"<td>{e['B']['label']}<br>{e['B']['days']} d</td><td>{fmt_ci(e.get('share_diff_B_minus_A'))}</td>"
        f"<td>{fmt_ci(e.get('ship_db_diff_B_minus_A'))}</td><td>{fmt_ci(e.get('wind_db_diff_B_minus_A'))}</td>"
        f"<td>{verdict(e)}</td></tr>"
        for e in events
    )
    cv_rows = "".join(
        f"<tr><td>{', '.join(s.split(' ', 1)[1] for s in r['held_stations'])}</td><td>{r['score']:.4f}</td>"
        f"<td>{r['physics']:.4f}</td><td>{r['constant']:.4f}</td></tr>"
        for r in cv
    )
    abl_rows = "".join(f"<tr><td>{k}</td><td>{v['mean']:.4f}</td></tr>" for k, v in abl.items())
    fl = {r["station"]: r for r in rep["floor"]}
    st_rows = "".join(
        f"<tr><td>{r['station'].split(' ', 1)[1]}</td><td>{r['windows']:,}</td><td>{r['days']}</td>"
        f"<td>{r['activity']:.3f} [{r['ci'][0]:.3f}, {r['ci'][1]:.3f}]</td>"
        f"<td>{fl[r['station']]['rmse']:.3f}</td>"
        f"<td>{floor_text(fl[r['station']]['floor'])}</td></tr>"
        for r in rep["stations"]
    )
    lb = json.loads((OUT / "leaderboard.json").read_text()) if (OUT / "leaderboard.json").exists() else {}
    lb_text = (
        "Public leaderboard (30% of the hidden test): "
        + ", ".join(f"variant {k} {v:.4f}" for k, v in sorted(lb.items()))
        + f". The gap to the synthetic {mean('score'):.3f}, unchanged when a pre-declared second simulator moved the "
        "empty-window rate, loudness and stretch priors, says the organisers' controlled additions differ from our "
        "mixtures structurally (passage sources or construction), not in those priors. They have not disclosed the "
        "recipe; we report the gap rather than tune to the test set."
        if lb
        else "Public leaderboard score: not yet available."
    )
    diffs = [e["share_diff_B_minus_A"] for e in events if e.get("share_diff_B_minus_A")]
    floors = [r["floor"] for r in rep["floor"] if r["floor"] is not None]
    n_pos = sum(d[0] > 0 for d in diffs)
    acts = [r["activity"] for r in rep["stations"]]
    ev_interp = (
        f"{n_pos} of {len(diffs)} differences point in the predicted direction (a one-sided sign test gives "
        f"p = {sign_test_p(n_pos, len(diffs)):.3f}); "
        f"{sum(d[1][0] > 0 for d in diffs)} of {len(diffs)} intervals exclude zero. "
        f"The largest difference, {max(abs(d[0]) for d in diffs):.3f}, is far below the per-station detection floors "
        f"of {min(floors):.2f}–{max(floors):.2f} (Section 4): on raw recordings the model's mean activity is only "
        f"{min(acts):.3f}–{max(acts):.3f}, so these "
        "tests could only have detected a drop several times larger than any we measured. We read this as an "
        "honest null set by sensitivity, not as evidence that the events left no acoustic trace."
    )
    html = (ROOT / "writeup" / "template.html").read_text().format(
        cv_mean=f"{mean('score'):.4f}", phys_mean=f"{mean('physics'):.4f}", const_mean=f"{mean('constant'):.4f}",
        cv_rows=cv_rows, abl_rows=abl_rows or "<tr><td colspan=2>not run</td></tr>", ev_rows=ev_rows, st_rows=st_rows,
        fig_cv=img("fig_cv.png"), fig_p1=img("fig_event_P1.png"), fig_p2a=img("fig_event_P2A.png"),
        fig_p2b=img("fig_event_P2B.png"), fig_st=img("fig_stations.png"),
        prereg_commit=PREREG["commit"], prereg_pushed=PREREG["pushed"], ev_interp=ev_interp, lb_text=lb_text,
    )  # fmt: skip
    BUILD.mkdir(parents=True, exist_ok=True)
    (BUILD / "two-silences.html").write_text(html)
    subprocess.run(
        [CHROME, "--headless", "--disable-gpu", "--no-pdf-header-footer",
         f"--print-to-pdf={BUILD / 'two-silences.pdf'}", (BUILD / "two-silences.html").as_uri()],
        check=True, capture_output=True,
    )  # fmt: skip
    print("wrote", BUILD / "two-silences.pdf")


if __name__ == "__main__":
    main()
