"""Pista de la tesis UNAL (Albarracín 2023): B12 (SWIR2) en meses de cosecha fue lo más informativo. ¿Ayuda con región fuera?"""
import pathlib, sys
import numpy as np
from coca.modelos import datos as D
from coca.modelos import robustez as RB

sys.stdout.reconfigure(encoding="utf-8")
et = [e for e in D.leer_jsonl(pathlib.Path(r"C:\datos\pdi-coca\etiquetas\sin_diego.jsonl")) if e.modo == "ciego"]
V = "catatumbo_a,catatumbo_b,putumayo_a,control_a,narino_a,cauca_a,control_b,control_c".split(",")
df = D.conjunto("c0", V, et)
df = df[df["clase"].isin(D.CLASES_ENTRENO)].reset_index(drop=True)
clases = [c for c in D.CLASES_ENTRENO if c in set(df["clase"])]
base = [c for c in D.columnas() if c in df.columns and c not in D.FAMILIAS["fenologia_t"]]
for b in ("B12", "B11", "B8A", "B5"):
    cs = [f"t{k}_{b}" for k in range(6)]
    df[f"{b}_max"], df[f"{b}_media"], df[f"{b}_std"] = df[cs].max(axis=1), df[cs].mean(axis=1), df[cs].std(axis=1)
swir = [f"{b}_{s}" for b in ("B12", "B11") for s in ("max", "media", "std")] + [f"t{k}_B12" for k in range(6)]
todas = swir + [f"{b}_{s}" for b in ("B8A", "B5") for s in ("max", "media", "std")]
for nombre, cols in {"base": base, "base + SWIR (B12,B11)": base + swir, "base + SWIR + red-edge": base + todas, "solo SWIR": swir}.items():
    r = RB.loro(df, cols, clases, "c0", tipos=("rf", "xgb"))
    print(f"{nombre:26s} n={len(cols):3d} " + " | ".join(f"{t}: F1 {m['f1_macro_medio']:.3f} agr {m['agrupado']['f1_macro']:.3f}" for t, m in r["modelos"].items()), flush=True)
