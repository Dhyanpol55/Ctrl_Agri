"""Validate a COCO-style classification JSON dataset for integrity and single-label folder consistency.

Ported from microsoft/SpeciesClassification/misc/sanity_check_json.py.

Usage:
    python -m training.sanity_check_coco datasets/processed/training.json [--check-folder-names]
"""

from __future__ import annotations

import argparse
import collections
import json
import os
from pathlib import Path
from typing import Any, Dict


def sanity_check_coco_json(json_path: Path, check_folder_names: bool = False) -> Dict[str, Any]:
    data = json.loads(json_path.read_text(encoding="utf-8"))
    images = data.get("images", [])
    annotations = data.get("annotations", [])
    categories = data.get("categories", [])

    image_id_to_image = {im["id"]: im for im in images}
    all_image_ids = set(image_id_to_image.keys())
    all_annotation_ids = {an["id"] for an in annotations}
    all_cat_ids = {c["id"] for c in categories}

    if len(images) != len(all_image_ids):
        raise ValueError("Duplicate image IDs found in COCO JSON.")
    if len(annotations) != len(all_annotation_ids):
        raise ValueError("Duplicate annotation IDs found in COCO JSON.")
    if len(categories) != len(all_cat_ids):
        raise ValueError("Duplicate category IDs found in COCO JSON.")

    unique_labels_per_folder: Dict[str, set] = collections.defaultdict(set)
    for ann in annotations:
        if ann["image_id"] not in all_image_ids:
            raise ValueError(f"Annotation {ann['id']} references missing image_id {ann['image_id']}")
        if ann["category_id"] not in all_cat_ids:
            raise ValueError(f"Annotation {ann['id']} references missing category_id {ann['category_id']}")
        im_path = image_id_to_image[ann["image_id"]]["file_name"]
        unique_labels_per_folder[os.path.dirname(im_path)].add(ann["category_id"])

    multi_label_folders = {k: sorted(v) for k, v in unique_labels_per_folder.items() if len(v) > 1}
    if multi_label_folders:
        raise ValueError(f"Folders contain multiple labels: {multi_label_folders}")

    if check_folder_names:
        cat_id_to_name = {
            cat["id"]: cat["name"].replace(" × ", " ").replace(" ×", " ")
            for cat in categories
        }
        for ann in annotations:
            cat_name = cat_id_to_name[ann["category_id"]]
            im_path = image_id_to_image[ann["image_id"]]["file_name"].replace("  ", " ")
            if cat_name not in im_path:
                raise ValueError(f"Category '{cat_name}' does not match path '{im_path}'")

    return {
        "valid": True,
        "images": len(images),
        "annotations": len(annotations),
        "categories": len(categories),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Sanity check a COCO classification JSON file.")
    parser.add_argument("input_json", type=Path, help="Path to COCO JSON file.")
    parser.add_argument("--check-folder-names", action="store_true", help="Assert category names appear in folder paths.")
    args = parser.parse_args()

    result = sanity_check_coco_json(args.input_json, check_folder_names=args.check_folder_names)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
