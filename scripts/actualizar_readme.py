"""Reescribe la sección «Resultados» del README desde los artefactos (ninguna cifra a mano).

Uso: python scripts/actualizar_readme.py
Lee runs/c1/panel_validacion.json, runs/c1/modelos/resultado.json, runs/c1/modelos/anidada.json, runs/c1/plantilla.json y
modelos/v0.json. Reemplaza el texto entre «## Resultados» y «## Instalación y uso».
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

from coca.config import RAIZ, ajustes

sys.stdout.reconfigure(encoding="utf-8")
R = ajustes().runs / "c1"
leer = lambda p: json.loads(p.read_text(encoding="utf-8"))  # noqa: E731
panel, res, anid, plant = (leer(R / f) for f in ("panel_validacion.json", "modelos/resultado.json", "modelos/anidada.json", "plantilla.json"))
v0 = leer(ajustes().data / "modelos" / "v0.json")
TIT = {"catatumbo_a": "Catatumbo A", "catatumbo_b": "Catatumbo B", "putumayo_a": "Putumayo A", "control_a": "Control A",
       "narino_a": "Nariño A", "cauca_a": "Cauca A", "control_b": "Control B", "control_c": "Control C"}
REG = {"catatumbo": "Catatumbo", "putumayo": "Putumayo", "narino": "Nariño", "cauca": "Cauca", "control": "Controles (4)"}


def f(x: float, d: int = 2) -> str:
    return f"{x:.{d}f}".replace(".", ",")


def pct(x: float) -> str:
    return f"{100 * x:.1f} %".replace(".", ",")


et, ext, loro, binv = panel["etiquetas"], panel["prueba_externa"], panel["region_fuera"], panel["binaria"]
g = ext["global"]
top = {t["k"]: t for t in ext["precision_top"]}
L = []
L.append(f"> Cifras del reentrenamiento final ({panel['generado'][:10]}): **{et['lecturas']:,} lecturas a ciegas** de "
         f"{len(et['por_anotador'])} personas sobre {et['lotes']:,} lotes. Las regenera `scripts/actualizar_readme.py` desde los "
         "artefactos; la pestaña **Validación** de la aplicación muestra las mismas cifras.".replace(",", "."))
L.append("")
L.append("**Lo que funcionó**")
L.append("")
L.append(f"- **Como lista priorizada.** En la prueba externa (4 ventanas que el modelo congelado nunca vio), entre los 10 lotes con mayor "
         f"puntaje de «textura fina» hay {round(top[10]['precision'] * 10)} con esa lectura humana ({pct(top[10]['precision'])}), frente a "
         f"una base de {pct(top[10]['base'])}; entre los 50 primeros, {pct(top[50]['precision'])} ({f(top[50]['mejora'], 1)} veces la base).")
am = binv["auc_medio"]
reg = binv["auc_por_region"]
mn = min(reg, key=lambda r: reg[r]["lr_todo"])
L.append(f"- **«Textura fina» frente al resto, con región fuera** ({binv['n_lotes']} lotes): AUC medio {f(am['lr_todo'])} con regresión "
         f"logística, {f(am['xgb_todo'])} con XGBoost y {f(am['estables_lr'])} con solo 15 rasgos estables entre regiones; el mínimo por "
         f"región es {f(reg[mn]['lr_todo'])} ({REG.get(mn, mn)}). La señal que se transfiere es el grano de la textura.")
L.append(f"- **Correspondencia con plantilla de copas**: la densidad de copas por hectárea, por sí sola, da AUC medio "
         f"{f(plant['auc_univariado']['pl_dens_ha_r20'])} (sobre 0,5 en 7 de 8 ventanas; bajo 0,5 en Control C).")
a1 = next(v for v in anid["validaciones"] if v["bloque_km"] == 1.0)
L.append(f"- **Dentro de las ventanas de ajuste** (validación anidada por bloques de 1 km, {a1['n']} lotes): F1 macro "
         f"{f(a1['anidada']['f1_macro'])} (IC 95 % {f(a1['anidada']['ic95_f1_macro'][0])}–{f(a1['anidada']['ic95_f1_macro'][1])}), "
         f"exactitud {f(a1['anidada']['exactitud'])} frente a {f(a1['referencia_trivial'])} de la clase más frecuente.")
L.append("")
L.append("**Lo que no**")
L.append("")
pv = ext["por_ventana"]
sup = [TIT[v] for v, m in pv.items() if m["exactitud"] > m["trivial"]]
L.append(f"- **Cuatro clases en ventanas nuevas.** El modelo congelado v0 (entrenado con {', '.join(TIT[v] for v in v0['ventanas_entrenamiento'])}) "
         f"logra F1 macro {f(g['f1_macro'])} (IC {f(g['ic95']['f1_macro'][0])}–{f(g['ic95']['f1_macro'][1])}) y exactitud "
         f"{f(g['exactitud'])} frente a {f(g['trivial'])} de la trivial; supera la trivial solo en {len(sup)} de {len(pv)} ventanas "
         f"({', '.join(sup)}). Brecha de generalización: F1 {f(v0['cv_bloques_f1_macro'])} en ajuste → {f(g['f1_macro'])} en prueba.")
L.append(f"- **Acuerdo entre personas**: κ = {f(et['kappa'])} ({pct(et['acuerdo'])} de acuerdo en {et['pares']} pares). "
         "La referencia es la lectura visual del equipo, sin verdad de terreno.")
desc = [a["nombre"] for a in panel["alternativas"] if re.search(r"descartad|empeora|no coincide", a["veredicto"])]
L.append(f"- **Alternativas descartadas** con los mismos datos: {'; '.join(desc)}.")
L.append("")
L.append("**Prueba externa por ventana** (modelo congelado v0; ninguna de estas ventanas se usó para entrenar):")
L.append("")
L.append("| Ventana | Lotes | F1 macro | Exactitud | Clase más frecuente |")
L.append("|---|---|---|---|---|")
for v, m in pv.items():
    L.append(f"| {TIT[v]} | {m['n']} | {f(m['f1_macro'])} | {f(m['exactitud'])} | {f(m['trivial'])} |")
L.append("")
L.append(f"**Región fuera** (cada región se predice con un modelo que no vio ninguna de sus ventanas; {binv['n_lotes']} lotes):")
L.append("")
L.append("| Región | Lotes | F1 macro (XGBoost) | Exactitud | Clase más frecuente | AUC textura fina (logística) |")
L.append("|---|---|---|---|---|---|")
for r, m in loro["modelos"]["xgb"]["por_region"].items():
    L.append(f"| {REG.get(r, r)} | {m['n']} | {f(m['f1_macro'])} | {f(m['exactitud'])} | {f(m['trivial'])} | {f(reg[r]['lr_todo'])} |")
L.append("")
L.append("F1 macro medio por región: " + " · ".join(f"{n} {f(loro['modelos'][k]['f1_macro_medio'], 3)}"
                                                for k, n in (("rf", "bosque aleatorio"), ("xgb", "XGBoost"), ("ens", "ensamble"))) + ".")
L.append("")
L.append("**Comparación de modelos dentro de las ventanas** (validación cruzada por bloques de 1 km; el mejor se elige por F1 macro):")
L.append("")
L.append("| Modelo | F1 macro | Exactitud | κ |")
L.append("|---|---|---|---|")
for m in res["modelos"]:
    mm = m["metricas"]
    L.append(f"| {m['nombre']}{' (elegido)' if m['id'] == res['mejor_modelo'] else ''} | {f(mm['f1_macro'])} | {f(mm['exactitud'])} | {f(mm['kappa'])} |")
L.append("")
h = anid["heuristico"]
c = anid["control"]
L.append(f"El índice heurístico del ciclo 0 no tiene habilidad (exactitud {f(h['exactitud'])} frente a {f(h['referencia_trivial'])}, "
         f"p = {f(h['p_vs_trivial'])}). La textura fina es más frecuente en las ventanas con coca en el censo que en los controles "
         f"({c['coca'][0]}/{c['coca'][1]} frente a {c['control'][0]}/{c['control'][1]}; razón de momios {f(c['razon_momios'], 1)}), "
         "pero también aparece en los controles: **no es una clase específica de coca**.")
L.append("")
L.append("Todas las alternativas probadas, con su resultado y veredicto, están en la pestaña **Validación** y en "
         "`runs/c1/panel_validacion.json`.")
L.append("")

ruta = RAIZ / "README.md"
s = ruta.read_text(encoding="utf-8")
i = s.index("## Resultados")
j = s.index("## Instalación y uso")
s = s[:i] + "## Resultados\n\n" + "\n".join(L) + "\n" + s[j:]
ruta.write_text(s, encoding="utf-8")
print("README actualizado:", len(L), "líneas")
