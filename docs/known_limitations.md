# Known Limitations — BloomGuard AI

**Purpose:** Transparent engineering disclosure of current technical, agronomic, dataset, and connectivity boundaries so no user or reviewer mistakes assistive tools for lab-grade diagnostics.

---

## 1. Visual AI & Dataset Boundaries
- **Multi-Mode Cloud + Botanical Vision Architecture (`/api/v1/detect`):** Plant species identification, flower classification, and disease screening operate via four dedicated modes (`identify_plant`, `identify_flower`, `detect_disease`, `complete_analysis`) using Pl@ntNet API v2, Gemini Vision, or Gemma 4 Local (`LOCAL_GEMMA_BASE_URL`). When cloud keys are unset, BloomGuard evaluates image clarity and organic botanical presence locally, returning `"Species identification inconclusive"` or `"Flower identification inconclusive"` rather than forcing predictions into a fixed crop label or guessing flowers by RGB color alone.
- **No Locally Validated Curated Flower Pathology Dataset Yet:** `data/flower-dataset/manifest.json` is not bundled in this repository (`readinessStatus: 'no_local_flower_dataset'`). Therefore, local-only flower pathology screenings remain `experimental_unverified` and conservatively capped at **<= 72%** calibrated confidence.
- **PlantDoc & ConvNeXt-Small Are Strictly Foliar/Agricultural Leaf Models:** Both local PlantDoc artifacts (`bloomguard-plantdoc-v1.0` and `bloomguard-pathogen-fungal-bacterial-v1.0`, 13 species) and the optional external **SSC-STUDIO ConvNeXt-Small** classifier (`convnext-small-filtered-v0.1`, 117 classes across 25 crops via `PLANT_DISEASE_MODEL_API_URL`) cover agricultural/food foliage and fruit rather than ornamental flower petals (`Rose`, `Marigold`, `Jasmine`, `Lotus`, `Orchid`). BloomGuard suppresses both leaf classifiers automatically on `open_blossom` and `flower_bud` captures.
- **Field Photo Limitations:** Severe backlighting, motion blur, or occluded undersides trigger `"Unable to assess reliably"`. Microscopic mites, early viral titer, and root-vascular wilts (`Fusarium`, `Ralstonia`) cannot be definitively confirmed from a single surface photograph.

## 2. Offline & Low-Connectivity Boundaries
- **Offline Flower Scans Queue Safely Rather Than Guessing:** Because PlantDoc cannot evaluate flowers or non-PlantDoc crops, captures saved offline in `bloomguard_offline_v1` (IndexedDB) wait with status `waiting_for_internet` until network connectivity returns and then upload automatically via `/api/v1/sync` (or `/api/v1/observations`).
- **Offline Weather Unavailable Without Cache:** When offline, weather risk context explicitly reports `status: 'unavailable'` rather than inventing weather figures.
- **PWA / Service Worker Hosting Requirements:** Web App installability (`beforeinstallprompt`) and Service Worker caching require HTTPS (or `localhost`) in production browsers. Embedded preview iframes may block install prompts until opened in a standalone browser tab.

## 3. Agronomic & Clinical Safety Boundaries
- **No Chemical Dosages or Brand Prescriptions:** `ipmEngine.ts` and `gemini.ts` intentionally exclude numeric dilutions (`g/L`, `ml/L`) and brand fungicide prescriptions. Farmers must confirm registered label rates with local KVK / State Agriculture Department officers before spraying.
- **No Single-Photo Farm-Wide Outbreak Calls:** Both `evaluatePlotEarlyWarning()` and `evaluateFarmEarlyWarning()` require `>= 2` independent observations before elevating status beyond `insufficient_evidence`.
- **Single-Instance Local Persistence Fallback:** When PostgreSQL (`SQL_HOST`) is not provisioned, `src/server/store.ts` stores data in `.data/bloomguard-store.json` (suitable for single-node deployments/demos; multi-instance cloud scaling should attach PostgreSQL + Firebase Auth).
- **Unreviewed Knowledge Drafts:** Seeded knowledge cards in `FollowUpsAndKnowledge.tsx` carry a disclosure banner until reviewed by regional KVK/UAS staff.
