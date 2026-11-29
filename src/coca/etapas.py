"""Registro de etapas: cada paso del pipeline deja vistas, parámetros, métricas y tiempo.

La app recorre este registro para mostrar «las etapas aplicadas». Las vistas se guardan
como PNG con el mismo estilo, de modo que cualquier etapa se puede comparar antes/después.
"""

from __future__ import annotations

import time
from contextlib import contextmanager
from pathlib import Path

import numpy as np
from PIL import Image

from .manifiesto import Etapa, Histograma, Vista


class Registro:
    def __init__(self, raiz: Path):
        self.raiz = raiz
        self.etapas: list[Etapa] = []
        (raiz / "etapas").mkdir(parents=True, exist_ok=True)

    @contextmanager
    def etapa(self, id: str, titulo: str, grupo: str, tema: str, semana: list[int], descripcion: str,
              formula: str | None = None):
        e = Etapa(id=id, orden=len(self.etapas) + 1, titulo=titulo, grupo=grupo, tema_temario=tema,
                  semana=semana, descripcion=descripcion, formula=formula)
        t0 = time.perf_counter()
        ctx = _Contexto(self, e)
        yield ctx
        e.duracion_s = round(time.perf_counter() - t0, 2)
        self.etapas.append(e)


class _Contexto:
    def __init__(self, reg: Registro, e: Etapa):
        self.reg = reg
        self.e = e

    def param(self, **kw):
        for k, v in kw.items():
            self.e.parametros[k] = _escalar(v)

    def metrica(self, **kw):
        for k, v in kw.items():
            self.e.metricas[k] = _escalar(v)

    def vista(self, id: str, titulo: str, rgb: np.ndarray, rol: str = "salida", descripcion: str | None = None):
        """Guarda una vista (H×W×3 u H×W×4 uint8) en etapas/<etapa>/<id>.png."""
        rel = Path("etapas") / self.e.id / f"{id}.png"
        ruta = self.reg.raiz / rel
        ruta.parent.mkdir(parents=True, exist_ok=True)
        Image.fromarray(rgb).save(ruta, optimize=True)
        self.e.vistas.append(Vista(id=id, titulo=titulo, archivo=rel.as_posix(), rol=rol, descripcion=descripcion))

    def figura(self, id: str, titulo: str, fig, descripcion: str | None = None):
        rel = Path("etapas") / self.e.id / f"{id}.png"
        ruta = self.reg.raiz / rel
        ruta.parent.mkdir(parents=True, exist_ok=True)
        fig.savefig(ruta, dpi=150, facecolor=fig.get_facecolor(), bbox_inches="tight")
        import matplotlib.pyplot as plt

        plt.close(fig)
        self.e.vistas.append(Vista(id=id, titulo=titulo, archivo=rel.as_posix(), rol="figura", descripcion=descripcion))

    def histograma(self, etiqueta: str, valores: np.ndarray, bins: int = 64, rango=None,
                   umbral: float | None = None, umbral_etiqueta: str | None = None):
        v = valores[np.isfinite(valores)]
        conteos, bordes = np.histogram(v, bins=bins, range=rango)
        self.e.histogramas.append(Histograma(
            etiqueta=etiqueta, bordes=[round(float(b), 5) for b in bordes], conteos=[int(c) for c in conteos],
            umbral=None if umbral is None else round(float(umbral), 5), umbral_etiqueta=umbral_etiqueta,
        ))


def _escalar(v):
    if isinstance(v, (np.floating,)):
        return round(float(v), 6)
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, (np.bool_,)):
        return bool(v)
    if isinstance(v, float):
        return round(v, 6)
    if isinstance(v, (list, tuple)):
        return ", ".join(str(_escalar(x)) for x in v)
    return v
