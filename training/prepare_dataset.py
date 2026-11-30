"""Automated dataset quality control, deduplication, plant-part separation, and leakage-safe splitting.

Usage:
    python -m training.prepare_dataset --source-manifest data/flower-dataset/manifest.json
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path
from typing import Dict, List, Tuple

ROOT_DIR = Path(__file__).resolve().parent.parent
DATASETS_DIR = ROOT_DIR / "datasets"
METADATA_CSV = DATASETS_DIR / "metadata" / "metadata.csv"
SPLITS_DIR = DATASETS_DIR / "splits"

FLOWER_PARTS = {"flower_bud", "open_blossom", "flower_cluster", "pedicel"}
ALLOWED_PLANT_PARTS = FLOWER_PARTS | {"leaf", "stem", "fruit", "other"}
METADATA_COLUMNS = [
    "image_path",
    "crop",
    "plant_part",
    "condition",
    "symptom",
    "source",
    "licence",
    "verification_status",
    "group_id",
]


def compute_sha256(file_path: Path) -> str:
    h = hashlib.sha256()
    with file_path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def validate_image_quality(file_path: Path, min_width: int = 128, min_height: int = 128, min_blur_var: float = 35.0) -> Tuple[bool, str]:
    """Validate image integrity, minimum resolution, and focus sharpness."""
    try:
        from PIL import Image
    except ImportError:
        if not file_path.exists() or file_path.stat().st_size < 1024:
            return False, "corrupt_or_too_small"
        return True, "ok_basic_file_check"

    try:
        with Image.open(file_path) as img:
            img.verify()
        with Image.open(file_path) as img:
            w, h = img.size
            if w < min_width or h < min_height:
                return False, f"low_resolution_{w}x{h}"
            gray = img.convert("L").resize((256, 256))
            try:
                import numpy as np

                arr = np.asarray(gray, dtype=np.float32)
                lap = (
                    arr[:-2, 1:-1]
                    + arr[2:, 1:-1]
                    + arr[1:-1, :-2]
                    + arr[1:-1, 2:]
                    - 4.0 * arr[1:-1, 1:-1]
                )
                blur_var = float(np.var(lap))
                if blur_var < min_blur_var:
                    return False, f"blurry_focus_var_{blur_var:.1f}"
            except ImportError:
                pass
        return True, "ok"
    except Exception:
        return False, "corrupt_image"


def assign_group_splits(records: List[Dict[str, str]], seed: int = 42) -> Dict[str, List[Dict[str, str]]]:
    """Assign train/val/test splits strictly by group_id to prevent farm/plant/session leakage."""
    groups = sorted({r["group_id"] for r in records})
    splits: Dict[str, List[Dict[str, str]]] = {"train": [], "val": [], "test": []}
    group_to_split: Dict[str, str] = {}

    for g in groups:
        digest = hashlib.sha256(f"{seed}:{g}".encode("utf-8")).hexdigest()
        bucket = int(digest[:8], 16) % 10
        if bucket < 7:
            group_to_split[g] = "train"
        elif bucket < 9:
            group_to_split[g] = "val"
        else:
            group_to_split[g] = "test"

    for r in records:
        splits[group_to_split[r["group_id"]]].append(r)

    return splits


def prepare_dataset(source_manifest: Path, flower_only: bool = True) -> Dict[str, object]:
    for sub in ("raw", "processed", "verified", "rejected", "metadata", "splits"):
        (DATASETS_DIR / sub).mkdir(parents=True, exist_ok=True)

    if not source_manifest.exists():
        # Write empty schema CSV so directory layout and metadata contract exist cleanly
        with METADATA_CSV.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=METADATA_COLUMNS)
            writer.writeheader()
        return {
            "status": "no_source_manifest",
            "source_manifest": str(source_manifest),
            "verified_count": 0,
            "rejected_count": 0,
            "flower_only": flower_only,
            "message": "No source flower manifest found. Created empty metadata.csv schema without fabricating samples.",
        }

    raw_payload = json.loads(source_manifest.read_text(encoding="utf-8"))
    entries = raw_payload if isinstance(raw_payload, list) else raw_payload.get("entries", [])
    base_dir = source_manifest.parent

    seen_hashes = set()
    verified_rows: List[Dict[str, str]] = []
    rejection_reasons: Counter = Counter()

    for item in entries:
        rel_path = str(item.get("imagePath") or item.get("image_path") or "").strip()
        if not rel_path:
            rejection_reasons["missing_path"] += 1
            continue
        img_path = (base_dir / rel_path).resolve()
        if not str(img_path).startswith(str(base_dir.resolve())) or not img_path.exists():
            rejection_reasons["missing_or_invalid_file"] += 1
            continue

        plant_part = str(item.get("plantPart") or item.get("plant_part") or "other").strip().lower()
        if plant_part not in ALLOWED_PLANT_PARTS:
            plant_part = "other"
        if flower_only and plant_part not in FLOWER_PARTS:
            rejection_reasons[f"non_flower_part_{plant_part}"] += 1
            continue

        file_hash = compute_sha256(img_path)
        if file_hash in seen_hashes:
            rejection_reasons["duplicate_sha256"] += 1
            continue
        seen_hashes.add(file_hash)

        ok, reason = validate_image_quality(img_path)
        if not ok:
            rejection_reasons[reason] += 1
            continue

        crop = str(item.get("crop") or "unknown").strip()
        condition = str(item.get("conditionLabel") or item.get("condition") or "uncertain").strip()
        symptom = str(item.get("symptom") or "").strip()
        source = str(item.get("source") or "field_collection").strip()
        licence = str(item.get("licence") or "consented_pilot").strip()
        group_id = str(item.get("groupId") or item.get("group_id") or f"{item.get('plotId', 'plot')}:{item.get('plantId', file_hash[:12])}")

        verified_rows.append(
            {
                "image_path": str(img_path.relative_to(ROOT_DIR)) if str(img_path).startswith(str(ROOT_DIR)) else str(img_path),
                "crop": crop,
                "plant_part": plant_part,
                "condition": condition,
                "symptom": symptom,
                "source": source,
                "licence": licence,
                "verification_status": "verified" if item.get("verified", True) else "unverified",
                "group_id": group_id,
            }
        )

    with METADATA_CSV.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=METADATA_COLUMNS)
        writer.writeheader()
        for row in verified_rows:
            writer.writerow(row)

    splits = assign_group_splits(verified_rows)
    for split_name, split_rows in splits.items():
        split_csv = SPLITS_DIR / f"{split_name}.csv"
        with split_csv.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=METADATA_COLUMNS)
            writer.writeheader()
            for row in split_rows:
                writer.writerow(row)

    class_dist = dict(Counter(r["condition"] for r in verified_rows))
    part_dist = dict(Counter(r["plant_part"] for r in verified_rows))
    crop_dist = dict(Counter(r["crop"] for r in verified_rows))

    summary = {
        "status": "prepared" if verified_rows else "empty_after_qc",
        "verified_count": len(verified_rows),
        "rejected_count": sum(rejection_reasons.values()),
        "rejection_reasons": dict(rejection_reasons),
        "split_counts": {k: len(v) for k, v in splits.items()},
        "class_distribution": class_dist,
        "plant_part_distribution": part_dist,
        "crop_distribution": crop_dist,
        "metadata_csv": str(METADATA_CSV.relative_to(ROOT_DIR)),
    }
    (DATASETS_DIR / "metadata" / "preparation_summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare leakage-safe BloomGuard flower dataset splits.")
    parser.add_argument(
        "--source-manifest",
        type=Path,
        default=ROOT_DIR / "data" / "flower-dataset" / "manifest.json",
        help="Path to raw curated manifest JSON.",
    )
    parser.add_argument(
        "--include-non-flower",
        action="store_true",
        help="Allow non-flower parts in auxiliary leaf experiments (never relabelled as flower).",
    )
    args = parser.parse_args()

    result = prepare_dataset(args.source_manifest, flower_only=not args.include_non_flower)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
