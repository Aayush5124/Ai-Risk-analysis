"""Unit tests mirroring the report's worked examples and verification suite (Table 4.5)."""

import io
import json

import numpy as np
import pytest
import soundfile as sf

from app import acoustic, config as C, kinematics as K, vision
from app.features import FEATURE_KEYS, N_FEATURES, assemble


# ---------------------------------------------------------------- Section 3.9 / TC-06
def _skeleton(scale: float, wrist_dx: float = 0.0) -> np.ndarray:
    p = np.full((33, 2), np.nan)
    p[C.L_SHOULDER] = [620 * scale, 210 * scale]
    p[C.R_SHOULDER] = [660 * scale, 210 * scale]
    p[C.L_HIP] = [620 * scale, 450 * scale]
    p[C.R_HIP] = [660 * scale, 450 * scale]
    p[C.R_WRIST] = [(700 + wrist_dx) * scale, 300 * scale]
    return p


def test_torso_normalization_is_distance_invariant():
    # Trial A (0.6 m) vs Trial B (1.2 m): perspective halves every pixel distance.
    a = np.stack([_skeleton(1.0), _skeleton(1.0, 18.0)])
    b = np.stack([_skeleton(0.5), _skeleton(0.5, 18.0)])
    pa, La = K.torso_normalize(a)
    pb, Lb = K.torso_normalize(b)
    assert La[0] == pytest.approx(240.0)
    assert Lb[0] == pytest.approx(120.0)
    va = K.speed(pa[:, C.R_WRIST])[0]
    vb = K.speed(pb[:, C.R_WRIST])[0]
    assert va == pytest.approx(1.875)          # 18/240 torso units in 0.04 s
    assert vb == pytest.approx(va)


# ------------------------------------------------------------------- Eq. 3.6 and 3.7
def test_bilateral_correlation_and_jerk():
    t = np.linspace(0, 2 * np.pi, 200)
    v = np.sin(t)
    assert K.pearson(v, v) == pytest.approx(1.0)
    assert K.pearson(v, -v) == pytest.approx(-1.0)
    smooth = np.stack([np.sin(t), np.cos(t)], axis=1)
    rng = np.random.default_rng(0)
    jittery = smooth + rng.normal(0, 0.05, smooth.shape)
    assert K.mean_squared_jerk(jittery) > 10 * K.mean_squared_jerk(smooth)


# ------------------------------------------------------- Section 3.10 / TC-10, TC-11
@pytest.mark.parametrize("scores,expected", [
    ([0.620, 0.685, 0.750], 0.065),   # Case A improving
    ([0.710, 0.550, 0.720], 0.005),   # Case B transient teething dip -> stable
    ([0.640, 0.575, 0.500], -0.070),  # Case C sustained decline -> risk alert
])
def test_ols_slope_worked_examples(scores, expected):
    assert K.ols_slope([1, 2, 3], scores) == pytest.approx(expected, abs=1e-4)


# -------------------------------------------------------------------------- Eq. 3.2
def test_occlusion_gate_rejects_over_30_percent():
    F = 100
    pts = np.tile(_skeleton(1.0)[None], (F, 1, 1))
    for j in C.EXTREMITIES:
        pts[:, j] = [640, 300]
    vis = np.ones((F, 33))
    vis[:42, C.L_ANKLE] = 0.1  # blanket over ankles in 42 % of frames (TC-05)
    with pytest.raises(vision.SessionRejected) as e:
        vision.extract_from_landmarks(pts, vis, [None] * F, duration=4.0)
    assert e.value.code == "occluded"
    assert e.value.details["occlusion_pct"] == pytest.approx(42.0)


def test_synthetic_skeleton_produces_vision_features():
    F, rng = 250, np.random.default_rng(1)
    base = _skeleton(1.0)
    for j in (C.NOSE, C.L_ELBOW, C.R_ELBOW, C.L_KNEE, C.R_KNEE, *C.EXTREMITIES):
        base[j] = [640, 330]
    pts = np.tile(base[None], (F, 1, 1)) + rng.normal(0, 0.3, (F, 33, 2))
    t = np.arange(F) * C.DT
    pts[:, C.L_WRIST, 0] += 40 * np.sin(2 * np.pi * 0.8 * t)
    pts[:, C.R_WRIST, 0] += 40 * np.sin(2 * np.pi * 0.8 * t)
    vis = np.ones((F, 33))
    res = vision.extract_from_landmarks(pts, vis, [None] * F, duration=F * C.DT)
    f = res.features
    assert f["wrist_r_lr"] > 0.8                    # synchronous arms -> high correlation
    assert f["wrist_l_range"] > f["ankle_l_range"]  # wrists moved, ankles only jittered
    assert np.isnan(f["gaze_stability"])            # no face -> NaN, not a fake value
    assert len(res.trace["lw"]) > 0


# -------------------------------------------------------------- TC-07, TC-08 acoustic
def _wav(y, sr=C.SAMPLE_RATE):
    buf = io.BytesIO()
    sf.write(buf, y, sr, format="WAV", subtype="PCM_16")
    return buf.getvalue()


def _coo(sr=C.SAMPLE_RATE, f0=440.0, seconds=6.0):
    t = np.arange(int(sr * seconds)) / sr
    y = np.zeros_like(t)
    for start in np.arange(0.5, seconds - 0.8, 1.2):   # 0.6 s vowel bursts
        m = (t >= start) & (t < start + 0.6)
        env = np.sin(np.pi * (t[m] - start) / 0.6)
        y[m] = env * sum(a * np.sin(2 * np.pi * f0 * k * t[m]) for k, a in ((1, 0.6), (2, 0.25), (3, 0.1)))
    return y.astype(np.float32) * 0.5


def test_pyin_pitch_on_clean_coo():
    res = acoustic.analyze(_wav(_coo()))
    assert res.quality["vocalization_detected"]
    assert res.features["f0_mean"] == pytest.approx(440.0, abs=5.0)  # no octave errors
    assert 3 <= res.features["voc_rate"] / 60 * 6 <= 6               # ~5 bursts detected


def test_pitch_survives_fan_noise():
    rng = np.random.default_rng(3)
    y = _coo()
    t = np.arange(len(y)) / C.SAMPLE_RATE
    fan = 0.05 * np.sin(2 * np.pi * 120 * t) + 0.02 * rng.normal(size=len(y))  # ~+10 dB SNR
    clean = acoustic.analyze(_wav(y)).features
    noisy = acoustic.analyze(_wav((y + fan).astype(np.float32))).features
    assert abs(noisy["f0_mean"] - clean["f0_mean"]) < 20
    a = np.array([clean[f"mfcc{i}_mean"] for i in range(1, 14)])
    b = np.array([noisy[f"mfcc{i}_mean"] for i in range(1, 14)])
    assert a @ b / (np.linalg.norm(a) * np.linalg.norm(b)) > 0.9


def test_silence_yields_missing_not_fake_audio_features():
    res = acoustic.analyze(_wav(np.zeros(C.SAMPLE_RATE * 3, np.float32)))
    assert not res.quality["vocalization_detected"]
    assert np.isnan(res.features["f0_mean"])


# ----------------------------------------------------------------- 64-D contract
def test_feature_vector_is_64d_in_order():
    x = assemble({"wrist_l_range": 1.0}, {"f0_mean": 400.0}, {"q_motor": 0.5})
    assert x.shape == (N_FEATURES,) == (64,)
    assert x[0] == 1.0 and x[FEATURE_KEYS.index("f0_mean")] == 400.0 and x[61] == 0.5
    assert np.isnan(x[1])


def test_scorer_bounds_and_explanations():
    from app.scoring import Scorer
    s = Scorer()
    x = assemble({}, {}, {"q_motor": 1.0, "q_visual": 1.0, "q_vocal": 1.0})
    out = s.score(x, "3-6M")
    for d in C.DOMAINS:
        assert 0.0 <= out[d]["score"] <= 1.0
        assert out[d]["drivers"] and out[d]["drivers"][0]["label"]
    low = s.score(assemble({}, {}, {"q_motor": 0.0, "q_visual": 0.0, "q_vocal": 0.0}), "3-6M")
    assert low["motor"]["score"] < out["motor"]["score"]


def test_survey_parsing():
    from app.main import _parse_survey
    q = _parse_survey(json.dumps({"motor": [2, 1], "visual": [2, 2], "vocal": [0, 1]}))
    assert q == {"q_motor": 0.75, "q_visual": 1.0, "q_vocal": 0.25}
