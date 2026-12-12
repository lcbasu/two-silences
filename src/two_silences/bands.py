"""The 25 one-third-octave bands of the challenge data (centre frequencies in Hz)."""

import numpy as np

BANDS = (
    "31.6", "39.8", "50.1", "63.1", "79.4", "100", "125.9", "158.5", "199.5", "251.2", "316.2", "398.1", "501.2",
    "631", "794.3", "1000", "1258.9", "1584.9", "1995.3", "2511.9", "3162.3", "3981.1", "5011.9", "6309.6", "7943.3",
)  # fmt: skip
COLS = tuple(f"TOL_{b}" for b in BANDS)
FREQ = 10.0 ** (1.5 + 0.1 * np.arange(len(BANDS)))
N_BANDS = len(BANDS)
N_MINUTES = 15
