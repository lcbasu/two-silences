import numpy as np
import pandas as pd
import pytest

from two_silences.background import window_starts
from two_silences.bands import BANDS, FREQ, N_BANDS, N_MINUTES
from two_silences.features import feats, physics_share
from two_silences.passages import minute_band_power
from two_silences.sim import simulate


def test_band_centres_match_column_names():
    assert len(BANDS) == N_BANDS == 25
    assert np.allclose(FREQ, [float(b) for b in BANDS], rtol=0.01)


@pytest.fixture
def world():
    rng = np.random.default_rng(0)
    bg = rng.normal(80, 3, size=(40, N_MINUTES, N_BANDS)).astype(np.float32)
    bg[0, 3, 7] = np.nan  # one missing cell must stay missing
    trajs = [np.abs(rng.normal(1, 0.3, size=(m, N_BANDS))).astype(np.float32) for m in (2, 5, 20)]
    return bg, trajs


def test_simulated_target_is_added_energy_share(world):
    bg, trajs = world
    x, y, src = simulate(300, bg, trajs, np.random.default_rng(1))
    assert x.shape == (300, N_MINUTES, N_BANDS) and y.shape == (300,)
    assert ((y >= 0) & (y <= 1)).all()
    zero = y == 0
    assert zero.any() and (~zero).any()
    # windows with nothing added are the background, untouched
    assert np.allclose(np.nan_to_num(x[zero]), np.nan_to_num(bg[src[zero]]))
    # adding energy never lowers any cell
    gain = np.nan_to_num(x[~zero] - bg[src[~zero]], nan=0.0)
    assert (gain >= -0.06).all()  # rounding to 0.1 dB


def test_missing_cells_stay_missing(world):
    bg, trajs = world
    x, _, src = simulate(200, bg, trajs, np.random.default_rng(2))
    assert np.isnan(x[src == 0][:, 3, 7]).all()


def test_simulation_is_reproducible(world):
    bg, trajs = world
    a = simulate(50, bg, trajs, np.random.default_rng(3))
    b = simulate(50, bg, trajs, np.random.default_rng(3))
    for u, v in zip(a, b, strict=True):
        np.testing.assert_array_equal(u, v)


def test_features_are_finite_and_fixed_width(world):
    bg, _ = world
    f = feats(bg)
    assert f.shape[0] == len(bg) and np.isfinite(f).all()
    assert feats(bg[:3]).shape[1] == f.shape[1]


def test_physics_share_is_zero_for_a_steady_window():
    w = np.full((1, N_MINUTES, N_BANDS), 70.0, np.float32)
    assert physics_share(w, 10)[0] == pytest.approx(0.0)


def test_minute_band_power_shape_and_short_input():
    fs = 16000
    rng = np.random.default_rng(4)
    p = minute_band_power(rng.normal(size=fs * 130), fs)
    assert p.shape == (2, N_BANDS)
    assert np.isnan(p[:, fs / 2 < FREQ * 10**0.05]).all()  # bands above Nyquist are empty
    assert minute_band_power(rng.normal(size=fs * 59), fs) is None


def test_minute_band_power_conserves_white_noise_power():
    fs, sigma = 16000, 0.5
    p = minute_band_power(np.random.default_rng(5).normal(0, sigma, fs * 60), fs)[0]
    lo, hi = FREQ / 10**0.05, FREQ * 10**0.05
    ok = hi <= fs / 2
    expected = sigma**2 * (hi[ok] - lo[ok]) / (fs / 2)
    np.testing.assert_allclose(p[ok], expected, rtol=0.15)


def test_window_starts_respect_gaps_and_do_not_overlap():
    t = pd.Series(pd.date_range("2024-01-01", periods=40, freq="60s"))
    t.iloc[20:] += pd.Timedelta(hours=4)  # a gap longer than MAX_GAP_S after minute 20
    s = window_starts(t, pd.Series(np.full(40, 60)))
    assert list(s) == [0, 20]


def test_cut_keeps_one_recorder_windows_with_enough_data():
    from two_silences.background import cut
    from two_silences.bands import COLS

    n = 35
    df = pd.DataFrame(np.full((n, N_BANDS), 75.0), columns=list(COLS))
    df["t"] = pd.date_range("2024-01-01", periods=n, freq="60s")
    df["dur"] = 60.0
    df.loc[17:29, list(COLS)] = np.nan  # second window is mostly missing
    w, t = cut(df)
    assert w.shape == (1, N_MINUTES, N_BANDS) and t.iloc[0] == pd.Timestamp("2024-01-01")


def test_cross_validation_runs_end_to_end_on_a_tiny_world(world):
    from two_silences.train import cross_validate

    bg, trajs = world
    st = np.repeat(np.array([f"s{i}" for i in range(5)]), 8)
    res = cross_validate(bg, st, trajs + trajs + trajs[:1], np.array(["a", "b", "c", "d", "e", "f", "g"]), 400,
                         np.random.default_rng(0))  # fmt: skip
    assert len(res) == 5 and all(0 <= r["constant"] <= 1 for r in res)


def test_bootstrap_difference_and_band_level():
    from two_silences.events import band_db, boot

    rng = np.random.default_rng(0)
    diff, (lo, hi) = boot(np.full(10, 0.2), np.full(12, 0.5), rng, n=200)
    assert diff == pytest.approx(0.3) and lo == pytest.approx(0.3) and hi == pytest.approx(0.3)
    w = np.full((2, N_MINUTES, N_BANDS), 60.0, np.float32)
    assert band_db(w, [0, 1])[0] == pytest.approx(60 + 10 * np.log10(2))


class _ConstModel:
    def __init__(self, value: float):
        self.value = value

    def predict(self, x):
        return np.full(len(x), self.value)


def _bg_npz(world):
    bg, _ = world
    return {
        "x": bg,
        "station": np.repeat(np.array(["1 A", "2 B"]), len(bg) // 2),
        "t": np.array([str(pd.Timestamp("2024-01-01") + pd.Timedelta(hours=7 * i)) for i in range(len(bg))]),
    }


def test_station_activity_reports_mean_and_interval(world):
    from two_silences.report import station_activity

    rows = station_activity(_ConstModel(0.25), _bg_npz(world), np.random.default_rng(0))
    assert [r["station"] for r in rows] == ["1 A", "2 B"]
    assert all(r["activity"] == pytest.approx(0.25) and r["ci"][0] <= 0.25 <= r["ci"][1] for r in rows)


def test_a_blind_model_has_no_detection_floor(world):
    from two_silences.report import detection_floor

    _, trajs = world
    rows = detection_floor(_ConstModel(0.0), _bg_npz(world), trajs, np.random.default_rng(0), n=300)
    assert all(r["floor"] is None for r in rows)


def test_figures_are_written(tmp_path, monkeypatch, world):
    from two_silences import report

    monkeypatch.setattr(report, "OUT", tmp_path)
    cv = [{"held_stations": ["1 A", "2 B"], "score": 0.9, "physics": 0.5, "constant": 0.6}]
    report.fig_cv(cv)
    act = [{"station": "1 A", "activity": 0.2, "ci": [0.1, 0.3]}]
    report.fig_stations(act, [{"station": "1 A", "floor": None}], pd.DataFrame())
    ev = [{"id": "P1", "name": "t", "A": {"label": "a"}, "share_diff_B_minus_A": [0.1, [0.05, 0.15]]}]
    daily = pd.DataFrame({"test": "P1", "period": ["a", "b"], "day": ["2024-01-01", "2024-01-02"],
                          "share": [0.1, 0.2], "ship_db": [80, 82], "wind_db": [70, 70]})  # fmt: skip
    report.fig_events(daily, ev)
    assert {p.name for p in tmp_path.iterdir()} == {"fig_cv.png", "fig_stations.png", "fig_event_P1.png"}
