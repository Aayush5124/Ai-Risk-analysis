"""Train the three age-stratified XGBoost domain models and produce an honest validation report.

    python -m training.train            # default synthetic cohort
    python -m training.train --infants 800 --seed 11

Outputs (in models/):  motor.json visual.json vocal.json scalers.json meta.json metrics.json
Every number in metrics.json is computed here, on SYNTHETIC data (see training/synthetic.py).
"""

from __future__ import annotations

import argparse
import json
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import xgboost as xgb
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import GroupKFold

from app import __version__
from app.config import AGE_BRACKETS, DOMAINS, MODEL_DIR, SLOPE_THRESHOLD
from app.features import FEATURE_KEYS, GROUP_SLICES
from app.kinematics import ols_slope
from training.synthetic import generate

PARAMS = dict(objective="reg:logistic", max_depth=4, n_estimators=300, learning_rate=0.05,
              subsample=0.85, colsample_bytree=0.8, reg_alpha=0.05, reg_lambda=1.0,
              min_child_weight=3, tree_method="hist", n_jobs=-1)


def fit_scalers(X: np.ndarray, brackets: np.ndarray) -> dict:
    out = {}
    for b in AGE_BRACKETS:
        sub = X[brackets == b]
        mu = np.nanmean(sub, axis=0)
        sd = np.nanstd(sub, axis=0)
        sd = np.where((sd < 1e-6) | np.isnan(sd), 1.0, sd)
        out[b] = {"mean": np.nan_to_num(mu).tolist(), "std": sd.tolist()}
    return out


def standardize(X, brackets, scalers):
    Z = np.empty_like(X)
    for b, v in scalers.items():
        m = brackets == b
        Z[m] = (X[m] - np.array(v["mean"])) / np.array(v["std"])
    return Z


def _metrics(y, p):
    return {"mae": round(float(mean_absolute_error(y, p)), 4),
            "rmse": round(float(np.sqrt(mean_squared_error(y, p))), 4),
            "r2": round(float(r2_score(y, p)), 4)}


def cross_validate(X, Y, groups, brackets, cols=None, k=5):
    """Subject-grouped CV (no infant appears in both train and test). Scalers are fit on the
    training fold only, so there is no normalization leakage either."""
    oof = np.zeros_like(Y)
    folds = []
    for tr, te in GroupKFold(n_splits=k).split(X, Y, groups):
        sc = fit_scalers(X[tr], brackets[tr])
        Ztr, Zte = standardize(X[tr], brackets[tr], sc), standardize(X[te], brackets[te], sc)
        if cols is not None:
            Ztr, Zte = Ztr[:, cols], Zte[:, cols]
        fold = {}
        for di, d in enumerate(DOMAINS):
            m = xgb.XGBRegressor(**PARAMS).fit(Ztr, Y[tr, di])
            oof[te, di] = np.clip(m.predict(Zte), 0, 1)
            fold[d] = _metrics(Y[te, di], oof[te, di])
        assert not set(groups[tr]) & set(groups[te])
        folds.append(fold)
    return oof, folds


def trajectory_eval(pred, trend, groups, weeks):
    """Compare alert rules on rolling 3-session windows.
    Ground truth: the latent *trend* (no transient dips) declines faster than 0.05 / week."""
    res = {r: {"tp": 0, "fp": 0, "fn": 0, "tn": 0} for r in ("single_drop", "ols", "ols_confirmed")}
    for gid in np.unique(groups):
        idx = np.where(groups == gid)[0]
        idx = idx[np.argsort(weeks[idx])]
        for di in range(len(DOMAINS)):
            prev_alert = False
            for e in range(2, len(idx)):
                w = idx[e - 2: e + 1]
                truth = ols_slope(weeks[w], trend[w, di]) < -SLOPE_THRESHOLD
                beta = ols_slope(weeks[w], pred[w, di])
                ols_alert = beta < -SLOPE_THRESHOLD
                rules = {
                    "single_drop": pred[w[-1], di] < pred[w[-2], di] - 0.10,
                    "ols": ols_alert,
                    "ols_confirmed": ols_alert and prev_alert,
                }
                prev_alert = ols_alert
                if e == 2:  # first window cannot be confirmed yet; skip from scoring of that rule
                    rules.pop("ols_confirmed")
                for r, a in rules.items():
                    key = ("tp" if truth else "fp") if a else ("fn" if truth else "tn")
                    res[r][key] += 1
    out = {}
    for r, c in res.items():
        out[r] = {
            "false_alarm_rate": round(c["fp"] / max(1, c["fp"] + c["tn"]), 4),
            "sensitivity": round(c["tp"] / max(1, c["tp"] + c["fn"]), 4),
            "windows": sum(c.values()),
        }
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--infants", type=int, default=520)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--out", type=Path, default=MODEL_DIR)
    ap.add_argument("--quick", action="store_true", help="skip ablation (faster)")
    a = ap.parse_args()

    t0 = time.time()
    co = generate(a.infants, a.seed)
    X, Y = co.X, co.y
    print(f"Synthetic cohort: {a.infants} infants, {len(X)} sessions, 64 features")

    oof, folds = cross_validate(X, Y, co.groups, co.bracket)
    overall = {d: _metrics(Y[:, i], oof[:, i]) for i, d in enumerate(DOMAINS)}
    per_bracket = {b: {d: _metrics(Y[co.bracket == b, i], oof[co.bracket == b, i])
                       for i, d in enumerate(DOMAINS)} for b in AGE_BRACKETS}
    for d, m in overall.items():
        print(f"  {d:7s} MAE={m['mae']:.3f} RMSE={m['rmse']:.3f} R2={m['r2']:.3f}")

    ablation = {}
    if not a.quick:
        configs = {
            "questionnaire_only": GROUP_SLICES["survey"],
            "vision_only": GROUP_SLICES["vision"],
            "audio_only": GROUP_SLICES["audio"],
            "vision_audio": GROUP_SLICES["vision"] + GROUP_SLICES["audio"],
            "full_64d": list(range(64)),
        }
        for name, cols in configs.items():
            o, _ = (oof, None) if name == "full_64d" else cross_validate(X, Y, co.groups, co.bracket, cols)
            ms = [_metrics(Y[:, i], o[:, i]) for i in range(3)]
            ablation[name] = {k: round(float(np.mean([m[k] for m in ms])), 4) for k in ("mae", "rmse", "r2")}
            ablation[name]["dims"] = len(cols)
            print(f"  ablation {name:18s} {ablation[name]}")

    traj = trajectory_eval(oof, co.trend, co.groups, co.week)
    print("  trajectory alerts:", traj)

    # ---- final fit on everything ------------------------------------------------------
    a.out.mkdir(parents=True, exist_ok=True)
    scalers = fit_scalers(X, co.bracket)
    Z = standardize(X, co.bracket, scalers)
    for i, d in enumerate(DOMAINS):
        xgb.XGBRegressor(**PARAMS).fit(Z, Y[:, i]).get_booster().save_model(str(a.out / f"{d}.json"))
    (a.out / "scalers.json").write_text(json.dumps(scalers))
    meta = {
        "version": __version__,
        "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "data": "SYNTHETIC - engineering demonstration only, not clinically validated",
        "infants": a.infants, "sessions": int(len(X)), "seed": a.seed,
        "params": {k: v for k, v in PARAMS.items() if k != "n_jobs"},
        "feature_keys": FEATURE_KEYS,
    }
    (a.out / "meta.json").write_text(json.dumps(meta, indent=2))
    metrics = {"data": meta["data"], "cv": "GroupKFold(k=5) by infant id; scalers fit per training fold",
               "overall": overall, "folds": folds, "per_bracket": per_bracket,
               "ablation": ablation, "trajectory_alerts": traj,
               "profiles": {p: int((co.profile == p).sum()) for p in np.unique(co.profile)}}
    (a.out / "metrics.json").write_text(json.dumps(metrics, indent=2))
    print(f"Saved models to {a.out} in {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
