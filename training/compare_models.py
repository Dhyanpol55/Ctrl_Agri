"""Compare candidate trained flower models fairly against independent test metrics & acceptance gates.

Usage:
    python -m training.compare_models [--promote-best]
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Dict, List

ROOT_DIR = Path(__file__).resolve().parent.parent
REPORTS_DIR = ROOT_DIR / "reports"
FLOWER_MODELS_DIR = ROOT_DIR / "models" / "flower"


def load_eval_reports() -> List[Dict[str, Any]]:
    if not REPORTS_DIR.exists():
        return []
    reports = []
    for path in sorted(REPORTS_DIR.glob("flower_eval_*.json")):
        try:
            reports.append(json.loads(path.read_text(encoding="utf-8")))
        except Exception:
            continue
    return reports


def main() -> None:
    parser = argparse.ArgumentParser(description="Compare evaluated BloomGuard flower candidate models.")
    parser.add_argument(
        "--promote-best",
        action="store_true",
        help="Write models/flower/model_manifest.json ONLY if a candidate passed all acceptance gates.",
    )
    args = parser.parse_args()

    reports = load_eval_reports()
    if not reports:
        summary = {
            "status": "no_evaluation_reports",
            "message": "No reports/flower_eval_*.json found. Run training.train and training.evaluate on verified data first.",
            "candidates": [],
        }
        print(json.dumps(summary, indent=2))
        return

    ranked = sorted(
        reports,
        key=lambda r: (
            bool(r.get("approvedForProduction")),
            float(r.get("macroF1", 0.0)),
            -float(r.get("expectedCalibrationError", 1.0)),
        ),
        reverse=True,
    )

    out_json = REPORTS_DIR / "flower_model_comparison.json"
    out_md = REPORTS_DIR / "flower_model_comparison.md"
    out_json.write_text(json.dumps({"rankedCandidates": ranked}, indent=2), encoding="utf-8")

    lines = [
        "# Flower Health Candidate Model Comparison",
        "",
        "| Model Version | Arch | Test Samples | Macro F1 | Min Class Recall | ECE | Latency (ms) | Size (MB) | Approved |",
        "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |",
    ]
    for r in ranked:
        lines.append(
            f"| `{r.get('modelVersion')}` | {r.get('architecture')} | {r.get('testSamples')} | "
            f"{r.get('macroF1')} | {r.get('minPerClassRecall')} | {r.get('expectedCalibrationError')} | "
            f"{r.get('meanInferenceLatencyMs')} | {r.get('modelSizeMb')} | {r.get('approvedForProduction')} |"
        )
    out_md.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(out_md.read_text(encoding="utf-8"))

    best = ranked[0]
    if args.promote_best and best.get("approvedForProduction"):
        exp_cfg_path = FLOWER_MODELS_DIR / str(best["modelVersion"]) / "experiment_config.json"
        exp_cfg = json.loads(exp_cfg_path.read_text(encoding="utf-8")) if exp_cfg_path.exists() else {}
        manifest = {
            "modelVersion": best["modelVersion"],
            "architecture": best["architecture"],
            "stage": best["stage"],
            "checkpointPath": exp_cfg.get("checkpointPath", f"models/flower/{best['modelVersion']}/checkpoint.pt"),
            "supportedCrops": exp_cfg.get("supportedCrops", []),
            "approvedForProduction": True,
            "macroF1": best["macroF1"],
            "expectedCalibrationError": best["expectedCalibrationError"],
        }
        FLOWER_MODELS_DIR.mkdir(parents=True, exist_ok=True)
        (FLOWER_MODELS_DIR / "model_manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
        print(f"Promoted {best['modelVersion']} to models/flower/model_manifest.json")
    elif args.promote_best:
        print("No candidate met all production acceptance gates; models/flower/model_manifest.json was NOT promoted.")


if __name__ == "__main__":
    main()
