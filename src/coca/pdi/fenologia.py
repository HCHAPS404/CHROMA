"""Rasgos fenológicos por lote a partir de las 6 composiciones bimestrales de Sentinel-2 y Sentinel-1.

Motivo (hipótesis a probar, no un resultado): un arbusto perenne con cosecha de hoja cada 45–60 días debería mostrar una
serie de tiempo más estable que un cultivo de ciclo corto y más variable en el follaje que un pasto o un bosque. Con
composiciones bimestrales solo se resuelve ese orden de magnitud, por eso se miden estadísticos simples y robustos de la
forma de la serie y se deja que la validación (región fuera) diga si aportan.

Para cada índice (NDVI, NDRE, NDMI, VH y VH−VV, en dB) se calculan: desviación, rango, salto máximo entre periodos
consecutivos, número de cambios de sentido, momento del mínimo y del máximo (0–1) y autocorrelación a un periodo.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

T = 6
INDICES = ("ndvi", "ndre", "ndmi", "vh", "vhvv")
ESTADISTICOS = ("std", "rango", "salto", "oscil", "t_min", "t_max", "auto1")
COLUMNAS = [f"fen_{i}_{s}" for i in INDICES for s in ESTADISTICOS]


def _nd(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    return (a - b) / np.where((a + b) == 0, np.nan, a + b)


def series(df: pd.DataFrame) -> dict[str, np.ndarray]:
    """(N, T) por índice; NaN donde falta el periodo."""
    def m(banda: str) -> np.ndarray:
        return np.stack([df.get(f"t{t}_{banda}", pd.Series(np.nan, index=df.index)).to_numpy(dtype=float) for t in range(T)], axis=1)

    b8, b4, b5, b8a, b11, vh, vv = m("B8"), m("B4"), m("B5"), m("B8A"), m("B11"), m("VH"), m("VV")
    return {"ndvi": _nd(b8, b4), "ndre": _nd(b8a, b5), "ndmi": _nd(b8, b11), "vh": vh, "vhvv": vh - vv}


def _estadisticos(x: np.ndarray) -> dict[str, np.ndarray]:
    n = x.shape[0]
    out = {k: np.full(n, np.nan) for k in ESTADISTICOS}
    for i in range(n):
        v = x[i]
        ok = ~np.isnan(v)
        if ok.sum() < 4:
            continue
        w = v[ok]
        d = np.diff(w)
        r = w.max() - w.min()
        out["std"][i] = w.std()
        out["rango"][i] = r
        out["salto"][i] = np.abs(d).max()
        umbral = 0.1 * r if r > 0 else np.inf
        s = np.sign(d[np.abs(d) > umbral])
        out["oscil"][i] = float((s[1:] != s[:-1]).sum()) if len(s) > 1 else 0.0
        out["t_min"][i] = np.flatnonzero(ok)[w.argmin()] / (T - 1)
        out["t_max"][i] = np.flatnonzero(ok)[w.argmax()] / (T - 1)
        c = w - w.mean()
        den = (c**2).sum()
        out["auto1"][i] = float((c[1:] * c[:-1]).sum() / den) if den > 0 else 0.0
    return out


def derivar(df: pd.DataFrame) -> pd.DataFrame:
    """Añade las columnas ``fen_*`` (si ya existen, no las recalcula)."""
    if COLUMNAS[0] in df.columns:
        return df
    nuevas = {}
    for idx, x in series(df).items():
        for s, v in _estadisticos(x).items():
            nuevas[f"fen_{idx}_{s}"] = v
    return pd.concat([df, pd.DataFrame(nuevas, index=df.index)], axis=1)
