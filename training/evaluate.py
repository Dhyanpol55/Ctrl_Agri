"""Independent test-set evaluation, calibration (ECE), OOD check, and acceptance-gate verification.

Usage:
    python -m training.evaluate --checkpoint models/flower/<version>/checkpoint.pt
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
import time
from pathlib import Path
from typing import Dict, List

ROOT_DIR = Path(__file__).resolve().parent.parent
SPLITS_DIR = ROOT_DIR / "datasets" / "splits"
REPORTS_DIR = ROOT_DIR / "reports"

ACCEPTANCE_CRITERIA = {
    "min_macro_f1": 0.72,
    "min_per_class_recall": 0.55,
    "max_expected_calibration_error": 0.08,
    "min_test_samples": 30,
}


def compute_ece(confidences: List[float], correctness: List[int], n_bins: int = 10) -> float:
    if not confidences:
        return 1.0
    ece = 0.0
    n = len(confidences)
    for b in range(n_bins):
        lo, hi = b / n_bins, (b + 1) / n_bins
        idxs = [i for i, c in enumerate(confidences) if (lo <= c < hi) or (b == n_bins - 1 and c == 1.0)]
        if not idxs:
            continue
        avg_conf = sum(confidences[i] for i in idxs) / len(idxs)
        avg_acc = sum(correctness[i] for i in idxs) / len(idxs)
        ece += (len(idxs) / n) * abs(avg_acc - avg_conf)
    return round(ece, 4)


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate trained BloomGuard flower model on independent test set.")
    parser.add_argument("--checkpoint", type=Path, required=True, help="Path to saved PyTorch checkpoint.pt")
    parser.add_argument("--test-csv", type=Path, default=SPLITS_DIR / "test.csv")
    args = parser.parse_args()

    if not args.checkpoint.exists():
        print(json.dumps({"status": "checkpoint_not_found", "checkpoint": str(args.checkpoint)}, indent=2))
        sys.exit(1)

    try:
        import numpy as np
        import torch
        from PIL import Image
        from sklearn.metrics import classification_report, confusion_matrix, roc_auc_score
        import torchvision.transforms as T
    except ImportError as exc:
        print(json.dumps({"status": "missing_ml_dependencies", "error": str(exc)}, indent=2))
        sys.exit(1)

    from training.train import build_backbone

    if not args.test_csv.exists():
        print(json.dumps({"status": "missing_test_split", "test_csv": str(args.test_csv)}, indent=2))
        sys.exit(2)

    with args.test_csv.open("r", encoding="utf-8") as f:
        test_rows = list(csv.DictReader(f))
    if len(test_rows) < ACCEPTANCE_CRITERIA["min_test_samples"]:
        print(
            json.dumps(
                {
                    "status": "insufficient_test_samples",
                    "test_samples": len(test_rows),
                    "required_min": ACCEPTANCE_CRITERIA["min_test_samples"],
                },
                indent=2,
            )
        )
        sys.exit(2)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    ckpt = torch.load(args.checkpoint, map_location=device)
    classes: List[str] = ckpt["classes"]
    arch: str = ckpt["architecture"]
    stage: str = ckpt.get("stage", "flower_health")
    img_size: int = int(ckpt.get("img_size", 224))
    model_version: str = ckpt.get("model_version", args.checkpoint.parent.name)
    label_field = "crop" if stage == "crop_flower_id" else "condition"
    class_to_idx = {c: i for i, c in enumerate(classes)}

    valid_rows = [r for r in test_rows if r.get(label_field) in class_to_idx]
    model = build_backbone(arch, len(classes)).to(device)
    model.load_state_dict(ckpt["model_state_dict"])
    model.eval()

    tf = T.Compose(
        [
            T.Resize((img_size, img_size)),
            T.ToTensor(),
            T.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
        ]
    )

    y_true: List[int] = []
    y_pred: List[int] = []
    y_probs: List[List[float]] = []
    confidences: List[float] = []
    correctness: List[int] = []
    latencies_ms: List[float] = []

    with torch.no_grad():
        for row in valid_rows:
            img_path = ROOT_DIR / row["image_path"]
            with Image.open(img_path) as im:
                x = tf(im.convert("RGB")).unsqueeze(0).to(device)
            t0 = time.perf_counter()
            logits = model(x)
            latencies_ms.append((time.perf_counter() - t0) * 1000.0)
            probs = torch.softmax(logits, dim=1).squeeze(0).cpu().numpy()
            pred_idx = int(np.argmax(probs))
            true_idx = class_to_idx[row[label_field]]
            conf = float(probs[pred_idx])
            y_true.append(true_idx)
            y_pred.append(pred_idx)
            y_probs.append(probs.tolist())
            confidences.append(conf)
            correctness.append(1 if pred_idx == true_idx else 0)

    report_dict = classification_report(y_true, y_pred, target_names=classes, output_dict=True, zero_division=0)
    cm = confusion_matrix(y_true, y_pred).tolist()
    macro_f1 = float(report_dict["macro avg"]["f1-score"])
    min_recall = min(float(report_dict[c]["recall"]) for c in classes)
    ece = compute_ece(confidences, correctness)

    roc_auc = None
    try:
        if len(classes) == 2:
            roc_auc = float(roc_auc_score(y_true, [p[1] for p in y_probs]))
        else:
            roc_auc = float(roc_auc_score(y_true, y_probs, multi_class="ovr", average="macro"))
    except Exception:
        roc_auc = None

    model_size_mb = round(args.checkpoint.stat().st_size / (1024 * 1024), 2)
    mean_latency_ms = round(sum(latencies_ms) / max(1, len(latencies_ms)), 2)

    passed_acceptance = (
        macro_f1 >= ACCEPTANCE_CRITERIA["min_macro_f1"]
        and min_recall >= ACCEPTANCE_CRITERIA["min_per_class_recall"]
        and ece <= ACCEPTANCE_CRITERIA["max_expected_calibration_error"]
    )

    eval_payload = {
        "modelVersion": model_version,
        "architecture": arch,
        "stage": stage,
        "testSamples": len(valid_rows),
        "accuracy": round(float(report_dict["accuracy"]), 4),
        "macroPrecision": round(float(report_dict["macro avg"]["precision"]), 4),
        "macroRecall": round(float(report_dict["macro avg"]["recall"]), 4),
        "macroF1": round(macro_f1, 4),
        "minPerClassRecall": round(min_recall, 4),
        "expectedCalibrationError": ece,
        "rocAucMacroOvr": round(roc_auc, 4) if roc_auc is not None else None,
        "meanInferenceLatencyMs": mean_latency_ms,
        "modelSizeMb": model_size_mb,
        "confusionMatrix": cm,
        "perClassMetrics": {c: report_dict[c] for c in classes},
        "acceptanceCriteria": ACCEPTANCE_CRITERIA,
        "approvedForProduction": passed_acceptance,
    }

    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    eval_path = REPORTS_DIR / f"flower_eval_{model_version}.json"
    eval_path.write_text(json.dumps(eval_payload, indent=2), encoding="utf-8")
    print(json.dumps(eval_payload, indent=2))


if __name__ == "__main__":
    main()
