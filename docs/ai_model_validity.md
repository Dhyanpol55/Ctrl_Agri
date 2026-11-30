# AI Model Validity & Separation Architecture — BloomGuard AI

**Product:** BloomGuard AI — *Detect Before They Drop.*  
**Scope:** Honest technical validation of every inference, classification, environmental, and advisory component in `server.ts`, `src/server/`, and `src/shared/`.

---

## 1. Strict Separation of Concerns

BloomGuard AI separates seven distinct sources of truth rather than blending them into an opaque "black-box confidence" number. Each observation stores `fusionBreakdown.modelSources` (`SeparatedModelSources` in `src/server/flowerVisionService.ts`) so farmers and agronomists can inspect exactly which systems ran and which were suppressed:

1. **Client Image Quality Gate (`src/lib/imageQuality.ts`)**
   - Deterministic computer-vision pre-check before upload: Laplacian-variance focus/blur check, mean luminance brightness check, and clipped-highlight glare ratio.
   - Blurry or severely underexposed captures are stopped/flagged (`visualCondition = 'uncertain'`, `confidence = 0`, `modelVersion = 'quality-gate-rejected'`) rather than forcing a guess.
2. **Gemini Multimodal Visual Assistant (`src/server/gemini.ts`)**
   - Uses `@google/genai` (`gemini-4-hydrogen` / `gemini-3.1-flash-lite` fallback) for structured JSON visual symptom interpretation, plant-part identification (`leaf`, `flower_bud`, `open_blossom`, `flower_cluster`, `pedicel`, `stem`, `fruit`, `whole_plant`, `non_plant`), lesion bounding boxes, differential checks, and bilingual plain-language explanations.
   - **Limitation:** General-purpose vision-language reasoning is **not** a calibrated agricultural diagnostic classifier. When `plantPart` is flower tissue (`flower_bud`, `open_blossom`, `flower_cluster`, `pedicel`), `server.ts` and `buildFlowerPipelineResult()` conservatively cap calibrated confidence at **<= 0.72** (`72%`) and label flower condition classification as `experimental_unverified`.
3. **PlantDoc Leaf Disease Classifier (`src/server/plantdocModel.ts`, `bloomguard-plantdoc-v1.0`)**
   - 170-dimensional RGB + HSV + Sobel-edge feature linear classifier trained on `data/plantdoc-dataset` (28 leaf classes across 13 plant species; 2,342 train / 236 test images).
   - **Strict Leaf-Only Gating (`isPlantDocApplicable`):** Never runs on `flower_bud`, `open_blossom`, `flower_cluster`, `pedicel`, `non_plant`, blurry images, or crops outside the 13 PlantDoc species (`PLANTDOC_LEAF_SUPPORTED_IDS`). When `growthStage` is `flowering` or `bud_initiation` without explicit `leaf` confirmation, PlantDoc is held back to avoid misapplying leaf priors to flower captures.
4. **PlantDoc Fungal vs. Bacterial Leaf Classifier (`src/server/plantdocPathogenService.ts`, `bloomguard-pathogen-fungal-bacterial-v1.0`)**
   - 22-class leaf subset classifier trained on 1,951 train / 194 test leaf images across three high-level groups (`fungal_infection`, `bacterial_infection`, `healthy`).
   - Subject to the exact same `isPlantDocApplicable()` leaf-only and 13-species gating.
5. **7-Stage Experimental Flower Pipeline (`src/server/flowerVisionService.ts`)**
   - Explicit audit structure (`FlowerPipelineStageSummary`):
     1. Quality Gate
     2. Flower Part Detection
     3. Flower Condition Classification (`experimental_unverified` whenever flower tissue is detected)
     4. Lesion Localization (`normalizeBoundingRegion` clamped to `0..1000`)
     5. Uncertainty Calibration (confidence capped `<= 72%` on flower tissue)
     6. Crop Support Validation (checks `CropCapabilities`)
     7. Plain-Language Explanation + explicit limitations notice
6. **Independent Environmental Risk & Weather Engine (`src/shared/cropRegistry.ts`, `server.ts`)**
   - Uses live Open-Meteo telemetry (`temperatureC`, `relativeHumidity`, `rainfallMm`, `windSpeedKmh`, estimated leaf wetness) evaluated against published ICAR/UAS reference rules (`ENVIRONMENTAL_RISK_RULES`).
   - **Never alters visual model probabilities** and **never fabricates missing weather** (`available: false`, `status: 'unavailable'` when offline or unreachable).
7. **Deterministic IPM & Non-Dosage Safety Engine (`src/shared/ipmEngine.ts`)**
   - Generates cultural/organic-first steps, economic scouting thresholds, and spray-weather warnings (e.g., high wind >18 km/h or >35°C 48h blossom-drop warning).
   - **Never prescribes numeric chemical dilutions (`g/L`, `ml/L`) or commercial brand fungicides.** Gemini output (`chemical_option`) also runs through a regex sanitizer (`/\b\d+(\.\d+)?\s*(g|mg|ml|l)\s*(\/|per)\s*l/i`) in `src/server/gemini.ts`.

---

## 2. Measured Evaluation Metrics (Real Local Artifacts)

All metrics below come directly from evaluating `data/plantdoc-model.json` and `data/plantdoc-pathogen-model.json` on the held-out PlantDoc `test/` split (no synthetic inflation):

| Artifact | Scope | Train / Test Split | Measured Test Metrics | Known Weakness |
|---|---|---|---|---|
| `bloomguard-plantdoc-v1.0` | 28 leaf classes across 13 species (0 flower classes) | 2,342 train / 236 test | Top-1: **16.53%**, Top-3: **33.05%**, Top-5: **47.88%**, Crop match: **30.93%**, Condition match: **66.53%** | Low fine-grained 28-class Top-1 accuracy under messy field backgrounds; used only as contextual leaf prior or offline leaf screen, never as sole confirmation. |
| `bloomguard-pathogen-fungal-bacterial-v1.0` | 22 leaf classes (`fungal_infection`, `bacterial_infection`, `healthy`) | 1,951 train / 194 test | 3-Group accuracy: **67.01%**, Top-1: **18.04%**, Top-3: **37.63%**, Fungal detection: **72.32%**, Healthy: **70.31%**, Bacterial detection: **22.22%** | Severe class imbalance on bacterial leaf spot (163 train / 18 test), yielding **22.22%** bacterial test accuracy; visual symptoms must be confirmed by expert/lab review. |
| Experimental 7-stage flower pipeline | `flower_bud`, `open_blossom`, `flower_cluster`, `pedicel` | No curated local flower pathology dataset bundled (`data/flower-dataset/manifest.json` absent) | **Unverified locally** (`validationStatus: 'experimental_unverified'`) | Confidence capped at **<= 72%**; offline fallback refuses to substitute PlantDoc leaf models and marks scan `Manual / Expert Review Needed`. |

---

## 3. Offline / Cloud-Unavailable Honesty Behavior

When `GEMINI_API_KEY` is absent, rate-limited, or times out:
- **Supported 13-species leaf capture (`isPlantDocApplicable === true`):** Local PlantDoc leaf/pathogen models provide a preliminary leaf screen (`42%–75%` clamped confidence) explicitly labeled `Local PlantDoc leaf-only model` with a recommendation for visual/expert verification.
- **Flower tissue (`flower_bud`, `open_blossom`, etc.) OR non-PlantDoc crop (`Marigold`, `Rose`, `Jasmine`, `Hibiscus`, `Chilli`, etc.):** Local PlantDoc classifiers are **strictly suppressed** (`plantdocModelPrediction = null`, `plantdocPathogenPrediction = null`). The observation is saved safely with `visualCondition = 'uncertain'`, `confidence = 0`, and `modelVersion = 'cloud-vision-unavailable-safe-fallback'`, prompting retry online or agronomist review.

---

## 4. Human-in-the-Loop Verification & Plot/Farm Safeguards

- Scans with `calibratedConfidence < 0.65` or `visualCondition === 'uncertain'` are automatically queued into Active Learning (`store.enqueueActiveLearning`) for agronomist verification (`AgronomistDashboard.tsx`).
- Plot early warning (`evaluatePlotEarlyWarning`) and farm early warning (`evaluateFarmEarlyWarning`) enforce a strict minimum of **2 independent observations** before raising any multi-plant or farm alert (`insufficient_evidence` on single photos: *"Never classify an entire plot or farm from a single image"*).
