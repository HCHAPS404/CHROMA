"""Índice heurístico de patrón compatible (Ciclo 0, sin etiquetas, SIN CALIBRAR).

Codifica de forma explícita y auditable lo que describen la propuesta y la literatura sobre el
lote de coca visto a 10 m: pequeño, de borde irregular, encajado en el bosque y abierto hace poco,
con vegetación activa. No es una probabilidad: es un puntaje en [0, 1] que ordena dónde mirar.
En el Ciclo 1 estas reglas pasan a ser rasgos de un clasificador entrenado con etiquetas, y este
índice queda como línea de base («reglas», método 1 de la propuesta).

Lección de la primera corrida (29-nov): en el frente de deforestación del Catatumbo, «distancia a
pérdida reciente», «distancia al bosque» y «NDVI de cultivo» valen casi 1 en todos los lotes y no
discriminan. Por eso se usan fracciones dentro del lote y contacto real con el bosque, y la
vegetación actúa como filtro multiplicativo y no como sumando.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

PESOS = {
    "tamano": 0.25,         # 0,25–2 ha: rango típico (el lote medio del censo es 1,27 ha)
    "irregularidad": 0.20,
    "bosque": 0.30,         # fracción del borde del lote en contacto con bosque
    "apertura": 0.25,       # fracción del lote deforestada en los últimos años (claro nuevo)
}

DESCRIPCION = {
    "tamano": "1 entre 0,25 y 2 ha; decae linealmente hasta 0 en 6 ha",
    "irregularidad": "1 − (rectangularidad − 0,5)/0,4, recortado a [0, 1]",
    "bosque": "fracción del borde del lote que toca bosque (×1,5, máx. 1)",
    "apertura": "fracción del lote con pérdida de bosque reciente (×2, máx. 1)",
    "vegetacion": "filtro: triangular en NDVI medio (0 en 0,30; 1 entre 0,50 y 0,85; 0 en 0,92)",
}


def componentes(df: pd.DataFrame) -> pd.DataFrame:
    a = df["area_ha"].to_numpy()
    tam = np.where(a <= 2, 1.0, np.clip((6 - a) / 4, 0, 1))
    tam = np.where(a < 0.25, 0.5, tam)
    irr = np.clip(1 - (df["rectangularidad"].to_numpy() - 0.5) / 0.4, 0, 1)
    bos = np.clip(df["contacto_bosque"].to_numpy() * 1.5, 0, 1)
    ape = np.clip(df["frac_perdida_reciente"].to_numpy() * 2, 0, 1)
    veg = np.interp(df["ndvi_media"].to_numpy(), [0.30, 0.50, 0.85, 0.92], [0, 1, 1, 0])
    return pd.DataFrame({"c_tamano": tam, "c_irregularidad": irr, "c_bosque": bos, "c_apertura": ape,
                         "c_vegetacion": veg}, index=df.index)


PESOS_OCULTAMIENTO = {"adentro": 0.30, "tamano": 0.15, "bosque": 0.20, "acceso": 0.10, "apertura": 0.15, "pendiente": 0.10}

DESCRIPCION_OCULTAMIENTO = {
    "adentro": "distancia al paisaje abierto principal (zonas sin bosque ≥ 50 ha) / 300 m",
    "tamano": "1 entre 0,25 y 2 ha; decae hasta 0 en 6 ha",
    "bosque": "fracción del borde que toca bosque (×1,5)",
    "acceso": "distancia a vía o río de OpenStreetMap / 1,5 km (OSM incompleto: peso bajo)",
    "apertura": "fracción del lote deforestada recientemente (×2)",
    "pendiente": "triangular: 0 en 0°, 1 entre 5° y 25°, 0,4 en 40°",
}


def ocultamiento(df: pd.DataFrame) -> pd.DataFrame:
    """Índice de propensión a ocultamiento: media geométrica ponderada de componentes en [0, 1].

    La media geométrica exige que se cumplan varios criterios a la vez (un claro grande junto a la
    vía no es «oculto» aunque esté pegado al bosque). Es un mapa de dónde mirar, no de qué hay.
    """
    a = df["area_ha"].to_numpy()
    c = pd.DataFrame(index=df.index)
    c["o_adentro"] = np.clip(df["dist_abierto_m"].to_numpy() / 300, 0, 1)
    c["o_tamano"] = np.where(a < 0.25, 0.5, np.where(a <= 2, 1.0, np.clip((6 - a) / 4, 0, 1)))
    c["o_bosque"] = np.clip(df["contacto_bosque"].to_numpy() * 1.5, 0, 1)
    c["o_acceso"] = np.clip(df["dist_via_m"].to_numpy() / 1500, 0, 1)
    c["o_apertura"] = np.clip(df["frac_perdida_reciente"].to_numpy() * 2, 0, 1)
    c["o_pendiente"] = np.interp(df["pendiente_deg"].to_numpy(), [0, 5, 25, 40], [0, 1, 1, 0.4])
    log = sum(w * np.log(c[f"o_{k}"] + 0.05) for k, w in PESOS_OCULTAMIENTO.items())
    c["ocultamiento"] = np.clip((np.exp(log) - 0.05) / 0.95, 0, 1)
    return c


def indice(df: pd.DataFrame) -> pd.Series:
    c = componentes(df)
    s = sum(PESOS[k] * c[f"c_{k}"] for k in PESOS) * c["c_vegetacion"]
    return s.clip(0, 1).rename("indice")
