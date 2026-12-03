"""Compute per-class precision, recall, zero-prediction alerts, and top confusion pairs from a confusion matrix.

Ported from microsoft/SpeciesClassification/AnalyzePredictions/precision_and_recall_from_cm.py.

Usage:
    python -m training.analyze_confusion_matrix --cm conf_val_unnormalized.csv --classes classlist.txt
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Dict, List

import numpy as np


def analyze_confusion_matrix_np(cm: np.ndarray, classnames: List[str]) -> Dict[str, Any]:
    if cm.ndim != 2 or cm.shape[0] != cm.shape[1] or cm.shape[0] != len(classnames):
        raise ValueError("Confusion matrix must be square with dimensions matching classnames.")

    predictions_per_class = np.sum(cm, axis=0)
    samples_per_class = np.sum(cm, axis=1)
    diag = np.diag(cm)

    precision = np.divide(diag, predictions_per_class, out=np.zeros_like(diag, dtype=float), where=predictions_per_class > 0)
    recall = np.divide(diag, samples_per_class, out=np.zeros_like(diag, dtype=float), where=samples_per_class > 0)

    col_sums = np.where(predictions_per_class > 0, predictions_per_class, 1)
    cm_normalized = cm / col_sums
    np.fill_diagonal(cm_normalized, 0.0)

    largest_confusions = np.argsort(-cm_normalized.ravel())[:10]
    top_confusions = []
    for ind in largest_confusions:
        r, c = np.unravel_index(ind, cm_normalized.shape)
        rate = float(cm_normalized.ravel()[ind])
        if rate <= 0:
            break
        top_confusions.append({
            "actual_class": classnames[int(r)],
            "predicted_class": classnames[int(c)],
            "confusion_rate": round(rate, 4),
            "count": int(cm[int(r), int(c)]),
        })

    return {
        "never_predicted_classes": [classnames[i] for i, p in enumerate(predictions_per_class) if p == 0],
        "low_recall_classes": [
            {"class": classnames[i], "recall": round(float(rec), 4)}
            for i, rec in enumerate(recall)
            if rec < 0.5
        ],
        "macro_precision": round(float(np.mean(precision)), 6),
        "macro_recall": round(float(np.mean(recall)), 6),
        "top_confusions": top_confusions,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Analyze precision, recall, and top confusions from confusion matrix CSV.")
    parser.add_argument("--cm", type=Path, required=True, help="Path to unnormalized confusion matrix CSV.")
    parser.add_argument("--classes", type=Path, required=True, help="Path to class list text file (one class per line).")
    args = parser.parse_args()

    cm = np.loadtxt(args.cm, delimiter=",")
    classnames = [line.strip() for line in args.classes.read_text(encoding="utf-8").splitlines() if line.strip()]
    report = analyze_confusion_matrix_np(cm, classnames)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
