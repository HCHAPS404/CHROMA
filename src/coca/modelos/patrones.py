"""Descubrimiento de patrones de textura en imagen de muy alta resolución.

Flujo (el humano interviene solo donde el análisis duda):
  1. extraer   75 rasgos de textura por lote (+ 512 de una ResNet-18 preentrenada como segunda mirada)
  2. probar    varias representaciones (manual, cnn, ambas) y varios k: silueta + estabilidad por remuestreo
  3. agrupar   K-medias en la representación ganadora; los grupos se numeran por tamaño
  4. explicar  rasgos que más separan cada grupo, en palabras, y sus PROTOTIPOS (los 8 lotes más típicos y
               diversos): lo que el humano compara para decidir
  5. rarezas   lotes lejos de su grupo o entre dos grupos: la cola de revisión humana
  6. validar   contra las etiquetas humanas a ciegas (validación cruzada por bloques espaciales)
"""

from __future__ import annotations

import json
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime

import geopandas as gpd
import numpy as np
import pandas as pd
from rich.console import Console
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from sklearn.feature_selection import f_classif
from sklearn.metrics import adjusted_rand_score, silhouette_score

from ..config import ajustes
from ..ingesta import alta_res as A
from ..manifiesto import (
    GrupoPatron,
    PrototipoPatron,
    PruebaRepresentacion,
    RasgoClave,
    RasgoGlobal,
    ResultadoPatrones,
)
from ..pdi import textura_hr as T

con = Console()
SEMILLA = 0

TITULOS = {
    "verde_cromatico": "Verdor", "brillo_medio": "Brillo medio", "brillo_desv": "Variación de brillo",
    "saturacion": "Saturación del color", "matiz": "Matiz", "dif_brillo_vecindario": "Brillo frente al vecino",
    "dif_verde_vecindario": "Verdor frente al vecino", "dif_saturacion_vecindario": "Saturación frente al vecino",
    "desv_local": "Variación local (grano)", "gradiente": "Cambios bruscos de tono", "laplaciano_var": "Detalle fino",
    "densidad_bordes": "Bordes internos", "fft_periodicidad": "Repetición regular (Fourier)",
    "fft_razon_alta_baja": "Detalle fino vs formas grandes", "fft_planitud": "Planitud del espectro",
    "fft_banda_muy_baja": "Fourier · manchas grandes", "fft_banda_baja": "Fourier · manchas medianas",
    "fft_banda_media": "Fourier · grano medio", "fft_banda_alta": "Fourier · grano fino",
    "fft_concentracion_angular": "Dirección dominante", "copas_por_ha": "Copas por hectárea",
    "copas_tamano_medio_m": "Tamaño de copa", "copas_tamano_desv_m": "Dispersión del tamaño de copa",
    "sombra_fraccion": "Sombra", "manchas_oscuras_por_ha": "Manchas oscuras por hectárea",
}
FRASES = {
    "verde_cromatico": ("más verde", "menos verde (más café o gris)"),
    "brillo_medio": ("más claro", "más oscuro"),
    "brillo_desv": ("con mucha variación de brillo adentro", "de brillo parejo"),
    "saturacion": ("de colores más intensos", "de colores apagados"),
    "dif_brillo_vecindario": ("más claro que lo que lo rodea", "más oscuro que lo que lo rodea"),
    "dif_verde_vecindario": ("más verde que lo que lo rodea", "menos verde que lo que lo rodea"),
    "dif_saturacion_vecindario": ("más intenso que lo que lo rodea", "más apagado que lo que lo rodea"),
    "desv_local": ("de grano grueso y variable", "de superficie lisa"),
    "gradiente": ("con muchos cambios bruscos de tono", "con cambios suaves de tono"),
    "laplaciano_var": ("con mucho detalle fino", "sin detalle fino"),
    "densidad_bordes": ("con muchos bordes internos", "con pocos bordes internos"),
    "fft_periodicidad": ("con patrón repetido regular (hileras o cuadrícula)", "sin repetición regular"),
    "fft_razon_alta_baja": ("dominado por detalle fino", "dominado por formas grandes"),
    "fft_concentracion_angular": ("con líneas en una dirección dominante", "sin dirección dominante"),
    "fft_banda_muy_baja": ("con grandes manchas de tono (variación lenta)", "sin grandes manchas de tono"),
    "fft_banda_baja": ("con manchas medianas de tono", "sin manchas medianas de tono"),
    "fft_banda_media": ("con textura de grano medio", "sin textura de grano medio"),
    "fft_banda_alta": ("con textura de grano muy fino", "sin textura de grano muy fino"),
    "fft_planitud": ("con energía repartida en todas las escalas (aspecto de ruido)", "con energía concentrada en pocas escalas"),
    "copas_por_ha": ("con muchas copas pequeñas por hectárea", "con pocas copas"),
    "copas_tamano_medio_m": ("de copas grandes", "de copas pequeñas"),
    "sombra_fraccion": ("con bastante sombra", "casi sin sombra"),
    "manchas_oscuras_por_ha": ("con muchas manchas oscuras", "con pocas manchas oscuras"),
}


def titulo(r: str) -> str:
    if r in TITULOS:
        return TITULOS[r]
    if r.startswith("glcm_"):
        _, p, d = r.split("_")
        return f"Textura GLCM · {p} a {d} px"
    if r.startswith("lbp"):
        return f"Patrón local {r}"
    if r.startswith("gabor"):
        return f"Energía Gabor {r[6:]}"
    return r.replace("_", " ").capitalize()


def frase(r: str, alto: bool) -> str:
    if r in FRASES:
        return FRASES[r][0 if alto else 1]
    if r.startswith("glcm_contraste"):
        return "con alto contraste entre píxeles vecinos" if alto else "con poco contraste entre píxeles vecinos"
    if r.startswith("glcm_homogeneidad") or r.startswith("glcm_energia"):
        return "de textura uniforme" if alto else "de textura heterogénea"
    if r.startswith("glcm_correlacion"):
        return "con estructura espacial marcada" if alto else "con estructura espacial débil"
    if r.startswith("gabor"):
        return "con mucha energía en este tamaño de grano" if alto else "con poca energía en este tamaño de grano"
    return ("alto en " if alto else "bajo en ") + titulo(r).lower()


# ============================================================================ 1. extracción
def _uno(args) -> dict:
    v, i, geom, x0, y0, m_px = args
    try:
        img = A.cargar(v, i)
        r = T.rasgos(img, A.mascara(geom, x0, y0), m_px)
    except Exception:
        r = {c: np.nan for c in T.COLUMNAS}
    return {"ventana": v, "objeto_id": i, **r}


def extraer(ciclo: str, ventanas: list[str], workers: int = 3) -> pd.DataFrame:
    carpeta = ajustes().runs / ciclo / "patrones"
    carpeta.mkdir(parents=True, exist_ok=True)
    ruta = carpeta / "rasgos.parquet"
    previo = pd.read_parquet(ruta) if ruta.exists() else pd.DataFrame()
    hechos = set(zip(previo["ventana"], previo["objeto_id"], strict=True)) if len(previo) else set()
    meta = pd.read_parquet(ajustes().data / "alta_res" / "meta.parquet")
    tareas = []
    for v in ventanas:
        geo = gpd.read_file(ajustes().runs / ciclo / v / "vectores" / "objetos.geojson").set_index("id")
        m = meta[meta["ventana"] == v].set_index("objeto_id")
        for i, g in geo.geometry.items():
            if (v, int(i)) in hechos or int(i) not in m.index:
                continue
            tareas.append((v, int(i), g, float(m.loc[i, "x0"]), float(m.loc[i, "y0"]), float(m.loc[i, "m_por_px"])))
    con.print(f"Rasgos de textura: {len(tareas)} lotes por calcular ({len(hechos)} ya en caché)")
    if tareas:
        with ProcessPoolExecutor(max_workers=workers) as ex:
            filas = list(ex.map(_uno, tareas, chunksize=8))
        previo = pd.concat([previo, pd.DataFrame(filas)], ignore_index=True)
        previo.to_parquet(ruta)
    return previo


def embedding_cnn(ciclo: str, claves: list[tuple[str, int]]) -> np.ndarray:
    """ResNet-18 (ImageNet, cuerpo fijo) sobre el lote recortado: exterior rellenado con el color medio."""
    import torch
    import torch.nn.functional as F

    from . import profundos as P

    ruta = ajustes().runs / ciclo / "patrones" / "cnn.npz"
    previo = {}
    if ruta.exists():
        z = np.load(ruta, allow_pickle=True)
        previo = {(v, int(i)): f for (v, i), f in zip(z["claves"].tolist(), z["f"], strict=True)}
    pend = [k for k in claves if k not in previo]
    if pend:
        meta = pd.read_parquet(ajustes().data / "alta_res" / "meta.parquet").set_index(["ventana", "objeto_id"])
        geos = {v: gpd.read_file(ajustes().runs / ciclo / v / "vectores" / "objetos.geojson").set_index("id")
                for v in {k[0] for k in pend}}
        red = P._cuerpo()
        media = torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1)
        desv = torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1)
        lote, ids = [], []

        def vaciar():
            x = (torch.stack(lote) - media) / desv
            with torch.no_grad():
                f = red(x).numpy()
            for k, fv in zip(ids, f, strict=True):
                previo[k] = fv
            lote.clear()
            ids.clear()

        for v, i in pend:
            m = meta.loc[(v, i)]
            img = A.cargar(v, i).astype("float32") / 255
            mask = A.mascara(geos[v].geometry[i], m["x0"], m["y0"])
            if mask.sum() < 40:
                previo[(v, i)] = np.full(512, np.nan, dtype="float32")
                continue
            img[~mask] = img[mask].mean(axis=0)
            ys, xs = np.where(mask)
            lado = max(ys.max() - ys.min(), xs.max() - xs.min()) + 8
            cy, cx = (ys.min() + ys.max()) // 2, (xs.min() + xs.max()) // 2
            y0, x0 = max(cy - lado // 2, 0), max(cx - lado // 2, 0)
            rec = img[y0:y0 + lado, x0:x0 + lado]
            t = torch.from_numpy(rec).permute(2, 0, 1).unsqueeze(0)
            lote.append(F.interpolate(t, size=224, mode="bilinear", align_corners=False)[0])
            ids.append((v, i))
            if len(lote) == 32:
                vaciar()
        if lote:
            vaciar()
        claves_g = [list(k) for k in previo]
        np.savez_compressed(ruta, claves=np.array(claves_g, dtype=object), f=np.stack([previo[tuple(k)] for k in claves_g]))
    return np.stack([previo[k] for k in claves])


# ============================================================================ 2–3. representaciones y pruebas
def _robusta(X: np.ndarray) -> np.ndarray:
    med = np.nanmedian(X, axis=0)
    iqr = np.nanpercentile(X, 75, axis=0) - np.nanpercentile(X, 25, axis=0)
    iqr = np.where(iqr < 1e-9, np.nanstd(X, axis=0) + 1e-9, iqr)
    Z = np.clip((X - med) / iqr, -6, 6)
    return np.where(np.isfinite(Z), Z, 0.0)


def representaciones(Xm: np.ndarray, Xc: np.ndarray | None) -> dict[str, np.ndarray]:
    Zm = _robusta(Xm)
    pm = PCA(n_components=0.95, random_state=SEMILLA).fit_transform(Zm)
    reps = {"manual": pm}
    if Xc is not None:
        c = Xc / (np.linalg.norm(Xc, axis=1, keepdims=True) + 1e-9)
        pc = PCA(n_components=20, random_state=SEMILLA).fit_transform(c)
        reps["cnn"] = pc
        # misma varianza total para que ninguna mirada domine
        reps["ambas"] = np.hstack([pm / np.sqrt(pm.var(axis=0).sum()), pc / np.sqrt(pc.var(axis=0).sum())])
    return reps


def _estabilidad(X: np.ndarray, k: int, repeticiones: int = 5) -> float:
    rng = np.random.default_rng(SEMILLA)
    aris = []
    for _ in range(repeticiones):
        n = len(X)
        a, b = rng.choice(n, int(0.8 * n), replace=False), rng.choice(n, int(0.8 * n), replace=False)
        ka = KMeans(k, n_init=3, random_state=int(rng.integers(1e6))).fit(X[a])
        kb = KMeans(k, n_init=3, random_state=int(rng.integers(1e6))).fit(X[b])
        aris.append(adjusted_rand_score(ka.predict(X), kb.predict(X)))
    return float(np.mean(aris))


def probar(reps: dict[str, np.ndarray], ks=range(4, 13)) -> list[PruebaRepresentacion]:
    out = []
    for nombre, X in reps.items():
        for k in ks:
            km = KMeans(k, n_init=5, random_state=SEMILLA).fit(X)
            sil = float(silhouette_score(X, km.labels_))
            est = _estabilidad(X, k)
            out.append(PruebaRepresentacion(representacion=nombre, k=k, silueta=sil, estabilidad=est,
                                            puntaje=0.5 * (sil + 1) / 2 + 0.5 * est))
            con.print(f"  prueba {nombre:7s} k={k:2d} silueta {sil:6.3f} estabilidad {est:5.3f}")
    return out


# ============================================================================ 4–5. grupos, prototipos y rarezas
def _prototipos(X: np.ndarray, idx: np.ndarray, d1: np.ndarray, n: int = 8) -> list[int]:
    """Los más típicos, pero diversos: muestreo de punto más lejano entre el 40 % más cercano al centro."""
    orden = idx[np.argsort(d1[idx])]
    cand = orden[: max(12, int(0.4 * len(orden)))]
    elegidos = [cand[0]]
    while len(elegidos) < min(n, len(cand)):
        d = np.min(np.linalg.norm(X[cand][:, None, :] - X[elegidos][None, :, :], axis=2), axis=1)
        d[np.isin(cand, elegidos)] = -1
        elegidos.append(cand[int(np.argmax(d))])
    return elegidos


def agrupar(df: pd.DataFrame, Xm: np.ndarray, X: np.ndarray, k: int) -> tuple[pd.DataFrame, np.ndarray, list]:
    km = KMeans(k, n_init=20, random_state=SEMILLA).fit(X)
    dist = np.linalg.norm(X[:, None, :] - km.cluster_centers_[None, :, :], axis=2)
    orden_tam = np.argsort(-np.bincount(km.labels_, minlength=k))
    renum = {int(c): i + 1 for i, c in enumerate(orden_tam)}
    lab = np.array([renum[int(c)] for c in km.labels_])
    dist = dist[:, orden_tam]
    d_sort = np.sort(dist, axis=1)
    d1, d2 = d_sort[:, 0], d_sort[:, 1]
    vecino = np.argsort(dist, axis=1)[:, 1] + 1
    med = {g: np.median(d1[lab == g]) for g in range(1, k + 1)}
    rareza = d1 / np.array([med[g] for g in lab])
    margen = (d2 - d1) / (d2 + 1e-9)
    out = df[["ventana", "objeto_id"]].copy()
    out["grupo"], out["grupo_vecino"] = lab, vecino
    out["distancia"], out["rareza"], out["margen"] = d1, rareza, margen
    # estandarizado para describir grupos
    Z = _robusta(Xm)
    return out, Z, [dist, lab, d1]


def explicar(df: pd.DataFrame, Z: np.ndarray, X: np.ndarray, dist, lab, d1, columnas: list[str],
             mapeo: dict[int, str] | None = None) -> list[GrupoPatron]:
    grupos = []
    k = int(lab.max())
    for g in range(1, k + 1):
        dentro = lab == g
        n = int(dentro.sum())
        mu_i, mu_o = Z[dentro].mean(axis=0), Z[~dentro].mean(axis=0)
        sd = np.sqrt((Z[dentro].var(axis=0) * dentro.sum() + Z[~dentro].var(axis=0) * (~dentro).sum()) / len(Z)) + 1e-9
        d = (mu_i - mu_o) / sd
        # Descripción legible: sin Gabor ni LBP (no tienen traducción útil), frases distintas, máx. 2 por familia
        claves, usadas, frases_vistas = [], {}, set()
        for j in np.argsort(-np.abs(d)):
            fam = T.FAMILIA_DE[columnas[j]]
            if fam in ("lbp", "gabor") or usadas.get(fam, 0) >= 2:
                continue
            fr = frase(columnas[j], d[j] > 0)
            if fr in frases_vistas:
                continue
            frases_vistas.add(fr)
            usadas[fam] = usadas.get(fam, 0) + 1
            claves.append(RasgoClave(rasgo=columnas[j], titulo=titulo(columnas[j]), familia=fam, efecto=float(d[j]),
                                     frase=fr))
            if len(claves) == 6:
                break
        desc = [c.frase for c in claves[:4]]
        resumen = "; ".join(desc[:3])
        protos = _prototipos(X, np.flatnonzero(dentro), d1)
        grupos.append(GrupoPatron(
            id=g, n=n, fraccion=n / len(lab), clase_asignada=(mapeo or {}).get(g), resumen=resumen[0].upper() + resumen[1:],
            descripcion=desc, rasgos_clave=claves,
            prototipos=[PrototipoPatron(ventana=df.iloc[p]["ventana"], objeto_id=int(df.iloc[p]["objeto_id"]),
                                        distancia=float(d1[p])) for p in protos]))
    return grupos


# ============================================================================ orquestador
def descubrir(ciclo: str, ventanas: list[str], k: int | None = None, con_cnn: bool = True) -> ResultadoPatrones:
    carpeta = ajustes().runs / ciclo / "patrones"
    rasgos = extraer(ciclo, ventanas)
    meta = pd.read_parquet(ajustes().data / "alta_res" / "meta.parquet")
    rasgos = rasgos.merge(meta[["ventana", "objeto_id", "frac_teselas_validas"]], on=["ventana", "objeto_id"])
    rasgos = rasgos[rasgos["ventana"].isin(ventanas)].reset_index(drop=True)
    ok = (rasgos["frac_teselas_validas"] >= 0.75) & rasgos[T.COLUMNAS].notna().mean(axis=1).ge(0.9)
    sin_foto = int((~ok).sum())
    df = rasgos[ok].reset_index(drop=True)
    cols = T.COLUMNAS
    Xm = df[cols].to_numpy(dtype=float)
    claves = list(zip(df["ventana"], df["objeto_id"].astype(int), strict=True))
    Xc = embedding_cnn(ciclo, claves) if con_cnn else None
    if Xc is not None:
        buenos = np.isfinite(Xc).all(axis=1)
        if not buenos.all():
            df, Xm, Xc = df[buenos].reset_index(drop=True), Xm[buenos], Xc[buenos]
    reps = representaciones(Xm, Xc)
    previo = carpeta / "resumen.json"
    if k is not None and previo.exists():  # k fijo: reutiliza las pruebas ya calculadas
        pruebas = ResultadoPatrones.model_validate_json(previo.read_text(encoding="utf-8")).pruebas
        con.print("Pruebas reutilizadas del resumen anterior")
    else:
        pruebas = probar(reps)
    mejor = max((p for p in pruebas if k is None or p.k == k), key=lambda p: p.puntaje)
    for p in pruebas:
        p.elegida = (p.representacion, p.k) == (mejor.representacion, mejor.k)
    con.print(f"[green]Elegida: {mejor.representacion}, k = {mejor.k} (silueta {mejor.silueta:.3f}, estabilidad {mejor.estabilidad:.3f})")
    X = reps[mejor.representacion]
    tabla, Z, (dist, lab, d1) = agrupar(df, Xm, X, mejor.k)
    mapeo = cargar_mapeo(ciclo)
    grupos = explicar(df, Z, X, dist, lab, d1, cols, mapeo)
    F, _ = f_classif(Z, lab)
    F = np.nan_to_num(F)
    globales = [RasgoGlobal(rasgo=cols[j], titulo=titulo(cols[j]), familia=T.FAMILIA_DE[cols[j]], F=float(F[j]))
                for j in np.argsort(-F)[:15]]
    umbral = float(np.percentile(tabla["rareza"], 93))
    tabla["raro"] = (tabla["rareza"] >= umbral) | (tabla["margen"] < 0.08)
    tabla["motivo"] = np.where(tabla["rareza"] >= umbral, "lejos de su grupo",
                               np.where(tabla["margen"] < 0.08, "entre dos grupos", ""))
    tabla["clase_auto"] = tabla["grupo"].map(mapeo) if mapeo else None
    tabla = tabla.merge(df[["ventana", "objeto_id"] + cols], on=["ventana", "objeto_id"])
    tabla.to_parquet(carpeta / "objetos.parquet")
    res = ResultadoPatrones(
        ciclo=ciclo, creado=datetime.now().isoformat(timespec="seconds"), n_objetos=len(df), n_sin_foto=sin_foto,
        representacion=mejor.representacion, k=mejor.k, n_rasgos=len(cols), grupos=grupos, pruebas=pruebas,
        rasgos_globales=globales, umbral_rareza=umbral, n_raros=int(tabla["raro"].sum()),
        advertencias=([f"{sin_foto} lotes sin foto utilizable (teselas faltantes o rasgos incompletos)."] if sin_foto else [])
        + ["Los grupos son hallazgos no supervisados: su significado (qué clase visual representan) lo fija la "
           "referencia humana, no el algoritmo."])
    guardar(ciclo, res)
    return res


def guardar(ciclo: str, res: ResultadoPatrones) -> None:
    ruta = ajustes().runs / ciclo / "patrones" / "resumen.json"
    ruta.write_text(res.model_dump_json(indent=1), encoding="utf-8")


def cargar_mapeo(ciclo: str) -> dict[int, str]:
    ruta = ajustes().runs / ciclo / "patrones" / "mapeo.json"
    return {int(k): v for k, v in json.loads(ruta.read_text(encoding="utf-8")).items()} if ruta.exists() else {}


def guardar_mapeo(ciclo: str, mapeo: dict[int, str]) -> None:
    ruta = ajustes().runs / ciclo / "patrones" / "mapeo.json"
    ruta.write_text(json.dumps({str(k): v for k, v in mapeo.items()}, ensure_ascii=False, indent=1), encoding="utf-8")


# ============================================================================ 6. validación contra la referencia humana
def wilson(aciertos: int, n: int, z: float = 1.96) -> list[float]:
    if n == 0:
        return [0.0, 1.0]
    p = aciertos / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * np.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return [float(max(c - h, 0)), float(min(c + h, 1))]


def mapeo_por_mayoria(grupos: np.ndarray, clases: np.ndarray, minimo: int = 3) -> dict[int, str]:
    """Clase mayoritaria de cada grupo según las etiquetas humanas (solo grupos con ≥ ``minimo`` etiquetados)."""
    out = {}
    for g in np.unique(grupos):
        c = clases[grupos == g]
        if len(c) >= minimo:
            vals, cuentas = np.unique(c, return_counts=True)
            out[int(g)] = str(vals[np.argmax(cuentas)])
    return out


def validar(ciclo: str, etiquetas: list, ventanas: list[str], guardar_mapeo_auto: bool = True) -> ResultadoPatrones:
    """Compara los grupos con la referencia humana a ciegas y deriva la clase de cada grupo por mayoría.

    La exactitud se mide con validación cruzada por bloques espaciales de 1 km: el mapeo grupo → clase de
    cada pliegue se aprende SOLO con las etiquetas de los otros pliegues (nunca se evalúa en lo que lo
    definió). Como referencia se entrena un bosque aleatorio sobre los mismos rasgos de textura.
    """
    from sklearn.ensemble import RandomForestClassifier
    from sklearn.metrics import cohen_kappa_score, confusion_matrix
    from sklearn.model_selection import GroupKFold

    from . import datos as D

    ruta = ajustes().runs / ciclo / "patrones" / "resumen.json"
    res = ResultadoPatrones.model_validate_json(ruta.read_text(encoding="utf-8"))
    tabla = pd.read_parquet(ajustes().runs / ciclo / "patrones" / "objetos.parquet")
    ciegas = [e for e in etiquetas if getattr(e, "modo", "ciego") == "ciego"]
    cons = D.consenso(ciegas)
    obj = pd.concat([D.objetos("c0", v)[["ventana", "objeto_id", "bloque"]] for v in ventanas], ignore_index=True)
    df = cons.merge(tabla, on=["ventana", "objeto_id"]).merge(obj, on=["ventana", "objeto_id"])
    excluidos = int((~df["clase"].isin(D.CLASES_ENTRENO)).sum())
    d = df[df["clase"].isin(D.CLASES_ENTRENO)].reset_index(drop=True)
    clases = [c for c in D.CLASES_ENTRENO if c in set(d["clase"])]
    if len(d) < 20 or len(clases) < 2 or d["bloque"].nunique() < 3:
        res.advertencias = [a for a in res.advertencias if not a.startswith("Validación")] + [
            f"Validación pendiente: hay {len(d)} lotes con etiqueta humana a ciegas (se necesitan ≥ 20, en ≥ 2 clases)."]
        guardar(ciclo, res)
        return res
    y = d["clase"].to_numpy()
    g = d["grupo"].to_numpy()
    pred = np.empty(len(d), dtype=object)
    rf_pred = np.empty(len(d), dtype=object)
    Xt = d[T.COLUMNAS].fillna(d[T.COLUMNAS].median()).to_numpy()
    for tr, te in GroupKFold(n_splits=min(5, d["bloque"].nunique())).split(d, y, d["bloque"]):
        m = mapeo_por_mayoria(g[tr], y[tr], minimo=1)
        pred[te] = [m.get(int(x), pd.Series(y[tr]).mode()[0]) for x in g[te]]
        rf = RandomForestClassifier(200, class_weight="balanced", min_samples_leaf=2, random_state=SEMILLA, n_jobs=2)
        rf_pred[te] = rf.fit(Xt[tr], y[tr]).predict(Xt[te])
    acc, acc_rf = int((pred == y).sum()), int((rf_pred == y).sum())
    por_clase = {c: float(np.mean(pred[y == c] == c)) if (y == c).any() else 0.0 for c in clases}
    res.validacion = {
        "n": len(d), "exactitud": acc / len(d), "ic95": wilson(acc, len(d)),
        "kappa": float(cohen_kappa_score(y, pred.astype(str), labels=clases)), "por_clase": por_clase,
        "matriz": confusion_matrix(y, pred.astype(str), labels=clases).tolist(), "clases": clases,
        "exactitud_rf": acc_rf / len(d), "ic95_rf": wilson(acc_rf, len(d)), "n_excluidos": excluidos,
        "nota": "Exactitud del clasificador automático (grupo → clase por mayoría humana) con validación cruzada por "
                "bloques de 1 km; «por_clase» es la exhaustividad de cada clase.",
    }
    res = ResultadoPatrones.model_validate(res.model_dump())
    mapeo = mapeo_por_mayoria(g, y)
    por_grupo = d.groupby("grupo")["clase"].agg(["size", lambda s: s.value_counts().iloc[0] / len(s)])
    for gr in res.grupos:
        gr.n_etiquetados = int(por_grupo.loc[gr.id, "size"]) if gr.id in por_grupo.index else 0
        gr.pureza = float(por_grupo.loc[gr.id].iloc[1]) if gr.id in por_grupo.index and gr.n_etiquetados >= 3 else None
        gr.clase_asignada = mapeo.get(gr.id, gr.clase_asignada)
    res.advertencias = [a for a in res.advertencias if not a.startswith("Validación")]
    if guardar_mapeo_auto:
        guardar_mapeo(ciclo, mapeo)
        tabla["clase_auto"] = tabla["grupo"].map(mapeo)
        tabla.to_parquet(ajustes().runs / ciclo / "patrones" / "objetos.parquet")
    guardar(ciclo, res)
    return res
