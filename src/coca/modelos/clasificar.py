"""Clasificación de la capa 2 y experimentos del Ciclo 1 (propuesta §4.5 y §5).

Modelos sobre la misma partición: reglas (índice heurístico), bosque aleatorio, XGBoost y MLP.
Experimentos:
  E1  validación cruzada por BLOQUES ESPACIALES de 1 km (nunca píxeles al azar);
  E2  generalización: entrenar sin una región y probar en ella;
  CTL tasa de falsas alarmas en la ventana de control (municipio sin coca);
  E3  curva de aprendizaje (fracción de etiquetas de entrenamiento, 3 semillas);
  E4  ablación por familia de rasgos (bosque aleatorio, «sin» y «solo» cada familia);
  E5  desempeño por tamaño de lote.
Calibración por escalado de temperatura sobre las probabilidades fuera de pliegue; la clase
«incierto» se asigna cuando la probabilidad calibrada máxima no supera el umbral.
"""

from __future__ import annotations

from datetime import datetime

import numpy as np
import pandas as pd
from rich.console import Console
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from ..manifiesto import (
    Ablacion,
    AreaVentana,
    FilaTamano,
    Generalizacion,
    Hipotesis,
    Importancia,
    MetricasModelo,
    PuntoCalibracion,
    PuntoCobertura,
    PuntoCurva,
    ResultadoModelo,
    ResultadoModelos,
)
from . import datos as D
from . import evaluar as ev

con = Console()
# Con 4 clases y probabilidades calibradas, la confianza mediana ronda 0,44: un umbral de 0,50 dejaba el 68 % de los
# lotes en «incierto» sin ganar exactitud (la tabla cobertura-exactitud es plana entre 0,30 y 0,50).
UMBRAL_INCIERTO = 0.40

NOMBRES = {
    "reglas": ("Reglas (índice heurístico)", "Método 1 de la propuesta: índice explícito del Ciclo 0, sin entrenar."),
    "rf": ("Bosque aleatorio", "200 árboles, clases equilibradas, hoja mínima 2."),
    "xgb": ("XGBoost", "Gradiente de árboles: profundidad 6, 300 árboles, tasa 0,05, submuestreo 0,8."),
    "mlp": ("Perceptrón multicapa", "32 unidades ReLU, Adam, parada temprana; rasgos estandarizados."),
    "ens": ("Ensamble (RF + XGBoost + MLP)", "Promedio de las probabilidades de los tres clasificadores de rasgos por objeto."),
    "resnet": ("ResNet-18 por transferencia", "Cuerpo ImageNet fijo; parche 32×32 px (NDVI, amplitud, VH) a 224×224; "
                                              "se entrena la capa final; 8 vistas (giros y volteos)."),
    "transformer": ("Transformer temporal", "2 capas, 4 cabezas, d = 64; secuencia de periodos × 12 bandas con "
                                            "codificación por día del año; AdamW y parada temprana."),
}
PROFUNDOS = {"resnet", "transformer"}


class Modelo:
    """Interfaz común: fit(df, y) / proba(df) → (n, K) en el orden de ``self.clases``."""

    def __init__(self, tipo: str, cols: list[str], semilla: int = 0):
        self.tipo, self.cols, self.semilla = tipo, cols, semilla

    def fit(self, df: pd.DataFrame, y: np.ndarray) -> Modelo:
        self.clases = sorted(set(y))
        yi = np.array([self.clases.index(c) for c in y])
        if self.tipo == "ens":
            self.sub = [Modelo(t, self.cols, self.semilla).fit(df, y) for t in ("rf", "xgb", "mlp")]
            return self
        X = df[self.cols].to_numpy(dtype=float)
        if self.tipo == "reglas":
            otras = [c for c in self.clases if c != "coca"]
            cuenta = pd.Series(y).value_counts()
            self.prior = np.array([cuenta.get(c, 0) for c in otras], dtype=float)
            self.prior = self.prior / self.prior.sum() if self.prior.sum() else np.ones(len(otras)) / max(len(otras), 1)
            return self
        if self.tipo == "rf":
            self.m = make_pipeline(SimpleImputer(strategy="median"), RandomForestClassifier(
                n_estimators=200, class_weight="balanced", min_samples_leaf=2, n_jobs=-1, random_state=self.semilla))
            self.m.fit(X, yi)
        elif self.tipo == "xgb":
            from xgboost import XGBClassifier

            pesos = pd.Series(yi).map(len(yi) / (len(self.clases) * pd.Series(yi).value_counts())).to_numpy()
            self.m = XGBClassifier(n_estimators=300, max_depth=6, learning_rate=0.05, subsample=0.8,
                                   colsample_bytree=0.8, random_state=self.semilla, n_jobs=4, verbosity=0,
                                   objective="multi:softprob" if len(self.clases) > 2 else "binary:logistic")
            self.m.fit(X, yi, sample_weight=pesos)
        elif self.tipo == "lr":  # lineal muy regularizado: el que mejor generaliza entre regiones con pocas etiquetas
            self.m = make_pipeline(SimpleImputer(strategy="median"), StandardScaler(), LogisticRegression(
                C=0.01, max_iter=3000, class_weight="balanced"))
            self.m.fit(X, yi)
        elif self.tipo == "mlp":
            self.m = make_pipeline(SimpleImputer(strategy="median"), StandardScaler(), MLPClassifier(
                hidden_layer_sizes=(32,), activation="relu", solver="adam", alpha=1e-3, early_stopping=True,
                validation_fraction=0.15, max_iter=1000, random_state=self.semilla))
            self.m.fit(X, yi)
        elif self.tipo == "resnet":
            from . import profundos as P

            self.m = P.entrenar_cabeza(P.caracteristicas_resnet(df), yi, len(self.clases), self.semilla)
        elif self.tipo == "transformer":
            from . import profundos as P

            x, doy, vacio = P.secuencias(df)
            self.m, self.mu, self.sd = P.entrenar_transformer(x, doy, vacio, yi, len(self.clases), self.semilla)
        return self

    def proba(self, df: pd.DataFrame) -> np.ndarray:
        if self.tipo == "ens":
            return np.mean([m.proba(df) for m in self.sub], axis=0)
        if self.tipo in PROFUNDOS:
            import torch

            from . import profundos as P

            with torch.no_grad():
                if self.tipo == "resnet":
                    f = torch.tensor(P.caracteristicas_resnet(df))
                    return torch.softmax(self.m(f), dim=-1).mean(dim=1).numpy()  # promedio de las 8 vistas
                x, doy, vacio = P.secuencias(df)
                xn = torch.tensor((x - self.mu) / self.sd * (~vacio)[..., None])
                return torch.softmax(self.m(xn, torch.tensor(doy), torch.tensor(vacio)), dim=-1).numpy()
        if self.tipo == "reglas":
            p_coca = 1 / (1 + np.exp(-(df["indice"].to_numpy(dtype=float) - 0.75) * 12))
            out = np.zeros((len(df), len(self.clases)))
            otras = [c for c in self.clases if c != "coca"]
            for k, c in enumerate(otras):
                out[:, self.clases.index(c)] = (1 - p_coca) * self.prior[k]
            if "coca" in self.clases:
                out[:, self.clases.index("coca")] = p_coca
            return out
        p = self.m.predict_proba(df[self.cols].to_numpy(dtype=float))
        if p.shape[1] != len(self.clases):  # una clase ausente en el pliegue de entrenamiento
            completo = np.zeros((len(df), len(self.clases)))
            completo[:, : p.shape[1]] = p
            p = completo
        return p


def _alinear(p: np.ndarray, clases_modelo: list[str], clases: list[str]) -> np.ndarray:
    out = np.zeros((p.shape[0], len(clases)))
    for k, c in enumerate(clases_modelo):
        out[:, clases.index(c)] = p[:, k]
    s = out.sum(axis=1, keepdims=True)
    return out / np.where(s > 0, s, 1)


def fuera_de_pliegue(tipo: str, df: pd.DataFrame, cols: list[str], clases: list[str], k: int = 5,
                     frac: float = 1.0, semilla: int = 0) -> np.ndarray:
    grupos = df["bloque"].to_numpy()
    k = min(k, len(set(grupos)))
    y = df["clase"].to_numpy()
    p = np.zeros((len(df), len(clases)))
    rng = np.random.default_rng(semilla)
    for tr, te in GroupKFold(n_splits=k).split(df, y, grupos):
        if frac < 1:
            tr = rng.choice(tr, size=max(int(len(tr) * frac), len(clases) * 2), replace=False)
        m = Modelo(tipo, cols, semilla).fit(df.iloc[tr], y[tr])
        p[te] = _alinear(m.proba(df.iloc[te]), m.clases, clases)
    return p


def _pred(p: np.ndarray, clases: list[str]) -> np.ndarray:
    return np.array(clases)[p.argmax(axis=1)]


def _mm(d: dict) -> MetricasModelo:
    return MetricasModelo(**{k: v for k, v in d.items() if k in MetricasModelo.model_fields})


def experimentos(df: pd.DataFrame, ciclo: str, sintetico: bool, kappa_anotadores: float | None,
                 titulos: dict[str, str], roles: dict[str, str], ha_mapa: dict[str, float]) -> tuple[ResultadoModelos, dict]:
    entreno = df[df["clase"].isin(D.CLASES_ENTRENO)].reset_index(drop=True)
    clases = [c for c in D.CLASES_ENTRENO if c in set(entreno["clase"])]
    y = entreno["clase"].to_numpy()
    cols = [c for c in D.columnas() if c in entreno.columns]
    con.print(f"Entrenamiento: {len(entreno)} objetos · clases {pd.Series(y).value_counts().to_dict()}")

    # ------------------------------------------------------------ E1: modelos por bloques espaciales
    resultados, oof = [], {}
    for tipo in ("reglas", "rf", "xgb", "mlp", "resnet", "transformer"):
        p = fuera_de_pliegue(tipo, entreno, cols if tipo != "reglas" else ["indice"], clases)
        oof[tipo] = p
        pred = _pred(p, clases)
        met = ev.metricas(y, pred, clases, p)
        resultados.append(ResultadoModelo(id=tipo, nombre=NOMBRES[tipo][0], descripcion=NOMBRES[tipo][1],
                                          metricas=_mm(met), ic95=ev.bootstrap(y, pred, clases),
                                          matriz=ev.matriz(y, pred, clases)))
        con.print(f"  E1 {tipo:6s} F1 macro {met['f1_macro']:.3f} · F1 coca {met.get('f1_coca', 0):.3f}")
    oof["ens"] = np.mean([oof["rf"], oof["xgb"], oof["mlp"]], axis=0)
    pred_e = _pred(oof["ens"], clases)
    met_e = ev.metricas(y, pred_e, clases, oof["ens"])
    resultados.append(ResultadoModelo(id="ens", nombre=NOMBRES["ens"][0], descripcion=NOMBRES["ens"][1], metricas=_mm(met_e),
                                      ic95=ev.bootstrap(y, pred_e, clases), matriz=ev.matriz(y, pred_e, clases)))
    con.print(f"  E1 ens    F1 macro {met_e['f1_macro']:.3f} · F1 coca {met_e.get('f1_coca', 0):.3f}")
    # Selección por F1 macro: el F1 de una sola clase (≈ 60 ejemplos) es demasiado ruidoso y cambiaba el ganador
    mejor = max((r for r in resultados if r.id != "reglas"), key=lambda r: r.metricas.f1_macro).id

    # ------------------------------------------------------------ calibración e «incierto»
    t = ev.temperatura(y, oof[mejor], clases)
    p_cal = ev.aplicar_temperatura(oof[mejor], t)

    # ------------------------------------------------------------ E2: generalización entre regiones
    gen = []
    regiones = sorted(set(entreno.loc[entreno["rol"] == "coca", "region"]))
    for r in regiones:
        tr = entreno["region"] != r
        te = entreno["region"] == r
        if te.sum() < 10 or len(set(y[tr])) < 2:
            continue
        m = Modelo(mejor, cols).fit(entreno[tr], y[tr])
        p = ev.aplicar_temperatura(_alinear(m.proba(entreno[te]), m.clases, clases), t)
        gen.append(Generalizacion(entrena="todas menos " + r, prueba=r, n_prueba=int(te.sum()),
                                  metricas=_mm(ev.metricas(y[te], _pred(p, clases), clases))))

    # ------------------------------------------------------------ control: falsas alarmas
    control: dict[str, float | int | str] = {}
    es_ctl = entreno["rol"] == "control"
    if es_ctl.any() and (~es_ctl).sum() > 20:
        m = Modelo(mejor, cols).fit(entreno[~es_ctl], y[~es_ctl])
        p = ev.aplicar_temperatura(_alinear(m.proba(entreno[es_ctl]), m.clases, clases), t)
        pred = _pred(p, clases)
        decide = p.max(axis=1) >= UMBRAL_INCIERTO
        control = {"objetos_control_etiquetados": int(es_ctl.sum()),
                   "referencia_coca_en_control": int((y[es_ctl] == "coca").sum()),
                   "predichos_coca": int(((pred == "coca") & decide).sum()),
                   "tasa_falsas_alarmas": float(((pred == "coca") & decide & (y[es_ctl] != "coca")).mean()),
                   "nota": "Modelo entrenado SIN la ventana de control y aplicado a sus objetos etiquetados."}

    # ------------------------------------------------------------ E3: curva de aprendizaje (RF)
    curva = []
    for frac in (0.2, 0.4, 0.6, 0.8, 1.0):
        vals = [ev.metricas(y, _pred(fuera_de_pliegue("rf", entreno, cols, clases, frac=frac, semilla=s), clases),
                            clases)["f1_macro"] for s in (0, 1, 2)]
        curva.append(PuntoCurva(x=frac * len(entreno) * 0.8, y=float(np.mean(vals)), y_lo=float(np.min(vals)),
                                y_hi=float(np.max(vals))))

    # ------------------------------------------------------------ E4: ablación por familia (RF)
    abl = []
    base = ev.metricas(y, _pred(oof["rf"], clases), clases)
    abl.append(Ablacion(familia="todas", modo="todas", f1_macro=base["f1_macro"], f1_coca=base.get("f1_coca")))
    for fam in D.FAMILIAS:
        if not any(c in D.FAMILIAS[fam] for c in cols):  # familia opcional que no entró al modelo
            continue
        for modo, cs in (("sin", [c for c in cols if c not in D.FAMILIAS[fam]]),
                         ("solo", [c for c in cols if c in D.FAMILIAS[fam]])):
            if not cs:
                continue
            met = ev.metricas(y, _pred(fuera_de_pliegue("rf", entreno, cs, clases), clases), clases)
            abl.append(Ablacion(familia=fam, modo=modo, f1_macro=met["f1_macro"], f1_coca=met.get("f1_coca")))

    # ------------------------------------------------------------ E5: por tamaño de lote
    pred_m = _pred(p_cal, clases)
    tam = []
    for lo, hi, et in ((0, 0.5, "< 0,5 ha"), (0.5, 1, "0,5–1 ha"), (1, 2, "1–2 ha"), (2, 1e9, "> 2 ha")):
        sel = (entreno["area_ha"] >= lo) & (entreno["area_ha"] < hi)
        if sel.sum() >= 5:
            mm = ev.metricas(y[sel], pred_m[sel], clases)
            tam.append(FilaTamano(rango=et, n=int(sel.sum()), exactitud=mm["exactitud"], f1_coca=mm.get("f1_coca")))

    # ------------------------------------------------------------ importancias (RF completo)
    rf = Modelo("rf", cols).fit(entreno, y)
    fam_de = {c: f for f, cs in D.FAMILIAS.items() for c in cs}
    imp = rf.m[-1].feature_importances_
    orden = np.argsort(imp)[::-1][:20]
    importancias = [Importancia(rasgo=cols[i], familia=fam_de.get(cols[i], "otra"), valor=float(imp[i])) for i in orden]

    # ------------------------------------------------------------ áreas (estimador estratificado)
    areas = []
    for v, g in df.groupby("ventana"):
        a = ev.area_estratificada(g, "coca")
        areas.append(AreaVentana(ventana=v, titulo=titulos[v], rol=roles[v], ha=a["ha"], ic95=a["ic95"], ee=a["ee"],
                                 n=a["n"], ha_mapa=ha_mapa.get(v, 0.0)))

    hip = hipotesis(abl, resultados, gen, base)
    advert = []
    if sintetico:
        advert.append("ETIQUETAS SINTÉTICAS: estos números solo prueban que la mecánica funciona. No se reportan.")
    if len(entreno) < 200:
        advert.append(f"Solo {len(entreno)} objetos de entrenamiento: los intervalos son anchos.")
    res = ResultadoModelos(
        ciclo=ciclo, creado=datetime.now().isoformat(timespec="seconds"), sintetico=sintetico,
        n_etiquetas=int(df["lecturas"].sum()), n_objetos=len(df), clases=clases,
        por_clase={k: int(v) for k, v in df["clase"].value_counts().items()}, kappa_anotadores=kappa_anotadores,
        mejor_modelo=mejor, temperatura=t, umbral_incierto=UMBRAL_INCIERTO, modelos=resultados, generalizacion=gen,
        control=control, ablacion=abl, curva_aprendizaje=curva, por_tamano=tam,
        calibracion_antes=[PuntoCalibracion(**d) for d in ev.curva_calibracion(y, oof[mejor], clases)],
        calibracion_despues=[PuntoCalibracion(**d) for d in ev.curva_calibracion(y, p_cal, clases)],
        cobertura=[PuntoCobertura(**d) for d in ev.cobertura_exactitud(y, p_cal, clases)],
        importancias=importancias, areas=areas, hipotesis=hip, advertencias=advert,
    )
    final = Modelo(mejor, cols).fit(entreno, y)
    return res, {"modelo": final, "temperatura": t, "clases": clases}


def hipotesis(abl: list[Ablacion], modelos: list[ResultadoModelo], gen: list[Generalizacion], base: dict) -> list[Hipotesis]:
    out = []
    sin = {a.familia: a for a in abl if a.modo == "sin"}
    if "fenologia" in sin and "radar" in sin and base.get("f1_coca") is not None:
        caida = (base["f1_coca"] - (sin["fenologia"].f1_coca or 0)) + (base["f1_coca"] - (sin["radar"].f1_coca or 0))
        res = "se_sostiene" if caida > 0.02 else ("no_se_sostiene" if caida < -0.02 else "no_concluyente")
        out.append(Hipotesis(id="H1", enunciado="La fenología y el radar mejoran la medida F de «compatible con coca».",
                             resultado=res, evidencia=f"Quitar fenología: F1 coca {sin['fenologia'].f1_coca:.3f}; quitar radar: "
                                                      f"{sin['radar'].f1_coca:.3f}; con todo: {base['f1_coca']:.3f}."))
    if gen:
        e1 = max(m.metricas.f1_macro for m in modelos if m.id != "reglas")
        e2 = float(np.mean([g.metricas.f1_macro for g in gen]))
        res = "se_sostiene" if e1 - e2 > 0.03 else "no_se_sostiene"
        out.append(Hipotesis(id="H2", enunciado="El desempeño cae al cambiar de región, y la caída se mide.",
                             resultado=res, evidencia=f"F1 macro dentro de la región (E1) {e1:.3f} frente a "
                                                      f"{e2:.3f} en la región no vista (E2)."))
    solo = {a.familia: a for a in abl if a.modo == "solo"}
    if "textura_hr" in sin and "textura_hr" in solo:
        cae = base["f1_macro"] - sin["textura_hr"].f1_macro
        out.append(Hipotesis(
            id="H4", enunciado="La textura en imagen de muy alta resolución aporta información que Sentinel-2 no da.",
            resultado="se_sostiene" if cae > 0.02 else ("no_se_sostiene" if cae < -0.02 else "no_concluyente"),
            evidencia=f"Con todo: F1 macro {base['f1_macro']:.3f}; sin la textura: {sin['textura_hr'].f1_macro:.3f}; "
                      f"solo la textura: {solo['textura_hr'].f1_macro:.3f}."))
    por = {m.id: m for m in modelos}
    redes = [r for r in ("mlp", "resnet", "transformer") if r in por]
    if {"rf", "xgb"} <= set(por) and redes:
        arb = max(por["rf"].metricas.f1_macro, por["xgb"].metricas.f1_macro)
        mejor_red = max(redes, key=lambda r: por[r].metricas.f1_macro)
        red = por[mejor_red].metricas.f1_macro
        out.append(Hipotesis(id="H3", enunciado="Con un parche o un vector por objeto, los árboles igualan o superan a las redes.",
                             resultado="se_sostiene" if arb >= red - 0.01 else "no_se_sostiene",
                             evidencia=f"Mejor árbol F1 macro {arb:.3f} frente a la mejor red ({NOMBRES[mejor_red][0]}) "
                                       f"{red:.3f}. Redes evaluadas: " + ", ".join(NOMBRES[r][0] for r in redes) + "."))
    return out
