"""Central configuration. Every numeric constant here is traceable to the project report
(chapter/table noted alongside) so the code and the written methodology stay in sync."""

from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
MODEL_DIR = Path(os.getenv("ANKUR_MODEL_DIR", BASE_DIR / "models"))

# Shared secret that Tier 2 must present; Tier 3 should never be exposed publicly.
INTERNAL_TOKEN = os.getenv("INTERNAL_TOKEN", "dev-internal-token-change-me")

# ---- Video (Section 3.2, Table 4.6) -------------------------------------------
# 25 fps = report default (delta_t = 0.04 s). 12.5 roughly halves latency on slow laptops.
TARGET_FPS = float(os.getenv("ANALYSIS_FPS", "25"))
DT = 1.0 / TARGET_FPS
MAX_SECONDS = 60.0                # hard cap so a malicious upload cannot pin the CPU
MAX_FRAME_WIDTH = 640             # MediaPipe resizes to 256 px internally; 640 keeps joints precise
# MediaPipe/XNNPACK already multi-threads each graph; benchmarks plateau at 2 parallel chunks.
TRACK_WORKERS = int(os.getenv("TRACK_WORKERS", "2"))
VISIBILITY_THRESHOLD = 0.50       # V_i,f
OCCLUSION_REJECT_RATIO = 0.30     # Eq. 3.2: reject session if > 30 % frames occluded
MIN_VALID_FRAMES = 25             # need at least ~1 s of usable motion

# MediaPipe BlazePose landmark indices (Table 4.3)
NOSE = 0
L_SHOULDER, R_SHOULDER = 11, 12
L_ELBOW, R_ELBOW = 13, 14
L_WRIST, R_WRIST = 15, 16
L_HIP, R_HIP = 23, 24
L_KNEE, R_KNEE = 25, 26
L_ANKLE, R_ANKLE = 27, 28
EXTREMITIES = (L_WRIST, R_WRIST, L_ANKLE, R_ANKLE)

# ---- Audio (Table 3.3) --------------------------------------------------------
SAMPLE_RATE = 16_000
HPF_CUTOFF_HZ = 80.0
HPF_ORDER = 4
N_FFT = 512
WIN_LENGTH = 400                  # 25 ms
HOP_LENGTH = 160                  # 10 ms
NOISE_PERCENTILE = 15             # lowest-energy 15 % frames estimate the noise floor
GATE_MARGIN_DB = 6.0              # bins within 6 dB of the noise floor are attenuated
RMS_GATE_DB = -20.0               # relative to peak RMS
F0_MIN, F0_MAX = 150.0, 700.0     # infant phonation band
N_MELS = 26
N_MFCC = 13

# ---- Trajectory (Table 3.2) ---------------------------------------------------
SLOPE_WINDOW = 3
SLOPE_THRESHOLD = 0.05            # score units / week

AGE_BRACKETS = ("0-3M", "3-6M", "6-9M", "9-12M")
DOMAINS = ("motor", "visual", "vocal")


def age_bracket(age_weeks: float) -> str:
    """Map chronological age in weeks to the four 3-month brackets (13 weeks each)."""
    if age_weeks < 13:
        return "0-3M"
    if age_weeks < 26:
        return "3-6M"
    if age_weeks < 39:
        return "6-9M"
    return "9-12M"
