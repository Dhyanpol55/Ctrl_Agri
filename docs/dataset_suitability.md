# Dataset Suitability & Curation Pipeline — BloomGuard AI

**Scope:** Honest assessment of bundled datasets (`data/plantdoc-dataset`, `data/plantdoc-model.json`, `data/plantdoc-pathogen-model.json`) and the dedicated flower dataset curation workflow (`src/lib/flowerDatasetPipeline.ts`, `scripts/prepare_flower_dataset.ts`).

---

## 1. PlantDoc Dataset Suitability Analysis

**Source:** `https://github.com/pratikkayal/PlantDoc-Dataset.git` (`data/plantdoc-dataset/`)

### What PlantDoc Covers
- **28 leaf classes** across **13 plant species**: Apple (3 classes), Bell Pepper (2), Blueberry (1), Cherry (1), Maize/Corn (3), Grape (2), Peach (1), Potato (2), Raspberry (1), Soybean (1), Squash/Cucurbits (1), Strawberry (1), Tomato (9).
- **Real-world backgrounds:** Unlike clean-background PlantVillage images, PlantDoc images contain natural outdoor soil, sky, overlapping stems, and varied daylight.
- **28-class artifact (`data/plantdoc-model.json`):** 2,342 train / 236 test leaf images.
- **22-class Fungal vs. Bacterial vs. Healthy subset (`data/plantdoc-pathogen-model.json`):** 1,951 train (1,303 fungal, 163 bacterial, 485 healthy) / 194 test (112 fungal, 18 bacterial, 64 healthy).

### Critical Suitability Gaps for BloomGuard AI's Flower-Health Mission
1. **Zero flower, bud, blossom, or pedicel classes:** PlantDoc contains **0** flower pathology images (`flower_bud`, `open_blossom`, `flower_cluster`, `pedicel`). Using PlantDoc to diagnose marigold petal blight, jasmine budworm, rose botrytis, or tomato blossom drop is scientifically invalid.
2. **Missing key Indian horticultural & ornamental crops:** PlantDoc does **not** include Marigold, Jasmine, Rose, Chrysanthemum, Hibiscus, Gerbera, Chilli, Brinjal, Okra, Pomegranate, Mango, Rice, Banana, or Cotton.
3. **Class imbalance:** Bacterial classes represent only 163 / 1,951 training images (8.4%) and 18 / 194 test images, resulting in low bacterial recall (**22.22%**) in the lightweight linear feature classifier.
4. **Consequence in Production Code (`server.ts` + `flowerVisionService.ts`):** PlantDoc predictions are strictly confined to `plantPart` leaf captures on the 13 PlantDoc species via `isPlantDocApplicable()`. They are never applied to flower parts or non-PlantDoc crops.

---

## 2. Curated Flower Dataset Curation Pipeline

To eliminate false flower claims while preparing the codebase for real curated flower datasets in `data/flower-dataset/`, BloomGuard AI implements `src/lib/flowerDatasetPipeline.ts` and CLI `scripts/prepare_flower_dataset.ts`:

### Current Readiness Status (`inspectFlowerDatasetStatus()`)
- **Checked Path:** `data/flower-dataset/manifest.json`
- **Current Status:** `datasetPresent: false`, `readinessStatus: 'no_local_flower_dataset'`
- **Honest Disclosure:** No synthetic flower dataset is fabricated or bundled in the repository. Flower classification remains explicitly marked `experimental_unverified` in both backend responses and the Agronomist Desk UI.

### Validation & Leakage-Prevention Rules (Ready for Curated Ingestion)
When an agronomist team places a verified `manifest.json` and images under `data/flower-dataset/`:
1. **Tissue Filter:** Retains **only** `ALLOWED_FLOWER_TISSUE_LABELS` (`flower_bud`, `open_blossom`, `flower_cluster`, `pedicel`) and rejects leaf/non-flower images (`filteredNonFlowerEntries`).
2. **Path Traversal Guard:** Resolves every `imagePath` inside `data/flower-dataset/` and drops missing or escaping paths.
3. **SHA-256 Deduplication:** Computes SHA-256 hashes of image bytes and drops exact duplicates before splitting (`duplicateImagesRemoved`).
4. **Plot / Plant Split Isolation (`leakageCheckPassed`):** Groups samples by `${plotId}:${plantId || sampleId}` so photos from the same plant/plot are never split across `train`, `val`, and `test`.
5. **Minimum Sample Gate:** Requires `>= 200` unique valid flower-tissue entries before moving from `insufficient_samples` to `ready_for_validation`.

### Staff Endpoints & CLI
- `GET /api/v1/flower-dataset/status` (authenticated read)
- `POST /api/v1/flower-dataset/prepare` (RBAC-restricted to `agronomist` and `admin`)
- CLI: `npx tsx scripts/prepare_flower_dataset.ts [--prepare]`
