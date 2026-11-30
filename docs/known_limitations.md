# Known Limitations — BloomGuard AI

**Purpose:** Transparent engineering disclosure of current technical, agronomic, dataset, and connectivity boundaries so no user or reviewer mistakes assistive tools for lab-grade diagnostics.

---

## 1. Visual AI & Dataset Boundaries
- **No Locally Validated Curated Flower Pathology Dataset Yet:** `data/flower-dataset/manifest.json` is not bundled in this repository (`readinessStatus: 'no_local_flower_dataset'`). Therefore, all flower/bud/blossom classifications (`flower_bud`, `open_blossom`, `flower_cluster`, `pedicel`) are marked `experimental_unverified` and conservatively capped at **<= 72%** calibrated confidence.
- **PlantDoc Is Strictly Leaf-Only (13 Species):** Both local PlantDoc artifacts (`bloomguard-plantdoc-v1.0` and `bloomguard-pathogen-fungal-bacterial-v1.0`) cover leaf photographs across 13 species only (`Apple`, `Bell Pepper`, `Blueberry`, `Cherry`, `Maize`, `Grape`, `Peach`, `Potato`, `Raspberry`, `Soybean`, `Squash/Cucumber`, `Strawberry`, `Tomato`). They have **zero flower classes** and **low bacterial leaf spot recall (22.22% on 18 test samples)**. BloomGuard suppresses them automatically on flower captures and unsupported crops.
- **Field Photo Limitations:** Severe backlighting, motion blur, or occluded undersides reduce diagnostic reliability. Microscopic mites, early viral titer, and root-vascular wilts (`Fusarium`, `Ralstonia`) cannot be definitively confirmed from a single surface photograph.

## 2. Offline & Low-Connectivity Boundaries
- **Offline Flower Scans Queue Safely Rather Than Guessing:** Because PlantDoc cannot evaluate flowers or non-PlantDoc crops, captures saved offline in `bloomguard_offline_v1` (IndexedDB) wait with status `waiting_for_internet` until network connectivity returns and then upload automatically via `/api/v1/sync` (or `/api/v1/observations`).
- **Offline Weather Unavailable Without Cache:** When offline, weather risk context explicitly reports `status: 'unavailable'` rather than inventing weather figures.
- **PWA / Service Worker Hosting Requirements:** Web App installability (`beforeinstallprompt`) and Service Worker caching require HTTPS (or `localhost`) in production browsers. Embedded preview iframes may block install prompts until opened in a standalone browser tab.

## 3. Agronomic & Clinical Safety Boundaries
- **No Chemical Dosages or Brand Prescriptions:** `ipmEngine.ts` and `gemini.ts` intentionally exclude numeric dilutions (`g/L`, `ml/L`) and brand fungicide prescriptions. Farmers must confirm registered label rates with local KVK / State Agriculture Department officers before spraying.
- **No Single-Photo Farm-Wide Outbreak Calls:** Both `evaluatePlotEarlyWarning()` and `evaluateFarmEarlyWarning()` require `>= 2` independent observations before elevating status beyond `insufficient_evidence`.
- **Single-Instance Local Persistence Fallback:** When PostgreSQL (`SQL_HOST`) is not provisioned, `src/server/store.ts` stores data in `.data/bloomguard-store.json` (suitable for single-node deployments/demos; multi-instance cloud scaling should attach PostgreSQL + Firebase Auth).
- **Unreviewed Knowledge Drafts:** Seeded knowledge cards in `FollowUpsAndKnowledge.tsx` carry a disclosure banner until reviewed by regional KVK/UAS staff.
