"""Embeddings profundos preentrenados (ImageNet) de los recortes de alta resolución, por lote.

Salida: <runs>/c0/patrones/emb_hr_<modelo>.parquet con columnas ventana, objeto_id, e000...  (2048 para resnet50).
Uso: python scripts/emb_hr.py [--modelo resnet50|convnext_tiny] [--ventanas a,b]
"""
from __future__ import annotations

import argparse
import sys
import time

import numpy as np
import pandas as pd
import torch
import torchvision.models as M
from PIL import Image

from coca.config import ajustes
from coca.ingesta import alta_res as AR

sys.stdout.reconfigure(encoding="utf-8")
ap = argparse.ArgumentParser()
ap.add_argument("--modelo", default="resnet50")
ap.add_argument("--ventanas", default="catatumbo_a,catatumbo_b,putumayo_a,control_a,narino_a,cauca_a,control_b,control_c")
a = ap.parse_args()
torch.set_num_threads(8)
if a.modelo == "resnet50":
    m = M.resnet50(weights=M.ResNet50_Weights.IMAGENET1K_V2); m.fc = torch.nn.Identity()
else:
    m = M.convnext_tiny(weights=M.ConvNeXt_Tiny_Weights.IMAGENET1K_V1); m.classifier[2] = torch.nn.Identity()
m.eval()
mu = torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1)
sd = torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1)
destino = ajustes().runs / "c0" / "patrones" / f"emb_hr_{a.modelo}.parquet"
previo = pd.read_parquet(destino) if destino.exists() else None
partes = [previo[~previo["ventana"].isin(a.ventanas.split(","))]] if previo is not None else []
for v in a.ventanas.split(","):
    ids = sorted(int(p.stem) for p in (ajustes().data / "alta_res" / v).glob("*.jpg"))
    t0, feats = time.time(), []
    for i in range(0, len(ids), 32):
        lote = np.stack([np.asarray(Image.fromarray(AR.cargar(v, k)).resize((224, 224), Image.BILINEAR)) for k in ids[i:i + 32]])
        x = (torch.tensor(lote).permute(0, 3, 1, 2).float() / 255 - mu) / sd
        with torch.no_grad():
            f = (m(x) + m(torch.flip(x, dims=[3]))) / 2
        feats.append(f.numpy())
    F = np.concatenate(feats)
    d = pd.DataFrame(F, columns=[f"e{j:04d}" for j in range(F.shape[1])]); d.insert(0, "objeto_id", ids); d.insert(0, "ventana", v)
    partes.append(d)
    pd.concat(partes, ignore_index=True).to_parquet(destino)
    print(f"{v}: {len(ids)} recortes en {time.time()-t0:.0f}s", flush=True)
