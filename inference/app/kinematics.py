"""Pure-NumPy kinematic biomarkers (Report Sections 3.2-3.4).

Everything in this module is framework-free so it can be unit-tested against the worked
examples in Section 3.9 without MediaPipe or a webcam.
"""

from __future__ import annotations

import numpy as np
from scipy.signal import savgol_filter

from . import config as C


# --------------------------------------------------------------------------- Eq. 3.2
def occlusion_mask(visibility: np.ndarray, threshold: float = C.VISIBILITY_THRESHOLD) -> np.ndarray:
    """I_occ(f) = 1 when min visibility over wrists/ankles < threshold.

    visibility: (F, 33) array of MediaPipe visibility scores (NaN when no pose detected).
    """
    ext = visibility[:, list(C.EXTREMITIES)]
    ext = np.where(np.isnan(ext), 0.0, ext)
    return ext.min(axis=1) < threshold


# ----------------------------------------------------------------- Eq. 3.3 and 3.4
def torso_length(points: np.ndarray) -> np.ndarray:
    """L_torso,f = || mid_shoulder - mid_hip ||_2 per frame. points: (F, 33, D)."""
    mid_sh = 0.5 * (points[:, C.L_SHOULDER] + points[:, C.R_SHOULDER])
    mid_hip = 0.5 * (points[:, C.L_HIP] + points[:, C.R_HIP])
    return np.linalg.norm(mid_sh - mid_hip, axis=-1)


def torso_normalize(points: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """p_hat = (p - p_mid_hip) / L_torso.  Returns (normalized points, L_torso)."""
    L = torso_length(points)
    L_safe = np.where(L > 1e-6, L, np.nan)
    mid_hip = 0.5 * (points[:, C.L_HIP] + points[:, C.R_HIP])
    p_hat = (points - mid_hip[:, None, :]) / L_safe[:, None, None]
    return p_hat, L


# ------------------------------------------------------------------- Eq. 3.5 - 3.7
def travel_range(traj: np.ndarray) -> float:
    """R_i = sum_f || p_hat_f - p_hat_{f-1} ||  (cumulative normalized path length)."""
    steps = np.linalg.norm(np.diff(traj, axis=0), axis=-1)
    return float(np.nansum(steps))


def speed(traj: np.ndarray, dt: float = C.DT) -> np.ndarray:
    """v_f = || p_hat_f - p_hat_{f-1} || / dt."""
    return np.linalg.norm(np.diff(traj, axis=0), axis=-1) / dt


def pearson(a: np.ndarray, b: np.ndarray) -> float:
    """Eq. 3.6 bilateral contralateral velocity correlation r_LR (NaN-safe)."""
    m = ~(np.isnan(a) | np.isnan(b))
    if m.sum() < 3:
        return float("nan")
    a, b = a[m] - a[m].mean(), b[m] - b[m].mean()
    den = np.sqrt((a * a).sum() * (b * b).sum())
    return float((a * b).sum() / den) if den > 1e-12 else 0.0


def mean_squared_jerk(traj: np.ndarray, dt: float = C.DT) -> float:
    """Eq. 3.7: J_mean = (1/T) * integral ||d^3 p/dt^3||^2 dt, using a Savitzky-Golay
    3rd-derivative filter (window 9, poly 4) to suppress pixel quantization noise."""
    traj = _interp_nan(traj)
    if traj is None or len(traj) < 11:
        return float("nan")
    jerk = savgol_filter(traj, window_length=9, polyorder=4, deriv=3, delta=dt, axis=0)
    return float(np.mean(np.sum(jerk ** 2, axis=-1)))


def _interp_nan(traj: np.ndarray) -> np.ndarray | None:
    """Linearly fill NaN gaps (occluded frames) so derivative filters stay defined."""
    traj = np.array(traj, dtype=float)
    ok = ~np.isnan(traj).any(axis=-1)
    if ok.sum() < 2:
        return None
    idx = np.arange(len(traj))
    for d in range(traj.shape[1]):
        traj[:, d] = np.interp(idx, idx[ok], traj[ok, d])
    return traj


def joint_angle(a: np.ndarray, b: np.ndarray, c: np.ndarray) -> np.ndarray:
    """Angle at b (degrees) formed by a-b-c, per frame."""
    v1, v2 = a - b, c - b
    cos = np.sum(v1 * v2, axis=-1) / (np.linalg.norm(v1, axis=-1) * np.linalg.norm(v2, axis=-1) + 1e-9)
    return np.degrees(np.arccos(np.clip(cos, -1.0, 1.0)))


# --------------------------------------------------------------------------- Eq. 3.8
def gaze_stability(gaze: np.ndarray, sigma0: float = 0.15) -> float:
    """G_stab = exp(-sigma_gaze^2 / sigma0^2) with sigma_gaze^2 the mean squared
    dispersion of the (2-D) gaze vector about its mean."""
    g = gaze[~np.isnan(gaze).any(axis=-1)]
    if len(g) < 5:
        return float("nan")
    var = float(np.mean(np.sum((g - g.mean(axis=0)) ** 2, axis=-1)))
    return float(np.exp(-var / sigma0 ** 2))


# ------------------------------------------------------------------ Eq. 3.13 (mirror)
def ols_slope(tau: list[float] | np.ndarray, scores: list[float] | np.ndarray) -> float:
    """Closed-form OLS slope. Canonical implementation lives in the Node gateway; this
    mirror exists for the offline CLI and for cross-language test parity."""
    t, s = np.asarray(tau, float), np.asarray(scores, float)
    den = np.sum((t - t.mean()) ** 2)
    return float(np.sum((t - t.mean()) * (s - s.mean())) / den) if den > 0 else 0.0
