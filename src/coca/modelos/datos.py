"""Conjunto de entrenamiento: rasgos por objeto + etiqueta de consenso + diseño muestral.

Consenso por objeto: una lectura → esa; varias → mayoría; empate → la de certeza alta; empate
persistente → «incierto». «no_lote» e «incierto» no entran al entrenamiento de la capa 2.
"""

from __future__ import annotations

import json
from collections import Counter
from pathlib import Path

import numpy as np
import pandas as pd

from .. import config
from ..config import ajustes
from ..etiquetado.almacen import Etiqueta
from ..pdi import fenologia as FEN
from ..pdi import textura_hr as TEX

CLASES_ENTRENO = ["bloque", "pasto", "mixto", "coca"]

FAMILIAS: dict[str, list[str]] = {
    "espectral": ["ndvi_media", "ndmi_media", "frac_dosel", "frac_suelo", "frac_cultivo", "frac_mezcla"],
    "fenologia": ["ndvi_amp", "ndvi_min"],
    "radar": ["vh_media_db", "vhvv_media_db"],
    "forma": ["area_ha", "perimetro_m", "compacidad", "rectangularidad", "excentricidad", "solidez",
              *[f"hu{i}" for i in range(1, 8)], "hough_concentracion"],
    "textura": ["glcm_contraste", "glcm_homogeneidad", "glcm_energia", "glcm_correlacion"],
    "contexto": ["contacto_bosque", "dist_bosque_m", "dist_bosque_media_m", "frac_perdida_reciente",
                 "dist_perdida_reciente_m", "pendiente_deg", "elevacion_m", "dist_abierto_m", "dist_via_m"],
    "embedding": [f"emb_{i:02d}" for i in range(64)],
    "fenologia_t": list(FEN.COLUMNAS),  # forma de la serie temporal (S2 y S1 bimestrales)
    "textura_hr": list(TEX.COLUMNAS),  # 75 rasgos de textura en imagen de muy alta resolución (Esri, ~0,6 m/px)
}


#: Familias disponibles pero fuera del modelo por defecto: probadas con región fuera y no mejoran (README, «alternativas»).
OPCIONALES = {"fenologia_t"}


def columnas(familias: list[str] | None = None) -> list[str]:
    fams = familias or [f for f in FAMILIAS if f not in OPCIONALES]
    return [c for f in fams for c in FAMILIAS[f]]


def para_modelo(etiquetas: list[Etiqueta], excluir: tuple[str, ...] = ()) -> list[Etiqueta]:
    """Lecturas a ciegas y arbitrajes, sin las personas excluidas (comparación por prefijo del nombre, sin mayúsculas)."""
    fuera = tuple(x.lower() for x in excluir if x)
    return [e for e in etiquetas if e.modo in ("ciego", "arbitraje") and not (fuera and e.anotador.strip().lower().startswith(fuera))]


def consenso(etiquetas: list[Etiqueta]) -> pd.DataFrame:
    """Clase de consenso por lote. Un arbitraje (decisión conjunta de la sesión de revisión) manda sobre las lecturas."""
    grupos: dict[tuple[str, int], list[Etiqueta]] = {}
    for e in etiquetas:
        grupos.setdefault((e.ventana, e.objeto_id), []).append(e)
    filas = []
    for (v, i), es in grupos.items():
        arbitrajes = sorted((e for e in es if e.modo == "arbitraje"), key=lambda e: e.creado)
        if arbitrajes:
            filas.append({"ventana": v, "objeto_id": i, "clase": arbitrajes[-1].clase, "lecturas": len(es),
                          "certeza_baja": False})
            continue
        es = [e for e in es if e.modo == "ciego"]
        votos = Counter(e.clase for e in es)
        top = votos.most_common()
        if len(top) == 1 or top[0][1] > top[1][1]:
            clase = top[0][0]
        else:
            altas = Counter(e.clase for e in es if e.certeza == "alta").most_common()
            clase = altas[0][0] if altas and (len(altas) == 1 or altas[0][1] > altas[1][1]) else "incierto"
        filas.append({"ventana": v, "objeto_id": i, "clase": clase, "lecturas": len(es),
                      "certeza_baja": any(e.certeza == "baja" for e in es)})
    return pd.DataFrame(filas)


def textura(ciclo: str, ventana: str) -> pd.DataFrame | None:
    """Rasgos de textura en alta resolución por objeto (``rasgos.parquet`` de ``coca patrones``; no depende del agrupamiento)."""
    ruta = ajustes().runs / ciclo / "patrones" / "rasgos.parquet"
    if not ruta.exists():
        return None
    t = pd.read_parquet(ruta, columns=["ventana", "objeto_id", *TEX.COLUMNAS])
    t = t[t["ventana"] == ventana].drop(columns="ventana").drop_duplicates("objeto_id")
    return t.set_index("objeto_id") if len(t) else None


def objetos(ciclo: str, ventana: str) -> pd.DataFrame:
    df = pd.read_parquet(ajustes().runs / ciclo / ventana / "objetos.parquet")
    tex = textura(ciclo, ventana)
    if tex is not None:
        df = df.join(tex, how="left")
    df = FEN.derivar(df)
    df["ventana"] = ventana
    cfg = config.ventana(ventana)
    df["region"] = cfg.region
    df["rol"] = cfg.rol
    # Bloques espaciales de 1 km (100 px): unidad de partición para la validación cruzada
    df["bloque"] = (ventana + ":" + (df["centro_fila"] // 100).astype(int).astype(str) + "-"
                    + (df["centro_col"] // 100).astype(int).astype(str))
    return df.reset_index().rename(columns={"id": "objeto_id"})


def muestra(ciclo: str, ventana: str) -> pd.DataFrame:
    ruta = ajustes().runs / ciclo / ventana / "muestra.json"
    return pd.DataFrame(json.loads(ruta.read_text(encoding="utf-8"))["objetos"])


def conjunto(ciclo: str, ventanas: list[str], etiquetas: list[Etiqueta]) -> pd.DataFrame:
    """Objetos etiquetados con sus rasgos, su clase de consenso y su estrato/peso muestral."""
    cons = consenso(etiquetas)
    partes = []
    for v in ventanas:
        o = objetos(ciclo, v)
        m = muestra(ciclo, v)[["objeto_id", "estrato", "N_h", "peso", "doble"]]
        c = cons[cons["ventana"] == v].drop(columns="ventana")
        partes.append(o.merge(m, on="objeto_id", how="inner").merge(c, on="objeto_id", how="inner"))
    df = pd.concat(partes, ignore_index=True) if partes else pd.DataFrame()
    return df


def leer_jsonl(ruta: Path) -> list[Etiqueta]:
    return [Etiqueta.model_validate_json(l) for l in ruta.read_text(encoding="utf-8").splitlines() if l.strip()]


def sinteticas(ciclo: str, ventanas: list[str], semilla: int = 0) -> list[Etiqueta]:
    """Etiquetas SINTÉTICAS para probar la mecánica del entrenamiento. Nunca se usan para reportar.

    Se derivan de rasgos reales con ruido (para que haya señal aprendible pero imperfecta).
    """
    rng = np.random.default_rng(semilla)
    out = []
    for v in ventanas:
        o = objetos(ciclo, v).set_index("objeto_id")
        m = muestra(ciclo, v)
        for _, fila in m.iterrows():
            r = o.loc[fila["objeto_id"]]
            if config.ventana(v).rol == "control":
                clase = "pasto" if r["ndvi_media"] < 0.65 else "bloque"
            elif r["indice"] >= 0.72 and rng.random() < 0.75:
                clase = "coca"
            elif r["rectangularidad"] >= 0.68 and r["area_ha"] > 1:
                clase = "bloque"
            elif r["glcm_contraste"] > o["glcm_contraste"].median():
                clase = "mixto"
            else:
                clase = "pasto"
            if rng.random() < 0.12:
                clase = rng.choice(CLASES_ENTRENO + ["incierto"])
            lectores = ["sint_a", "sint_b"] if fila["doble"] else ["sint_a"]
            for j, a in enumerate(lectores):
                c = clase if j == 0 or rng.random() > 0.15 else rng.choice(CLASES_ENTRENO)
                out.append(Etiqueta(ventana=v, objeto_id=int(fila["objeto_id"]), anotador=a, clase=str(c),
                                    segundos=float(rng.uniform(6, 20))))
    return out
