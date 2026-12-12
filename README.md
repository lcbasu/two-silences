# Two Silences

<p align="center">
  <b>Under the sea, a ship and a storm can sound alike.</b><br>
  A small model that tells them apart, tested against two dated moments when the ships went quiet.<br>
  <sub>Built for the <a href="https://zindi.africa/competitions/french-embassy-underwater-vessel-noise-challenge">Zindi Underwater Vessel Noise Challenge</a>.</sub>
</p>

<p align="center">
  <a href="https://github.com/lcbasu/two-silences/actions/workflows/ci.yml"><img alt="ci" src="https://github.com/lcbasu/two-silences/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="python" src="https://img.shields.io/badge/python-3.12-blue">
  <img alt="license" src="https://img.shields.io/badge/license-MIT%20%2F%20Apache--2.0-lightgrey">
</p>

---

Hydrophones off South Africa record everything at once: wind, waves, whales, snapping shrimp and ships.
Regulators now require them around ship-to-ship refuelling in Algoa Bay, home of a collapsing African
penguin colony, but a decibel reading cannot say how much of that sound came from ships.

This repository estimates, for any 15-minute window of one-third-octave band levels, the **share of
sound energy that comes from a vessel passage**. It is trained only on synthetic mixtures, then checked
in two ways:

1. **Held-out stations.** Whole stations are hidden during training, the way the hidden test set hides them.
2. **Two known silences.** Before running the model on them, we [pre-registered](prereg/PREREGISTRATION.md)
   two predictions about real dated events when ship traffic stopped: the October 2022 Transnet port
   strike at Richards Bay, and the 2023–2025 suspension of ship-to-ship bunkering near St Croix Island.
   A model that has learned ships, not loudness, should see both silences.

## Demo

<p align="center">
  <!-- link added at release: point this at the GitHub Release asset two-silences-demo.mp4 (or the YouTube upload) -->
  <a href="https://github.com/lcbasu/two-silences/releases"><img src="film/thumbnail.png" alt="Two Silences, the two-minute demo film" width="720"></a><br>
  <sub>Two minutes, captioned (<a href="film/two-silences.srt">.srt</a>). Video link added at release. Public material only: the demo site,
  public VTUAD recordings and the method; no South African data or results. Source in <a href="film/">film/</a>.</sub>
</p>

## How it works

```text
 South African background windows ─┐
                                    ├─▶ mix at a random level ─▶ target = added energy / total energy
 public VTUAD vessel passages ──────┘                                   │
                                                                        ▼
                    15 × 25 dB window ─▶ features ─▶ gradient-boosted trees ─▶ vessel share (0–1)
```

| Module | What it does |
|---|---|
| [`background.py`](src/two_silences/background.py) | Cuts the released recordings into 15-minute windows, one recorder at a time |
| [`passages.py`](src/two_silences/passages.py) | Converts VTUAD vessel clips to minute × band power with the organisers' own conversion |
| [`sim.py`](src/two_silences/sim.py) | Mixes a passage into a background at a random level, time stretch and spectral tilt |
| [`features.py`](src/two_silences/features.py) | Per-window shape features plus an excess-over-floor physics estimate |
| [`train.py`](src/two_silences/train.py) | Five folds with stations and clips held out; writes the submission |

Units are **relative acoustic activity**, never calibrated sound pressure.

## Run it

```bash
uv sync
uv run python -m two_silences.background     # 15-minute windows from the challenge data in data/sa
uv run python -m two_silences.passages       # VTUAD vessel clips in data/vtuad/wav -> trajectories
uv run python -m two_silences.train --submit # held-out-station CV, out/model.pkl, out/submission.csv
uv run python -m two_silences.ablate         # ablations on the same folds
uv run python -m two_silences.events         # the pre-registered two-silences tests
uv run python -m two_silences.report         # station activity, detection floors, figures
uv run python writeup/build.py               # the write-up PDF (organisers only, never committed)
uv run pytest
```

Expected inputs: `data/Test.csv`, `data/sa/acoustics/*.parquet`, `data/sa/stations.csv` from the challenge, and
`data/vtuad/wav/**/vessel/*.wav` plus `data/vtuad/clip_acoustic_stats.csv` from VTUAD. A full run takes about
30 minutes on one laptop CPU. Every step uses a fixed seed.

The challenge recordings are not redistributed here; get them from Zindi under the competition rules.
VTUAD v1.3.2 is on [Zenodo](https://zenodo.org/records/23037895) under CC BY 4.0.

## Rules we hold ourselves to

- The test set is used for inference only: nothing is fitted, calibrated or pseudo-labelled on it.
- No test window is matched to a released recording or a VTUAD clip.
- No AIS data, no paid tools.
- Every result in the write-up comes from a script in this repository and a fixed seed.

## Licence

MIT or Apache-2.0, at your option.
