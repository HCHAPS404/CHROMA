"""AmazonCRIME como contraste externo.

1) Entrena un clasificador de recortes (6 clases, incluida «cultivos ilícitos PCCA») con Sentinel-2 de AmazonCRIME y lo evalúa con
   validación cruzada estratificada.
2) Lo aplica a recortes de 2,5 km centrados en cada lote de NUESTRAS ventanas y compara la probabilidad «PCCA» con
   (a) el rol de la ventana (coca / control) y (b) las etiquetas humanas de «textura fina», por región.

Limitaciones que hay que decir: AmazonCRIME es reflectancia de la parte superior de la atmósfera (L1C) de la Amazonía peruana,
brasileña y colombiana y la clase PCCA no es coca demostrada; nuestras ventanas son L2A compuestas. Se usan 10 bandas comunes.
"""
from __future__ import annotations

import json
import pathlib
import sys

import numpy as np
import pandas as pd
from scipy.ndimage import uniform_filter
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import classification_report, f1_score, roc_auc_score
from sklearn.model_selection import StratifiedKFold, cross_val_predict

from coca.config import ajustes
from coca.modelos import datos as D

sys.stdout.reconfigure(encoding="utf-8")
RAIZ = pathlib.Path("C:/datos/pdi-coca/externo/amazoncrime")
B = {b: i for i, b in enumerate(["B2", "B3", "B4", "B5", "B6", "B7", "B8", "B8A", "B11", "B12"])}


def nd(x, a, b):
    return (x[B[a]] - x[B[b]]) / (x[B[a]] + x[B[b]] + 1e-6)


def rasgos(chip: np.ndarray) -> np.ndarray:
    """chip: (10, H, W) en DN de reflectancia (×10000). Estadísticos por banda, índices y variación local."""
    x = chip.astype("float32")
    v = [x.mean(axis=(1, 2)), x.std(axis=(1, 2)), np.percentile(x, 10, axis=(1, 2)), np.percentile(x, 90, axis=(1, 2))]
    out = [np.concatenate(v)]
    for a, b in (("B8", "B4"), ("B8", "B11"), ("B8A", "B5"), ("B11", "B12")):
        i = nd(x, a, b)
        loc = np.sqrt(np.maximum(uniform_filter(i**2, 3) - uniform_filter(i, 3) ** 2, 0))
        out.append(np.array([i.mean(), i.std(), np.percentile(i, 10), np.percentile(i, 90), loc.mean()]))
    return np.concatenate(out)


def reducir(a, k=4):
    c, h, w = a.shape
    h, w = h // k * k, w // k * k
    return a[:, :h, :w].reshape(c, h // k, k, w // k, k).mean(axis=(2, 4))


# ---------------------------------------------------------------- 1) entrenar y evaluar en AmazonCRIME
z = np.load(RAIZ / "muestra.npz")
y = z["clase"]
X = np.stack([rasgos(c.astype("float32")) for c in z["chip"]])
rf = RandomForestClassifier(n_estimators=300, class_weight="balanced", min_samples_leaf=2, n_jobs=-1, random_state=0)
pred = cross_val_predict(rf, X, y, cv=StratifiedKFold(5, shuffle=True, random_state=0))
print(f"AmazonCRIME (n={len(y)}): exactitud {np.mean(pred == y):.3f} · F1 macro {f1_score(y, pred, average='macro'):.3f}")
print(classification_report(y, pred, digits=3))
rf.fit(X, y)
k_pcca = list(rf.classes_).index("illicit_crops_PCCA")
resumen = {"n": int(len(y)), "exactitud_cv": float(np.mean(pred == y)), "f1_macro_cv": float(f1_score(y, pred, average="macro"))}

# ---------------------------------------------------------------- 2) aplicarlo a nuestros lotes
et = [e for e in D.leer_jsonl(pathlib.Path(r"C:\datos\pdi-coca\etiquetas\sin_diego.jsonl")) if e.modo == "ciego"]
V = "catatumbo_a,catatumbo_b,putumayo_a,control_a,narino_a,cauca_a,control_b,control_c".split(",")
cons = D.consenso(et)
filas = []
for v in V:
    f = next(p for p in sorted((ajustes().data / "cache" / v).glob("s2_*.npz")) if not p.name.startswith("s2crudo"))
    anual = np.load(f)["anual"].astype("float32") * 10000
    obj = pd.read_parquet(ajustes().runs / "c0" / v / "objetos.parquet")
    pad = np.pad(anual, ((0, 0), (128, 128), (128, 128)), mode="reflect")
    for oid, r in obj.iterrows():
        cy, cx = int(r["centro_fila"]) + 128, int(r["centro_col"]) + 128
        chip = pad[:, cy - 128:cy + 128, cx - 128:cx + 128]
        filas.append((v, int(oid), rasgos(reducir(chip))))
Xn = np.stack([f[2] for f in filas])
pr = rf.predict_proba(Xn)
d = pd.DataFrame({"ventana": [f[0] for f in filas], "objeto_id": [f[1] for f in filas], "p_pcca": pr[:, k_pcca],
                  "es_pcca": pr.argmax(1) == k_pcca})
cfg = {v: D.config.ventana(v) for v in V}
print("\nProbabilidad media de «cultivos ilícitos (PCCA)» por ventana (recorte de 2,5 km centrado en cada lote):")
res_v = {}
for v, g in d.groupby("ventana"):
    res_v[v] = {"rol": cfg[v].rol, "p_media": float(g.p_pcca.mean()), "frac_pcca": float(g.es_pcca.mean()), "n": int(len(g))}
    print(f"  {v:12s} {cfg[v].rol:8s} P media {g.p_pcca.mean():.3f} · lotes con PCCA como clase más probable {g.es_pcca.mean():.2f}")
roles = pd.Series({v: cfg[v].rol for v in V})
coca = d[d.ventana.map(roles) == "coca"].p_pcca
ctl = d[d.ventana.map(roles) == "control"].p_pcca
print(f"  coca {coca.mean():.3f} frente a control {ctl.mean():.3f}")
resumen["por_ventana"] = res_v

m = d.merge(cons[["ventana", "objeto_id", "clase"]], on=["ventana", "objeto_id"])
m = m[m.clase.isin(D.CLASES_ENTRENO)]
m["fina"] = m.clase == "coca"
print(f"\nContra las etiquetas humanas de «textura fina» (n={len(m)}):")
res_a = {}
for v, g in m.groupby("ventana"):
    if g.fina.nunique() == 2:
        res_a[v] = float(roc_auc_score(g.fina, g.p_pcca))
        print(f"  {v:12s} AUC {res_a[v]:.3f} (n={len(g)}, prevalencia {g.fina.mean():.2f})")
print(f"  agrupado AUC {roc_auc_score(m.fina, m.p_pcca):.3f}")
resumen["auc_vs_humanos"], resumen["auc_agrupado"] = res_a, float(roc_auc_score(m.fina, m.p_pcca))
(ajustes().runs / "c1").mkdir(parents=True, exist_ok=True)
(ajustes().runs / "c1" / "amazoncrime.json").write_text(json.dumps(resumen, ensure_ascii=False, indent=1), encoding="utf-8")
