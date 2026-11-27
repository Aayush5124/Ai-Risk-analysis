"""Computer-vision subsystem (Report Sections 3.2-3.4, 4.4, Table 4.6 steps 2-6).

Single-pass decode into compact JPEG buffers, then resampling onto an exact 25 FPS grid
using the caregiver-side measured duration (browser MediaRecorder WebM files often carry
bogus FPS/duration metadata). Pose/face tracking runs over contiguous chunks in parallel.
"""

from __future__ import annotations

import os
import tempfile
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

import cv2
import numpy as np

from . import config as C
from . import kinematics as K


class SessionRejected(Exception):
    """Raised for sessions that fail the quality gate; maps to HTTP 422."""

    def __init__(self, code: str, message: str, details: dict | None = None):
        super().__init__(message)
        self.code, self.message, self.details = code, message, details or {}


@dataclass
class VisionResult:
    features: dict
    quality: dict
    trace: dict


# Face Mesh indices (refine_landmarks=True adds iris points 468-477)
_R_EYE = (33, 133, 159, 145)    # outer corner, inner corner, upper lid, lower lid (image-left eye)
_L_EYE = (362, 263, 386, 374)
_R_IRIS, _L_IRIS = 468, 473
_NOSE_TIP, _CHEEK_R, _CHEEK_L, _FOREHEAD, _CHIN = 1, 234, 454, 10, 152


def _sample_indices(n_frames: int, duration_s: float | None, fps_meta: float) -> tuple[np.ndarray, float]:
    if duration_s and 1.0 <= duration_s <= C.MAX_SECONDS * 2:
        duration = duration_s
    elif 5.0 <= fps_meta <= 120.0:
        duration = n_frames / fps_meta
    else:
        duration = n_frames / 30.0
    duration = min(duration, C.MAX_SECONDS)
    target = max(2, int(round(duration * C.TARGET_FPS)))
    # if the camera delivered < 25 fps we keep every frame; dt is recomputed downstream
    idx = np.unique(np.round(np.linspace(0, n_frames - 1, target)).astype(int))
    return idx, duration


def _decode(path: str, duration_s: float | None) -> tuple[list[bytes], float]:
    """Single decode pass. Frames are downscaled and kept as JPEG bytes (~30 KB each) so a
    45 s clip costs tens of MB instead of >1 GB, then resampled onto the exact 25 fps grid."""
    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        raise SessionRejected("decode_failed", "The video could not be decoded. Please record again.")
    fps_meta = cap.get(cv2.CAP_PROP_FPS) or 0.0
    raw: list[bytes] = []
    limit = int(C.MAX_SECONDS * 120)
    while len(raw) < limit:
        ok, frame = cap.read()
        if not ok:
            break
        h, w = frame.shape[:2]
        if w > C.MAX_FRAME_WIDTH:
            s = C.MAX_FRAME_WIDTH / w
            frame = cv2.resize(frame, (int(w * s), int(h * s)), interpolation=cv2.INTER_AREA)
        raw.append(cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 92])[1].tobytes())
    cap.release()
    if len(raw) < 10:
        raise SessionRejected("too_short", "The video is too short. Please record 30-45 seconds.")
    idx, duration = _sample_indices(len(raw), duration_s, fps_meta)
    return [raw[i] for i in idx], duration


def _track_chunk(frames: list[bytes]):
    """Track one contiguous chunk with its own Pose + Face Mesh graph (keeps temporal
    tracking/smoothing intact inside the chunk)."""
    import mediapipe as mp  # imported lazily: heavy, and unit tests don't need it

    pose = mp.solutions.pose.Pose(static_image_mode=False, model_complexity=1,
                                  smooth_landmarks=True, min_detection_confidence=0.5,
                                  min_tracking_confidence=0.5)
    face = mp.solutions.face_mesh.FaceMesh(static_image_mode=False, max_num_faces=1,
                                           refine_landmarks=True, min_detection_confidence=0.5,
                                           min_tracking_confidence=0.5)
    pts, vis, faces, lum = [], [], [], []
    try:
        for jpg in frames:
            frame = cv2.imdecode(np.frombuffer(jpg, np.uint8), cv2.IMREAD_COLOR)
            h, w = frame.shape[:2]
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            rgb.flags.writeable = False
            lum.append(float(cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY).mean()))
            pr = pose.process(rgb)
            if pr.pose_landmarks:
                lm = pr.pose_landmarks.landmark
                pts.append([[p.x * w, p.y * h] for p in lm])  # image-plane pixels
                vis.append([p.visibility for p in lm])
            else:
                pts.append([[np.nan, np.nan]] * 33)
                vis.append([0.0] * 33)
            fr = face.process(rgb)
            if fr.multi_face_landmarks:
                fl = fr.multi_face_landmarks[0].landmark
                faces.append(np.array([[p.x * w, p.y * h] for p in fl], dtype=np.float32))
            else:
                faces.append(None)
    finally:
        pose.close()
        face.close()
    return pts, vis, faces, lum


def _track(path: str, duration_s: float | None):
    """Decode, then run MediaPipe over K contiguous chunks in parallel threads
    (MediaPipe releases the GIL inside its C++ graph)."""
    frames, duration = _decode(path, duration_s)
    k = max(1, min(C.TRACK_WORKERS, len(frames) // 100))
    bounds = np.linspace(0, len(frames), k + 1).astype(int)
    chunks = [frames[a:b] for a, b in zip(bounds[:-1], bounds[1:])]
    with ThreadPoolExecutor(max_workers=k) as ex:
        parts = list(ex.map(_track_chunk, chunks))
    pts = [p for part in parts for p in part[0]]
    vis = [v for part in parts for v in part[1]]
    faces = [f for part in parts for f in part[2]]
    lum = [x for part in parts for x in part[3]]
    return np.array(pts, float), np.array(vis, float), faces, np.array(lum), duration


# ----------------------------------------------------------------------------- features
def limb_features(p_hat: np.ndarray, valid: np.ndarray, duration: float, prefix: str,
                  left: int, right: int, dt: float = C.DT) -> dict:
    tr_l, tr_r = p_hat[:, left].copy(), p_hat[:, right].copy()
    tr_l[~valid] = np.nan
    tr_r[~valid] = np.nan
    scale = 35.0 / max(duration, 1e-6)  # report travel range per 35 s reference window
    v_l, v_r = K.speed(tr_l, dt), K.speed(tr_r, dt)
    both = np.concatenate([v_l[~np.isnan(v_l)], v_r[~np.isnan(v_r)]])
    jl, jr = K.mean_squared_jerk(tr_l, dt), K.mean_squared_jerk(tr_r, dt)
    jerk = np.nanmean([jl, jr]) if not (np.isnan(jl) and np.isnan(jr)) else np.nan
    return {
        f"{prefix}_l_range": K.travel_range(tr_l) * scale,
        f"{prefix}_r_range": K.travel_range(tr_r) * scale,
        f"{prefix}_l_speed": float(np.nanmean(v_l)) if np.isfinite(v_l).any() else np.nan,
        f"{prefix}_r_speed": float(np.nanmean(v_r)) if np.isfinite(v_r).any() else np.nan,
        f"{prefix}_peak_speed": float(np.percentile(both, 95)) if len(both) else np.nan,
        f"{prefix}_r_lr": K.pearson(v_l, v_r),
        f"{prefix}_jerk_log": float(np.log10(jerk + 1e-6)) if np.isfinite(jerk) else np.nan,
    }


def posture_features(p_hat: np.ndarray, L: np.ndarray, valid: np.ndarray, occ: np.ndarray) -> dict:
    ph = p_hat[valid]
    mid_sh = 0.5 * (ph[:, C.L_SHOULDER] + ph[:, C.R_SHOULDER])  # mid-hip is the origin
    axis_angle = np.degrees(np.arctan2(mid_sh[:, 0], -mid_sh[:, 1]))
    nose_off = np.abs(ph[:, C.NOSE, 0] - mid_sh[:, 0])
    sh_vec = ph[:, C.R_SHOULDER] - ph[:, C.L_SHOULDER]
    hip_vec = ph[:, C.R_HIP] - ph[:, C.L_HIP]
    ang = np.degrees(np.abs(np.arctan2(sh_vec[:, 1], sh_vec[:, 0]) - np.arctan2(hip_vec[:, 1], hip_vec[:, 0])))
    ang = np.minimum(ang, 360 - ang)
    ang = np.minimum(ang, np.abs(180 - ang))  # orientation-agnostic (L/R swap when prone)
    Lv = L[valid]
    return {
        "head_centering": float(np.nanmean(nose_off < 0.25)),
        "trunk_sway_var": float(np.nanvar(axis_angle)),
        "shoulder_hip_align": float(np.nanmean(ang)),
        "postural_stability": float(1.0 / (1.0 + 10.0 * np.nanstd(mid_sh, axis=0).sum())),
        "visibility_persistence": float(1.0 - occ.mean()),
        "torso_len_cv": float(np.nanstd(Lv) / (np.nanmean(Lv) + 1e-9)),
    }


def gaze_features(faces: list, duration: float, dt: float = C.DT) -> dict:
    keys = ("gaze_stability", "pursuit_smoothness", "yaw_range", "pitch_range", "head_turn_resp",
            "blink_rate", "blink_regularity", "social_fixation", "face_detect_ratio", "gaze_dispersion")
    n = len(faces)
    detected = [f for f in faces if f is not None]
    out = {k: np.nan for k in keys}
    out["face_detect_ratio"] = len(detected) / max(n, 1)
    if len(detected) < 10:
        return out

    gaze, yaw, pitch, ear = [], [], [], []
    for f in faces:
        if f is None:
            gaze.append([np.nan, np.nan]); yaw.append(np.nan); pitch.append(np.nan); ear.append(np.nan)
            continue
        g, e = [], []
        for (o, i_, up, lo), iris in ((_R_EYE, _R_IRIS), (_L_EYE, _L_IRIS)):
            centre = 0.5 * (f[o] + f[i_])
            width = np.linalg.norm(f[o] - f[i_]) + 1e-6
            g.append((f[iris] - centre) / width)
            e.append(np.linalg.norm(f[up] - f[lo]) / width)
        gaze.append(np.mean(g, axis=0))
        ear.append(float(np.mean(e)))
        face_w = np.linalg.norm(f[_CHEEK_L] - f[_CHEEK_R]) + 1e-6
        face_h = np.linalg.norm(f[_FOREHEAD] - f[_CHIN]) + 1e-6
        mid = 0.5 * (f[_CHEEK_L] + f[_CHEEK_R])
        yaw.append(float((f[_NOSE_TIP][0] - mid[0]) / face_w))
        pitch.append(float((f[_NOSE_TIP][1] - 0.5 * (f[_FOREHEAD][1] + f[_CHIN][1])) / face_h))
    gaze, yaw, pitch, ear = np.array(gaze), np.array(yaw), np.array(pitch), np.array(ear)

    gx = gaze[:, 0][~np.isnan(gaze[:, 0])]
    d2 = np.abs(np.diff(gx, n=2)) if len(gx) > 3 else np.array([np.nan])
    dyaw = np.abs(np.diff(yaw)) / dt
    ear_med = np.nanmedian(ear)
    closed = ear < 0.6 * ear_med
    onsets = np.where(np.diff(closed.astype(int)) == 1)[0]
    ibi = np.diff(onsets) * dt
    ok = ~np.isnan(yaw) & ~np.isnan(gaze[:, 0])

    out.update({
        "gaze_stability": K.gaze_stability(gaze),
        "pursuit_smoothness": float(np.exp(-np.nanmean(d2) / 0.05)),
        "yaw_range": float(np.nanpercentile(yaw, 95) - np.nanpercentile(yaw, 5)),
        "pitch_range": float(np.nanpercentile(pitch, 95) - np.nanpercentile(pitch, 5)),
        "head_turn_resp": float(np.nanpercentile(dyaw, 95)) if np.isfinite(dyaw).any() else np.nan,
        "blink_rate": float(len(onsets) / max(duration, 1e-6) * 60.0),
        "blink_regularity": float(1.0 / (1.0 + np.std(ibi) / (np.mean(ibi) + 1e-6))) if len(ibi) >= 2 else np.nan,
        "social_fixation": float(np.mean((np.abs(yaw[ok]) < 0.12) & (np.abs(gaze[ok, 0]) < 0.12))) if ok.any() else np.nan,
        "gaze_dispersion": float(np.sqrt(np.nanmean(np.nansum((gaze - np.nanmean(gaze, axis=0)) ** 2, axis=1)))),
    })
    return out


def extract_from_landmarks(pts: np.ndarray, vis: np.ndarray, faces: list, duration: float,
                           lum: np.ndarray | None = None) -> VisionResult:
    """Everything after MediaPipe. Separated so it can be tested with synthetic skeletons."""
    F = len(pts)
    occ = K.occlusion_mask(vis)
    occ_ratio = float(occ.mean()) if F else 1.0
    quality = {
        "frames_analyzed": int(F),
        "duration_s": round(duration, 2),
        "occlusion_pct": round(100 * occ_ratio, 1),
        "pose_detect_ratio": round(float(np.mean(~np.isnan(pts[:, 0, 0]))) if F else 0.0, 3),
        "mean_brightness": round(float(lum.mean()), 1) if lum is not None and len(lum) else None,
    }
    if quality["mean_brightness"] is not None:
        b = quality["mean_brightness"]
        quality["lighting"] = "dim" if b < 60 else ("bright" if b > 200 else "good")

    if occ_ratio > C.OCCLUSION_REJECT_RATIO:
        raise SessionRejected(
            "occluded",
            f"Hands or feet were hidden in {quality['occlusion_pct']}% of the video (limit 30%). "
            "Please remove blankets, make sure the whole baby is in frame, and add light.",
            quality,
        )
    valid = ~occ
    if valid.sum() < C.MIN_VALID_FRAMES:
        raise SessionRejected("too_few_frames", "Not enough clear frames to analyse.", quality)

    dt = duration / F if duration > 0 else C.DT  # = 0.04 s on the normal 25 fps grid
    quality["effective_fps"] = round(1.0 / dt, 1)
    p_hat, L = K.torso_normalize(pts)
    feats = {}
    feats.update(limb_features(p_hat, valid, duration, "wrist", C.L_WRIST, C.R_WRIST, dt))
    feats.update(limb_features(p_hat, valid, duration, "ankle", C.L_ANKLE, C.R_ANKLE, dt))
    el = K.joint_angle(p_hat[valid, C.L_SHOULDER], p_hat[valid, C.L_ELBOW], p_hat[valid, C.L_WRIST])
    er = K.joint_angle(p_hat[valid, C.R_SHOULDER], p_hat[valid, C.R_ELBOW], p_hat[valid, C.R_WRIST])
    feats["elbow_flex_var"] = float(np.nanmean([np.nanvar(el), np.nanvar(er)]))
    kl = K.joint_angle(p_hat[valid, C.L_HIP], p_hat[valid, C.L_KNEE], p_hat[valid, C.L_ANKLE])
    kr = K.joint_angle(p_hat[valid, C.R_HIP], p_hat[valid, C.R_KNEE], p_hat[valid, C.R_ANKLE])
    feats["knee_symmetry"] = float(1.0 - abs(np.nanmean(kl) - np.nanmean(kr)) / 180.0)
    feats.update(posture_features(p_hat, L, valid, occ))
    feats.update(gaze_features(faces, duration, dt))
    quality["face_detect_ratio"] = round(float(feats["face_detect_ratio"]), 3)

    # Privacy-preserving movement trace (5 fps, torso units) -> "movement map" in the UI.
    step = max(1, int(round(1.0 / dt / 5)))
    trace = {}
    for name, j in (("lw", C.L_WRIST), ("rw", C.R_WRIST), ("la", C.L_ANKLE), ("ra", C.R_ANKLE)):
        seg = p_hat[::step, j]
        ok = valid[::step]
        trace[name] = [[round(float(x), 3), round(float(y), 3)] if o and np.isfinite(x) else None
                       for (x, y), o in zip(seg, ok)]
    return VisionResult(feats, quality, trace)


def analyze(video: bytes, suffix: str = ".webm", duration_s: float | None = None) -> VisionResult:
    fd, path = tempfile.mkstemp(suffix=suffix, prefix="ankur_")
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(video)
        pts, vis, faces, lum, duration = _track(path, duration_s)
    finally:
        try:
            os.unlink(path)  # raw media never outlives the request (Section 6.3)
        except OSError:
            pass
    if len(pts) == 0:
        raise SessionRejected("decode_failed", "No frames could be read from the video.")
    return extract_from_landmarks(pts, vis, faces, duration, lum)
