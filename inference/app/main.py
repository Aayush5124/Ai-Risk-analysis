"""Tier 3 FastAPI inference microservice.

POST /internal/v1/infer   (called only by the Tier 2 gateway, authenticated by X-Internal-Token)
GET  /health
GET  /internal/v1/model   model card: version, data provenance, validation metrics
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager

from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import JSONResponse

from . import __version__, acoustic, vision
from . import config as C
from .features import N_FEATURES, assemble, to_named
from .scoring import ModelsMissing, Scorer, confidence

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("ankur.api")

_pool = ThreadPoolExecutor(max_workers=2)  # CPU-bound work off the event loop
_audio_pool = ThreadPoolExecutor(max_workers=2)
_scorer: Scorer | None = None
MAX_BYTES = 25 * 1024 * 1024


def get_scorer() -> Scorer:
    global _scorer
    if _scorer is None:
        try:
            _scorer = Scorer()
        except ModelsMissing:
            log.warning("Models missing - training on synthetic cohort (first start only)...")
            import sys
            from training import train
            argv = sys.argv
            sys.argv = ["train", "--quick"]
            try:
                train.main()
            finally:
                sys.argv = argv
            _scorer = Scorer()
    return _scorer


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await asyncio.get_running_loop().run_in_executor(_pool, get_scorer)  # load / train models
    yield


app = FastAPI(title="Ankur Inference Service", version=__version__, lifespan=lifespan,
              description="Tier-3 multimodal feature extraction and domain scoring (non-diagnostic).")


def _check_token(token: str | None):
    if token != C.INTERNAL_TOKEN:
        raise HTTPException(status_code=401, detail="invalid internal token")


@app.get("/health")
def health():
    return {"status": "ok", "version": __version__, "models_loaded": _scorer is not None}


@app.get("/internal/v1/model")
def model_card(x_internal_token: str | None = Header(default=None)):
    _check_token(x_internal_token)
    s = get_scorer()
    metrics_p = s.model_dir / "metrics.json"
    metrics = json.loads(metrics_p.read_text()) if metrics_p.exists() else None
    meta = {k: v for k, v in s.meta.items() if k != "feature_keys"}
    return {"meta": meta, "metrics": metrics}


def _run(video: bytes, suffix: str, audio: bytes | None, survey: dict, age_weeks: float,
         duration_s: float | None) -> dict:
    timings = {}

    def timed(fn, key, *args, **kw):
        t0 = time.perf_counter()
        try:
            return fn(*args, **kw)
        finally:
            timings[key] = round(time.perf_counter() - t0, 3)

    # audio DSP runs concurrently with video tracking (independent modalities)
    audio_job = _audio_pool.submit(timed, acoustic.analyze, "audio_s", audio)
    v = timed(vision.analyze, "vision_s", video, suffix=suffix, duration_s=duration_s)
    a = audio_job.result()

    t = time.perf_counter()
    x = assemble(v.features, a.features, survey)
    bracket = C.age_bracket(age_weeks)
    scores = get_scorer().score(x, bracket)
    timings["scoring_s"] = round(time.perf_counter() - t, 3)
    return {
        "age_bracket": bracket,
        "occlusion_pct": v.quality["occlusion_pct"],
        "quality": {"video": v.quality, "audio": a.quality, "confidence": confidence(v.quality, a.quality)},
        "feature_vector_64d": to_named(x),
        "domain_scores": {d: s["score"] for d, s in scores.items()},
        "explanations": {d: s["drivers"] for d, s in scores.items()},
        "movement_trace": v.trace,
        "timings": timings,
        "model_version": get_scorer().meta.get("version"),
    }


def _parse_survey(raw: str) -> dict:
    """Questionnaire JSON -> three normalized sub-scores in [0, 1].
    Accepts either {"motor":[0..2,0..2], "visual":[...], "vocal":[...]} or pre-normalized
    {"q_motor":0.75, ...}."""
    try:
        q = json.loads(raw or "{}")
    except json.JSONDecodeError:
        raise HTTPException(422, "questionnaire must be JSON")
    out = {}
    for d in C.DOMAINS:
        if f"q_{d}" in q:
            val = float(q[f"q_{d}"])
        elif d in q:
            items = [int(i) for i in q[d]]
            if not items or any(i not in (0, 1, 2) for i in items):
                raise HTTPException(422, f"questionnaire.{d} items must be 0, 1 or 2")
            val = sum(items) / (2 * len(items))
        else:
            continue
        if not 0.0 <= val <= 1.0:
            raise HTTPException(422, f"questionnaire.{d} out of range")
        out[f"q_{d}"] = val
    return out


@app.post("/internal/v1/infer")
async def infer(
    video: UploadFile = File(...),
    audio: UploadFile | None = File(default=None),
    questionnaire: str = Form("{}"),
    age_weeks: float = Form(...),
    duration_s: float | None = Form(default=None),
    child_id: str = Form(""),
    x_internal_token: str | None = Header(default=None),
):
    _check_token(x_internal_token)
    if not 0 <= age_weeks <= 60:
        raise HTTPException(422, "age_weeks must be within 0-60 (platform scope is 0-12 months)")
    vbytes = await video.read(MAX_BYTES + 1)
    if len(vbytes) > MAX_BYTES:
        raise HTTPException(413, "video exceeds 25 MB")
    abytes = await audio.read(MAX_BYTES + 1) if audio is not None else None
    if abytes is not None and len(abytes) > MAX_BYTES:
        raise HTTPException(413, "audio exceeds 25 MB")
    survey = _parse_survey(questionnaire)
    name = (video.filename or "").lower()
    suffix = ".mp4" if name.endswith(".mp4") else (".mov" if name.endswith(".mov") else ".webm")

    t0 = time.perf_counter()
    try:
        result = await asyncio.wait_for(
            asyncio.get_running_loop().run_in_executor(
                _pool, _run, vbytes, suffix, abytes or None, survey, age_weeks, duration_s),
            timeout=120)
    except vision.SessionRejected as e:
        return JSONResponse(status_code=422, content={"error": e.code, "message": e.message, "quality": e.details})
    except asyncio.TimeoutError:
        raise HTTPException(504, "analysis timed out")
    finally:
        del vbytes, abytes  # drop raw media references immediately
    result["timings"]["total_s"] = round(time.perf_counter() - t0, 3)
    result["feature_dims"] = N_FEATURES
    log.info("child=%s bracket=%s scores=%s t=%.2fs", child_id[:8], result["age_bracket"],
             result["domain_scores"], result["timings"]["total_s"])
    return result
