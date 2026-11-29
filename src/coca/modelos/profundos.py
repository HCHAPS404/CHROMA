"""Modelos profundos (semanas 14–16 del temario): ResNet-18 por transferencia y transformer temporal.

ResNet-18 (método 5 de la propuesta): parche de 32×32 px (320 m) centrado en el objeto con tres
canales —NDVI medio, amplitud del NDVI y VH— llevado a 224×224 por interpolación bilineal. El cuerpo
preentrenado en ImageNet permanece fijo; se entrena solo la capa final. Aumento de datos: 4 giros de
90° × volteo = 8 vistas por objeto (en entrenamiento como muestras; en prueba se promedian).

Transformer temporal (propio): por objeto, la secuencia de T periodos × 12 rasgos (10 bandas S2 + VV +
VH). Codificación posicional sinusoidal por DÍA DEL AÑO del centro del periodo, de modo que el mismo
modelo acepta compuestos bimestrales (T = 6) y trimestrales (T = 4, Putumayo) con máscara de relleno.
"""

from __future__ import annotations

import math

import numpy as np
import pandas as pd
import torch
from torch import nn

from ..config import ajustes
from ..ingesta.gee import BANDAS_S2

torch.set_num_threads(6)
LADO = 32
T_MAX = 6
RASGOS_T = [*BANDAS_S2, "VV", "VH"]


# ============================================================================ ResNet-18
def _parches(ventana: str, ciclo: str, filas: np.ndarray, cols: np.ndarray) -> np.ndarray:
    r = np.load(ajustes().runs / ciclo / ventana / "rasters.npz")
    capas = [np.nan_to_num(r[k].astype("float32")) for k in ("ndvi_media", "ndvi_amp", "vh_media")]
    # Normalización por canal (z) con estadísticas de la ventana
    capas = [(c - c.mean()) / (c.std() + 1e-6) for c in capas]
    pila = np.stack(capas)
    m = LADO // 2
    pila = np.pad(pila, ((0, 0), (m, m), (m, m)), mode="reflect")
    out = np.empty((len(filas), 3, LADO, LADO), dtype="float32")
    for i, (f, c) in enumerate(zip(filas, cols, strict=True)):
        f_, c_ = int(round(f)) + m, int(round(c)) + m
        out[i] = pila[:, f_ - m:f_ + m, c_ - m:c_ + m]
    return out


def _vistas(x: torch.Tensor) -> list[torch.Tensor]:
    v = []
    for k in range(4):
        r = torch.rot90(x, k, dims=(2, 3))
        v += [r, torch.flip(r, dims=(3,))]
    return v


_red = None


def _cuerpo():
    global _red
    if _red is None:
        from torchvision.models import ResNet18_Weights, resnet18

        red = resnet18(weights=ResNet18_Weights.IMAGENET1K_V1)
        red.fc = nn.Identity()
        red.eval()
        for p in red.parameters():
            p.requires_grad_(False)
        _red = red
    return _red


def caracteristicas_resnet(df: pd.DataFrame, ciclo_rasters: str = "c0") -> np.ndarray:
    """(N, 8, 512): rasgos del cuerpo fijo para las 8 vistas de cada objeto. En caché por ventana."""
    out = np.zeros((len(df), 8, 512), dtype="float32")
    for v, g in df.groupby("ventana"):
        cache = ajustes().runs / ciclo_rasters / v / "resnet18.npz"
        tabla = {}
        if cache.exists():
            z = np.load(cache)
            tabla = dict(zip(z["ids"].tolist(), z["f"], strict=True))
        faltan = [i for i in g["objeto_id"].tolist() if i not in tabla]
        if faltan:
            todos = pd.read_parquet(ajustes().runs / ciclo_rasters / v / "objetos.parquet")
            todos = todos.reset_index().rename(columns={"id": "objeto_id"})
            sel = todos[todos["objeto_id"].isin(faltan)]
            x = torch.from_numpy(_parches(v, ciclo_rasters, sel["centro_fila"].to_numpy(), sel["centro_col"].to_numpy()))
            red = _cuerpo()
            feats = []
            with torch.no_grad():
                for i in range(0, len(x), 64):
                    lote = nn.functional.interpolate(x[i:i + 64], size=224, mode="bilinear", align_corners=False)
                    feats.append(torch.stack([red(vista) for vista in _vistas(lote)], dim=1).numpy())
            nuevos = np.concatenate(feats)
            tabla.update(dict(zip(sel["objeto_id"].tolist(), nuevos, strict=True)))
            ids = np.array(list(tabla))
            np.savez_compressed(cache, ids=ids, f=np.stack([tabla[i] for i in ids]))
        idx = np.flatnonzero((df["ventana"] == v).to_numpy())
        out[idx] = np.stack([tabla[i] for i in g["objeto_id"].tolist()])
    return out


# ============================================================================ Transformer temporal
def _doy_centros(n: int) -> np.ndarray:
    paso = 365 / n
    return np.array([paso * (i + 0.5) for i in range(n)])


def secuencias(df: pd.DataFrame) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """(N, T_MAX, 12) valores, (N, T_MAX) día del año, (N, T_MAX) máscara de relleno (True = vacío)."""
    n = len(df)
    x = np.zeros((n, T_MAX, len(RASGOS_T)), dtype="float32")
    doy = np.zeros((n, T_MAX), dtype="float32")
    vacio = np.ones((n, T_MAX), dtype=bool)
    for i, (_, f) in enumerate(df.iterrows()):
        t_n = int(f.get("n_periodos", T_MAX) or T_MAX)
        doy[i, :t_n] = _doy_centros(t_n)
        vacio[i, :t_n] = False
        for t in range(t_n):
            x[i, t] = [f.get(f"t{t}_{r}", np.nan) for r in RASGOS_T]
    return np.nan_to_num(x), doy, vacio


class Codificador(nn.Module):
    def __init__(self, n_rasgos: int, n_clases: int, d: int = 64, capas: int = 2, cabezas: int = 4):
        super().__init__()
        self.entrada = nn.Linear(n_rasgos, d)
        self.cls = nn.Parameter(torch.zeros(1, 1, d))
        capa = nn.TransformerEncoderLayer(d, cabezas, dim_feedforward=2 * d, dropout=0.1, batch_first=True)
        self.encoder = nn.TransformerEncoder(capa, capas)
        self.salida = nn.Sequential(nn.LayerNorm(d), nn.Linear(d, n_clases))
        self.d = d

    def posicional(self, doy: torch.Tensor) -> torch.Tensor:
        i = torch.arange(self.d // 2, device=doy.device)
        frec = torch.exp(-math.log(10000.0) * 2 * i / self.d)
        ang = (doy.unsqueeze(-1) / 365.0 * 2 * math.pi * 10) * frec
        return torch.cat([torch.sin(ang), torch.cos(ang)], dim=-1)

    def forward(self, x, doy, vacio):
        h = self.entrada(x) + self.posicional(doy)
        cls = self.cls.expand(x.shape[0], -1, -1)
        h = torch.cat([cls, h], dim=1)
        m = torch.cat([torch.zeros(x.shape[0], 1, dtype=torch.bool), vacio], dim=1)
        h = self.encoder(h, src_key_padding_mask=m)
        return self.salida(h[:, 0])


def _pesos(yi: np.ndarray, k: int) -> torch.Tensor:
    cuenta = np.bincount(yi, minlength=k).astype("float32")
    return torch.tensor(len(yi) / (k * np.maximum(cuenta, 1)))


def entrenar_transformer(x, doy, vacio, yi, k, semilla=0, epocas=200):
    torch.manual_seed(semilla)
    rng = np.random.default_rng(semilla)
    n = len(yi)
    val = rng.choice(n, size=max(int(0.15 * n), k), replace=False)
    tr = np.setdiff1d(np.arange(n), val)
    mu = x[tr][~vacio[tr]].mean(axis=0)
    sd = x[tr][~vacio[tr]].std(axis=0) + 1e-6
    xn = torch.tensor((x - mu) / sd * (~vacio)[..., None])
    d_t, v_t, y_t = torch.tensor(doy), torch.tensor(vacio), torch.tensor(yi)
    modelo = Codificador(x.shape[2], k)
    opt = torch.optim.AdamW(modelo.parameters(), lr=1e-3, weight_decay=1e-2)
    perdida = nn.CrossEntropyLoss(weight=_pesos(yi[tr], k))
    mejor, estado, paciencia = 1e9, None, 0
    for _ in range(epocas):
        modelo.train()
        for lote in np.array_split(rng.permutation(tr), max(1, len(tr) // 64)):
            opt.zero_grad()
            perdida(modelo(xn[lote], d_t[lote], v_t[lote]), y_t[lote]).backward()
            opt.step()
        modelo.eval()
        with torch.no_grad():
            pv = perdida(modelo(xn[val], d_t[val], v_t[val]), y_t[val]).item()
        if pv < mejor - 1e-4:
            mejor, estado, paciencia = pv, {k_: v.clone() for k_, v in modelo.state_dict().items()}, 0
        else:
            paciencia += 1
            if paciencia >= 25:
                break
    modelo.load_state_dict(estado)
    modelo.eval()
    return modelo, mu, sd


def entrenar_cabeza(f: np.ndarray, yi: np.ndarray, k: int, semilla: int = 0, epocas: int = 120) -> nn.Module:
    """Capa final lineal sobre rasgos fijos de ResNet-18; cada una de las 8 vistas es una muestra."""
    torch.manual_seed(semilla)
    x = torch.tensor(f.reshape(-1, f.shape[-1]))
    y = torch.tensor(np.repeat(yi, f.shape[1]))
    cabeza = nn.Sequential(nn.Dropout(0.2), nn.Linear(f.shape[-1], k))
    opt = torch.optim.Adam(cabeza.parameters(), lr=1e-3, weight_decay=1e-3)
    perdida = nn.CrossEntropyLoss(weight=_pesos(yi, k))
    rng = np.random.default_rng(semilla)
    for _ in range(epocas):
        cabeza.train()
        for lote in np.array_split(rng.permutation(len(y)), max(1, len(y) // 256)):
            opt.zero_grad()
            perdida(cabeza(x[lote]), y[lote]).backward()
            opt.step()
    cabeza.eval()
    return cabeza
