"""Convert a folder-structured image classification dataset into COCO-style JSON splits.

Ported and modernized from microsoft/SpeciesClassification/misc/convert_folders_to_coco_format.py.
Each immediate subfolder under input_directory is treated as a distinct class category.

Usage:
    python -m training.convert_folders_to_coco <input_directory> <output_directory> --test-proportion 0.2
"""

from __future__ import annotations

import argparse
import json
import random
from pathlib import Path
from typing import Dict, List

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}


def convert_folders_to_coco(
    input_directory: Path,
    output_directory: Path,
    test_proportion: float = 0.2,
    seed: int = 42,
) -> Dict[str, int]:
    rng = random.Random(seed)
    output_directory.mkdir(parents=True, exist_ok=True)

    train_json: Dict[str, object] = {
        "info": {"description": "BloomGuard Species Classification COCO Train Split"},
        "images": [],
        "categories": [],
        "annotations": [],
        "licenses": [{"id": 1, "name": "project_dataset_license"}],
    }
    val_json: Dict[str, object] = {
        "info": {"description": "BloomGuard Species Classification COCO Test Split"},
        "images": [],
        "categories": [],
        "annotations": [],
        "licenses": [{"id": 1, "name": "project_dataset_license"}],
    }

    categories: List[Dict[str, object]] = []
    train_images: List[Dict[str, object]] = []
    val_images: List[Dict[str, object]] = []
    train_anns: List[Dict[str, object]] = []
    val_anns: List[Dict[str, object]] = []

    class_dirs = sorted([d for d in input_directory.iterdir() if d.is_dir()])
    img_id = 1
    ann_id = 1

    for cat_id, class_dir in enumerate(class_dirs, start=1):
        categories.append({"id": cat_id, "name": class_dir.name, "supercategory": "plant_species"})
        files = sorted(
            [p for p in class_dir.rglob("*") if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS]
        )
        rng.shuffle(files)
        n_test = max(1, int(round(len(files) * test_proportion))) if len(files) > 1 else 0
        test_set = set(files[:n_test])

        for file_path in files:
            rel_path = file_path.relative_to(input_directory).as_posix()
            im_record = {
                "id": img_id,
                "file_name": rel_path,
                "license": 1,
            }
            ann_record = {
                "id": ann_id,
                "image_id": img_id,
                "category_id": cat_id,
            }
            if file_path in test_set:
                val_images.append(im_record)
                val_anns.append(ann_record)
            else:
                train_images.append(im_record)
                train_anns.append(ann_record)
            img_id += 1
            ann_id += 1

    train_json["categories"] = categories
    train_json["images"] = train_images
    train_json["annotations"] = train_anns

    val_json["categories"] = categories
    val_json["images"] = val_images
    val_json["annotations"] = val_anns

    (output_directory / "training.json").write_text(json.dumps(train_json, indent=2), encoding="utf-8")
    (output_directory / "testing.json").write_text(json.dumps(val_json, indent=2), encoding="utf-8")

    return {
        "categories": len(categories),
        "train_images": len(train_images),
        "test_images": len(val_images),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Convert folder dataset into COCO JSON format.")
    parser.add_argument("input_directory", type=Path, help="Root folder containing class subfolders.")
    parser.add_argument("output_directory", type=Path, help="Output folder for training.json and testing.json.")
    parser.add_argument("--test-proportion", type=float, default=0.2, help="Fraction of images assigned to testing.json.")
    parser.add_argument("--seed", type=int, default=42, help="Random seed for split reproducibility.")
    args = parser.parse_args()

    summary = convert_folders_to_coco(
        args.input_directory,
        args.output_directory,
        test_proportion=args.test_proportion,
        seed=args.seed,
    )
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
