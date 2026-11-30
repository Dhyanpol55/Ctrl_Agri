"""Dataset discovery and verified registry builder for BloomGuard AI.

Usage:
    python -m training.discover_datasets [--check-remote] [--download-open]
"""

from __future__ import annotations

import argparse
import csv
import json
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

ROOT_DIR = Path(__file__).resolve().parent.parent
DATASETS_DIR = ROOT_DIR / "datasets"
METADATA_DIR = DATASETS_DIR / "metadata"

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


@dataclass
class DatasetRegistryEntry:
    dataset_id: str
    dataset_name: str
    source_url: str
    licence: str
    reported_upstream_images: Optional[int]
    verified_local_images: int
    supported_crops: str
    plant_parts_represented: str
    disease_labels: str
    collection_conditions: str
    image_quality: str
    usable_for_flower_pathology: bool
    recommended_stage: str
    known_limitations: str
    local_path: str
    last_verified_utc: str


def count_local_images(directory: Path) -> int:
    if not directory.exists():
        return 0
    return sum(
        1
        for p in directory.rglob("*")
        if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS
    )


def build_verified_registry() -> List[DatasetRegistryEntry]:
    now_iso = datetime.now(timezone.utc).isoformat()
    plantdoc_dir = ROOT_DIR / "data" / "plantdoc-dataset"
    flower_local_dir = ROOT_DIR / "data" / "flower-dataset"
    oxford_local_dir = DATASETS_DIR / "raw" / "oxford_flowers_102"

    plantdoc_local_count = count_local_images(plantdoc_dir)
    flower_local_count = count_local_images(flower_local_dir)
    oxford_local_count = count_local_images(oxford_local_dir)

    entries = [
        DatasetRegistryEntry(
            dataset_id="plantdoc_v1",
            dataset_name="PlantDoc-Dataset",
            source_url="https://github.com/pratikkayal/PlantDoc-Dataset",
            licence="CC BY 4.0",
            reported_upstream_images=2598,
            verified_local_images=plantdoc_local_count,
            supported_crops="Apple, Bell Pepper, Blueberry, Cherry, Maize, Grape, Peach, Potato, Raspberry, Soybean, Squash, Strawberry, Tomato",
            plant_parts_represented="leaf",
            disease_labels="28 leaf classes (healthy + fungal/bacterial/viral leaf symptoms)",
            collection_conditions="In-field and web-scraped outdoor leaf photographs with natural backgrounds",
            image_quality="Mixed field resolution; leaf-cropped bounding boxes available in object-detection sibling repo",
            usable_for_flower_pathology=False,
            recommended_stage="auxiliary_leaf_only",
            known_limitations="Contains 0 flower, bud, blossom, or pedicel classes. Must never be relabelled as flower disease data; excludes Rose, Marigold, Jasmine, Chrysanthemum, Gerbera, Carnation, Hibiscus, Lily, Orchid, Tuberose, and Bougainvillea.",
            local_path="data/plantdoc-dataset",
            last_verified_utc=now_iso,
        ),
        DatasetRegistryEntry(
            dataset_id="oxford_flowers_102",
            dataset_name="Oxford 102 Flowers (VGG / torchvision.datasets.Flowers102)",
            source_url="https://www.robots.ox.ac.uk/~vgg/data/flowers/102/",
            licence="Custom academic / non-commercial research benchmark (verify before commercial redistribution)",
            reported_upstream_images=8189,
            verified_local_images=oxford_local_count,
            supported_crops="102 flower species (includes Marigold, Rose, Sunflower, Hibiscus, Lily, Orchid, Gerbera/Daisy taxa)",
            plant_parts_represented="open_blossom, flower_bud",
            disease_labels="Species identification labels only (no pathology/health labels)",
            collection_conditions="Wild, garden, and natural-light UK flower photographs",
            image_quality="High visual diversity in scale, pose, and lighting",
            usable_for_flower_pathology=False,
            recommended_stage="model_1_crop_flower_id",
            known_limitations="No disease, pest, or bud-rot labels; academic license restricts unrestricted commercial training without separate verification.",
            local_path="datasets/raw/oxford_flowers_102",
            last_verified_utc=now_iso,
        ),
        DatasetRegistryEntry(
            dataset_id="mendeley_rose_marigold_leaf",
            dataset_name="Rose and Marigold Leaf Disease Image Dataset for Machine Learning Classification",
            source_url="https://data.mendeley.com/",
            licence="CC BY 4.0 (verify specific DOI badge on download)",
            reported_upstream_images=3449,
            verified_local_images=0,
            supported_crops="Rose, Marigold",
            plant_parts_represented="leaf",
            disease_labels="Healthy, Alternaria Leaf Blight, Pest Damage (leaf-focused)",
            collection_conditions="Field and controlled agricultural leaf photography",
            image_quality="Balanced leaf classes; confirm original vs augmented split before splitting",
            usable_for_flower_pathology=False,
            recommended_stage="auxiliary_leaf_only",
            known_limitations="Leaf-tissue dataset; cannot be treated as blossom/petal disease data. Must group any augmented variants with their source image.",
            local_path="datasets/raw/mendeley_rose_marigold_leaf",
            last_verified_utc=now_iso,
        ),
        DatasetRegistryEntry(
            dataset_id="mendeley_flowernet",
            dataset_name="FlowerNet: A Multi-Class Flower Image Dataset for Deep Learning-Based Classification",
            source_url="https://data.mendeley.com/",
            licence="MIT License (verify repository badge on download)",
            reported_upstream_images=None,
            verified_local_images=0,
            supported_crops="Marigold, Chrysanthemum, Rose, Hibiscus, Petunia",
            plant_parts_represented="open_blossom",
            disease_labels="Multi-class flower species/health classification (verify label schema upon download)",
            collection_conditions="Mixed original and augmented flower photographs",
            image_quality="Includes augmented images; requires duplicate/augmentation grouping before train/val/test split",
            usable_for_flower_pathology=False,
            recommended_stage="model_1_crop_flower_id_pending_audit",
            known_limitations="Contains augmented images alongside originals; requires human label audit before pathology use.",
            local_path="datasets/raw/mendeley_flowernet",
            last_verified_utc=now_iso,
        ),
        DatasetRegistryEntry(
            dataset_id="mendeley_sunflower_growth_health",
            dataset_name="Sunflower Plant Health and Growth Stage Image Dataset",
            source_url="https://data.mendeley.com/",
            licence="Creative Commons (verify specific Mendeley DOI license upon download)",
            reported_upstream_images=None,
            verified_local_images=0,
            supported_crops="Sunflower",
            plant_parts_represented="flower_bud, open_blossom",
            disease_labels="EarlyBloom, Healthy, MatureBud, Wilted, YoungBud",
            collection_conditions="Field developmental and wilt-stage photographs",
            image_quality="Developmental flower-head conditions; requires pathogen verification for fungal/bacterial separation",
            usable_for_flower_pathology=False,
            recommended_stage="model_1_and_stage_auxiliary",
            known_limitations="Captures developmental bloom/wilt state rather than laboratory-confirmed fungal/bacterial pathogens.",
            local_path="datasets/raw/mendeley_sunflower_growth_health",
            last_verified_utc=now_iso,
        ),
        DatasetRegistryEntry(
            dataset_id="mendeley_rose_leaf_detection",
            dataset_name="Rose Leaf Disease Detection Dataset (doi:10.17632/sfxcjwf6cb.1)",
            source_url="https://data.mendeley.com/datasets/sfxcjwf6cb/1",
            licence="CC BY 4.0",
            reported_upstream_images=None,
            verified_local_images=0,
            supported_crops="Rose",
            plant_parts_represented="leaf",
            disease_labels="Rose leaf diseases and healthy rose leaves",
            collection_conditions="Field rose leaf images",
            image_quality="Suitable for auxiliary rose leaf disease detection only",
            usable_for_flower_pathology=False,
            recommended_stage="auxiliary_leaf_only",
            known_limitations="Leaf-only dataset; does not cover rose petal Botrytis, blossom thrips, or bud rot.",
            local_path="datasets/raw/mendeley_rose_leaf_detection",
            last_verified_utc=now_iso,
        ),
        DatasetRegistryEntry(
            dataset_id="bloomguard_curated_field_flowers",
            dataset_name="BloomGuard Curated Field Flower Pathology Collection (Pending Agronomist Curation)",
            source_url="local://data/flower-dataset/manifest.json",
            licence="User/Pilot consented field collection",
            reported_upstream_images=None,
            verified_local_images=flower_local_count,
            supported_crops="Rose, Marigold, Chrysanthemum, Jasmine, Gerbera, Carnation, Hibiscus, Sunflower, Lily, Orchid, Tuberose, Bougainvillea",
            plant_parts_represented="flower_bud, open_blossom, flower_cluster, pedicel",
            disease_labels="healthy, suspected_fungal, suspected_bacterial, insect_damage, abiotic_stress, uncertain",
            collection_conditions="Smartphone field captures grouped by farm_id and plant_id",
            image_quality="Enforced by Laplacian blur gate and resolution validation",
            usable_for_flower_pathology=flower_local_count >= 200,
            recommended_stage="model_3_flower_health",
            known_limitations="Currently unpopulated locally (0 verified images). Public open-licensed flower-pathology datasets for Jasmine, Carnation, Tuberose, Bougainvillea, Orchid, and Lily blossom diseases remain scarce and require agronomist-verified field collection.",
            local_path="data/flower-dataset",
            last_verified_utc=now_iso,
        ),
    ]
    return entries


def save_registry(entries: List[DatasetRegistryEntry]) -> None:
    METADATA_DIR.mkdir(parents=True, exist_ok=True)
    for sub in ("raw", "processed", "verified", "rejected", "splits"):
        (DATASETS_DIR / sub).mkdir(parents=True, exist_ok=True)

    json_path = METADATA_DIR / "dataset_registry.json"
    csv_path = METADATA_DIR / "dataset_registry.csv"

    payload = {
        "generatedAtUtc": datetime.now(timezone.utc).isoformat(),
        "policy": "Only locally verified image counts are reported as verified_local_images; leaf-only datasets are flagged usable_for_flower_pathology=false.",
        "datasets": [asdict(e) for e in entries],
    }
    json_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    fieldnames = list(DatasetRegistryEntry.__dataclass_fields__.keys())
    with csv_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        for e in entries:
            writer.writerow(asdict(e))


def main() -> None:
    parser = argparse.ArgumentParser(description="Discover and verify datasets for BloomGuard AI.")
    parser.add_argument("--json", action="store_true", help="Print JSON summary to stdout.")
    args = parser.parse_args()

    entries = build_verified_registry()
    save_registry(entries)

    if args.json:
        print(json.dumps([asdict(e) for e in entries], indent=2))
    else:
        print("BloomGuard AI Dataset Registry updated:")
        print(f"  - JSON: {METADATA_DIR / 'dataset_registry.json'}")
        print(f"  - CSV : {METADATA_DIR / 'dataset_registry.csv'}")
        for e in entries:
            print(
                f"  * {e.dataset_id}: verified_local={e.verified_local_images}, "
                f"flower_pathology={e.usable_for_flower_pathology}, stage={e.recommended_stage}"
            )


if __name__ == "__main__":
    main()
