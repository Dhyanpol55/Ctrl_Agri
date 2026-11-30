# Existing Codebase Audit — BloomGuard AI

**Audit Scope:** Full-stack inspection of `Ctrl_Agri-main` / BloomGuard AI (`server.ts`, `src/`, `data/`, `tests/`, `firestore.rules`, `package.json`, `vite.config.ts`) before implementing upgrades.

---

## 1. Existing Architecture Overview

- **Frontend (`src/`):** React 19 + TypeScript + Tailwind CSS v4 Vite SPA (`src/App.tsx`). Six primary functional tabs:
  1. `ScanWorkspace.tsx` — Photo capture/upload, live camera (`LiveCameraCapture.tsx`), client-side blur/brightness quality check (`src/lib/imageQuality.ts`), pre-diagnosis crop suggestion, voice field notes (`src/lib/audioClient.ts`), multi-stage result cards, sample photos, and expert submission.
  2. `FarmsAndTracking.tsx` & `PlantingHarvestPlanner.tsx` — Farm/plot registration, tagged plant/cluster longitudinal history, 365-day historical climate + planting/harvest planner (`src/shared/cropCalendar.ts`), and plot early warning.
  3. `InvestigationAndScouting.tsx` — Flower-drop differential investigation, guided 5-plant scouting log, audio note transcription, Gemini Live WebSocket advisor, and quick crop Q&A.
  4. `WeatherAndMaps.tsx` — Open-Meteo current + 48h/7d forecast, configurable frost/humidity/heat alerts, manual/IoT sensor entry, anonymized village trends map (Google Maps or OpenStreetMap fallback), and KVK extension center search.
  5. `FollowUpsAndKnowledge.tsx` & `ProactivePestAlertCenter.tsx` — Recovery outcome log with `.ics` calendar export, ICAR/UAS/KVK knowledge articles + grounded search, proactive pest trend alerts (`src/shared/pestTrendAlerts.ts`), language & privacy settings.
  6. `AgronomistDashboard.tsx` — RBAC-gated review queue (`agronomist`/`admin`), CSV export, bounding-box annotation, active learning label verification, model registry toggle/rollback, PlantDoc/Pathogen retrain metrics, and Belagavi pilot telemetry.
- **Backend (`server.ts` & `src/server/`):** Express server mounting Vite dev middleware (dev) or `dist/` (prod), plus WebSocket `/ws/live` for Gemini Live audio.
- **Database (`src/server/store.ts` & `src/db/schema.ts`):** Dual persistence engine supporting Drizzle PostgreSQL (`pg`) when `SQL_HOST` is configured, with automatic fallback to `.data/bloomguard-store.json` when PostgreSQL is unavailable.
- **ML / AI Services (`src/server/`):**
  - `gemini.ts`: `@google/genai` wrapper using `gemini-4-hydrogen`, `gemini-3.1-flash-lite`, `gemini-3.5-transcribe`, `gemini-3.8-flash-tts`, and `gemini-3.8-live`.
  - `plantdocModel.ts`: 28-class RGB+HSV+edge feature centroid/nearest-prototype model trained on `data/plantdoc-dataset` (2,342 train / 236 test leaf images across 13 species).
  - `plantdocPathogenService.ts`: 22-class fungal/bacterial/healthy subset model trained on 1,951 train / 194 test leaf images from PlantDoc.

---

## 2. Working & Reusable Components

- **Client-side image quality gate (`src/lib/imageQuality.ts`):** Fast blur (Laplacian variance), mean brightness, and clipped highlight checks prior to upload.
- **Weather & Historical Climate Engine (`server.ts` + `src/shared/cropCalendar.ts`):** Clean Open-Meteo integration with 10–30 min in-memory caches, soil temp/moisture/ET0/leaf-wetness estimation, and deterministic frost/humidity/heat alert thresholds.
- **Early Warning & Pest Trend Rules (`src/shared/earlyWarning.ts`, `src/shared/pestTrendAlerts.ts`):** Multi-observation, multi-plant threshold rules separating visual vs environmental evidence and avoiding outbreak alerts from single isolated scans.
- **IPM Engine (`src/shared/ipmEngine.ts`) & Multilingual UI (`src/shared/translations.ts`):** 9-language UI switcher (`en`, `kn`, `hi`, `mr`, `ta`, `te`, `ml`, `es`, `fr`), `.ics` export, and structured cultural/biological-first advisories.
- **RBAC Auth (`src/middleware/auth.ts`) & Firestore Rules (`firestore.rules`):** Firebase ID token verification for signed-in users, guest client session token support for zero-friction farmer onboarding, and strict role checks on staff review routes.

---

## 3. Critical Issues, Broken Features & Security Weaknesses Found

### 3.1 AI Model Validity & Scientific Honesty (Critical)
1. **PlantDoc Leaf Models Disguised as Flower Disease Detectors:** Both `bloomguard-plantdoc-v1.0` (28 classes) and `bloomguard-pathogen-fungal-bacterial-v1.0` (22 classes) are trained **exclusively on leaves** across **13 PlantDoc species** (Apple, Bell Pepper, Blueberry, Cherry, Maize, Grape, Peach, Potato, Raspberry, Soybean, Squash, Strawberry, Tomato). There are **zero flower, blossom, bud, or pedicel classes** in `data/plantdoc-dataset`. Yet in `server.ts` (`processObservationPipeline` lines 654–802), whenever Gemini failed, timed out, or had no API key, the server silently returned PlantDoc leaf/pathogen predictions inside a flower-health pipeline (`calibratedConfidence` clamped `0.42–0.84`) even when scanning non-leaf parts or non-PlantDoc flower crops (Marigold, Rose, Jasmine, etc.).
2. **Blanket Fake Crop Support (`src/shared/cropRegistry.ts`):** Line 1 defined `export type CropSupportLevel = 'supported'` and `makeCrop` / `getCropProfile` returned `supportLevel: 'supported'` indiscriminately for every registered crop AND any arbitrary custom crop name. It did not distinguish agronomic reference knowledge from leaf-CV support or flower-CV support.
3. **Missing Dedicated Flower Vision & Dataset Modules:** No structured `flowerVisionService.ts` or `flowerDatasetPipeline.ts` existed to separate flower-specific capabilities, enforce plant-part gating (`leaf` vs `flower_bud`/`open_blossom`/`flower_cluster`), or prepare curated flower training datasets honestly.

### 3.2 Agronomic & Chemical Safety Gaps (Critical)
4. **Hardcoded Chemical Dosages (`src/shared/ipmEngine.ts` lines 197, 207, 216, 225):** Despite `safetyDisclaimerEn` claiming *"BloomGuard AI provides advisory guidance only and never prescribes chemical dosages or brand names"*, `ipmEngine.ts` contained literal numeric dilutions (`2.5 grams of wettable powder per liter of water`, `2–2.5 grams per liter`, `3–5 ml per liter`) and `src/server/gemini.ts` (line 172) prompted Gemini to return `"per-liter water guidance"`.

### 3.3 Broken / Missing Features
5. **Offline Queue Removed:** Client IndexedDB offline queue (`offlineQueue.ts`) and automatic background sync on `online` events were absent; offline captures failed instead of saving locally for `/api/v1/sync`.
6. **PWA Missing:** No `vite-plugin-pwa`, no Web App Manifest, no PNG/maskable/Apple touch icons in `public/`, and no install prompt component.
7. **Knowledge Base Search Fallback Bug (`server.ts` lines 1271, 1275 & 2462):** Filtered/rendered `a.summary`, whereas `store.ts` knowledge articles store `a.description` (yielding `undefined` in fallback responses).
8. **Silent Geo-Defaulting (`server.ts` lines 987–989, 1054–1055):** `computeCommunityTrends` defaulted farms without locality/coordinates to `'Belagavi Area'` / `'Belagavi'` and `(15.85, 74.5)`, potentially misattributing external farms onto Belagavi maps.
9. **Production Asset Path Bug (`QuickStartTourModal.tsx:373`):** Hardcoded `src="/src/assets/images/..."`, which breaks once Vite bundles assets into `dist/assets/`.
10. **Unwanted UI Motion (`ScanWorkspace.tsx:1557`):** Decorative `animate-pulse` on Stop Recording button.

### 3.4 Security & Privacy Weaknesses
11. **Cross-User IDOR in `createExpertCase` (`store.ts:806–808`) & Missing Ownership Checks:** Supplying another farmer's `observationId` in `POST /api/v1/expert-cases` mutated `observations.expertStatus = 'awaiting_review'` on the victim's observation without verifying ownership. Similarly, `processObservationPipeline` silently detached foreign `plotId`s instead of rejecting invalid cross-user writes, and `POST /api/v1/investigations`, `/follow-ups`, `/scouting-sessions`, and `/sensors` did not verify ownership of supplied `plotId`/`observationId`.
12. **No Server-Side Image Upload Validation / Base64 Corruption:** `server.ts` accepted arbitrary MIME types (`image/svg+xml`, `text/html`) and unbounded decoded payloads, and truncated stored strings with `.slice(0, 600_000)`, silently corrupting images.
13. **Missing Privacy Deletion Endpoints:** No `DELETE /api/v1/observations/:id` or `DELETE /api/v1/me/data` endpoints existed for farmers to remove their own uploads or account data.
14. **PII / Telemetry Scoping & Memory Growth:** `GET /api/v1/pilot-metrics` exposed all raw metric records (`userId`, `farmId`) to any authenticated user rather than scoping raw rows to staff/owner; `rateBuckets` lacked periodic pruning; route `:id` params lacked `Number.isInteger(id) && id > 0` validation.
15. **Broken `npm run build` in `PlantingHarvestPlanner` / `ScanWorkspace` Review:** Ensure TypeScript, Vite bundling, and `tests/scenarios.test.ts` match honest capability contracts.

---

## 4. Upgrade Plan Summary

All working features above will be preserved and hardened along two priorities:
- **P0:** Enforce plant-part & crop-support separation, introduce honest multi-dimensional `CropCapabilities`, implement `flowerVisionService.ts`, remove numeric chemical dilutions/dosages from `ipmEngine.ts` & `gemini.ts`, add strict MIME/byte/magic-byte upload validation, enforce cross-user ownership checks, add `DELETE` privacy endpoints, fix KB search & community locality defaults.
- **P1:** Restore IndexedDB offline queue + auto-sync (`offlineQueue.ts`), configure PWA (`vite-plugin-pwa` + PNG/maskable icons + install button), add `flowerDatasetPipeline.ts` + CLI inspection script, enrich Investigation/Early Warning/Agronomist Desk/Weather & Maps/ScanWorkspace UI, expand automated test coverage, and verify with `tsc`, `npm test`, `npm run build`, `lint_applet`, and `bun audit`.
