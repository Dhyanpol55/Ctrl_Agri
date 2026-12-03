"""PyTorch SpeciesClassification training, taxonomic label smoothing, balanced sampling,
multi-crop TTA, Detection+Classification PredictMode, and ONNX export pipeline.

Ported and modernized for PyTorch >= 2.2 from microsoft/SpeciesClassification:
  - PyTorchClassification/criterions.py (KLDivLoss2, BCEWithLogitsLoss2)
  - PyTorchClassification/data_loader.py (BalancedClassSampler / DistributedBalancedSampler)
  - PyTorchClassification/onnx_export.py (ModelWrapper normalizing uint8 [0..255] -> [-1, 1] + softmax)
  - DetectionClassificationAPI/api.py (PredictMode: classifyOnly, classifyUsingDetect, classifyAndDetect)
"""

from __future__ import annotations

import csv
import math
from enum import Enum
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import torch
import torch.nn as nn
import torch.nn.functional as F
from torch.utils.data import Sampler


class PredictMode(str, Enum):
    classifyOnly = "classifyOnly"
    classifyUsingDetect = "classifyUsingDetect"
    classifyAndDetect = "classifyAndDetect"


class KLDivLoss2(nn.Module):
    """KL divergence loss applying log_softmax to logits before comparing against smoothed targets."""

    def __init__(self, reduction: str = "none") -> None:
        super().__init__()
        self.reduction = reduction

    def forward(self, logits: torch.Tensor, target: torch.Tensor) -> torch.Tensor:
        return F.kl_div(
            F.log_softmax(logits, dim=1).double(),
            target.double(),
            reduction=self.reduction,
        ).sum(1).mean()


class BCEWithLogitsLoss2(nn.Module):
    """One-vs-all binary cross-entropy loss with optional background class calibration."""

    def __init__(self, weight: Optional[torch.Tensor] = None, pos_weight: Optional[torch.Tensor] = None) -> None:
        super().__init__()
        self.register_buffer("weight", weight)
        self.register_buffer("pos_weight", pos_weight)

    def forward(self, logits: torch.Tensor, target: torch.Tensor) -> torch.Tensor:
        w = self.weight.double() if self.weight is not None else None
        pw = self.pos_weight.double() if self.pos_weight is not None else None
        return F.binary_cross_entropy_with_logits(
            logits.double(),
            target.double(),
            weight=w,
            pos_weight=pw,
            reduction="none",
        ).sum(1).mean()


class BalancedClassSampler(Sampler[int]):
    """Class-balanced sampler matching DistributedBalancedSampler in microsoft/SpeciesClassification."""

    def __init__(self, class_indices: Sequence[int], num_samples: Optional[int] = None, seed: int = 42) -> None:
        super().__init__()
        self.class_to_indices: Dict[int, List[int]] = {}
        for idx, cls in enumerate(class_indices):
            self.class_to_indices.setdefault(int(cls), []).append(idx)
        self.classes = sorted(self.class_to_indices.keys())
        self.num_samples = num_samples or len(class_indices)
        self.seed = seed

    def __iter__(self):
        rng = torch.Generator().manual_seed(self.seed)
        out: List[int] = []
        while len(out) < self.num_samples:
            cls = self.classes[int(torch.randint(len(self.classes), (1,), generator=rng).item())]
            pool = self.class_to_indices[cls]
            pick = pool[int(torch.randint(len(pool), (1,), generator=rng).item())]
            out.append(pick)
        return iter(out)

    def __len__(self) -> int:
        return self.num_samples


def load_taxonomy_csv(taxa_csv_path: Path) -> Dict[str, Dict[str, str]]:
    """Load Latin <-> common mapping from datasets/metadata/species_taxonomy.csv."""
    mapping: Dict[str, Dict[str, str]] = {}
    if not taxa_csv_path.exists():
        return mapping
    with taxa_csv_path.open("r", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            sci = (row.get("scientificName") or "").strip()
            if sci:
                mapping[sci.lower()] = row
    return mapping


def build_taxonomic_smoothed_target(
    target_idx: int,
    class_scientific_names: Sequence[str],
    taxonomy_map: Dict[str, Dict[str, str]],
    label_smoothing: float = 0.1,
) -> torch.Tensor:
    """Distribute label smoothing mass preferentially to sibling species sharing genus or family."""
    n = len(class_scientific_names)
    target = torch.zeros(n, dtype=torch.float64)
    if n == 0:
        return target
    eps = max(0.0, min(0.5, float(label_smoothing)))
    if eps == 0.0:
        target[target_idx] = 1.0
        return target

    t_row = taxonomy_map.get(class_scientific_names[target_idx].lower(), {})
    t_parent = t_row.get("parentNameUsageID", "")
    weights: List[float] = []
    for idx, sci in enumerate(class_scientific_names):
        if idx == target_idx:
            weights.append(0.0)
            continue
        c_row = taxonomy_map.get(sci.lower(), {})
        if t_parent and c_row.get("parentNameUsageID", "") == t_parent:
            weights.append(4.0)
        else:
            weights.append(1.0)

    w_sum = sum(weights) or 1.0
    for idx, w in enumerate(weights):
        target[idx] = (1.0 - eps) if idx == target_idx else (eps * w) / w_sum
    return target


class ONNXExportWrapper(nn.Module):
    """Port of PyTorchClassification/onnx_export.py ModelWrapper for uint8 -> [-1,1] + softmax ONNX export."""

    def __init__(self, backbone: nn.Module, mean: float = 0.5, std: float = 0.5) -> None:
        super().__init__()
        self.backbone = backbone
        self.register_buffer("max_val", torch.tensor([255.0]))
        self.register_buffer("mean", torch.tensor([mean]))
        self.register_buffer("std", torch.tensor([std]))
        self.softmax = nn.Softmax(dim=1)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x = (x / self.max_val - self.mean) / self.std
        logits = self.backbone(x)
        return self.softmax(logits)


def export_species_model_to_onnx(
    backbone: nn.Module,
    image_size: int,
    output_onnx_path: Path,
) -> Path:
    backbone.eval()
    wrapper = ONNXExportWrapper(backbone)
    dummy = torch.randn(1, 3, image_size, image_size)
    output_onnx_path.parent.mkdir(parents=True, exist_ok=True)
    torch.onnx.export(wrapper, dummy, str(output_onnx_path), opset_version=17)
    return output_onnx_path
