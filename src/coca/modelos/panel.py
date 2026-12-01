"""Panel de validación: reúne en un solo archivo (``runs/<ciclo>/panel_validacion.json``) lo que la aplicación muestra.

Combina la prueba externa del modelo congelado, la región fuera, la tarea binaria «textura fina», el acuerdo entre personas y la
tabla de alternativas probadas. Todo sale de artefactos ya calculados; este módulo no entrena nada.
"""

from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path

from ..config import ajustes

# Experimentos de comparación, tal como se midieron (región fuera, F1 macro medio por región salvo que se diga otra cosa).
# Se conservan como registro: cada fila indica con qué datos se midió para que nadie la compare con otra condición.
ALTERNATIVAS = [
    {"id": "rf", "nombre": "Random forest", "familia": "modelo", "resultado": "F1 0,38 (8 ventanas)",
     "veredicto": "base", "detalle": "200 árboles, clases balanceadas, rasgos a nivel de lote."},
    {"id": "xgb", "nombre": "XGBoost", "familia": "modelo", "resultado": "F1 0,40 (8 ventanas)",
     "veredicto": "base", "detalle": "300 árboles, profundidad 6, pesos por clase."},
    {"id": "ens", "nombre": "Ensamble RF + XGBoost + MLP", "familia": "modelo", "resultado": "F1 0,36–0,41 según la corrida",
     "veredicto": "base", "detalle": "Promedio de probabilidades; es el modelo congelado v0."},
    {"id": "lineal", "nombre": "Regresión logística regularizada", "familia": "modelo",
     "resultado": "AUC binario 0,72 (el mejor); 4 clases F1 0,35",
     "veredicto": "mejor en binario", "detalle": "C = 0,01. Gana en «textura fina» contra el resto y pierde en cuatro clases (medido con 1.159 lotes)."},
    {"id": "estables", "nombre": "15 rasgos estables entre regiones + lineal", "familia": "rasgos", "resultado": "AUC binario 0,70",
     "veredicto": "casi igual con 10 veces menos rasgos",
     "detalle": "Rasgos con el mismo signo en todas las ventanas de entrenamiento, elegidos sin mirar la región de prueba."},
    {"id": "plantilla", "nombre": "Correspondencia con plantilla de copas (imagen de 0,6 m)", "familia": "rasgos",
     "resultado": "Densidad de copas por hectárea: AUC medio 0,68 por sí sola (sobre 0,5 en 7 de 8 ventanas; 0,48 en Control C); añadida al modelo, AUC binario 0,68 → 0,70 y cuatro clases 0,40 → 0,37",
     "veredicto": "señal propia, mejora marginal",
     "detalle": "Sombrero mexicano a tres tamaños dentro del lote. Detecta grano de textura, no plantas individuales (Nyquist)."},
    {"id": "fenologia", "nombre": "Fenología (35 rasgos de la serie temporal)", "familia": "rasgos",
     "resultado": "RF 0,364 → 0,316 al añadirla (4 ventanas)", "veredicto": "descartada",
     "detalle": "Con composiciones bimestrales no se resuelve un ciclo de cosecha de 40–70 días."},
    {"id": "swir", "nombre": "SWIR (B12, B11) y red-edge por lote", "familia": "rasgos", "resultado": "0,395 → 0,382–0,403 (8 ventanas, referencia anterior)",
     "veredicto": "sin efecto", "detalle": "Pista de una tesis de la Universidad Nacional; las diferencias caen dentro del ruido."},
    {"id": "emb_resnet", "nombre": "Embeddings ResNet-50 (ImageNet) de la imagen de 0,6 m", "familia": "profundo",
     "resultado": "F1 0,25 frente a 0,39 de XGBoost (4 ventanas)", "veredicto": "descartada",
     "detalle": "Regresión logística sobre 64 componentes principales; combinada con XGBoost tampoco mejora."},
    {"id": "norm", "nombre": "Normalización de rasgos por ventana", "familia": "preprocesamiento",
     "resultado": "RF 0,400 → 0,358; XGBoost 0,387 → 0,314 (corrida con 705 lotes)", "veredicto": "empeora",
     "detalle": "Mediana/IQR con todos los lotes de cada ventana."},
    {"id": "amazoncrime", "nombre": "AmazonCRIME (detector externo de «cultivos ilícitos»)", "familia": "datos externos",
     "resultado": "F1 0,81 en sus datos; AUC 0,55 contra nuestras etiquetas", "veredicto": "no coincide",
     "detalle": "3.000 recortes Sentinel-2 de 2,5 km; la clase no es coca demostrada y la reflectancia es de otro nivel (L1C)."},
]


def _f(x: float, d: int = 2) -> str:
    return f"{x:.{d}f}".replace(".", ",")


def _alternativas(loro: dict | None, binaria: dict | None, plantilla: dict | None) -> list[dict]:
    """Copia de ALTERNATIVAS con las cifras de los experimentos vigentes leídas de sus archivos (las demás son históricas)."""
    alt = [dict(a) for a in ALTERNATIVAS]
    por_id = {a["id"]: a for a in alt}
    if loro:
        n = sum(x["n"] for x in loro["modelos"]["rf"]["por_region"].values())
        for t in ("rf", "xgb", "ens"):
            if t in loro["modelos"]:
                por_id[t]["resultado"] = f"F1 macro medio por región {_f(loro['modelos'][t]['f1_macro_medio'], 3)} (región fuera, {n} lotes)"
    if binaria:
        am = binaria["auc_medio"]
        por_id["lineal"]["resultado"] = (f"AUC binario {_f(am['lr_todo'])} (el más alto; XGBoost {_f(am['xgb_todo'])}); "
                                         "en cuatro clases rinde menos que los árboles")
        por_id["estables"]["resultado"] = f"AUC binario {_f(am['estables_lr'])} con 15 rasgos"
    if plantilla:
        u, b, c = plantilla["auc_univariado"]["pl_dens_ha_r20"], plantilla["binaria"], plantilla["cuatro_clases"]
        por_id["plantilla"]["resultado"] = (
            f"Densidad de copas por hectárea: AUC medio {_f(u)} por sí sola (bajo 0,5 en Control C); añadida al modelo, "
            f"AUC binario {_f(b['base'])} → {_f(b['base + plantilla'])} y cuatro clases (XGBoost) "
            f"{_f(c['base']['xgb'], 3)} → {_f(c['base + plantilla']['xgb'], 3)}")
    return alt


def _leer(ruta: Path) -> dict | None:
    return json.loads(ruta.read_text(encoding="utf-8")) if ruta.exists() else None


def construir(ciclo: str, etiquetas: list) -> Path:
    from ..etiquetado.rutas import acuerdo_por_parejas
    from . import datos as D

    raiz = ajustes().runs / ciclo
    ext, loro, binaria, amazon, anidada, plantilla = (_leer(raiz / f) for f in (
        "prueba_externa.json", "loro.json", "binaria.json", "amazoncrime.json", "modelos/anidada.json", "plantilla.json"))
    ciegas = [e for e in etiquetas if e.modo == "ciego"]
    parejas, kappa, acuerdo, n_pares = acuerdo_por_parejas(ciegas)
    por_anotador: dict[str, int] = {}
    for e in ciegas:
        por_anotador[e.anotador.strip().lower()] = por_anotador.get(e.anotador.strip().lower(), 0) + 1
    cons = D.consenso(D.para_modelo(etiquetas))
    panel = {
        "generado": datetime.now().isoformat(timespec="seconds"), "ciclo": ciclo,
        "etiquetas": {
            "lecturas": len(ciegas), "arbitrajes": sum(e.modo == "arbitraje" for e in etiquetas), "lotes": int(len(cons)),
            "por_anotador": por_anotador, "kappa": kappa, "acuerdo": acuerdo, "pares": n_pares,
            "parejas": [{"a": p.a, "b": p.b, "n": p.n, "kappa": p.kappa, "acuerdo": p.acuerdo} for p in parejas],
        },
        "prueba_externa": None if not ext else {
            "modelo": ext["modelo"], "n_etiquetas": ext["n_etiquetas_prueba"], "ventanas": ext["ventanas_prueba"],
            "global": {k: ext["global"].get(k) for k in ("n", "f1_macro", "exactitud", "kappa", "trivial", "ic95", "f1_por_clase", "ponderadas")},
            "por_ventana": {v: {k: m.get(k) for k in ("n", "f1_macro", "exactitud", "trivial")} for v, m in ext["por_ventana"].items()},
            "clases": ext["clases"], "matriz": ext["matriz"], "control": ext.get("control"),
            "precision_top": ext.get("precision_top"),
        },
        "region_fuera": None if not loro else {
            "regiones": loro["regiones"],
            "modelos": {t: {"f1_macro_medio": m["f1_macro_medio"], "agrupado": {k: m["agrupado"].get(k) for k in ("f1_macro", "exactitud", "kappa", "n")},
                            "por_region": {r: {k: x.get(k) for k in ("n", "f1_macro", "exactitud", "trivial")} for r, x in m["por_region"].items()}}
                        for t, m in loro["modelos"].items()},
        },
        "binaria": binaria,
        "externo": None if not amazon else {"nombre": "AmazonCRIME", "exactitud_cv": amazon["exactitud_cv"], "f1_macro_cv": amazon["f1_macro_cv"],
                                            "por_ventana": amazon["por_ventana"], "auc_agrupado": amazon["auc_agrupado"]},
        "anidada": anidada,
        "alternativas": _alternativas(loro, binaria, plantilla),
        "limites": [
            "Las clases son texturas visuales leídas por tres personas; «textura fina» no es coca confirmada.",
            "No existe verdad de terreno: ningún número de esta pantalla mide detección de coca.",
            "El acuerdo entre personas fija el techo realista: un modelo no puede coincidir con la referencia más que ellas entre sí.",
            "Con 100–400 lotes por región, diferencias de ±0,05 en F1 entre corridas están dentro del ruido.",
        ],
    }
    destino = raiz / "panel_validacion.json"
    destino.write_text(json.dumps(panel, ensure_ascii=False, indent=1), encoding="utf-8")
    return destino
