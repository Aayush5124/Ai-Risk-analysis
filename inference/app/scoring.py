"""Age-stratified scaling + XGBoost domain scoring + TreeSHAP explanations (Eq. 3.11-3.12).

XGBoost computes exact TreeSHAP values natively via `pred_contribs=True`, which gives the
"explainable AI" layer the report lists as future work (Section 7.2) at no extra dependency.
"""

from __future__ import annotations

import json
import logging
from pathlib import Path

import numpy as np
import xgboost as xgb

from . import config as C
from .features import FEATURE_KEYS, FEATURES, N_FEATURES

log = logging.getLogger("ankur.scoring")


class ModelsMissing(RuntimeError):
    pass


class Scorer:
    def __init__(self, model_dir: Path = C.MODEL_DIR):
        self.model_dir = Path(model_dir)
        meta_p = self.model_dir / "meta.json"
        if not meta_p.exists():
            raise ModelsMissing(f"No trained models in {self.model_dir}. Run: python -m training.train")
        self.meta = json.loads(meta_p.read_text())
        if self.meta.get("feature_keys") != FEATURE_KEYS:
            raise ModelsMissing("Model feature order does not match app.features - retrain the models.")
        sc = json.loads((self.model_dir / "scalers.json").read_text())
        self.scalers = {b: (np.array(v["mean"]), np.array(v["std"])) for b, v in sc.items()}
        self.boosters: dict[str, xgb.Booster] = {}
        for d in C.DOMAINS:
            bst = xgb.Booster()
            bst.load_model(str(self.model_dir / f"{d}.json"))
            self.boosters[d] = bst
        log.info("Loaded models v%s (trained %s)", self.meta.get("version"), self.meta.get("trained_at"))

    def standardize(self, x: np.ndarray, bracket: str) -> np.ndarray:
        mu, sd = self.scalers[bracket]
        return (x - mu) / sd  # NaN stays NaN -> XGBoost missing-value branch

    def score(self, x: np.ndarray, bracket: str, top_k: int = 5) -> dict:
        assert x.shape == (N_FEATURES,)
        z = self.standardize(x, bracket)
        dm = xgb.DMatrix(z[None, :], missing=np.nan)
        out = {}
        for d, bst in self.boosters.items():
            score = float(np.clip(bst.predict(dm)[0], 0.0, 1.0))
            contrib = bst.predict(dm, pred_contribs=True)[0]  # 64 SHAP values + bias (logit space)
            phi = contrib[:-1]
            order = np.argsort(-np.abs(phi))[:top_k]
            total = float(np.abs(phi).sum()) or 1.0
            out[d] = {
                "score": round(score, 4),
                "drivers": [{
                    "feature": FEATURE_KEYS[j],
                    "label": FEATURES[j].label,
                    "value": None if np.isnan(x[j]) else round(float(x[j]), 4),
                    "z": None if np.isnan(z[j]) else round(float(z[j]), 2),
                    "unit": FEATURES[j].unit,
                    "effect": "raises" if phi[j] > 0 else "lowers",
                    "share": round(float(abs(phi[j]) / total), 3),
                } for j in order if abs(phi[j]) > 1e-6],
            }
        return out


def confidence(vision_q: dict, audio_q: dict) -> dict:
    """Session-level data-confidence heuristic so caregivers know when to re-record."""
    reasons, pts = [], 3
    if vision_q.get("occlusion_pct", 0) > 15:
        pts -= 1; reasons.append("hands/feet partly hidden")
    if vision_q.get("lighting") == "dim":
        pts -= 1; reasons.append("dim lighting")
    if vision_q.get("face_detect_ratio", 1) < 0.3:
        pts -= 1; reasons.append("face rarely visible")
    if not audio_q.get("vocalization_detected"):
        pts -= 1; reasons.append("no vocalization heard")
    elif audio_q.get("snr_db", 99) < 8:
        pts -= 1; reasons.append("noisy audio")
    level = "high" if pts >= 3 else ("medium" if pts >= 1 else "low")
    return {"level": level, "reasons": reasons}
