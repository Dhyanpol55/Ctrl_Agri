# Flower Health ML Training & Dataset Setup — BloomGuard AI

## 1. Current Audit Summary

- **Existing Trained Leaf Models (`data/plantdoc-model.json`, `data/plantdoc-pathogen-model.json`):** Trained only on PlantDoc (`data/plantdoc-dataset`, 13 crop leaf classes, 0 flower/bud classes). Backend `isPlantDocApplicable()` blocks PlantDoc from being used on flower tissues or unsupported crops.
- **Registered Flower Crops (`src/shared/cropRegistry.ts`):** All 12 priority ornamental/flower crops are now registered with explicit capability flags (`flowerDetection: 'experimental'`, `leafDiseaseModel: 'unsupported'`, `expertValidated: false`):
  - Rose, Marigold, Chrysanthemum, Jasmine, Gerbera, Carnation, Hibiscus, Sunflower, Lily, Orchid, Tuberose, Bougainvillea.
- **Flower Model Availability (`GET /api/v1/models/flower/health`, `POST /api/v1/models/flower/predict`):** Explicitly returns `status: "model_not_loaded"` until a PyTorch checkpoint passes independent test evaluation and writes an approved `models/flower/model_manifest.json`.
- **Gap Disclosure:** Public open-licensed flower-pathology image datasets covering petal/bud diseases for Jasmine, Carnation, Tuberose, Bougainvillea, Orchid, and Lily are currently missing locally. Field captures submitted through the Scan workspace + Agronomist Desk build this verified dataset over time.

---

## 2. Dataset Directory Layout

```text
datasets/
  raw/         # Unmodified downloads (git-ignored)
  processed/   # Resized / intermediate artifacts (git-ignored)
  verified/    # QC-passed flower images (git-ignored)
  rejected/    # Failed blur / duplicate / corrupt / non-flower captures (git-ignored)
  metadata/
    dataset_registry.json
    dataset_registry.csv
    metadata.csv   # image_path, crop, plant_part, condition, symptom, source, licence, verification_status, group_id
  splits/      # Leakage-safe train.csv / val.csv / test.csv grouped by group_id
```

---

## 3. Reproducible Python Training Workflow (CPU / GPU)

### Install Python ML Dependencies
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r training/requirements.txt
```

### Step-by-Step Pipeline
```bash
# 1. Discover & verify local/public dataset metadata (no fabricated counts)
python3 -m training.discover_datasets

# 2. Quality control, SHA-256 deduplication, plant-part separation, and group-isolated splits
python3 -m training.prepare_dataset --source-manifest data/flower-dataset/manifest.json

# 3. Train candidate architectures (efficientnet_b0, efficientnet_b2, resnet50, mobilenet_v3_large, convnext_tiny)
python3 -m training.train --stage flower_health --arch efficientnet_b0 --epochs 25 --seed 42
python3 -m training.train --stage flower_health --arch convnext_tiny --epochs 25 --seed 42

# 4. Evaluate on independent test split (Macro F1 >= 0.72, min per-class recall >= 0.55, ECE <= 0.08)
python3 -m training.evaluate --checkpoint models/flower/<version>/checkpoint.pt

# 5. Compare candidates fairly and promote ONLY if all acceptance gates pass
python3 -m training.compare_models --promote-best
```
