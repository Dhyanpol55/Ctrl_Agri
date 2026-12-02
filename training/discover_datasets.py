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
            dataset_id="plantwild_v2",
            dataset_name="PlantWild (v2) — Multimodal In-the-Wild Plant Disease Dataset",
            source_url="https://huggingface.co/datasets/uonlp/PlantWild",
            licence="Academic Research / Verify repository license before commercial redistribution",
            reported_upstream_images=30035,
            verified_local_images=count_local_images(DATASETS_DIR / "raw" / "plantwild_v2"),
            supported_crops="89+ crop and ornamental hosts across 115 disease classes (field backgrounds)",
            plant_parts_represented="leaf, stem, fruit, flower_cluster",
            disease_labels="115 in-the-wild disease classes with multimodal text-image prototypes",
            collection_conditions="Real-world outdoor field photographs with cluttered natural backgrounds and varied illumination",
            image_quality="High outdoor diversity; ideal primary fine-tuning source after PlantVillage pre-training",
            usable_for_flower_pathology=False,
            recommended_stage="model_2_field_pathology_backbone",
            known_limitations="Primarily whole-plant and foliar field pathology across 89 hosts; flower-bud & petal pathology still requires Custom Flower & Bud Health fine-tuning.",
            local_path="datasets/raw/plantwild_v2",
            last_verified_utc=now_iso,
        ),
        DatasetRegistryEntry(
            dataset_id="fieldplant_v1",
            dataset_name="FieldPlant Dataset (Pathologist-Annotated Plantation Bounding Boxes)",
            source_url="https://github.com/Moumene/FieldPlant",
            licence="CC BY 4.0 (verify repository badge on download)",
            reported_upstream_images=5170,
            verified_local_images=count_local_images(DATASETS_DIR / "raw" / "fieldplant"),
            supported_crops="Tomato, Maize (Corn), Cassava (5,170 images, 8,629 bounding boxes)",
            plant_parts_represented="leaf, stem",
            disease_labels="27 pathologist-annotated leaf disease classes with multi-symptom bounding boxes",
            collection_conditions="Real plantation scenes containing multiple overlapping leaves and co-occurring symptoms",
            image_quality="8,629 expert bounding-box annotations enabling multi-lesion localization per frame",
            usable_for_flower_pathology=False,
            recommended_stage="model_2_multi_lesion_detector",
            known_limitations="Foliar plantation dataset centered on Tomato, Corn, and Cassava; does not include ornamental flower buds or blossoms.",
            local_path="datasets/raw/fieldplant",
            last_verified_utc=now_iso,
        ),
        DatasetRegistryEntry(
            dataset_id="plantseg_v1",
            dataset_name="PlantSeg — In-the-Wild Pixel-Level Disease Segmentation",
            source_url="https://zenodo.org/",
            licence="CC BY 4.0 (verify Zenodo/Kaggle archive metadata)",
            reported_upstream_images=None,
            verified_local_images=count_local_images(DATASETS_DIR / "raw" / "plantseg"),
            supported_crops="34 host plants with pixel-level disease segmentation masks",
            plant_parts_represented="leaf, fruit, flower_cluster",
            disease_labels="Pixel-level lesion segmentation masks for exact infected-area percentage & region highlighting",
            collection_conditions="In-the-wild outdoor field photos with pixel-accurate lesion boundary masks",
            image_quality="Pixel-wise segmentation masks prevent whole-image guessing and quantify % affected tissue",
            usable_for_flower_pathology=False,
            recommended_stage="lesion_segmentation_mask_head",
            known_limitations="Requires mask alignment validation for ornamental flower petals; primarily foliar/fruit lesions.",
            local_path="datasets/raw/plantseg",
            last_verified_utc=now_iso,
        ),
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
            image_quality="Mixed field resolution; leaf-cropped bounding boxes available in YOLO/detection variant",
            usable_for_flower_pathology=False,
            recommended_stage="auxiliary_leaf_only",
            known_limitations="Contains 0 flower, bud, blossom, or pedicel classes. Must never be relabelled as flower disease data; excludes Rose, Marigold, Jasmine, Chrysanthemum, Gerbera, Carnation, Hibiscus, Lily, Orchid, Tuberose, and Bougainvillea.",
            local_path="data/plantdoc-dataset",
            last_verified_utc=now_iso,
        ),
        DatasetRegistryEntry(
            dataset_id="plantvillage_v1",
            dataset_name="PlantVillage (Pre-Training Transfer Learning Baseline Only)",
            source_url="https://huggingface.co/datasets/BrandonFors/Plant-Diseases-PlantVillage-Dataset",
            licence="CC0 1.0 Public Domain",
            reported_upstream_images=54300,
            verified_local_images=count_local_images(DATASETS_DIR / "raw" / "plantvillage"),
            supported_crops="14 crops (Tomato, Potato, Pepper, Grape, Apple, Corn, etc.)",
            plant_parts_represented="leaf",
            disease_labels="26 controlled leaf diseases + healthy baselines (38 total crop-class pairs)",
            collection_conditions="Controlled uniform laboratory backgrounds — MUST NOT be used alone without outdoor fine-tuning",
            image_quality="Clean uniform studio lighting; useful strictly for initial feature pre-training before PlantWild/FieldPlant fine-tuning",
            usable_for_flower_pathology=False,
            recommended_stage="pretraining_only_never_standalone",
            known_limitations="Uniform studio backgrounds fail in noisy outdoor fields unless fine-tuned on PlantWild/FieldPlant/PlantDoc; zero flower/bud pathology.",
            local_path="datasets/raw/plantvillage",
            last_verified_utc=now_iso,
        ),
        DatasetRegistryEntry(
            dataset_id="ip102_pests",
            dataset_name="IP102 Insect Pest Dataset",
            source_url="https://github.com/xpwu95/IP102",
            licence="Academic Research License (verify CVF / GitHub terms)",
            reported_upstream_images=75222,
            verified_local_images=count_local_images(DATASETS_DIR / "raw" / "ip102"),
            supported_crops="102 agricultural insect pest species (19,000 bounding-box annotations)",
            plant_parts_represented="leaf, flower_bud, open_blossom, stem, fruit",
            disease_labels="102 insect pest classes including bud-borers, thrips, mites, aphids, whiteflies, and beetles",
            collection_conditions="Field and close-up pest/damage captures across developmental stages",
            image_quality="75,222 classification images + 19,000 bounding boxes for early pest detection before flower drop",
            usable_for_flower_pathology=False,
            recommended_stage="model_4_insect_pest_detector",
            known_limitations="Targets insect pests and pest damage rather than fungal/bacterial petal blights.",
            local_path="datasets/raw/ip102",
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
            dataset_name="Custom Flower & Bud Health Dataset (Roboflow + Farmer Field Capture)",
            source_url="local://data/flower-dataset/manifest.json",
            licence="User/Pilot consented field collection",
            reported_upstream_images=None,
            verified_local_images=flower_local_count,
            supported_crops="Tomato, Chilli, Brinjal, Okra, Mango, Cotton, Marigold, Rose, Pomegranate, Chrysanthemum, Jasmine, Gerbera, Carnation, Hibiscus, Sunflower, Lily, Orchid, Tuberose, Bougainvillea",
            plant_parts_represented="flower_bud, open_blossom, flower_cluster, pedicel",
            disease_labels="Classes: healthy_blossom, botrytis_gray_mold, blossom_end_rot, thrips_bud_damage, abiotic_wilting_pedicel | Growth stage tags: vegetative, budding, flowering, fruiting",
            collection_conditions="Target 3,000–5,000 smartphone field captures grouped strictly by farm_id and plant_id",
            image_quality="Enforced by Laplacian blur gate and resolution validation",
            usable_for_flower_pathology=flower_local_count >= 200,
            recommended_stage="model_3_flower_health",
            known_limitations="Currently unpopulated locally (0 verified images). Public datasets lack flower-specific stress; curate 3,000–5,000 labeled images covering growth stages (vegetative, budding, flowering, fruiting) and blossom pathology classes before activating standalone flower inference.",
            local_path="data/flower-dataset",
            last_verified_utc=now_iso,
        ),
    ]
    return entries


def get_agronomic_and_speech_sources() -> List[dict]:
    return [
        {
            "source_id": "kisan_call_centre_logs",
            "name": "Kisan Call Centre (KCC) Query Logs",
            "publisher": "Ministry of Agriculture / data.gov.in",
            "purpose": "Real Indian farmer natural-language queries on bud drop, fruit rot, pests, and crop stress across regional dialects",
            "local_status": "Reference corpus metadata (unbundled)",
        },
        {
            "source_id": "icar_ipm_packages",
            "name": "ICAR Crop Production & IPM Packages (KRISHI / ICAR-IIHR / NIPHM)",
            "publisher": "ICAR / NIPHM",
            "purpose": "Verified non-dosage IPM cultural practices, economic thresholds, and pathogen-specific active ingredient classes",
            "local_status": "Structured rules in src/shared/ipmEngine.ts and data/crop_thresholds.json",
        },
        {
            "source_id": "soil_health_card_baselines",
            "name": "Soil Health Card (SHC) Portal District Nutrient Baselines",
            "publisher": "Department of Agriculture & Farmers Welfare (soilhealth.dac.gov.in)",
            "purpose": "District-level Soil pH, Boron, Calcium, and Zinc deficiency context during flowering",
            "local_status": "Structured district baselines in data/shc_district_baselines.json",
        },
        {
            "source_id": "icar_kvk_directory",
            "name": "ICAR Krishi Vigyan Kendra (KVK) Directory",
            "publisher": "ICAR / OpenStreetMap Nominatim",
            "purpose": "Nearest verified KVK agronomy advisory desk lookup (never fabricated addresses)",
            "local_status": "Live lookup in src/server/publicApis.ts",
        },
        {
            "source_id": "nasa_power_and_open_meteo",
            "name": "Open-Meteo 72h Hourly & NASA POWER Agroclimatology API",
            "publisher": "Open-Meteo / NASA Langley Research Center",
            "purpose": "Past 72-hour max day temp, min night temp, RH extremes, rainfall, and root-zone soil wetness (GWETROOT) checked before blaming a fungus",
            "local_status": "Live integration in server.ts and src/server/publicApis.ts",
        },
        {
            "source_id": "ai4bharat_indicvoices_indictrans2",
            "name": "AI4Bharat IndicVoices & IndicTrans2",
            "publisher": "AI4Bharat (IIT Madras)",
            "purpose": "Multilingual Indian agricultural voice recognition and Kannada/Hindi/Marathi/Tamil/Telugu/Malayalam translation reference",
            "local_status": "Paired with live multilingual translation & dynamic browser SpeechSynthesis voice detection",
        },
    ]


def save_registry(entries: List[DatasetRegistryEntry]) -> None:
    METADATA_DIR.mkdir(parents=True, exist_ok=True)
    for sub in ("raw", "processed", "verified", "rejected", "splits"):
        (DATASETS_DIR / sub).mkdir(parents=True, exist_ok=True)

    json_path = METADATA_DIR / "dataset_registry.json"
    csv_path = METADATA_DIR / "dataset_registry.csv"

    payload = {
        "generatedAtUtc": datetime.now(timezone.utc).isoformat(),
        "policy": "Only locally verified image counts are reported as verified_local_images; leaf-only datasets are flagged usable_for_flower_pathology=false; PlantVillage is restricted to pre-training only.",
        "datasets": [asdict(e) for e in entries],
        "agronomicAndSpeechSources": get_agronomic_and_speech_sources(),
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
