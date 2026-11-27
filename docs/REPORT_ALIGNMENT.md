# Aligning the written report with the implementation

Building and testing the system against the report surfaced the items below. Each one either
contradicts the report's own equations or tables, or describes something the code now does
differently and for a stated reason. Fixing them before submission will make the report and
the viva demo agree.

## A. Internal inconsistencies (checked by arithmetic or by the test suite)

| # | Where | Issue | Suggested fix |
|---|---|---|---|
| 1 | Table 5.10, CS-02, week 6 | β = (0.36 − 0.45)/2 = **−0.045**, which is *Stable* under Table 3.2 (alert needs β < −0.05), yet it is labelled "Alert". | Keep the label and describe the **alert hysteresis** now implemented (§C-1): once confirmed, an alert holds while β < 0. |
| 2 | Table 5.10, CS-03, week 4 | −0.075 is shown as "Alert*". | With the confirmation rule this is **"Watch"**, and the next session (β = −0.0025) clears it. |
| 3 | §4.8 | "24-dimensional domain scores", "14-day rolling OLS slopes", "rolling OLS slopes β for preterm babies" stored in *children*. | 3 domain scores S_d,t; slopes over the **k = 3 most recent sessions**; *children* holds demographics incl. gestational age. |
| 4 | Table 3.1 | Ranges overlap: "x_39 to x_64 (first 20)" and "x_59 to x_64 (last 6)". | x_39–x_58 = MFCC1–10 mean & SD; x_59–x_61 = MFCC11–13 mean; x_62–x_64 = questionnaire. |
| 5 | §5.3 last paragraph | "cosine similarity above 0.954 … even with the worst case (+5 dB)". Table 5.3 gives 0.891 at +5 dB. | "…above 0.95 at +10 dB SNR and 0.89 even at +5 dB". |
| 6 | §6.2 | "keep the slope around zero (−0.05)", "(≤ 0.05, ≤ +0.05)". | "−0.05 ≤ β_d ≤ +0.05 (Stable / On-Track)". |
| 7 | §4.2 and §1.8 | "30–45 **minute** naturalistic window", "30–45 **min** of video". | seconds. |
| 8 | §5.1 | "four Intel Core i5-1135G7 quad-core processors"; protocol list numbers "(v)" twice. | one quad-core i5-1135G7; renumber (i)–(vi). |
| 9 | §4.3 | The JWT check appears twice; item 4 is truncated ("for session'."). | Remove the run-in duplicate; finish item 4: "…fetches the two previous sessions and computes β_d (Eq. 3.13)". |
| 10 | §2.4 | "the frequency of the infant fundamental frequency is captured by the MFCCs"; "(AUD)". | MFCCs capture the spectral envelope; **F0 is captured by pYIN**. "ASD". |
| 11 | §1.10 | "a child who is fidgety at his 12-week exam…" (fidgety movements at 12 weeks are *normal*); "canonical babbling beyond 12 weeks". | "a child whose fidgety movements are *absent* at 12 weeks…"; canonical babbling normally emerges at ~6–10 months, so its absence by ~10 months is the flag. |
| 12 | §1.1–1.3, §1.10, §2.6 gap 3 | Several machine-paraphrased sentences are garbled or duplicated ("brain shrinkage. Intratextual links", "IHC is…", "from 3% of households", repeated sentences in §1.3-2 and §1.10). | Rewrite these paragraphs by hand. |

## B. Results chapter: state where the numbers come from

There is no clinically labelled infant dataset in this project. The Chapter 5 accuracy, latency and
memory figures therefore need a data-provenance statement. The defensible approach is to replace
them with numbers produced by the provided scripts, labelled as synthetic:

| Report claim | Measured with this code |
|---|---|
| R² 0.842 / 0.869 / 0.821 (Table 5.4) | 0.799 / 0.679 / 0.665 on the synthetic cohort (`models/metrics.json`) |
| Composite R² 0.844, FAR 2.0 % (Table 5.8) | Full 64-D R² 0.714; OLS + confirmation FAR 1.0 % at 37 % sensitivity; plain OLS FAR 7.9 % |
| 7.24 s end-to-end, MediaPipe 3.85 s for 875 frames (Table 5.6) | ≈ 26 s at 25 fps, ≈ 17 s at 12.5 fps on a 12-thread laptop CPU. Pose alone ≈ 40 ms/frame/graph, so 875 frames cannot take 3.85 s on a CPU. |
| Tables 5.1–5.3 (lux, tilt, SNR trials) | Not reproduced: these need physical recordings. Re-run them with a doll or consenting adult and the `app.cli` tool, or present them as planned experiments. |

The ablation's *direction* does match the report: fusion beats every single modality, and the
confirmation rule cuts false alarms sharply.

## C. Design changes in the implementation (describe them in Chapters 3, 4 and 6)

1. **Watch → confirmed alert → hysteresis (§3.7 extension).** A window with β < −0.05 gives *Watch*; it becomes an alert
   only if the previous window also declined. A confirmed alert persists while β < 0 and clears at β ≥ 0. This
   addresses both hazards of §6.2: false alarms (one bad session) and false reassurance (a decline that slows down).
2. **Spacing guard.** No slope is computed when the 3 sessions span < 0.9 weeks; the UI asks for weekly spacing.
3. **Corrected age** for infants born < 37 weeks selects the age bracket (standard pediatric practice).
4. **Image-plane kinematics.** (x, y) torso-normalised coordinates are used; MediaPipe z is too noisy for supine infants.
5. **XGBoost objective `reg:logistic`**, 300 trees, depth 4, η 0.05, L1 0.05 / L2 1.0. Outputs are naturally bounded to [0, 1].
   Scalers are fit **inside each CV fold** to avoid normalisation leakage.
6. **Missing modalities stay missing** (NaN, routed by XGBoost) instead of being imputed; silence never becomes fake features.
7. **TreeSHAP explanations** (Table 7.2 Phase II) are implemented already.
8. **Session data-confidence rating** and the **movement map** visual.
9. JWT uses **HS256** with a configurable TTL (default 2 h), not RS256 / 15 min as in Table 6.2. Either update the table or set `JWT_TTL=15m`.
10. Actual library versions: MediaPipe 0.10.14, OpenCV 5.0, librosa 1.0.1, XGBoost 3.4.1, scikit-learn 1.9.1,
    FastAPI, Express 5, React 18.3, Vite 5 (Table 4.1 lists older versions).
