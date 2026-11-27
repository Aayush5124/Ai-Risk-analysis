# Ankur (अंकुर) — AI-Based Early Developmental Risk Screening & Longitudinal Monitoring for Infants

> *Ankur* means "sprout". Parents record one short play session a week on an ordinary laptop. Ankur turns
> that into **motor**, **visual-attention** and **early-vocalization** trends, and calmly tells them when the
> *direction of travel over several weeks* is worth showing a pediatrician.

This is the working implementation of the B.Tech CSE (AI & DS) major project report
*"AI-Based Early Developmental Risk Screening and Monitoring System for Infants Using Multimodal Analysis and
Longitudinal Trajectory Tracking"* (PIET Panipat / Kurukshetra University, 2026).

**Non-diagnostic.** Ankur is a surveillance and referral-support aid. It never diagnoses autism, cerebral
palsy or any condition. **The bundled models are trained on synthetic data and are not clinically validated.**

---

## What makes this implementation distinctive

| | Feature | Where |
|---|---|---|
| 1 | **Watch → confirmed alert → hysteresis.** A declining 3-session slope first shows an amber *Watch* ("re-record in a few days"). It becomes an alert only if the next window also declines, and the alert stays on until the slope is back to ≥ 0. One teething day can never trigger a referral prompt, and a decline that merely slows down never flips back to "stable". | [gateway/src/lib/trajectory.js](gateway/src/lib/trajectory.js) |
| 2 | **Explainable scores.** Every domain score comes with exact TreeSHAP drivers (computed natively by XGBoost via `pred_contribs`), e.g. *"Ankle mean squared jerk ▼ 14%"*. This is the report's future-scope XAI, already built. | [inference/app/scoring.py](inference/app/scoring.py) |
| 3 | **Corrected age for preterm babies.** Born before 37 weeks → age bracket uses `chronological − (40 − GA)` weeks, as is standard pediatric practice. | [gateway/src/lib/age.js](gateway/src/lib/age.js) |
| 4 | **Live pre-recording checks** in the browser: lighting meter (frame luma), room-noise meter (dBFS), framing guide, age-specific play prompts. | [frontend/src/pages/Record.jsx](frontend/src/pages/Record.jsx) |
| 5 | **Privacy-preserving movement map.** Wrist and ankle paths in torso-length units at 5 fps. Parents see the movement without any image being stored. | `movement_trace` |
| 6 | **Data-confidence rating** per session (occlusion, lighting, face visibility, SNR), so a parent knows when to re-record. | `confidence()` |
| 7 | **English / हिन्दी** questionnaire, activity guides and status messages. | [frontend/src/content.js](frontend/src/content.js) |
| 8 | **Printable doctor report** for PHC/DEIC visits; JSON export and permanent erasure (DPDP-style rights). | `/report`, `/export`, `DELETE /children/:id` |
| 9 | **Honest model card.** Live CV metrics, a modality ablation and alert-rule false-alarm and sensitivity rates, all computed by the training script and shown in the app. | [inference/training/train.py](inference/training/train.py) |
| 10 | **Zero-install persistence fallback.** MongoDB when `MONGO_URI` is set, otherwise an atomic JSON file store, so it runs on any laptop. | [gateway/src/db/index.js](gateway/src/db/index.js) |

---

## Architecture (Report Chapter 4)

```
 Tier 1  React 18 SPA (Vite)            consent · light/noise checks · 30-45 s capture · 16 kHz WAV in-browser
   │        HTTPS, multipart              · bilingual questionnaire · trajectory charts · doctor report
   ▼
 Tier 2  Node.js 20 + Express 5          JWT (HS256) · bcrypt · Zod validation · magic-byte MIME check
   │     :4000                            · 25 MB cap · 5 uploads/h/child · AES-256-GCM optional retention
   │                                      · rolling OLS slope + watch/alert/hysteresis · audit log
   ▼   X-Internal-Token
 Tier 3  Python 3.12 + FastAPI           OpenCV single-pass decode → exact 25 fps grid
         :8001                            MediaPipe Pose (33) + Face Mesh (468+iris), 2 parallel chunks
                                          occlusion gate (>30 % → 422) · torso normalisation · R_i, r_LR, J_mean, G_stab
                                          80 Hz HPF → spectral gate → −20 dB gate → pYIN F0 → 13 MFCC   (concurrent)
                                          64-D vector → age-bracket z-score → 3× XGBoost → TreeSHAP
   ▲
 Tier 4  MongoDB 7  (or JSON file store) users · children · sessions{64-D, scores, trace} · consent_log · audit
```

Raw media is held in memory, analysed, then dropped. The Python temp file is deleted in a `finally` block.
Only the 64-number vector, the scores and the movement trace are stored, unless the caregiver opts in to
encrypted retention.

### Report → code map

| Report | Implementation |
|---|---|
| Eq. 3.2 occlusion gate | `kinematics.occlusion_mask`, `vision.extract_from_landmarks` |
| Eq. 3.3–3.4 torso normalisation | `kinematics.torso_normalize` (test reproduces the §3.9 worked example: 1.875 torso/s at 0.6 m and 1.2 m) |
| Eq. 3.5–3.7 travel range, r_LR, jerk | `kinematics.travel_range`, `pearson`, `mean_squared_jerk` (Savitzky–Golay 3rd derivative) |
| Eq. 3.8 gaze stability | `kinematics.gaze_stability`, `vision.gaze_features` (iris landmarks 468/473) |
| Eq. 3.9–3.10, Table 3.3 audio DSP | `acoustic.py` (all constants in `config.py`) |
| Table 3.1 64-D vector | `features.FEATURES` (single source of truth; asserted 32 vision + 29 audio + 3 survey) |
| Eq. 3.11–3.12 age-stratified XGBoost | `scoring.Scorer`, `training/train.py` |
| Eq. 3.13, Table 3.2 OLS slope | `gateway/src/lib/trajectory.js` (+ Python mirror for the CLI) |
| Table 4.2 REST API | see [API](#api) |
| Table 4.5 TC-01…TC-12 | `inference/tests`, `gateway/test` (see [Tests](#tests)) |
| Table 5.10 case studies | "Load demo cohort" button → `gateway/src/routes/demo.js` |
| Table 6.2 STRIDE controls | bcrypt + JWT, Zod/Pydantic bounds, consent SHA-256 log, AES-256-GCM, rate limit, `{child_id, caregiver_id}` scoping |
| Appendix A.1 questionnaire | `frontend/src/content.js` (EN + HI) |

---

## Quick start (Windows, verified)

Requirements: **Python 3.12** (MediaPipe 0.10.14 has no 3.13 wheels), **Node 20+**, Chrome or Edge.

```powershell
powershell -ExecutionPolicy Bypass -File .\setup.ps1   # venv + pip, npm installs, trains models if missing
powershell -ExecutionPolicy Bypass -File .\start.ps1   # opens 3 windows: :8001, :4000, :5173
```

Open **http://localhost:5173**, then:
1. Create an account (the consent statement is versioned, hashed and logged).
2. Click **Load demo cohort** to explore the four Table 5.10 case studies straight away.
3. **Add child**, then **New session**. Record with the webcam, or **upload a video** (MP4/WebM; its audio track is extracted in the browser).

Manual start, if you prefer:
```bash
cd inference && .venv/Scripts/python -m uvicorn app.main:app --port 8001
cd gateway   && node src/server.js
cd frontend  && npx vite
```

Docker (MongoDB included; not run on the development machine): `JWT_SECRET=... docker compose up --build` → http://localhost:8080

### Offline CLI
```bash
cd inference
.venv/Scripts/python -m app.cli analyze baby.mp4 --audio baby.wav --age-weeks 14 --survey "{\"motor\":[2,1],\"visual\":[2,2],\"vocal\":[1,1]}"
.venv/Scripts/python -m app.cli slope 26 0.71 27 0.55 28 0.72      # -> beta 0.005, stable
```

### Configuration
| Variable | Service | Default | Meaning |
|---|---|---|---|
| `INTERNAL_TOKEN` | both | dev value | shared secret, Tier 2 → Tier 3 |
| `JWT_SECRET`, `JWT_TTL` | gateway | dev value, `2h` | token signing (required in production) |
| `MONGO_URI` | gateway | empty → file store | e.g. `mongodb://localhost:27017` |
| `MEDIA_KEY` | gateway | auto-generated in `data/.media.key` | 64 hex chars for AES-256-GCM |
| `UPLOADS_PER_HOUR` | gateway | 5 | per child |
| `ANALYSIS_FPS` | inference | 25 | 12.5 roughly halves vision time on slow CPUs |
| `TRACK_WORKERS` | inference | 2 | parallel MediaPipe chunks (benchmarks plateau at 2) |

---

## Measured results (this machine, synthetic models)

All numbers below were produced by this code (`python -m training.train`, the tests, and real uploads through
the running stack). Replace the report's Chapter 5 figures with your own runs of the same scripts.

**Domain models: subject-grouped 5-fold CV** (520 synthetic infants, 3,087 sessions; scalers fit per training fold)

| Domain | MAE | RMSE | R² |
|---|---|---|---|
| Motor | 0.050 | 0.063 | 0.799 |
| Visual | 0.061 | 0.076 | 0.679 |
| Vocal | 0.065 | 0.082 | 0.665 |

**Ablation** (composite over domains): questionnaire only R² 0.484 · vision only 0.462 · audio only 0.155 ·
vision + audio 0.600 · **full 64-D 0.714**. Fusion clearly beats every single modality.

**Alert rules on rolling windows** (truth = latent trend falls faster than 0.05/week; transient dips excluded):

| Rule | False-alarm rate | Sensitivity |
|---|---|---|
| Single-session drop > 0.10 | 9.7 % | 35.9 % |
| 3-session OLS β < −0.05 | 7.9 % | 56.5 % |
| **OLS + confirmation (Ankur)** | **1.0 %** | 37.2 % |

Confirmation trades sensitivity and one week of delay for about 8× fewer false alarms. Because confirmed
alerts then persist (hysteresis), a real decline is not lost.

**End-to-end latency** for a 35 s 720p clip with audio, through gateway → inference (12-thread laptop CPU, no GPU):
46 s (first version) → **≈ 26 s** after a single-pass JPEG-buffered decode, 2 parallel tracking chunks,
concurrent audio and burst-only pYIN; **≈ 17 s** with `ANALYSIS_FPS=12.5`. MediaPipe Pose costs about 40 ms/frame
per graph here, so the report's 7.24 s figure is not reproducible on this hardware.

Other verified behaviour: an empty-room clip is rejected with HTTP 422 ("hidden in 100 % of the video"); a
synthetic 440 Hz coo is tracked within ±5 Hz and stays within 20 Hz under +10 dB fan noise (MFCC cosine > 0.9);
the demo cohort reproduces Table 5.10 (CS-01 improving, CS-02 alert held, CS-03 dip filtered, CS-04 alert).

---

## API

All routes are under `/api/v1` and need `Authorization: Bearer <jwt>` unless marked public.

| Method & route | Purpose |
|---|---|
| `GET /auth/consent` (public) | current consent text, version, SHA-256 |
| `POST /auth/register` / `POST /auth/login` (public) | returns `{token, user}` |
| `GET/PATCH /auth/me` | profile / language |
| `GET/POST /children` | list (with trajectory status) / create `{name_alias, dob, gestational_weeks}` |
| `GET /children/:id` · `/trajectory` · `/report` · `/export` | detail, rolling slopes + alert flags, doctor report, JSON export |
| `GET /children/:id/sessions/:sid` | full session (64-D vector, drivers, quality, trace) |
| `DELETE /children/:id` | erase child, sessions and retained media |
| `POST /sessions/upload` | multipart: `video`, `audio` (WAV), `questionnaire` JSON, `child_id`, `consent=true`, `duration_s`, `retain_media` → 200 / 415 / 422 (occluded) / 429 |
| `DELETE /sessions/:id/media` | purge retained encrypted media, keep features |
| `POST /demo/seed` · `DELETE /demo` | create / remove the Table 5.10 demo cohort |
| `GET /model` | model card (meta + metrics) proxied from Tier 3 |
| `GET /health` (public) | gateway, store and inference status |
| Tier 3 `POST /internal/v1/infer` | internal only (`X-Internal-Token`) |

## Tests

```bash
cd inference && .venv/Scripts/python -m pytest -q     # 13 passed
cd gateway   && npm test                              # 9 passed (uses a mock Tier 3)
cd frontend  && npx vite build                        # production build
```
Covered: §3.9 distance invariance (TC-06), r_LR and jerk, Table 3.4 slopes (TC-10/11), occlusion 42 % → reject
(TC-05), pYIN on a 440 Hz coo (TC-08), fan-noise robustness (TC-07), silence → missing rather than fake features,
the 64-D contract, scorer bounds and explanations, JWT 401 (TC-03), spoofed executable → 415 (TC-04), consent
required, cross-account access → 404, rate limit → 429, nothing retained by default (TC-12), AES-GCM round-trip
and tamper detection, preterm corrected age, demo-cohort outcomes, watch/alert/hysteresis, session spacing.

## Project structure
```
frontend/   React 18 SPA (pages/, components.jsx, content.js EN/HI, media.js WAV + meters)
gateway/    Express API (routes/, lib/trajectory.js, lib/media.js, lib/age.js, db/), node:test suite
inference/  FastAPI service (app/vision.py, acoustic.py, kinematics.py, features.py, scoring.py, cli.py)
            training/ synthetic cohort + GroupKFold training; models/ trained boosters + metrics
docs/       REPORT_ALIGNMENT.md - corrections suggested for the written report
```

## Limitations (please keep these in the report)
- **No clinical data.** Models learn from a simulated cohort whose feature priors are engineering guesses. Scores
  on real infant videos are only a demonstration of the pipeline until retrained on consented, clinician-labelled
  data (Bayley-III / GMA outcomes).
- MediaPipe models are trained on adults and older children. Infant supine poses, tiny faces and swaddling reduce
  tracking quality, which is why the occlusion gate and confidence rating exist.
- Kinematics use the image plane (x, y). MediaPipe's z-depth is too noisy for supine infants.
- The JSON file store is for single-user prototypes; use MongoDB for anything shared.
- HTTPS/TLS 1.3 must be provided by the deployment (reverse proxy); the dev servers are plain HTTP on localhost.
