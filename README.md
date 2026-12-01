# BloomGuard AI

**Detect Before They Drop.**

BloomGuard AI is an AI-assisted agricultural and horticultural decision-support platform built to help farmers monitor flower, bud, and leaf health, investigate early flower-drop symptoms, track weather-driven disease risk, and escalate uncertain cases to human agronomists.

[![React](https://img.shields.io/badge/React-19-20232A?style=flat-square&logo=react&logoColor=61DAFB)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.x-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8.x-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.x-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Node.js](https://img.shields.io/badge/Express-4.21-000000?style=flat-square&logo=express&logoColor=white)](https://expressjs.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Drizzle_ORM-4169E1?style=flat-square&logo=postgresql&logoColor=white)](https://orm.drizzle.team/)
[![Firebase](https://img.shields.io/badge/Firebase-Auth_%26_Firestore-FFCA28?style=flat-square&logo=firebase&logoColor=black)](https://firebase.google.com/)
[![Google Gemini](https://img.shields.io/badge/Google-@google%2Fgenai-4285F4?style=flat-square&logo=google&logoColor=white)](https://ai.google.dev/)
[![PWA](https://img.shields.io/badge/PWA-Workbox_%2B_IndexedDB-5A0FC8?style=flat-square)](https://developer.chrome.com/docs/workbox/)

- **Live Frontend:** https://techagri.vercel.app/
- **Backend API:** https://ctrl-agri.onrender.com
- **GitHub Repository:** https://github.com/Dhyanpol55/Ctrl_Agri

---

## Table of Contents

- [About the Project](#about-the-project)
- [Key Features](#key-features)
- [Screenshots](#screenshots)
- [Technology Stack](#technology-stack)
- [System Architecture](#system-architecture)
- [Project Structure](#project-structure)
- [Installation and Local Development](#installation-and-local-development)
- [Environment Variables](#environment-variables)
- [API Documentation](#api-documentation)
- [AI and Machine Learning](#ai-and-machine-learning)
- [Deployment](#deployment)
- [Security and Privacy](#security-and-privacy)
- [Limitations and Future Improvements](#limitations-and-future-improvements)
- [Contributing](#contributing)
- [License](#license)
- [Acknowledgements and Contact](#acknowledgements-and-contact)

---

## About the Project

### The Agricultural Problem
Pre-harvest blossom drop, bud blight, thrips feeding, and fungal or bacterial infections during flowering can wipe out yield before fruit or flower set even begins. In commercial floriculture and flowering vegetable/orchard crops (such as marigold, jasmine, tomato, chilli, mango, and pomegranate), growers often only notice damage once large clusters abort or drop.

### Why Early Detection Matters
- **Narrow treatment window:** Petal blight, botrytis, powdery mildew, and thrips damage escalate rapidly when high humidity, prolonged leaf wetness, or sudden heat spikes overlap with bud initiation and open flowering.
- **Preventing blind spraying:** Farmers frequently lack rapid field triage and resort to broad chemical applications or wrong dilutions without confirming whether stress is fungal, insect-driven, or weather-induced.
- **Protecting pollinators and blooms:** Applying sprays during windy conditions, extreme heat, or active pollinator hours can worsen flower drop rather than fix it.

### How BloomGuard AI Helps
BloomGuard AI combines pre-upload image quality screening, multimodal vision analysis, calibrated local crop/leaf models, live meteorological risk evaluation, deterministic Integrated Pest Management (IPM) safety rules, and an agronomist review workflow in a mobile-friendly Progressive Web App (PWA).

### Intended Users
- **Farmers & Horticulturists:** Capture field photos, log plot health, check frost/humidity/heat alerts, listen to spoken guidance in regional languages, and queue scans offline in low-connectivity fields.
- **Agronomists & Extension Officers (KVK / Field Advisors):** Review uncertain or escalated scans, inspect longitudinal plant history, label active-learning samples, export CSV case reports, and manage model registry states.

---

## Key Features

### Implemented Features

1. **AI-Assisted Crop, Leaf & Flower Health Scanning (`ScanWorkspace`, `LiveCameraCapture`)**
   - Client-side **image quality gate** (`src/lib/imageQuality.ts`) checks focus/blur (Laplacian variance), brightness, and highlight glare before upload.
   - Automatic **crop identification** (`/api/v1/crops/identify`) and **multi-stage scan pipeline** (`/api/v1/observations`) returning plant part, visual condition, severity, lesion bounding box (`0..1000`), differential diagnoses, cultural/organic actions, and chemical safety guardrails.
   - Supports **Low-Data Mode** compression/data reduction and **Live Camera / Gemini Live Voice & Video** streaming (`/ws/live` WebSocket bridge when configured).

2. **Explicit Crop Capability Matrix — 45 Registered Crops (`src/shared/cropRegistry.ts`)**
   - Explicitly categorizes 45 crops across 7 agronomic groups (Vegetables, Fruits & Orchards, Flowers & Ornamentals, Cereals & Millets, Pulses & Oilseeds, Cash & Plantation Crops, Spices) into three transparent support tiers:
     - `supported` (6 registered crops + 7 additional PlantDoc leaf species IDs)
     - `partial_flower_experimental` (18 crops, including 11 ornamentals + sunflower, chilli, brinjal, okra, pomegranate, mango, cotton)
     - `knowledge_only` (21 crops + unregistered custom crop fallback)
   - Enforces strict capability transparency (`cropRegistered`, `agriculturalKnowledge`, `flowerDetection`, `flowerHealthClassification`, `leafDiseaseModel`, `expertValidated`).

3. **Farm, Plot, Plant Tracking & Crop Calendar (`FarmsAndTracking`, `PlantingHarvestPlanner`)**
   - Register farms (village, taluk, district, state, GPS coordinates, optional community-trend pilot consent), plots, and tagged plant/cluster codes (`P1`, `C1`).
   - Longitudinal observation history per plot/plant and multi-observation early warning (`evaluatePlotEarlyWarning`, `evaluateFarmEarlyWarning`) requiring at least **2 independent observations** before raising plot/farm-level alerts.
   - Planting & harvest schedule planner (`/api/v1/plots/:plot_id/planting-harvest-plan`, `/api/v1/climate/schedule-preview`) backed by historical climate normals and observation feedback.

4. **Flower-Drop Investigation & 5-Plant Guided Scouting (`InvestigationAndScouting`)**
   - Structured flower-drop triage questionnaire (symptoms, scope, onset timing, recent weather events, irrigation regularity, visible insects, optional photo) powered by Gemini (`gemini-4-hydrogen`) with a deterministic local heuristic fallback (`/api/v1/investigations`).
   - Guided 5-plant cluster scouting protocol (`/api/v1/scouting-sessions`) computing healthy vs. suspicious cluster proportions and scheduling re-inspection dates.

5. **Weather Monitoring, Maps & Extension Centers (`WeatherAndMaps`, `ProactivePestAlertCenter`)**
   - Live Open-Meteo weather telemetry and 48-hour forecast (`/api/v1/weather`) evaluating crop-specific frost, high-humidity/fungal-wetness, heat-spike, and spray-wind advisories.
   - Proactive pest-trend alert center (`/api/v1/alerts/pest-trends`) and privacy-preserving community trends (`/api/v1/community/trends`, requiring >= 3 distinct consenting farms and coarsening coordinates to ~2 km).
   - Interactive map (`@vis.gl/react-google-maps` when configured, with OpenStreetMap Nominatim + ICAR/KVK directory fallback) to locate nearby Krishi Vigyan Kendras (KVK) and agriculture extension centers (`/api/v1/maps/extension-centers`).

6. **Follow-Ups, Knowledge Base & Google Workspace Sync (`FollowUpsAndKnowledge`)**
   - Create, track, update outcomes (`improved`, `unchanged`, `worsened`, `flower_dropped`, `recovered`), and delete follow-up reminders (`/api/v1/follow-ups`).
   - Optional Google Sign-In with Google Tasks & Calendar scope hooks for syncing reminders.
   - Searchable local agricultural knowledge cards + live search (`/api/v1/knowledge-base/search`) with Gemini Search Grounding / Wikipedia public fallback.

7. **Agronomist Review & Active Learning Desk (`AgronomistDashboard`)**
   - Escalated expert case queue (`/api/v1/expert-cases`) with status workflow (`awaiting_review`, `under_review`, `more_info_required`, `expert_reviewed`, `lab_confirmed`, `inconclusive`), lesion region annotation, and CSV export (`/api/v1/expert-cases/export.csv`).
   - Active learning verification queue (`/api/v1/active-learning`) automatically populated when calibrated scan confidence is `< 0.65` or `uncertain`.
   - Model registry management (`/api/v1/models`) and PlantDoc training inspection endpoints.

8. **Multilingual Support & Spoken Audio Guidance (`9 Languages`)**
   - Localized UI, scan translation, and spoken guidance across **English (`en`)**, **Kannada (`kn`)**, **Hindi (`hi`)**, **Marathi (`mr`)**, **Tamil (`ta`)**, **Telugu (`te`)**, **Malayalam (`ml`)**, **Spanish (`es`)**, and **French (`fr`)**.
   - Multi-tier audio & translation pipeline: Gemini TTS / translation when configured, with automatic fallback to public multilingual translation, free TTS endpoints, and the browser Web Speech API (`speechSynthesis` / audio transcription fallback).

9. **Offline-First Queue & Installable PWA (`src/lib/offlineQueue.ts`, `vite.config.ts`)**
   - IndexedDB (`bloomguard_offline_v1`) stores pending scans and scouting sessions when offline (`waiting_for_internet`) and automatically synchronizes them via `/api/v1/sync` once connectivity returns.
   - Configured with `vite-plugin-pwa` (Workbox asset precaching, font caching, standalone manifest, and standard + maskable icons).

### Planned / Experimental Features (Not Yet Production-Validated)
- **Dedicated PyTorch Flower Pathology Inference Microservice:** Experimental 7-stage flower scaffolding and Python PyTorch training pipeline (`training/`) exist, but no curated local flower pathology dataset or approved `models/flower/model_manifest.json` checkpoint is bundled yet (`GET /api/v1/models/flower/health` returns `model_not_loaded`).
- **Automated Hardware IoT Ingestion:** `/api/v1/sensors` accepts manual or `iot_esp32` JSON payloads, but live hardware ESP32 device drivers are not included in this repository.

---

## Screenshots

> Add real screenshots of the deployed application under `docs/screenshots/` using the filenames below. Placeholder paths are provided so no synthetic images are generated.

| Workspace | Placeholder Path | What to Capture |
|---|---|---|
| Scan & Diagnosis Workspace | `docs/screenshots/scan-workspace.png` | Mobile/desktop view of crop selection, photo quality check, lesion bounding box, and IPM guidance card |
| My Farms & Planting Planner | `docs/screenshots/farms-and-calendar.png` | Farm/plot registry, longitudinal plant history, and harvest schedule window |
| Flower Drop Investigation & Voice | `docs/screenshots/flower-drop-investigation.png` | Symptom triage form, possible causes, and spoken audio controls |
| Weather & Extension Map | `docs/screenshots/weather-and-maps.png` | Live frost/humidity/wind risk banner and nearby KVK extension center finder |
| Agronomist & Active Learning Desk | `docs/screenshots/agronomist-dashboard.png` | Expert review queue, model registry cards, and active-learning label verification |

---

## Technology Stack

| Layer | Technologies Used in Repository |
|---|---|
| **Frontend** | React 19 (`react`, `react-dom`), TypeScript, Vite 8 (`vite`, `@vitejs/plugin-react`), Tailwind CSS v4 (`@tailwindcss/vite`), `lucide-react`, `motion`, `@vis.gl/react-google-maps` |
| **PWA & Offline Storage** | `vite-plugin-pwa` (Workbox), Browser IndexedDB (`bloomguard_offline_v1`), Browser Web Speech API |
| **Backend** | Node.js, Express 4 (`express`), `ws` (WebSocket server at `/ws/live`), `tsx`, `sharp` (96x96 image feature extraction & tissue pixel analysis) |
| **Database & Persistence** | PostgreSQL + Drizzle ORM (`drizzle-orm`, `drizzle-kit`, `pg`) with automatic single-node JSON file fallback (`.data/bloomguard-store.json` when `SQL_HOST` is unset); Firebase Firestore (`firebase`) |
| **Authentication & Security** | Firebase Authentication (`firebase`, `firebase-admin`), pseudonymous farmer guest sessions (`X-BloomGuard-Client`), role-based access control (`farmer`, `agronomist`, `admin`), Firestore security rules |
| **AI & External Services** | Google GenAI SDK (`@google/genai`), local PlantDoc linear classifiers (`bloomguard-plantdoc-v1.0`, `bloomguard-pathogen-fungal-bacterial-v1.0`), local `tissueVisionAnalyzer`, Open-Meteo API, OpenStreetMap Nominatim + BigDataCloud, Wikipedia API |
| **ML Training Scaffold (Python)** | `torch`, `torchvision`, `pillow`, `numpy`, `scikit-learn`, `requests`, `tqdm` (`training/requirements.txt`) |
| **Testing & Tooling** | Node built-in test runner via `tsx --test` (`tests/*.test.ts`), `tsc --noEmit`, ESLint (`@firebase/eslint-plugin-security-rules`) |
| **Deployment** | Vercel (Frontend SPA: `https://techagri.vercel.app/`), Render (Express API + WebSocket backend: `https://ctrl-agri.onrender.com`) |

---

## System Architecture

In development, `server.ts` serves both the Express `/api/v1/*` API + `/ws/live` WebSocket bridge and Vite's SPA middleware on port `3000`. In split cloud deployment, the Vercel frontend connects cross-origin to the Render backend using `VITE_API_BASE_URL`, attaches either a Firebase ID token (`Authorization: Bearer <token>`) or a persistent client ID (`X-BloomGuard-Client`), and falls back to the browser IndexedDB queue (`bloomguard_offline_v1`) whenever the device is offline.

```mermaid
flowchart TD
    Farmer["Farmer / Agronomist (Mobile / Desktop PWA)"] -->|"Camera / Upload"| QualityGate["Client Image Quality Gate\n(Blur, Brightness, Glare)"]
    QualityGate -->|"Offline"| IDB["IndexedDB Queue\n(bloomguard_offline_v1)"]
    IDB -->|"Online Auto-Sync /api/v1/sync"| ExpressAPI
    QualityGate -->|"Online HTTPS + Auth / Client ID"| ExpressAPI["Express Backend API (server.ts)\n+ Rate Limiter + Image Magic-Byte Check"]

    ExpressAPI -->|"Crop & Tissue Analysis"| VisionRouter{"Cloud Vision Available?\n(GEMINI_API_KEY)"}
    VisionRouter -->|"Yes"| Gemini["Google Gemini (@google/genai)\nMultimodal Analysis / TTS / Search / Live WS"]
    VisionRouter -->|"No / Timeout Fallback"| LocalVision["Local Tissue Pathology (sharp)\n+ Crop-Gated PlantDoc Leaf/Pathogen Models"]

    ExpressAPI -->|"Lat / Lng Telemetry"| Weather["Open-Meteo Weather & Climate\n+ Osm Nominatim / KVK Directory"]
    Gemini -->|"Raw Assessment"| Guardrails["Safety & Calibration Layer\n- Flower Confidence Cap <= 72%\n- Non-Dosage IPM Engine\n- 2-Observation Early Warning"]
    LocalVision --> Guardrails
    Weather -->|"Independent Env Context"| Guardrails

    Guardrails -->|"Persist & Audit"| Store{"SQL_HOST Configured?"}
    Store -->|"Yes"| Postgres["PostgreSQL (Drizzle ORM)"]
    Store -->|"No (Single-Node Fallback)"| JsonStore["Local JSON Store\n(.data/bloomguard-store.json)"]
    Guardrails -->|"Confidence < 65% or Uncertain"| ALQueue["Active Learning & Agronomist Desk\n(RBAC: agronomist / admin)"]
    Farmer <-->|"Auth + Optional Task/Profile Sync"| Firebase["Firebase Auth & Firestore"]
```

---

## Project Structure

```text
.
├── server.ts                         # Main Express HTTP + WebSocket (/ws/live) server and Vite/dist entry point
├── index.html                        # HTML entry point and PWA/SEO meta tags
├── vite.config.ts                    # Vite 8 + React + Tailwind v4 + Workbox PWA build config
├── package.json                      # Scripts (dev, start, build, lint, test) and dependencies
├── tsconfig.json                     # TypeScript configuration
├── eslint.config.mjs                 # ESLint configuration (includes Firebase security rules plugin)
├── .env.example                      # Environment variable template (no secrets)
├── firebase-applet-config.json       # Public Firebase web app configuration
├── firebase-blueprint.json           # Firestore schema blueprint
├── firestore.rules                   # Firestore security rules (owner/admin access, schema validation)
├── metadata.json                     # App metadata
├── data/                             # Local PlantDoc trained artifacts (JSON weights) & dataset metadata
│   ├── plantdoc-model.json
│   └── plantdoc-pathogen-model.json
├── public/                           # Static PWA manifest icons, favicons, Apple touch icons, SVG icon
├── docs/                             # Engineering & validation documentation
│   ├── ai_model_validity.md
│   ├── crop_support_matrix.md
│   ├── dataset_suitability.md
│   ├── existing_codebase_audit.md
│   ├── flower_training_setup.md
│   ├── known_limitations.md
│   └── security_audit.md
├── scripts/                          # TypeScript dataset prep & PlantDoc model training scripts
│   ├── prepare_flower_dataset.ts
│   ├── train_plantdoc.ts
│   └── train_plantdoc_pathogens.ts
├── training/                         # Python PyTorch scaffold for future flower pathology model training
│   ├── requirements.txt
│   ├── discover_datasets.py
│   ├── prepare_dataset.py
│   ├── train.py
│   ├── evaluate.py
│   └── compare_models.py
├── tests/                            # Automated scenario and Firestore security rule tests
│   ├── scenarios.test.ts
│   └── firestore.rules.test.ts
└── src/
    ├── App.tsx                       # Main SPA shell, 6-tab navigation, language state, offline sync
    ├── index.css                     # Global Tailwind CSS styles
    ├── components/                   # Feature UI workspaces and modals
    │   ├── ScanWorkspace.tsx
    │   ├── LiveCameraCapture.tsx
    │   ├── FarmsAndTracking.tsx
    │   ├── PlantingHarvestPlanner.tsx
    │   ├── InvestigationAndScouting.tsx
    │   ├── WeatherAndMaps.tsx
    │   ├── FollowUpsAndKnowledge.tsx
    │   ├── ProactivePestAlertCenter.tsx
    │   ├── AgronomistDashboard.tsx
    │   ├── QuickStartTourModal.tsx
    │   ├── PWAInstallButton.tsx
    │   └── ErrorBoundary.tsx
    ├── db/                           # PostgreSQL Drizzle schema, connection pool, and Drizzle Kit config
    │   ├── schema.ts
    │   ├── index.ts
    │   └── drizzle.config.ts
    ├── lib/                          # Frontend utilities, API client, IndexedDB queue, Firebase helpers
    │   ├── api.ts
    │   ├── audioClient.ts
    │   ├── clientDiagnosisFallback.ts
    │   ├── firebase.ts
    │   ├── firebase-admin.ts
    │   ├── flowerDatasetPipeline.ts
    │   ├── imageQuality.ts
    │   ├── offlineQueue.ts
    │   ├── speechClient.ts
    │   └── translateClient.ts
    ├── middleware/
    │   └── auth.ts                   # Bearer token + X-BloomGuard-Client auth & RBAC role checks
    ├── server/                       # Server-side AI, vision, public APIs, and persistence store
    │   ├── gemini.ts
    │   ├── tissueVisionAnalyzer.ts
    │   ├── plantdocModel.ts
    │   ├── plantdocPathogenService.ts
    │   ├── flowerVisionService.ts
    │   ├── publicApis.ts
    │   └── store.ts
    └── shared/                       # Shared deterministic engines, crop registry, and translations
        ├── cropRegistry.ts
        ├── cropCalendar.ts
        ├── earlyWarning.ts
        ├── ipmEngine.ts
        ├── pestTrendAlerts.ts
        ├── translations.ts
        ├── uiTranslations.ts
        └── types.ts
```

---

## Installation and Local Development

### Prerequisites
- **Node.js** `>= 20` (repo ships `@types/node` `^22.14.0`) and **npm** (or `bun`, as `bun.lock` is present)
- Optional: **PostgreSQL** if persisting to Postgres instead of the automatic local JSON store (`.data/bloomguard-store.json`)
- Optional: **Python 3** (`venv` + `training/requirements.txt`) only if running the PyTorch flower-model training scripts

### 1. Clone the Repository
```bash
git clone https://github.com/Dhyanpol55/Ctrl_Agri.git
cd Ctrl_Agri
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
```bash
cp .env.example .env
```
Populate `GEMINI_API_KEY` (and any optional keys listed in [Environment Variables](#environment-variables)). Even without external API keys, the local server boots cleanly using local fallbacks (`tissueVisionAnalyzer`, local PlantDoc models, Open-Meteo, Nominatim, Wikipedia, and local JSON storage).

### 4. Optional: Initialize PostgreSQL Schema (Drizzle ORM)
If you set `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, `SQL_ADMIN_USER`, and `SQL_ADMIN_PASSWORD`, push the schema defined in `src/db/schema.ts`:
```bash
npx drizzle-kit push --config=src/db/drizzle.config.ts
```

### 5. Run the Development Server
Starts Express + Vite middleware on `http://localhost:3000`:
```bash
npm run dev
```

### 6. Build, Type-Check & Test
```bash
npm run lint    # TypeScript check (tsc --noEmit)
npm run test    # Run scenario & security rule tests (tsx --test tests/*.test.ts)
npm run build   # Build production frontend bundle into dist/
npm run start   # Serve API + production dist/ bundle on PORT (default 3000)
```

---

## Environment Variables

Do **not** commit `.env` files or real credentials. Set these variables in `.env` locally or in your cloud provider's dashboard.

### Variables Defined in `.env.example`

| Variable | Side | Required | Purpose |
|---|---|---|---|
| `GEMINI_API_KEY` | Server | Recommended | Enables Google Gemini multimodal scan analysis, crop ID, flower-drop investigation, video analysis, TTS, audio transcription, Search grounding, and `/ws/live`. Without it, local fallback analyzers and public APIs are used. |
| `GROQ_API_KEY` | Server | Optional | Reserved in `.env.example` for optional external inference config. |
| `CEREBRAS_API_KEY` | Server | Optional | Reserved in `.env.example` for optional external inference config. |
| `OPENROUTER_API_KEY` | Server | Optional | Reserved in `.env.example` for optional external inference config. |
| `VITE_GOOGLE_MAPS_API_KEY` | Client (`VITE_`) | Optional | Enables interactive Google Maps rendering in Weather & Extension Map (`@vis.gl/react-google-maps`). Falls back to free OpenStreetMap/KVK list when unset. |
| `VITE_API_BASE_URL` | Client (`VITE_`) | Required for split hosting | Backend base URL for the frontend (e.g., `https://ctrl-agri.onrender.com` on Vercel; leave blank for same-origin local dev). |
| `BACKEND_API_URL` | Server / Config | Optional | Optional backend reference URL in `.env.example`. |
| `CORS_ALLOW_ORIGINS` | Server | Recommended in prod | Comma-separated list of allowed CORS origins (e.g., `https://techagri.vercel.app`). Defaults to `*` if unset. |

### Additional Runtime & Database Variables (Referenced in Code)

| Variable | Side | Default / Behavior | Purpose |
|---|---|---|---|
| `PORT` | Server | `3000` | HTTP & WebSocket server port (`server.ts`). |
| `NODE_ENV` | Server | `development` | Set to `production` to serve static `dist/` instead of Vite dev middleware. |
| `DISABLE_HMR` | Server / Vite | `false` | When `true`, disables Vite HMR/WebSocket middleware (useful in iframe/headless sandboxes). |
| `SQL_HOST` | Server | Unset (`JSON fallback`) | PostgreSQL host. When unset, `src/server/store.ts` persists to `.data/bloomguard-store.json`. |
| `SQL_USER` | Server | — | PostgreSQL runtime user (`src/db/index.ts`). |
| `SQL_PASSWORD` | Server | — | PostgreSQL runtime password (`src/db/index.ts`). |
| `SQL_DB_NAME` | Server | — | PostgreSQL database name (`src/db/index.ts`, `src/db/drizzle.config.ts`). |
| `SQL_ADMIN_USER` | CLI / Drizzle | — | Admin user for `drizzle-kit` schema operations (`src/db/drizzle.config.ts`). |
| `SQL_ADMIN_PASSWORD` | CLI / Drizzle | — | Admin password for `drizzle-kit` schema operations (`src/db/drizzle.config.ts`). |

---

## API Documentation

### Authentication Headers
Protected `/api/v1/*` routes accept either:
- `Authorization: Bearer <Firebase_ID_Token>` (verified via `firebase-admin`), **or**
- `X-BloomGuard-Client: <session_id>` (alphanumeric/dash/underscore string, 8–80 chars) for seamless farmer guest sessions without requiring Google Sign-In.

Routes marked **Staff** require `role` to be `'agronomist'` or `'admin'` via `requireRole(['agronomist', 'admin'])`.

### Core Endpoints

| Method | Path | Auth | Responsibility |
|---|---|---|---|
| `GET` | `/api/v1/health` | Public | Server liveness and flower model status (`flowerModelStatus`). |
| `GET` | `/api/v1/capabilities` | Public | Reports Gemini key availability, configured model IDs, and free public API status. |
| `GET` | `/api/v1/crops` | Public | Returns the full `CROP_REGISTRY` (45 crops + capability flags). |
| `GET` | `/api/v1/weather` | Public | Live Open-Meteo weather, reverse-geocoded locality, crop environmental risk, and frost/humidity alerts (`?lat=&lng=&crop=&growthStage=`). |
| `GET` | `/api/v1/knowledge-base` | Public | Filterable seeded knowledge articles (`?crop=&language=`). |
| `POST` | `/api/v1/crops/identify` | User | Identifies crop, plant part, and growth stage from `imageDataUrl` / `imageBase64` (aliases: `/api/v1/crop-identify`, `/api/crop-identify`, `/api/identify`). |
| `GET` | `/api/v1/observations` | User | Lists observations belonging to the authenticated user (alias: `/api/observations`). |
| `POST` | `/api/v1/observations` | User | Runs the multi-stage scan pipeline, IPM safety engine, weather check, and active-learning triage (aliases: `/api/observations`, `/api/v1/scan`, `/api/scan`). |
| `GET` | `/api/v1/observations/:id` | Owner / Staff | Fetches a single observation. |
| `DELETE` | `/api/v1/observations/:id` | Owner | Deletes a user's observation and logs an audit event. |
| `GET` | `/api/v1/me` / `PATCH /api/v1/me` / `DELETE /api/v1/me/data` | User | Reads/updates `preferredLanguage`, `lowDataMode`, `communityConsent`, or deletes user records. |
| `GET` / `POST` | `/api/v1/farms` | User | Lists or registers farms (`name`, `village`, `taluk`, optional GPS & pilot consent). |
| `GET` | `/api/v1/farms/early-warning` | User | Computes multi-observation plot and farm early-warning summaries. |
| `GET` / `POST` | `/api/v1/plots` | User | Lists or creates crop plots under a user's farm. |
| `GET` / `PATCH` | `/api/v1/plots/:plot_id` | Owner | Inspects plot + plants + observations, or updates growth stage/planting date/irrigation. |
| `GET` | `/api/v1/plots/:plot_id/health-summary` | Owner | Live weather-augmented early-warning evaluation for a plot. |
| `GET` | `/api/v1/plots/:plot_id/risk-history` | Owner | Chronological observation condition & environmental status history. |
| `GET` | `/api/v1/plots/:plot_id/planting-harvest-plan` | Owner | Climate-informed planting and harvest window plan for the plot. |
| `GET` | `/api/v1/climate/schedule-preview` | User | Crop schedule preview by crop, coordinates, planting date, and irrigation method. |
| `GET` / `POST` | `/api/v1/plants` | User | Lists or creates tracked plant/cluster tags (`plantCode`, `clusterCode`). |
| `GET` / `POST` | `/api/v1/investigations` | User | Lists or runs structured flower-drop triage investigations (`GET /:id` also supported). |
| `GET` / `POST` | `/api/v1/follow-ups` | User | Lists or creates follow-up reminders (`PATCH /:id` and `DELETE /:id` also supported). |
| `GET` / `POST` | `/api/v1/scouting-sessions` | User | Lists or submits 5-plant field scouting sessions (`GET /:id` also supported). |
| `GET` / `POST` | `/api/v1/expert-cases` | User / Staff | Farmers submit escalations; staff see queue (`GET /:id`, `PATCH /:id`). |
| `POST` | `/api/v1/expert-cases/:id/review` | Staff | Submits agronomist review status, `expertLabel`, comments, and region box. |
| `GET` | `/api/v1/expert-cases/export.csv` | Staff | Downloads expert case queue as CSV. |
| `GET` / `POST` | `/api/v1/active-learning` (`/:id/verify`) | Staff | Lists or verifies low-confidence observations in the active-learning queue. |
| `GET` | `/api/v1/models` | User | Lists registered models in `modelRegistry`. |
| `POST` | `/api/v1/models/toggle` | Staff | Updates `isActive` / `isAvailable` flags on a registered model version. |
| `GET` / `POST` | `/api/v1/models/plantdoc` (`.../train`) | User / Staff | Inspects PlantDoc model metrics or triggers retraining when dataset is present. |
| `GET` / `POST` | `/api/v1/models/plantdoc/pathogens` (`.../train`, `.../predict`) | User / Staff | Inspects/trains/runs the 22-class fungal/bacterial leaf model (returns `422` if non-leaf/unsupported crop). |
| `GET` / `POST` | `/api/v1/flower-dataset/status` (`.../prepare`) | User / Staff | Inspects curated flower dataset readiness or runs preparation manifest builder. |
| `GET` / `POST` | `/api/v1/models/flower/health` (`.../predict`) | User | Reports flower model readiness (`model_not_loaded` until a verified checkpoint is configured). |
| `GET` | `/api/v1/alerts/pest-trends` | User | Evaluates proactive pest-trend alerts from recent scans and weather (`?windowDays=`). |
| `GET` | `/api/v1/community/trends` | User | Aggregates consenting anonymized village/taluk trends (`>= 3` farms threshold). |
| `GET` / `POST` | `/api/v1/sync/status` & `/api/v1/sync` | User | Batch-synchronizes offline IndexedDB observations and scouting sessions. |
| `GET` / `POST` | `/api/v1/sensors` | User | Lists or logs manual / `iot_esp32` temperature, humidity, leaf wetness, and soil moisture readings. |
| `GET` / `POST` | `/api/v1/pilot-metrics` | User | Records and retrieves Belagavi field pilot usability metrics (no extrapolated claims). |
| `POST` | `/api/v1/translate` | User | Batch translates up to 40 short UI/diagnosis strings into one of the 9 supported languages. |
| `POST` | `/api/v1/audio/tts` | User | Translates guidance and generates spoken audio (`base64Audio`) or returns `fallback: "speechSynthesis"`. |
| `POST` | `/api/v1/audio/transcribe` | User | Transcribes recorded field voice audio (`gemini-3.5-transcribe`) or signals browser Web Speech fallback. |
| `POST` | `/api/v1/media/analyze-video` | User | Analyzes short field video clips via Gemini or returns a localized checklist fallback. |
| `POST` | `/api/v1/maps/extension-centers` | User | Finds nearby agricultural extension centers / KVKs via Gemini or Nominatim/directory fallback. |
| `POST` | `/api/v1/ai/quick-assist` | User | Quick agronomic Q&A with local crop-profile fallback. |
| `POST` | `/api/v1/knowledge-base/search` | User | Verified knowledge search via Gemini Search Grounding or Wikipedia + local KB fallback. |
| `WS` | `/ws/live` | Query Token / `clientId` | Bidirectional Gemini Live (`gemini-3.8-live`) PCM audio (`16 kHz` in / `24 kHz` out) & frame bridge. |

### Sample Request & Response Payloads

#### 1. Health Check — `GET /api/v1/health`
```json
{
  "status": "ok",
  "service": "bloomguard-ai",
  "flowerModelStatus": "model_not_loaded",
  "timestamp": "2026-12-01T07:00:00.000Z"
}
```

#### 2. Submit Field Scan — `POST /api/v1/observations`
Request headers:
```http
Content-Type: application/json
X-BloomGuard-Client: bg_demo_farmer_session_01
```
Request body:
```json
{
  "clientUuid": "obs_1733036400_a1b2c3",
  "crop": "Tomato",
  "growthStage": "flowering",
  "plantPart": "leaf",
  "latitude": 15.8497,
  "longitude": 74.4977,
  "language": "en",
  "clientQualityScore": 0.88,
  "imageDataUrl": "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQ..."
}
```
Response (`201 Created` or `200 OK` if deduplicated by `clientUuid`):
```json
{
  "observation": {
    "id": 101,
    "clientUuid": "obs_1733036400_a1b2c3",
    "crop": "Tomato",
    "supportLevel": "supported",
    "growthStage": "flowering",
    "plantPart": "leaf",
    "visualCondition": "suspected_fungal",
    "confidence": 0.78,
    "modelVersion": "gemini-4-hydrogen",
    "syncStatus": "completed",
    "expertStatus": "none",
    "fusionBreakdown": {
      "stage1Quality": { "ok": true, "score": 0.88, "issues": [] },
      "stage2PlantPart": "leaf",
      "stage3VisualAssessment": {
        "visualCondition": "suspected_fungal",
        "detectedProblemName": "Early Blight / Target Leaf Spot",
        "severityLevel": "moderate",
        "calibratedConfidence": 0.78
      },
      "stage4EnvironmentalContext": { "status": "elevated", "triggeredRules": [] }
    }
  },
  "deduplicated": false,
  "aiWarning": null,
  "proactivePestAlerts": []
}
```

#### 3. Live Weather & Crop Risk — `GET /api/v1/weather?lat=15.8497&lng=74.4977&crop=tomato&growthStage=flowering`
Returns `200 OK` with `weather` (current metrics, 48-hour forecast summary, reverse-geocoded `locationName`), `environmentalRisk` (triggered ICAR/UAS rule flags), and `realtimeAlerts` (frost / high-humidity threshold notifications), or `503` with `weather: null` and `environmentalRisk.status: "unavailable"` when offline.

---

## AI and Machine Learning

BloomGuard AI separates seven independent sources of evidence (`SeparatedModelSources` in `src/server/flowerVisionService.ts`) rather than hiding behind an uncalibrated single score. Full methodology and disclosures live in [`docs/ai_model_validity.md`](docs/ai_model_validity.md).

### Inference & Advisory Components

1. **Client Image Quality Gate (`src/lib/imageQuality.ts`):** Rejects severely blurred, dark, or overexposed captures (`quality-gate-rejected`, confidence `0`) prior to classification.
2. **Cloud Multimodal Assistant (`src/server/gemini.ts`):** Uses `@google/genai` (`gemini-4-hydrogen` primary, `gemini-3.1-flash-lite` fallback) for structured lesion interpretation, plant-part detection, differential checks, and localized explanations. Whenever detected tissue is floral (`flower_bud`, `open_blossom`, `flower_cluster`, `pedicel`), calibrated confidence is capped at **<= 0.72** (`experimental_unverified`).
3. **Local Tissue Pathology Fallback (`src/server/tissueVisionAnalyzer.ts`):** When cloud vision is unavailable or times out, uses `sharp` to extract 96x96 RGB/HSV + 8x8 spatial-grid tissue metrics (chlorosis, necrosis, water-soaking, rust-orange, powdery-white, stippling density) combined with crop/stage priors and crop-filtered PlantDoc signals.
4. **Local PlantDoc Leaf Classifiers (`src/server/plantdocModel.ts`, `src/server/plantdocPathogenService.ts`):** 170-dimensional RGB + HSV + Sobel-edge classifiers trained on `data/plantdoc-dataset` (13 plant leaf species, **0 flower classes**). Strictly gated by `isPlantDocApplicable()`: suppressed automatically on flower tissues, non-PlantDoc crops, and blurry captures.
5. **Independent Environmental & IPM Engines (`src/shared/cropRegistry.ts`, `src/shared/ipmEngine.ts`):** Evaluates Open-Meteo weather against crop stress rules without altering visual probabilities, and enforces **non-dosage safety** (regex-filtering numeric `g/L` / `ml/L` dilutions and commercial fungicide brand prescriptions).

### Measured Local Model Metrics (`data/plantdoc-model.json`, `data/plantdoc-pathogen-model.json`)

| Model Artifact | Scope | Dataset Split | Measured Test Metrics | Known Weakness |
|---|---|---|---|---|
| `bloomguard-plantdoc-v1.0` | 28 leaf classes across 13 species (leaf-only) | 2,342 train / 236 test | Top-1: **16.53%** \| Top-3: **33.05%** \| Top-5: **47.88%** \| Crop match: **30.93%** \| Condition match: **66.53%** | Low 28-class Top-1 precision on cluttered field backgrounds; gated to contextual prior / leaf screening only. |
| `bloomguard-pathogen-fungal-bacterial-v1.0` | 22 leaf classes (`fungal_infection`, `bacterial_infection`, `healthy`) | 1,951 train / 194 test | 3-Group accuracy: **67.01%** \| Top-1: **18.04%** \| Top-3: **37.63%** \| Fungal: **72.32%** \| Healthy: **70.31%** \| Bacterial: **22.22%** | Severe bacterial test imbalance (18 test samples) yields **22.22%** bacterial recall; expert confirmation required. |
| Experimental 7-stage flower pipeline | `flower_bud`, `open_blossom`, `flower_cluster`, `pedicel` | No curated local flower dataset bundled | **Unverified locally** (`model_not_loaded` for PyTorch checkpoint) | Flower tissue confidence capped at **<= 72%**; offline capture queues safely or uses cautious tissue fallback. |

### Reproducible Training Scripts
- **TypeScript PlantDoc Trainers:** `scripts/train_plantdoc.ts` and `scripts/train_plantdoc_pathogens.ts`
- **Python PyTorch Flower Training Scaffold (`training/`):**
  ```bash
  python3 -m venv .venv && source .venv/bin/activate
  pip install -r training/requirements.txt
  python3 -m training.discover_datasets
  python3 -m training.prepare_dataset --source-manifest data/flower-dataset/manifest.json
  python3 -m training.train --stage flower_health --arch efficientnet_b0 --epochs 25 --seed 42
  python3 -m training.evaluate --checkpoint models/flower/<version>/checkpoint.pt
  python3 -m training.compare_models --promote-best
  ```
  See [`docs/flower_training_setup.md`](docs/flower_training_setup.md) for dataset folder layout and promotion gates (`Macro F1 >= 0.72`, minimum per-class recall `>= 0.55`, `ECE <= 0.08`).

---

## Deployment

BloomGuard AI is deployed in a split Frontend + Backend architecture:

### 1. Backend on Render (`https://ctrl-agri.onrender.com`)
- **Build Command:** `npm install && npm run build` (or `npm install` if serving API-only; `npm run build` also generates `dist/` if served together)
- **Start Command:** `npm run start` (`node server.ts` on Node 22+, binding to `process.env.PORT`)
- **Required/Recommended Environment Variables:**
  - `NODE_ENV=production`
  - `CORS_ALLOW_ORIGINS=https://techagri.vercel.app`
  - `GEMINI_API_KEY=<your-gemini-key>`
  - Optional PostgreSQL persistence: `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` (recommended for multi-restart persistence on Render, because `.data/bloomguard-store.json` relies on ephemeral/local filesystem storage unless backed by a persistent disk)

### 2. Frontend on Vercel (`https://techagri.vercel.app/`)
- **Framework Preset:** Vite
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Required Environment Variables:**
  - `VITE_API_BASE_URL=https://ctrl-agri.onrender.com`
  - Optional: `VITE_GOOGLE_MAPS_API_KEY=<your-browser-restricted-maps-key>`

### 3. Single-Service Full-Stack Deployment
Running `npm run build && NODE_ENV=production npm run start` serves both the API (`/api/v1/*`, `/ws/live`) and the built SPA (`dist/index.html`) from one Node.js server with zero CORS configuration required.

---

## Security and Privacy

Detailed security documentation is available in [`docs/security_audit.md`](docs/security_audit.md). Key implemented controls include:

- **Dual Authentication & Role Enforcement (`src/middleware/auth.ts`):** Every user endpoint verifies either a Firebase ID Token (`firebase-admin`) or a validated pseudonymous `X-BloomGuard-Client` ID. Agronomist review, active-learning verification, CSV export, and model training/toggling routes enforce `requireRole(['agronomist', 'admin'])`.
- **Ownership Checks & Audit Logging:** Farm, plot, observation, follow-up, investigation, scouting, and expert-case routes scope queries to `req.dbUser.id` and record actions in `auditLogs`.
- **Upload & Abuse Protection (`server.ts`):** In-memory IP/route rate limiting (`180` req/min on `/api/v1`), JSON body limit (`18mb`), `5 MB` decoded image limit, strict MIME allowlist (`image/jpeg`, `image/png`, `image/webp`), and binary **magic-byte header verification**.
- **Security Headers & XSS Prevention:** Sets `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`; renders all text through escaped React JSX bindings (no `dangerouslySetInnerHTML`) and neutralizes CSV formula injection via `csvEscape`.
- **Privacy-Preserving Community Aggregation:** `/api/v1/community/trends` includes only consenting users (`communityConsent`), suppresses any village/crop bucket with fewer than **3 distinct farms**, never returns farmer names/IDs, and rounds coordinates to 2 decimal places (~2 km centroid).
- **Firestore Security Rules (`firestore.rules`):** Default-deny fallback, verified-email requirement, strict schema key/type validation, owner-only writes, and immutable server-timestamp checks.
- **Agronomic Safety Guardrails:** Strips numeric pesticide dilutions (`g/L`, `ml/L`) and brand fungicide prescriptions from both deterministic IPM outputs and Gemini responses.

---

## Limitations and Future Improvements

### Current Limitations
1. **No Locally Validated Flower Pathology Dataset:** `data/flower-dataset/manifest.json` is not bundled, so flower/bud tissue scans remain `experimental_unverified` with confidence capped at `<= 72%`.
2. **PlantDoc Leaf Scope & Bacterial Imbalance:** Local PlantDoc artifacts cover only 13 crop leaf species (0 flower classes) and achieved `22.22%` test accuracy on bacterial leaf spot (18 test images).
3. **Single-Image Field Constraints:** Microscopic pests (early mites/thrips), systemic viral titers, and root/vascular wilts cannot be definitively confirmed from a single surface photograph.
4. **Local JSON Persistence Fallback:** Without PostgreSQL (`SQL_HOST`), server data resides in `.data/bloomguard-store.json`, which is intended for single-instance setups and local development.
5. **Seeded Knowledge Cards:** Local starter knowledge entries carry review disclosures until validated by regional KVK/UAS agronomists.

### Planned / Future Improvements
- Curate and expert-verify regional flower pathology datasets (Marigold, Jasmine, Rose, Chrysanthemum, Tomato/Chilli blossoms) to train and promote a validated PyTorch checkpoint via `training/`.
- Connect a dedicated Python inference microservice to `/api/v1/models/flower/predict` once acceptance gates (`Macro F1 >= 0.72`, `ECE <= 0.08`) pass.
- Expand regional agronomic review and live IoT field-node telemetry workflows beyond manual/`iot_esp32` API ingestion.

---

## Contributing

Contributions are welcome! To keep clinical/agronomic claims and code quality rigorous:

1. Fork the repository and create a feature branch (`git checkout -b feat/your-change`).
2. Follow TypeScript and Tailwind CSS conventions; keep all AI confidence limits, non-dosage IPM safety filters, and honest fallback behaviors intact.
3. Verify your changes before opening a Pull Request:
   ```bash
   npm run lint
   npm run test
   npm run build
   ```
4. Never commit `.env`, API keys, service-account credentials, or unverified dataset accuracy claims.

---

## License

No `LICENSE` file is currently included in this repository. Unless a license is added by the repository maintainers, all rights remain with the project authors.

---

## Acknowledgements and Contact

### Acknowledgements
- **Weather & Geocoding:** [Open-Meteo](https://open-meteo.com/) for forecast and historical climate telemetry; [OpenStreetMap Nominatim](https://nominatim.org/) & BigDataCloud for reverse geocoding.
- **Knowledge & Datasets:** [PlantDoc Dataset](https://github.com/pratikkayal/PlantDoc-Dataset) research community for public leaf disease imagery; Wikipedia API & public ICAR/UAS/KVK agronomic extension references.
- **Core Ecosystem:** Google GenAI (`@google/genai`), Firebase, Drizzle ORM, Vite PWA / Workbox, React, and Express.

### Links & Contact
- **GitHub Repository:** https://github.com/Dhyanpol55/Ctrl_Agri
- **Live Web App:** https://techagri.vercel.app/
- **Backend Service:** https://ctrl-agri.onrender.com
- **Issues & Discussions:** Please report bugs or feature proposals via [GitHub Issues](https://github.com/Dhyanpol55/Ctrl_Agri/issues).
