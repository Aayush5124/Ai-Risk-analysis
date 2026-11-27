"""Offline analysis without the web stack.

    python -m app.cli analyze baby.mp4 --audio baby.wav --age-weeks 14 \
        --survey '{"motor":[2,1],"visual":[2,2],"vocal":[1,1]}'
    python -m app.cli slope 12 0.62 13 0.685 14 0.75
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from . import acoustic, vision
from .config import SLOPE_THRESHOLD, age_bracket
from .features import assemble, to_named
from .kinematics import ols_slope
from .main import _parse_survey
from .scoring import Scorer, confidence


def classify(beta: float) -> str:
    if beta > SLOPE_THRESHOLD:
        return "improving"
    if beta < -SLOPE_THRESHOLD:
        return "declining"
    return "stable"


def main():
    ap = argparse.ArgumentParser(prog="ankur")
    sub = ap.add_subparsers(dest="cmd", required=True)
    an = sub.add_parser("analyze")
    an.add_argument("video", type=Path)
    an.add_argument("--audio", type=Path)
    an.add_argument("--age-weeks", type=float, required=True)
    an.add_argument("--survey", default="{}")
    an.add_argument("--features", action="store_true", help="print the full 64-D vector")
    sl = sub.add_parser("slope")
    sl.add_argument("pairs", nargs="+", type=float, help="week score week score ...")
    a = ap.parse_args()

    if a.cmd == "slope":
        tau, s = a.pairs[0::2], a.pairs[1::2]
        beta = ols_slope(tau, s)
        print(json.dumps({"beta": round(beta, 4), "trend": classify(beta)}))
        return

    v = vision.analyze(a.video.read_bytes(), suffix=a.video.suffix or ".mp4")
    au = acoustic.analyze(a.audio.read_bytes() if a.audio else None)
    x = assemble(v.features, au.features, _parse_survey(a.survey))
    b = age_bracket(a.age_weeks)
    scores = Scorer().score(x, b)
    out = {"age_bracket": b, "quality": {"video": v.quality, "audio": au.quality,
                                          "confidence": confidence(v.quality, au.quality)},
           "domain_scores": {d: s["score"] for d, s in scores.items()},
           "top_drivers": {d: s["drivers"][:3] for d, s in scores.items()},
           "note": "Non-diagnostic screening signal. Not a medical diagnosis."}
    if a.features:
        out["features"] = to_named(x)
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
