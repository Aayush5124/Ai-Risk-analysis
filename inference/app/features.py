"""The 64-dimensional multimodal feature vector x_t (Report Table 3.1).

FEATURES is the single source of truth for feature order, human-readable labels used in
explanations, the domain each feature mainly informs, and the *synthetic prior* used by
`training/synthetic.py` (typical value per age bracket, spread, and how strongly the value
moves with the latent domain health).  Nothing here is a clinical norm.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np


@dataclass(frozen=True)
class Feature:
    key: str
    label: str
    group: str            # upper | lower | posture | gaze | prosody | mfcc | survey
    domain: str           # motor | visual | vocal | quality
    base: tuple[float, float, float, float] = (0.0, 0.0, 0.0, 0.0)  # synthetic typical value per bracket
    sd: float = 1.0       # synthetic between-session spread
    loading: float = 0.0  # change per +1.0 of latent domain health (synthetic only)
    shape: str = "linear" # linear | ushape  (ushape = atypical in both directions)
    unit: str = ""
    extra: dict = field(default_factory=dict)


def _b(a, b, c, d):
    return (float(a), float(b), float(c), float(d))


FEATURES: list[Feature] = [
    # ---- x1..x8 Upper-limb kinematics (wrists & elbows) --------------------------------
    Feature("wrist_l_range", "Left wrist travel range", "upper", "motor", _b(14, 18, 22, 25), 4.0, 12.0, unit="torso/35s"),
    Feature("wrist_r_range", "Right wrist travel range", "upper", "motor", _b(14, 18, 22, 25), 4.0, 12.0, unit="torso/35s"),
    Feature("wrist_l_speed", "Left wrist mean speed", "upper", "motor", _b(.40, .50, .62, .70), .12, .35, unit="torso/s"),
    Feature("wrist_r_speed", "Right wrist mean speed", "upper", "motor", _b(.40, .50, .62, .70), .12, .35, unit="torso/s"),
    Feature("wrist_peak_speed", "Wrist peak (p95) speed", "upper", "motor", _b(1.5, 1.8, 2.1, 2.4), .40, .80, unit="torso/s"),
    Feature("wrist_r_lr", "Bilateral wrist velocity correlation", "upper", "motor", _b(.35, .35, .30, .25), .10, .55, shape="ushape"),
    Feature("wrist_jerk_log", "Wrist mean squared jerk (log10)", "upper", "motor", _b(2.2, 2.0, 1.9, 1.8), .25, -1.0),
    Feature("elbow_flex_var", "Elbow flexion variance", "upper", "motor", _b(260, 300, 340, 360), 80, 250, unit="deg^2"),
    # ---- x9..x16 Lower-limb kinematics (ankles & knees) --------------------------------
    Feature("ankle_l_range", "Left ankle travel range", "lower", "motor", _b(16, 20, 18, 17), 4.5, 13.0, unit="torso/35s"),
    Feature("ankle_r_range", "Right ankle travel range", "lower", "motor", _b(16, 20, 18, 17), 4.5, 13.0, unit="torso/35s"),
    Feature("ankle_l_speed", "Left ankle mean speed", "lower", "motor", _b(.45, .58, .52, .50), .13, .38, unit="torso/s"),
    Feature("ankle_r_speed", "Right ankle mean speed", "lower", "motor", _b(.45, .58, .52, .50), .13, .38, unit="torso/s"),
    Feature("ankle_peak_speed", "Ankle peak (p95) kicking speed", "lower", "motor", _b(1.7, 2.0, 1.9, 1.8), .45, .90, unit="torso/s"),
    Feature("ankle_r_lr", "Bilateral ankle velocity correlation", "lower", "motor", _b(.30, .25, .20, .20), .10, .55, shape="ushape"),
    Feature("ankle_jerk_log", "Ankle mean squared jerk (log10)", "lower", "motor", _b(2.3, 2.1, 2.0, 1.9), .25, -1.0),
    Feature("knee_symmetry", "Knee angle symmetry", "lower", "motor", _b(.93, .94, .95, .95), .03, .10),
    # ---- x17..x22 Postural & axial stability -----------------------------------------
    Feature("head_centering", "Head midline-centering ratio", "posture", "motor", _b(.62, .72, .78, .80), .10, .30),
    Feature("trunk_sway_var", "Trunk axis sway variance", "posture", "motor", _b(24, 20, 18, 22), 6.0, -14.0, unit="deg^2"),
    Feature("shoulder_hip_align", "Shoulder-hip alignment angle", "posture", "motor", _b(7, 6, 5, 5), 2.0, -6.0, unit="deg"),
    Feature("postural_stability", "Postural stability index", "posture", "motor", _b(.62, .68, .74, .72), .08, .22),
    Feature("visibility_persistence", "Extremity visibility persistence", "posture", "quality", _b(.90, .90, .90, .90), .05, 0.0),
    Feature("torso_len_cv", "Torso length variation (CV)", "posture", "quality", _b(.08, .07, .06, .07), .02, -.04),
    # ---- x23..x32 Facial mesh & ocular gaze ------------------------------------------
    Feature("gaze_stability", "Visual fixation stability G_stab", "gaze", "visual", _b(.45, .52, .58, .62), .10, .40),
    Feature("pursuit_smoothness", "Horizontal pursuit smoothness", "gaze", "visual", _b(.45, .55, .60, .62), .10, .40),
    Feature("yaw_range", "Head-turn (yaw) range", "gaze", "visual", _b(.25, .38, .45, .50), .08, .30),
    Feature("pitch_range", "Head pitch range", "gaze", "visual", _b(.20, .26, .30, .32), .06, .15),
    Feature("head_turn_resp", "Head-turn responsiveness", "gaze", "visual", _b(.60, .90, 1.1, 1.2), .25, .80, unit="idx/s"),
    Feature("blink_rate", "Blink rate", "gaze", "visual", _b(5, 6, 7, 8), 3.0, 0.0, unit="/min"),
    Feature("blink_regularity", "Blink regularity", "gaze", "visual", _b(.45, .50, .52, .55), .12, .10),
    Feature("social_fixation", "Social (face-to-camera) fixation ratio", "gaze", "visual", _b(.35, .45, .50, .52), .10, .45),
    Feature("face_detect_ratio", "Face visible ratio", "gaze", "quality", _b(.80, .82, .80, .78), .10, .10),
    Feature("gaze_dispersion", "Gaze dispersion sigma_gaze", "gaze", "visual", _b(.14, .12, .11, .10), .03, -.08),
    # ---- x33..x38 Acoustic pitch & prosody ------------------------------------------
    Feature("f0_mean", "Mean pitch F0", "prosody", "vocal", _b(400, 390, 380, 365), 35, 60.0, shape="ushape", unit="Hz"),
    Feature("f0_std", "Pitch variability (F0 SD)", "prosody", "vocal", _b(45, 55, 60, 62), 12, 40.0, unit="Hz"),
    Feature("f0_iqr", "Pitch range (F0 IQR)", "prosody", "vocal", _b(55, 65, 75, 80), 15, 50.0, unit="Hz"),
    Feature("voiced_ratio", "Voiced frame ratio", "prosody", "vocal", _b(.50, .55, .58, .60), .10, .30),
    Feature("burst_dur", "Mean vocal burst duration", "prosody", "vocal", _b(.70, .60, .50, .45), .15, -.15, unit="s"),
    Feature("voc_rate", "Vocalization rate", "prosody", "vocal", _b(6, 10, 15, 19), 4.0, 14.0, unit="/min"),
]

# ---- x39..x58: MFCC 1-10 mean & SD; x59..x61: MFCC 11-13 mean -----------------------
_mfcc_rng = np.random.default_rng(13)
for i in range(1, 11):
    base = -300.0 if i == 1 else float(_mfcc_rng.normal(0, 18))
    drift = 0.0 if i == 1 else float(_mfcc_rng.normal(0, 3))
    FEATURES.append(Feature(
        f"mfcc{i}_mean", f"MFCC {i} mean", "mfcc", "vocal",
        _b(base, base + drift, base + 2 * drift, base + 3 * drift),
        40.0 if i == 1 else 8.0,
        float(_mfcc_rng.normal(0, 25 if i == 1 else 6)),
    ))
    FEATURES.append(Feature(
        f"mfcc{i}_std", f"MFCC {i} variability", "mfcc", "vocal",
        _b(*([60.0 if i == 1 else 12.0] * 4)), 10.0 if i == 1 else 3.0,
        float(_mfcc_rng.normal(0, 8 if i == 1 else 2.5)),
    ))
for i in (11, 12, 13):
    base = float(_mfcc_rng.normal(0, 10))
    FEATURES.append(Feature(f"mfcc{i}_mean", f"MFCC {i} mean", "mfcc", "vocal",
                            _b(base, base, base, base), 6.0, float(_mfcc_rng.normal(0, 3))))
# ---- x62..x64 caregiver questionnaire sub-scores ------------------------------------
FEATURES += [
    Feature("q_motor", "Caregiver questionnaire: motor", "survey", "motor"),
    Feature("q_visual", "Caregiver questionnaire: visual", "survey", "visual"),
    Feature("q_vocal", "Caregiver questionnaire: vocal", "survey", "vocal"),
]

FEATURE_KEYS: list[str] = [f.key for f in FEATURES]
FEATURE_INDEX: dict[str, int] = {k: i for i, k in enumerate(FEATURE_KEYS)}
N_FEATURES = len(FEATURES)
assert N_FEATURES == 64, f"feature vector must be 64-D, got {N_FEATURES}"

GROUP_SLICES = {
    "vision": [i for i, f in enumerate(FEATURES) if f.group in ("upper", "lower", "posture", "gaze")],
    "audio": [i for i, f in enumerate(FEATURES) if f.group in ("prosody", "mfcc")],
    "survey": [i for i, f in enumerate(FEATURES) if f.group == "survey"],
}
assert len(GROUP_SLICES["vision"]) == 32 and len(GROUP_SLICES["audio"]) == 29


def assemble(vision: dict, audio: dict, survey: dict) -> np.ndarray:
    """Concatenate subsystem dicts into the ordered 64-D vector (missing -> NaN).
    XGBoost routes NaN down learned default branches, so a session without detectable
    vocalization or a face still gets scored from the remaining modalities."""
    merged = {**vision, **audio, **survey}
    return np.array([float(merged.get(k, np.nan)) if merged.get(k) is not None else np.nan
                     for k in FEATURE_KEYS], dtype=float)


def to_named(x: np.ndarray) -> dict[str, float | None]:
    return {k: (None if np.isnan(v) else round(float(v), 5)) for k, v in zip(FEATURE_KEYS, x)}
