# Two Silences — pre-registered predictions

Committed 12 Dec 2026, before the trained model was applied to any South African window inside the event periods below.
The model is trained only on synthetic mixtures (SA background windows + public VTUAD vessel passages), with whole stations held out for validation. Nothing below was tuned on Test.csv.

Output unit: "relative vessel activity" = the model's estimated share of window energy attributable to vessel-like passages, averaged per day. Uncalibrated, relative units only.

## P1 — Richards Bay, Transnet port strike (6–20 Oct 2022)
- Recorder: 7005_Richards_Bay_7005.1.24000 (first export 2022-10-04).
- Strike window: 2022-10-06 to 2022-10-20 inclusive (export clock, UTC assumed). Comparison: 2022-10-21 to 2022-11-03.
- Prediction: daily-mean relative vessel activity is LOWER in the strike window than in the comparison window; the 95% CI of the difference (comparison − strike), by day-block bootstrap, excludes 0.
- Controls, reported either way: (a) received-energy baseline 63–251 Hz daily median; (b) wind/wave band 2–8 kHz daily median. The claim is only that the model separates the strike drop more clearly than the energy baseline; if the wind band shifts as much as the model output, the result is reported as confounded.

## P2 — St Croix Island, ship-to-ship bunkering halt (suspended Oct 2023; resumed Feb 2025)
- Switch A, recorder URN.StCroix.2022_6509.1.24000: active Jun–Sep 2023 vs halt Jun–Sep 2024 (same calendar months, same recorder).
- Switch B, recorder URN_8321_8321.1.12000: halt May–Dec 2024 vs resumed Mar–Sep 2025 (same recorder). Seasonal confound stated; month-matched sub-comparison (May–Sep 2024 vs May–Sep 2025) is the primary test.
- Prediction: relative vessel activity LOWER during the halt on both switches; 95% day-block bootstrap CI of the difference excludes 0.
- Same two controls as P1.

## What counts as failure
Any prediction whose CI includes 0, or whose sign is reversed, is reported as a failure with the per-site detection floor (smallest injected passage share the model detects at that station). No prediction will be dropped or re-specified after scoring.

## Simulator variants for the leaderboard (declared 12 Dec 2026, before their public scores)

The first upload (prior A, `sim.PRIOR`) scored 0.691 public, far below the synthetic CV of 0.838, so the
organisers' mixtures differ from ours in a way they have not disclosed. Allowed by the organisers: choosing
between complete, pre-declared simulators by public score. No statistic of Test.csv is used to set them.

| Variant | p_zero | added/background energy (dB) | time stretch | Reasoning |
|---|---|---|---|---|
| A (submitted) | 0.30 | −25 … +15 | 0.6–2.0 | first guess |
| B | 0.10 | −10 … +25 | 0.8–1.5 | "controlled additions" built so every model can be scored suggest audible passages, mostly present |

The final two selections will be the best of A and B on the public board plus A (the variant the write-up
analyses), whatever B scores.
