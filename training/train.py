"""Configurable PyTorch transfer-learning training script for BloomGuard AI flower-health models.

Usage:
    python -m training.train --stage flower_health --arch efficientnet_b0 --epochs 25 --seed 42
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import random
import sys
import time
from collections import Counter
from pathlib import Path
from typing import Dict, List

ROOT_DIR = Path(__file__).resolve().parent.parent
SPLITS_DIR = ROOT_DIR / "datasets" / "splits"
MODELS_DIR = ROOT_DIR / "models" / "flower"

SUPPORTED_ARCHITECTURES = (
    "efficientnet_b0",
    "efficientnet_b2",
    "resnet50",
    "mobilenet_v3_large",
    "convnext_tiny",
)

SUPPORTED_STAGES = (
    "crop_flower_id",   # MODEL 1: Crop & flower identification
    "image_quality",    # MODEL 2: Image quality assessment
    "flower_health",    # MODEL 3: Flower health classification
    "symptom_cls",      # MODEL 4: Symptom classification & localisation
    "ood_detector",     # MODEL 5: Unknown / OOD rejection
)


def set_reproducible_seed(seed: int) -> None:
    random.seed(seed)
    os.environ["PYTHONHASHSEED"] = str(seed)
    import numpy as np
    import torch

    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def load_split_rows(split_csv: Path) -> List[Dict[str, str]]:
    if not split_csv.exists():
        return []
    with split_csv.open("r", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def build_backbone(arch: str, num_classes: int):
    import torch.nn as nn
    import torchvision.models as models

    if arch == "efficientnet_b0":
        m = models.efficientnet_b0(weights=models.EfficientNet_B0_Weights.DEFAULT)
        m.classifier[1] = nn.Linear(m.classifier[1].in_features, num_classes)
        return m
    if arch == "efficientnet_b2":
        m = models.efficientnet_b2(weights=models.EfficientNet_B2_Weights.DEFAULT)
        m.classifier[1] = nn.Linear(m.classifier[1].in_features, num_classes)
        return m
    if arch == "resnet50":
        m = models.resnet50(weights=models.ResNet50_Weights.DEFAULT)
        m.fc = nn.Linear(m.fc.in_features, num_classes)
        return m
    if arch == "mobilenet_v3_large":
        m = models.mobilenet_v3_large(weights=models.MobileNet_V3_Large_Weights.DEFAULT)
        m.classifier[3] = nn.Linear(m.classifier[3].in_features, num_classes)
        return m
    if arch == "convnext_tiny":
        m = models.convnext_tiny(weights=models.ConvNeXt_Tiny_Weights.DEFAULT)
        m.classifier[2] = nn.Linear(m.classifier[2].in_features, num_classes)
        return m
    raise ValueError(f"Unsupported architecture: {arch}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Train BloomGuard AI multi-stage flower vision model.")
    parser.add_argument("--stage", default="flower_health", choices=SUPPORTED_STAGES)
    parser.add_argument("--arch", default="efficientnet_b0", choices=SUPPORTED_ARCHITECTURES)
    parser.add_argument("--epochs", type=int, default=25)
    parser.add_argument("--batch-size", type=int, default=16)
    parser.add_argument("--lr", type=float, default=3e-4)
    parser.add_argument("--patience", type=int, default=6)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--img-size", type=int, default=224)
    parser.add_argument("--version", default=None, help="Explicit model version tag.")
    args = parser.parse_args()

    try:
        import torch
        import torch.nn as nn
        from PIL import Image
        from torch.utils.data import DataLoader, Dataset
        import torchvision.transforms as T
    except ImportError as exc:
        print(
            json.dumps(
                {
                    "status": "missing_ml_dependencies",
                    "error": str(exc),
                    "next_step": "Install PyTorch requirements with: pip install -r training/requirements.txt",
                },
                indent=2,
            )
        )
        sys.exit(1)

    train_rows = load_split_rows(SPLITS_DIR / "train.csv")
    val_rows = load_split_rows(SPLITS_DIR / "val.csv")
    if len(train_rows) < 20 or len(val_rows) < 5:
        print(
            json.dumps(
                {
                    "status": "insufficient_verified_training_data",
                    "train_samples": len(train_rows),
                    "val_samples": len(val_rows),
                    "message": "Aborted cleanly: verified flower dataset splits do not meet minimum sample threshold. Nothing fabricated.",
                },
                indent=2,
            )
        )
        sys.exit(2)

    set_reproducible_seed(args.seed)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    label_field = "crop" if args.stage == "crop_flower_id" else "condition"
    classes = sorted({r[label_field] for r in train_rows if r.get(label_field)})
    if len(classes) < 2:
        print(json.dumps({"status": "insufficient_classes", "classes": classes}, indent=2))
        sys.exit(2)

    class_to_idx = {c: i for i, c in enumerate(classes)}

    class SplitDataset(Dataset):
        def __init__(self, rows: List[Dict[str, str]], transform):
            self.rows = [r for r in rows if r.get(label_field) in class_to_idx]
            self.transform = transform

        def __len__(self) -> int:
            return len(self.rows)

        def __getitem__(self, idx: int):
            row = self.rows[idx]
            img_path = ROOT_DIR / row["image_path"]
            with Image.open(img_path) as im:
                tensor = self.transform(im.convert("RGB"))
            return tensor, class_to_idx[row[label_field]]

    train_tf = T.Compose(
        [
            T.RandomResizedCrop(args.img_size, scale=(0.75, 1.0)),
            T.RandomHorizontalFlip(),
            T.ColorJitter(brightness=0.15, contrast=0.15, saturation=0.12),
            T.ToTensor(),
            T.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
        ]
    )
    eval_tf = T.Compose(
        [
            T.Resize((args.img_size, args.img_size)),
            T.ToTensor(),
            T.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
        ]
    )

    train_ds = SplitDataset(train_rows, train_tf)
    val_ds = SplitDataset(val_rows, eval_tf)
    train_loader = DataLoader(train_ds, batch_size=args.batch_size, shuffle=True, num_workers=0)
    val_loader = DataLoader(val_ds, batch_size=args.batch_size, shuffle=False, num_workers=0)

    counts = Counter(r[label_field] for r in train_ds.rows)
    total = sum(counts.values())
    weights = torch.tensor(
        [total / (len(classes) * max(1, counts[c])) for c in classes],
        dtype=torch.float32,
        device=device,
    )

    model = build_backbone(args.arch, len(classes)).to(device)
    criterion = nn.CrossEntropyLoss(weight=weights)
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=1e-4)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=max(1, args.epochs))

    version_tag = args.version or f"bloomguard-{args.stage}-{args.arch}-v{int(time.time())}"
    out_dir = MODELS_DIR / version_tag
    out_dir.mkdir(parents=True, exist_ok=True)
    ckpt_path = out_dir / "checkpoint.pt"

    best_val_loss = float("inf")
    patience_counter = 0
    history = []

    for epoch in range(1, args.epochs + 1):
        model.train()
        train_loss = 0.0
        for x, y in train_loader:
            x, y = x.to(device), y.to(device)
            optimizer.zero_grad()
            logits = model(x)
            loss = criterion(logits, y)
            loss.backward()
            optimizer.step()
            train_loss += float(loss.item()) * x.size(0)
        scheduler.step()
        train_loss /= max(1, len(train_ds))

        model.eval()
        val_loss = 0.0
        correct = 0
        with torch.no_grad():
            for x, y in val_loader:
                x, y = x.to(device), y.to(device)
                logits = model(x)
                loss = criterion(logits, y)
                val_loss += float(loss.item()) * x.size(0)
                correct += int((logits.argmax(dim=1) == y).sum().item())
        val_loss /= max(1, len(val_ds))
        val_acc = correct / max(1, len(val_ds))

        history.append({"epoch": epoch, "train_loss": train_loss, "val_loss": val_loss, "val_acc": val_acc})
        print(f"Epoch {epoch}/{args.epochs} | train_loss={train_loss:.4f} | val_loss={val_loss:.4f} | val_acc={val_acc:.4f}")

        if val_loss < best_val_loss:
            best_val_loss = val_loss
            patience_counter = 0
            torch.save(
                {
                    "model_state_dict": model.state_dict(),
                    "architecture": args.arch,
                    "stage": args.stage,
                    "classes": classes,
                    "img_size": args.img_size,
                    "model_version": version_tag,
                },
                ckpt_path,
            )
        else:
            patience_counter += 1
            if patience_counter >= args.patience:
                print(f"Early stopping triggered at epoch {epoch}.")
                break

    experiment_meta = {
        "modelVersion": version_tag,
        "stage": args.stage,
        "architecture": args.arch,
        "seed": args.seed,
        "device": str(device),
        "classes": classes,
        "supportedCrops": sorted({r["crop"].lower() for r in train_ds.rows if r.get("crop")}),
        "trainSamples": len(train_ds),
        "valSamples": len(val_ds),
        "bestValLoss": best_val_loss,
        "checkpointPath": str(ckpt_path.relative_to(ROOT_DIR)),
        "approvedForProduction": False,
        "history": history,
    }
    (out_dir / "experiment_config.json").write_text(json.dumps(experiment_meta, indent=2), encoding="utf-8")
    print(f"Training completed. Checkpoint saved to {ckpt_path} (awaiting independent test evaluation).")


if __name__ == "__main__":
    main()
