"""Noise-resilient infant vocalization pipeline (Report Sections 3.5, 4.6, Table 3.3).

80 Hz Butterworth HPF -> stationary spectral gate (noise floor from the quietest 15 % of
frames) -> -20 dB RMS activity gate -> pYIN F0 in [150, 700] Hz -> 13 MFCCs (26 Mel bands).
"""

from __future__ import annotations

import io
from dataclasses import dataclass

import librosa
import numpy as np
import soundfile as sf
from scipy.ndimage import uniform_filter
from scipy.signal import butter, sosfiltfilt

from . import config as C


@dataclass
class AcousticResult:
    features: dict
    quality: dict


def load_audio(data: bytes) -> np.ndarray:
    """Decode WAV/FLAC/OGG bytes to 16 kHz mono float32."""
    try:
        y, sr = sf.read(io.BytesIO(data), dtype="float32", always_2d=True)
        y = y.mean(axis=1)
    except Exception:  # fall back to audioread/ffmpeg-backed decoders
        y, sr = librosa.load(io.BytesIO(data), sr=None, mono=True)
    if sr != C.SAMPLE_RATE:
        y = librosa.resample(y, orig_sr=sr, target_sr=C.SAMPLE_RATE)
    return np.asarray(y, dtype=np.float32)


def highpass(y: np.ndarray) -> np.ndarray:
    sos = butter(C.HPF_ORDER, C.HPF_CUTOFF_HZ, btype="highpass", fs=C.SAMPLE_RATE, output="sos")
    return sosfiltfilt(sos, y).astype(np.float32)


def spectral_gate(y: np.ndarray) -> tuple[np.ndarray, float]:
    """Stationary spectral gating. Returns (denoised signal, estimated SNR in dB)."""
    S = librosa.stft(y, n_fft=C.N_FFT, hop_length=C.HOP_LENGTH, win_length=C.WIN_LENGTH, window="hann")
    mag = np.abs(S)
    power_db = librosa.amplitude_to_db(mag, ref=1.0, top_db=None)
    frame_energy = (mag ** 2).sum(axis=0)
    k = max(1, int(len(frame_energy) * C.NOISE_PERCENTILE / 100))
    quiet = np.argsort(frame_energy)[:k]
    noise_db = power_db[:, quiet].mean(axis=1, keepdims=True)
    noise_sd = power_db[:, quiet].std(axis=1, keepdims=True)
    thresh = noise_db + np.maximum(C.GATE_MARGIN_DB, 1.5 * noise_sd)
    # soft mask: sigmoid around the threshold, smoothed in time & frequency
    mask = 1.0 / (1.0 + np.exp(-(power_db - thresh) / 2.0))
    mask = uniform_filter(mask, size=(3, 5))
    mask = 0.08 + 0.92 * mask  # never fully zero -> fewer musical-noise artifacts
    y_hat = librosa.istft(S * mask, hop_length=C.HOP_LENGTH, win_length=C.WIN_LENGTH,
                          window="hann", length=len(y))
    noise_power = float(np.mean(frame_energy[quiet])) + 1e-12
    loud = np.argsort(frame_energy)[-max(1, len(frame_energy) // 5):]
    signal_power = float(np.mean(frame_energy[loud])) + 1e-12
    return y_hat.astype(np.float32), 10.0 * np.log10(signal_power / noise_power)


def activity_mask(y: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Eq. 3.9: frames whose RMS is within 20 dB of the peak RMS. Returns (mask, rms_db)."""
    rms = librosa.feature.rms(y=y, frame_length=C.WIN_LENGTH, hop_length=C.HOP_LENGTH, center=True)[0]
    rms_db = 20.0 * np.log10(rms + 1e-10)
    peak = rms_db.max() if len(rms_db) else -120.0
    mask = rms_db >= peak + C.RMS_GATE_DB
    if peak < -50.0:  # essentially silent recording (peak RMS < ~0.003 FS)
        mask[:] = False
    return mask, rms_db


def bursts(mask: np.ndarray, min_len: int = 5, merge_gap: int = 10) -> list[tuple[int, int]]:
    """Contiguous active segments (>=50 ms) after merging gaps shorter than 100 ms."""
    segs, start = [], None
    for i, m in enumerate(np.append(mask, False)):
        if m and start is None:
            start = i
        elif not m and start is not None:
            segs.append([start, i])
            start = None
    merged: list[list[int]] = []
    for s in segs:
        if merged and s[0] - merged[-1][1] < merge_gap:
            merged[-1][1] = s[1]
        else:
            merged.append(s)
    return [(a, b) for a, b in merged if b - a >= min_len]


def analyze(data: bytes | None) -> AcousticResult:
    nan_feats = {k: np.nan for k in ("f0_mean", "f0_std", "f0_iqr", "voiced_ratio", "burst_dur", "voc_rate")}
    if not data:
        return AcousticResult(nan_feats, {"audio_present": False, "vocalization_detected": False})

    y = load_audio(data)
    duration = len(y) / C.SAMPLE_RATE
    if duration < 1.0:
        return AcousticResult(nan_feats, {"audio_present": True, "vocalization_detected": False,
                                          "duration_s": round(duration, 2)})
    y = highpass(y)
    y_clean, snr_db = spectral_gate(y)
    active, _ = activity_mask(y_clean)
    segs = bursts(active)
    seg_mask = np.zeros_like(active)
    for a, b in segs:
        seg_mask[a:b] = True

    quality = {"audio_present": True, "duration_s": round(duration, 2), "snr_db": round(snr_db, 1),
               "active_seconds": round(seg_mask.sum() * C.HOP_LENGTH / C.SAMPLE_RATE, 2),
               "vocalization_detected": bool(seg_mask.sum() >= 10)}
    if not quality["vocalization_detected"]:
        return AcousticResult(nan_feats, quality)

    # pYIN only inside detected bursts (+50 ms context): same F0 track, a fraction of the cost.
    f0_parts, voiced_parts = [], []
    pad = 5 * C.HOP_LENGTH
    for a, b in segs:
        seg = y_clean[max(0, a * C.HOP_LENGTH - pad): b * C.HOP_LENGTH + pad]
        if len(seg) < 1024:
            seg = np.pad(seg, (0, 1024 - len(seg)))
        f0_s, v_s, _ = librosa.pyin(seg, fmin=C.F0_MIN, fmax=C.F0_MAX, sr=C.SAMPLE_RATE,
                                    frame_length=1024, hop_length=C.HOP_LENGTH)
        f0_parts.append(f0_s); voiced_parts.append(v_s)
    f0 = np.concatenate(f0_parts)
    voiced = np.concatenate(voiced_parts)
    f0_act = f0[voiced & ~np.isnan(f0)]

    mfcc = librosa.feature.mfcc(y=y_clean, sr=C.SAMPLE_RATE, n_mfcc=C.N_MFCC, n_fft=C.N_FFT,
                                hop_length=C.HOP_LENGTH, win_length=C.WIN_LENGTH, n_mels=C.N_MELS,
                                fmin=C.HPF_CUTOFF_HZ, fmax=C.SAMPLE_RATE / 2)
    m = mfcc[:, : len(seg_mask)][:, seg_mask[: mfcc.shape[1]]]

    feats = {
        "f0_mean": float(np.mean(f0_act)) if len(f0_act) >= 5 else np.nan,
        "f0_std": float(np.std(f0_act)) if len(f0_act) >= 5 else np.nan,
        "f0_iqr": float(np.subtract(*np.percentile(f0_act, [75, 25]))) if len(f0_act) >= 5 else np.nan,
        "voiced_ratio": float(np.mean(voiced)) if len(voiced) else np.nan,
        "burst_dur": float(np.mean([(b - a) * C.HOP_LENGTH / C.SAMPLE_RATE for a, b in segs])),
        "voc_rate": float(len(segs) / duration * 60.0),
    }
    for i in range(10):
        feats[f"mfcc{i + 1}_mean"] = float(m[i].mean())
        feats[f"mfcc{i + 1}_std"] = float(m[i].std())
    for i in (10, 11, 12):
        feats[f"mfcc{i + 1}_mean"] = float(m[i].mean())
    quality["voiced_frames"] = int(len(f0_act))
    return AcousticResult(feats, quality)
