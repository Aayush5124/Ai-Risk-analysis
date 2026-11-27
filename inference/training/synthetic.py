"""Synthetic longitudinal cohort generator.

IMPORTANT: No clinically annotated infant dataset ships with this project. To make the
pipeline trainable and testable end-to-end we simulate infants whose *latent* domain health
evolves over weekly sessions (typical / declining / improving / transient-dip profiles) and
emit 64-D feature vectors from the priors declared in `app/features.py`.

Models trained on this data demonstrate the engineering pipeline only. They are NOT
clinically valid and must be retrained on consented, clinician-labelled data (e.g. against
Bayley-III / GMA outcomes) before any real-world use.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from app.config import AGE_BRACKETS, DOMAINS, age_bracket
from app.features import FEATURES, GROUP_SLICES, N_FEATURES

PROFILES = ("typical", "declining", "improving", "transient")
PROFILE_P = (0.55, 0.15, 0.15, 0.15)
_CLIP01 = {"wrist_r_lr", "ankle_r_lr"}
_RATIO = {"knee_symmetry", "head_centering", "postural_stability", "visibility_persistence",
          "gaze_stability", "pursuit_smoothness", "social_fixation", "face_detect_ratio",
          "voiced_ratio", "blink_regularity"}
_FACE_IDX = [i for i, f in enumerate(FEATURES) if f.group == "gaze" and f.key != "face_detect_ratio"]


@dataclass
class Cohort:
    X: np.ndarray            # (N, 64) raw feature vectors
    y: np.ndarray            # (N, 3) observed session health per domain
    trend: np.ndarray        # (N, 3) latent health WITHOUT transient dips (ground-truth trend)
    groups: np.ndarray       # (N,) infant id
    week: np.ndarray         # (N,) chronological age in weeks
    bracket: np.ndarray      # (N,) bracket label
    profile: np.ndarray      # (N,) profile label per row


def generate(n_infants: int = 520, seed: int = 7) -> Cohort:
    rng = np.random.default_rng(seed)
    rows_X, rows_y, rows_trend, groups, weeks, brackets, profiles = [], [], [], [], [], [], []

    for i in range(n_infants):
        profile = rng.choice(PROFILES, p=PROFILE_P)
        g = rng.beta(5, 2)
        base = np.clip(0.5 * g + 0.5 * rng.beta(5, 2.2, size=3), 0.15, 0.97)
        slope = rng.normal(0.004, 0.008, size=3)
        hit = rng.choice(3, size=rng.integers(1, 3), replace=False)
        if profile == "declining":
            slope[hit] = -rng.uniform(0.055, 0.10, size=len(hit))
            base[hit] = np.clip(base[hit] + 0.15, 0, 0.97)
        elif profile == "improving":
            slope[hit] = rng.uniform(0.055, 0.09, size=len(hit))
            base[hit] = np.clip(base[hit] - 0.15, 0.15, 1)
        n_sess = int(rng.integers(4, 9))
        dip_at = int(rng.integers(1, n_sess - 1)) if profile == "transient" else -1
        dip_dom = int(rng.integers(0, 3))
        start = rng.uniform(1.0, 50.0 - n_sess)
        ushape_sign = rng.choice([-1.0, 1.0], size=N_FEATURES)
        infant_offset = rng.normal(0, 0.35, size=N_FEATURES)
        face_missing_p, audio_missing_p = rng.uniform(0.0, 0.15), rng.uniform(0.0, 0.18)

        week = start
        for t in range(n_sess):
            if t:
                week += 1.0 if rng.random() > 0.15 else 2.0
            trend = np.clip(base + slope * (week - start), 0.02, 0.99)
            obs = np.clip(trend + rng.normal(0, 0.02, size=3), 0.02, 0.99)
            if t == dip_at:
                obs[dip_dom] = max(0.02, obs[dip_dom] - rng.uniform(0.12, 0.22))
            b_label = age_bracket(week)
            b = AGE_BRACKETS.index(b_label)
            x = _emit(obs, b, rng, ushape_sign, infant_offset)
            if rng.random() < face_missing_p:
                x[_FACE_IDX] = np.nan
            if rng.random() < audio_missing_p:
                x[GROUP_SLICES["audio"]] = np.nan
            rows_X.append(x); rows_y.append(obs); rows_trend.append(trend)
            groups.append(i); weeks.append(week); brackets.append(b_label); profiles.append(profile)

    return Cohort(np.array(rows_X), np.array(rows_y), np.array(rows_trend), np.array(groups),
                  np.array(weeks), np.array(brackets), np.array(profiles))


def _emit(h: np.ndarray, b: int, rng, ushape_sign, infant_offset) -> np.ndarray:
    x = np.empty(N_FEATURES)
    health = dict(zip(DOMAINS, h))
    for j, f in enumerate(FEATURES):
        if f.group == "survey":
            d = f.domain
            x[j] = np.round(np.clip(health[d] + rng.normal(0, 0.13), 0, 1) * 4) / 4  # 2 items x 0..2
            continue
        hd = health.get(f.domain, rng.uniform(0.6, 0.9))
        mu = f.base[b] + infant_offset[j] * f.sd
        if f.shape == "ushape":
            dev = max(0.0, 0.75 - hd) * f.loading * ushape_sign[j] * 1.6
            v = mu + dev + rng.normal(0, f.sd)
        else:
            v = mu + f.loading * (hd - 0.7) + rng.normal(0, f.sd)
        if f.key in _CLIP01:
            v = float(np.clip(v, -1, 1))
        elif f.key in _RATIO:
            v = float(np.clip(v, 0, 1))
        elif f.unit and not f.key.startswith("mfcc") and "jerk" not in f.key:
            v = max(0.0, v)
        x[j] = v
    return x
