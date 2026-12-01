"""Genera las cifras y tablas del artículo IEEE de CHROMA a partir de los archivos de resultados.

Ninguna cifra de resultados se escribe a mano en el .tex: todo sale de aquí.
Uso (desde cualquier carpeta):
    C:\\datos\\pdi-coca\\.venv\\Scripts\\python.exe docs\\articulo\\cifras.py [--etiquetas RUTA.jsonl]

Lee:
    runs/c1/panel_validacion.json   etiquetas, prueba externa, región fuera, binaria, AmazonCRIME, alternativas
    runs/c1/plantilla.json          plantilla de copas (AUC univariado, binaria, cuatro clases)
    modelos/v0.json                 ficha del modelo congelado
    runs/c0/<ventana>/manifest.json lotes por ventana, agrupación temporal y umbral NDVI
    etiquetas (.jsonl)              consenso por ventana y AUC de la plantilla por ventana (mismo cálculo que
                                    scripts/plantilla_rasgos.py; se comprueba que su media reproduzca plantilla.json)
Escribe: cifras.tex y tabla_*.tex en esta carpeta.
Si falta un campo, termina con un mensaje claro: no inventa valores.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

DATOS = Path(r"C:\datos\pdi-coca")
PANEL = DATOS / "runs" / "c1" / "panel_validacion.json"
PLANTILLA = DATOS / "runs" / "c1" / "plantilla.json"
V0 = DATOS / "modelos" / "v0.json"
C0 = DATOS / "runs" / "c0"
AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[1]

NOMBRE_CLASE = {"bloque": "Ordenado", "pasto": "Liso", "mixto": "Copas", "coca": "T.\\,fina"}
NOMBRE_REGION = {"catatumbo": "Catatumbo", "cauca": "Cauca", "control": "Control", "narino": "Nariño",
                 "putumayo": "Putumayo"}
NOMBRE_VENTANA = {"catatumbo_a": "Catatumbo A", "catatumbo_b": "Catatumbo B", "putumayo_a": "Putumayo A",
                  "control_a": "Control A", "narino_a": "Nariño A", "cauca_a": "Cauca A",
                  "control_b": "Control B", "control_c": "Control C"}
# Iniciales de las personas que etiquetaron (prefijo del nombre guardado en el almacén, en minúsculas)
INICIALES = {"helmut": "H.\\,C.", "diego": "D.\\,M.", "daniel": "D.\\,L."}


class Falta(SystemExit):
    pass


def falla(msg: str) -> None:
    raise Falta(f"\n[cifras.py] ERROR: {msg}\nNo se generó cifras.tex. Revise el archivo de resultados.\n")


def leer(ruta: Path) -> dict:
    if not ruta.exists():
        falla(f"no existe {ruta}")
    return json.loads(ruta.read_text(encoding="utf-8"))


BORRADOR = False


def incoherencia(msg: str) -> None:
    if BORRADOR:
        print("[cifras.py] AVISO (borrador): " + msg, file=sys.stderr)
    else:
        falla(msg)


def campo(d, ruta: str, fuente: str):
    """Devuelve d[a][b]... para ruta 'a.b...'; falla con mensaje claro si no existe o es null."""
    x = d
    for p in ruta.split("."):
        if isinstance(x, dict) and p in x:
            x = x[p]
        elif isinstance(x, list) and p.isdigit() and int(p) < len(x):
            x = x[int(p)]
        else:
            falla(f"falta el campo «{ruta}» en {fuente}")
    if x is None:
        falla(f"el campo «{ruta}» vale null en {fuente}")
    return x


def num(x: float, d: int = 3) -> str:
    """Número con coma decimal, válido en texto y en modo matemático."""
    if isinstance(x, float) and (math.isnan(x) or math.isinf(x)):
        falla(f"valor no finito: {x}")
    s = f"{x:.{d}f}"
    return s.replace(".", "{,}")


def entero(n: int) -> str:
    return f"{int(n):,}".replace(",", ".")


def pct(x: float, d: int = 1) -> str:
    return num(100 * x, d) + "\\,\\%"


class Macros:
    def __init__(self):
        self.lineas: list[str] = []
        self.fuentes: list[tuple[str, str, str]] = []

    def __call__(self, nombre: str, valor: str, fuente: str) -> None:
        if not nombre.isalpha():
            raise ValueError(nombre)
        self.lineas.append(f"\\newcommand{{\\{nombre}}}{{{valor}}}% {fuente}")
        self.fuentes.append((nombre, valor, fuente))


def tabla(nombre: str, contenido: str) -> None:
    (AQUI / nombre).write_text("% Generado por cifras.py; no editar a mano.\n" + contenido + "\n", encoding="utf-8")


# ------------------------------------------------------------------------------------------------------------------
def principal() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--etiquetas", type=Path, default=DATOS / "etiquetas" / "ultimo.jsonl")
    ap.add_argument("--borrador", action="store_true",
                    help="solo para redactar: las incoherencias entre etiquetas y resultados se avisan en vez de fallar")
    a = ap.parse_args()
    global BORRADOR
    BORRADOR = a.borrador

    panel, pl, v0 = leer(PANEL), leer(PLANTILLA), leer(V0)
    P, PLf, Vf = "runs/c1/panel_validacion.json", "runs/c1/plantilla.json", "modelos/v0.json"
    M = Macros()

    # ---------------------------------------------------------------- modelo congelado v0
    ventanas_entreno = campo(v0, "ventanas_entrenamiento", Vf)
    M("VoLotes", entero(campo(v0, "n_lotes", Vf)), Vf + " n_lotes")
    M("VoLecturas", entero(campo(v0, "n_etiquetas", Vf)), Vf + " n_etiquetas")
    M("VoRasgos", str(campo(v0, "n_rasgos", Vf)), Vf + " n_rasgos")
    M("VoTemp", num(campo(v0, "temperatura", Vf), 3), Vf + " temperatura")
    M("VoUmbral", num(campo(v0, "umbral_incierto", Vf), 2), Vf + " umbral_incierto")
    f_ajuste = campo(v0, "cv_bloques_f1_macro", Vf)
    M("FAjuste", num(f_ajuste, 3), Vf + " cv_bloques_f1_macro")
    M("VoVentanas", str(len(ventanas_entreno)), Vf + " ventanas_entrenamiento")
    pc = campo(v0, "por_clase", Vf)
    for c, n in (("bloque", "VoOrdenado"), ("pasto", "VoLiso"), ("mixto", "VoCopas"), ("coca", "VoFina")):
        M(n, str(campo(pc, c, Vf + " por_clase")), Vf + f" por_clase.{c}")

    # ---------------------------------------------------------------- etiquetas y acuerdo
    et = campo(panel, "etiquetas", P)
    M("Lecturas", entero(campo(et, "lecturas", P)), P + " etiquetas.lecturas")
    M("LotesLeidos", entero(campo(et, "lotes", P)), P + " etiquetas.lotes")
    M("Arbitrajes", str(campo(et, "arbitrajes", P)), P + " etiquetas.arbitrajes")
    M("KappaHum", num(campo(et, "kappa", P), 2), P + " etiquetas.kappa")
    M("AcuerdoHum", pct(campo(et, "acuerdo", P), 0), P + " etiquetas.acuerdo")
    M("ParesHum", entero(campo(et, "pares", P)), P + " etiquetas.pares")
    parejas = campo(et, "parejas", P)
    if not parejas:
        falla("etiquetas.parejas está vacío en " + P)
    ks = [campo(p, "kappa", P + " parejas") for p in parejas]
    M("KappaMin", num(min(ks), 2), P + " min(etiquetas.parejas[].kappa)")
    M("KappaMax", num(max(ks), 2), P + " max(etiquetas.parejas[].kappa)")
    M("NAnotadores", str(len(campo(et, "por_anotador", P))), P + " len(etiquetas.por_anotador)")

    def ini(nombre: str) -> str:
        for k, v in INICIALES.items():
            if nombre.strip().lower().startswith(k):
                return v
        falla(f"anotador desconocido «{nombre}» (añádalo a INICIALES)")

    por_anot = campo(et, "por_anotador", P)
    filas = []
    for p in sorted(parejas, key=lambda p: -p["n"]):
        filas.append(f"{ini(p['a'])} -- {ini(p['b'])} & {p['n']} & {num(p['kappa'], 3)} & {num(p['acuerdo'], 3)}\\\\")
    filas.append("\\midrule")
    filas.append(f"Todas & {campo(et, 'pares', P)} & {num(et['kappa'], 3)} & {num(et['acuerdo'], 3)}\\\\")
    lect = " · ".join(f"{ini(k)} {entero(v)}" for k, v in sorted(por_anot.items(), key=lambda kv: -kv[1]))
    M("LecturasPorPersona", lect, P + " etiquetas.por_anotador")
    tabla("tabla_kappa.tex",
          "\\begin{tabular}{@{}lrrr@{}}\\toprule\nPareja & $n$ & $\\kappa$ & $p_o$\\\\\\midrule\n"
          + "\n".join(filas) + "\n\\bottomrule\\end{tabular}")

    # ---------------------------------------------------------------- prueba externa
    pe = campo(panel, "prueba_externa", P)
    ventanas_prueba = campo(pe, "ventanas", P)
    if set(ventanas_prueba) & set(ventanas_entreno):
        falla("hay ventanas de prueba que también son de entrenamiento: " + str(set(ventanas_prueba) & set(ventanas_entreno)))
    g = campo(pe, "global", P)
    f_ext = campo(g, "f1_macro", P + " prueba_externa.global")
    M("ExtN", entero(campo(g, "n", P)), P + " prueba_externa.global.n")
    M("FExterna", num(f_ext, 3), P + " prueba_externa.global.f1_macro")
    ic = campo(g, "ic95.f1_macro", P + " prueba_externa.global")
    M("FExtBajo", num(ic[0], 3), P + " prueba_externa.global.ic95.f1_macro[0]")
    M("FExtAlto", num(ic[1], 3), P + " prueba_externa.global.ic95.f1_macro[1]")
    M("ExtExactitud", num(campo(g, "exactitud", P), 3), P + " prueba_externa.global.exactitud")
    M("ExtTrivial", num(campo(g, "trivial", P), 3), P + " prueba_externa.global.trivial")
    M("ExtKappa", num(campo(g, "kappa", P), 3), P + " prueba_externa.global.kappa")
    fpc = campo(g, "f1_por_clase", P)
    M("FFina", num(campo(fpc, "coca", P), 3), P + " prueba_externa.global.f1_por_clase.coca")
    M("FCopas", num(campo(fpc, "mixto", P), 3), P + " prueba_externa.global.f1_por_clase.mixto")
    M("FLiso", num(campo(fpc, "pasto", P), 3), P + " prueba_externa.global.f1_por_clase.pasto")
    M("FOrdenado", num(campo(fpc, "bloque", P), 3), P + " prueba_externa.global.f1_por_clase.bloque")
    icf = campo(g, "ic95.f1_coca", P + " prueba_externa.global")
    M("FFinaBajo", num(icf[0], 3), P + " prueba_externa.global.ic95.f1_coca[0]")
    M("FFinaAlto", num(icf[1], 3), P + " prueba_externa.global.ic95.f1_coca[1]")
    M("ExtExactPond", num(campo(g, "ponderadas.exactitud", P), 3), P + " prueba_externa.global.ponderadas.exactitud")
    M("Brecha", num(f_ajuste - f_ext, 3), Vf + " cv_bloques_f1_macro − " + P + " prueba_externa.global.f1_macro")
    M("BrechaPct", num(100 * (f_ajuste - f_ext) / f_ajuste, 0) + "\\,\\%", "brecha relativa (misma fuente)")

    pv = campo(pe, "por_ventana", P)
    supera = [v for v in ventanas_prueba if campo(pv, f"{v}.exactitud", P) > campo(pv, f"{v}.trivial", P)]
    M("ExtSuperaTrivial", str(len(supera)), P + " prueba_externa.por_ventana (exactitud > trivial)")
    M("ExtNVentanas", str(len(ventanas_prueba)), P + " prueba_externa.ventanas")
    M("ExtSuperaCuales", ", ".join(NOMBRE_VENTANA.get(v, v) for v in supera) or "ninguna",
      P + " prueba_externa.por_ventana")
    filas = []
    for v in ventanas_prueba:
        w = campo(pv, v, P + " prueba_externa.por_ventana")
        ex, tr = campo(w, "exactitud", P), campo(w, "trivial", P)
        exs = f"\\textbf{{{num(ex, 3)}}}" if ex > tr else num(ex, 3)
        filas.append(f"{NOMBRE_VENTANA.get(v, v)} & {campo(w, 'n', P)} & {num(campo(w, 'f1_macro', P), 3)} & {exs} & {num(tr, 3)}\\\\")
    filas.append("\\midrule")
    filas.append(f"Las {len(ventanas_prueba)} juntas & {g['n']} & {num(f_ext, 3)} & {num(g['exactitud'], 3)} & {num(g['trivial'], 3)}\\\\")
    tabla("tabla_externa.tex",
          "\\begin{tabular}{@{}lrrrr@{}}\\toprule\nVentana & Lotes & F1 macro & Exactitud & Trivial\\\\\\midrule\n"
          + "\n".join(filas) + "\n\\bottomrule\\end{tabular}")

    # matriz de confusión
    clases = campo(pe, "clases", P)
    mat = campo(pe, "matriz", P)
    if clases != ["bloque", "pasto", "mixto", "coca"] or len(mat) != 4:
        falla("prueba_externa.clases/matriz no tiene el orden esperado [bloque, pasto, mixto, coca]")
    errores = sum(mat[i][j] for i in range(4) for j in range(4) if i != j)
    M("ConfCopasFina", str(mat[2][3]), P + " prueba_externa.matriz[mixto][coca]")
    M("ConfFinaCopas", str(mat[3][2]), P + " prueba_externa.matriz[coca][mixto]")
    M("ConfErrores", str(errores), P + " suma fuera de la diagonal de prueba_externa.matriz")
    M("ConfFronteraPct", pct((mat[2][3] + mat[3][2]) / errores, 0), "(copas→fina + fina→copas)/errores")
    M("ConfOrdenadoPred", str(sum(mat[i][0] for i in range(4))), P + " columna bloque de prueba_externa.matriz")
    M("ConfOrdenadoN", str(sum(mat[0])), P + " fila bloque de prueba_externa.matriz")
    M("ConfOrdenadoFina", str(mat[0][3]), P + " prueba_externa.matriz[bloque][coca]")

    ctl = campo(pe, "control", P)
    M("CtrlN", str(campo(ctl, "n", P)), P + " prueba_externa.control.n")
    M("CtrlHumFina", str(campo(ctl, "humano_fina", P)), P + " prueba_externa.control.humano_fina")
    M("CtrlModFina", str(campo(ctl, "modelo_fina", P)), P + " prueba_externa.control.modelo_fina")
    M("CtrlFalsas", pct(campo(ctl, "falsas_alarmas", P), 1), P + " prueba_externa.control.falsas_alarmas")
    M("CtrlHumPct", pct(ctl["humano_fina"] / ctl["n"], 0), "humano_fina / n (prueba_externa.control)")

    top = {campo(t, "k", P): t for t in campo(pe, "precision_top", P)}
    for k, nombre in ((10, "Diez"), (25, "Veinticinco"), (50, "Cincuenta"), (100, "Cien")):
        if k not in top:
            falla(f"falta k = {k} en prueba_externa.precision_top de {P}")
        M("Prec" + nombre, num(campo(top[k], "precision", P), 2), P + f" prueba_externa.precision_top[k={k}].precision")
        M("Aciertos" + nombre, str(round(top[k]["precision"] * k)), f"precision × {k}")
        M("Mejora" + nombre, num(campo(top[k], "mejora", P), 2), P + f" prueba_externa.precision_top[k={k}].mejora")
    base = campo(top[10], "base", P)
    M("BaseTop", num(base, 3), P + " prueba_externa.precision_top[].base")
    M("BaseTopPct", pct(base, 1), P + " prueba_externa.precision_top[].base")
    M("AzarCien", str(round(base * 100)), "base × 100")
    mej = [t["mejora"] for t in top.values()]
    M("MejoraMin", num(min(mej), 1), P + " min(precision_top[].mejora)")
    M("MejoraMax", num(max(mej), 1), P + " max(precision_top[].mejora)")
    tabla("tabla_top.tex",
          "\\begin{tabular}{@{}rrrr@{}}\\toprule\n$k$ & Precisión & Base & Precisión/base\\\\\\midrule\n"
          + "\n".join(f"{k} & {num(t['precision'], 2)} & {num(t['base'], 3)} & {num(t['mejora'], 2)}\\\\"
                      for k, t in sorted(top.items()))
          + "\n\\bottomrule\\end{tabular}")

    # ---------------------------------------------------------------- región fuera (cuatro clases) y binaria
    rf = campo(panel, "region_fuera", P)
    regiones = campo(rf, "regiones", P)
    mods = campo(rf, "modelos", P)
    for t, n in (("rf", "RF"), ("xgb", "XGB"), ("ens", "Ens")):
        M("LoroF" + n, num(campo(mods, f"{t}.f1_macro_medio", P + " region_fuera.modelos"), 3),
          P + f" region_fuera.modelos.{t}.f1_macro_medio")
        M("LoroKappa" + n, num(campo(mods, f"{t}.agrupado.kappa", P + " region_fuera.modelos"), 3),
          P + f" region_fuera.modelos.{t}.agrupado.kappa")
    M("LoroN", entero(campo(mods, "xgb.agrupado.n", P)), P + " region_fuera.modelos.xgb.agrupado.n")
    sup_x = [r for r in regiones if campo(mods, f"xgb.por_region.{r}.exactitud", P)
             > campo(mods, f"xgb.por_region.{r}.trivial", P) + 1e-9]
    M("LoroXGBSupera", str(len(sup_x)), P + " region_fuera.modelos.xgb.por_region (exactitud > trivial)")
    M("NRegiones", str(len(regiones)), P + " region_fuera.regiones")

    b = campo(panel, "binaria", P)
    auc = campo(b, "auc_por_region", P)
    am = campo(b, "auc_medio", P)
    M("AUCLR", num(campo(am, "lr_todo", P), 3), P + " binaria.auc_medio.lr_todo")
    M("AUCEst", num(campo(am, "estables_lr", P), 3), P + " binaria.auc_medio.estables_lr")
    M("AUCXGB", num(campo(am, "xgb_todo", P), 3), P + " binaria.auc_medio.xgb_todo")
    lr = {r: campo(auc, f"{r}.lr_todo", P + " binaria.auc_por_region") for r in regiones}
    rmin, rmax = min(lr, key=lr.get), max(lr, key=lr.get)
    M("AUCLRMinRegion", NOMBRE_REGION.get(rmin, rmin), P + " binaria.auc_por_region (mínimo lr_todo)")
    M("AUCLRMin", num(lr[rmin], 3), P + f" binaria.auc_por_region.{rmin}.lr_todo")
    M("AUCLRMaxRegion", NOMBRE_REGION.get(rmax, rmax), P + " binaria.auc_por_region (máximo lr_todo)")
    M("AUCLRMax", num(lr[rmax], 3), P + f" binaria.auc_por_region.{rmax}.lr_todo")
    M("AUCLRSobreSiete", str(sum(v >= 0.7 for v in lr.values())), P + " binaria.auc_por_region (lr_todo ≥ 0,70)")
    if am["lr_todo"] > am["xgb_todo"]:
        frase = ("Que un modelo lineal muy regularizado ordene mejor que XGBoost es coherente con pocas etiquetas "
                 "y cambio de región.")
    else:
        frase = ("Un modelo lineal muy regularizado no supera aquí a XGBoost; la señal transferible no depende "
                 "del clasificador.")
    M("FraseLineal", frase, P + " binaria.auc_medio (lr_todo frente a xgb_todo)")
    M("Prevalencia",num(campo(b, "prevalencia", P), 3), P + " binaria.prevalencia")
    M("BinRasgos", str(campo(b, "n_rasgos", P)), P + " binaria.n_rasgos")
    M("BinLotes", entero(campo(b, "n_lotes", P)), P + " binaria.n_lotes")
    curva = campo(b, "curva_aprendizaje", P)
    M("CurvaPrimera", num(campo(curva, "0.auc", P), 3), P + " binaria.curva_aprendizaje[0].auc")
    M("CurvaMitad", num(next(c["auc"] for c in curva if abs(c["fraccion"] - 0.5) < 1e-9), 3),
      P + " binaria.curva_aprendizaje[fraccion=0,5].auc")
    M("CurvaUltima", num(curva[-1]["auc"], 3), P + " binaria.curva_aprendizaje[-1].auc")
    est = campo(b, "rasgos_estables", P)
    top_est = [k for k, v in sorted(est.items(), key=lambda kv: -kv[1]) if v == max(est.values())]
    M("RasgosEstablesTodos", ", ".join(f"\\texttt{{{k.replace('_', chr(92) + '_')}}}" for k in top_est),
      P + " binaria.rasgos_estables (los de máxima frecuencia)")

    filas = []
    for r in regiones:
        x = campo(mods, f"xgb.por_region.{r}", P)
        filas.append(f"{NOMBRE_REGION.get(r, r)} & {x['n']} & {num(x['trivial'], 3)} & {num(x['exactitud'], 3)} & "
                     f"{num(x['f1_macro'], 3)} & {num(lr[r], 3)} & {num(auc[r]['estables_lr'], 3)} & {num(auc[r]['xgb_todo'], 3)}\\\\")
    filas.append("\\midrule")
    filas.append(f"Media & & & & {num(mods['xgb']['f1_macro_medio'], 3)} & {num(am['lr_todo'], 3)} & "
                 f"{num(am['estables_lr'], 3)} & {num(am['xgb_todo'], 3)}\\\\")
    tabla("tabla_regiones.tex",
          "\\begin{tabular}{@{}lrrrrrrr@{}}\\toprule\n"
          "& & \\multicolumn{3}{c}{Cuatro clases (XGBoost)} & \\multicolumn{3}{c}{AUC «t.\\ fina» frente al resto}\\\\\n"
          "\\cmidrule(lr){3-5}\\cmidrule(l){6-8}\n"
          "Región fuera & Lotes & Trivial & Exactitud & F1 macro & Logística & Estables & XGBoost\\\\\\midrule\n"
          + "\n".join(filas) + "\n\\bottomrule\\end{tabular}")

    # ---------------------------------------------------------------- validación anidada (dentro de las ventanas vistas)
    an = campo(panel, "anidada.validaciones", P)
    por_km = {float(campo(v_, "bloque_km", P + " anidada.validaciones")): v_ for v_ in an}
    for km, nombre in ((1.0, "Uno"), (2.5, "Dos")):
        if km not in por_km:
            falla(f"falta la validación anidada con bloques de {km} km en {P}")
        v_ = por_km[km]
        M("AnidF" + nombre, num(campo(v_, "anidada.f1_macro", P), 3), P + f" anidada.validaciones[bloque_km={km}].anidada.f1_macro")
        ic_ = campo(v_, "anidada.ic95_f1_macro", P)
        M("AnidBajo" + nombre, num(ic_[0], 3), P + f" anidada.validaciones[bloque_km={km}].anidada.ic95_f1_macro[0]")
        M("AnidAlto" + nombre, num(ic_[1], 3), P + f" anidada.validaciones[bloque_km={km}].anidada.ic95_f1_macro[1]")
        M("AnidExact" + nombre, num(campo(v_, "anidada.exactitud", P), 3), P + f" anidada.validaciones[bloque_km={km}].anidada.exactitud")
    M("AnidTrivial", num(campo(por_km[1.0], "referencia_trivial", P), 3), P + " anidada.validaciones[bloque_km=1].referencia_trivial")
    M("AnidN", entero(campo(por_km[1.0], "n", P)), P + " anidada.validaciones[bloque_km=1].n")
    M("ExtLecturas", entero(campo(pe, "n_etiquetas", P)), P + " prueba_externa.n_etiquetas")

    # ---------------------------------------------------------------- AmazonCRIME
    ex = campo(panel, "externo", P)
    M("AmzFUno", num(campo(ex, "f1_macro_cv", P), 2), P + " externo.f1_macro_cv")
    M("AmzAUC", num(campo(ex, "auc_agrupado", P), 2), P + " externo.auc_agrupado")

    # ---------------------------------------------------------------- plantilla de copas
    au = campo(pl, "auc_univariado", PLf)
    M("PlDensDos", num(campo(au, "pl_dens_ha_r20", PLf), 3), PLf + " auc_univariado.pl_dens_ha_r20")
    M("PlDensUno", num(campo(au, "pl_dens_ha_r15", PLf), 3), PLf + " auc_univariado.pl_dens_ha_r15")
    M("PlBinBase", num(campo(pl, "binaria.base", PLf), 3), PLf + " binaria.base")
    M("PlBinMas", num(campo(pl, "binaria.base + plantilla", PLf), 3), PLf + " binaria['base + plantilla']")
    M("PlBinSolo", num(campo(pl, "binaria.solo plantilla", PLf), 3), PLf + " binaria['solo plantilla']")
    M("PlCuatroBase", num(campo(pl, "cuatro_clases.base.xgb", PLf), 3), PLf + " cuatro_clases.base.xgb")
    M("PlCuatroMas", num(campo(pl, "cuatro_clases.base + plantilla.xgb", PLf), 3),
      PLf + " cuatro_clases['base + plantilla'].xgb")

    # ---------------------------------------------------------------- manifiestos y consenso por ventana
    todas = list(ventanas_entreno) + list(ventanas_prueba)
    man = {}
    for v in todas:
        m = leer(C0 / v / "manifest.json")
        e = {x["id"]: x for x in campo(m, "etapas", f"runs/c0/{v}/manifest.json")}
        f = f"runs/c0/{v}/manifest.json"
        man[v] = {
            "lotes": campo(e, "segmentacion.metricas.objetos_finales", f),
            "agrup": campo(e, "compuestos.parametros.agrupacion", f),
            "umbral": campo(e, "umbral.parametros.umbral_ndvi_usado", f),
            "otsu": campo(e, "umbral.parametros.otsu_ndvi", f),
            "titulo": campo(m, "ventana.titulo", f),
            "rol": campo(m, "ventana.rol", f),
        }
    M("TotalLotes", entero(sum(x["lotes"] for x in man.values())), "suma de segmentacion.metricas.objetos_finales en runs/c0/*/manifest.json")
    M("NVentanas", str(len(todas)), "ventanas de v0.json + prueba_externa.ventanas")
    tope = [v for v in todas if abs(man[v]["umbral"] - man[v]["otsu"]) > 1e-6]
    M("OtsuAcotado", str(len(tope)), "runs/c0/*/manifest.json (umbral_ndvi_usado ≠ otsu_ndvi)")

    sys.path.insert(0, str(RAIZ / "src"))
    try:
        import numpy as np
        import pandas as pd
        from sklearn.metrics import roc_auc_score

        from coca.modelos import datos as D
    except Exception as exc:  # noqa: BLE001
        falla(f"no se pudo importar coca/pandas/sklearn ({exc}); use C:\\datos\\pdi-coca\\.venv\\Scripts\\python.exe")
    if not a.etiquetas.exists():
        falla(f"no existe el archivo de etiquetas {a.etiquetas}")
    lect = D.para_modelo(D.leer_jsonl(a.etiquetas))
    cons = D.consenso(lect)
    cons = cons[cons["ventana"].isin(todas)]
    if len(cons) != et["lotes"]:
        incoherencia(f"el consenso de {a.etiquetas.name} da {len(cons)} lotes y el panel dice {et['lotes']}: "
              "las etiquetas no son las del panel (pase --etiquetas con el archivo usado por panel-validacion)")
    n4 = int(cons["clase"].isin(D.CLASES_ENTRENO).sum())
    if n4 != mods["xgb"]["agrupado"]["n"]:
        incoherencia(f"consenso en cuatro clases = {n4} y región fuera usa {mods['xgb']['agrupado']['n']} lotes")
    M("LotesCuatro", entero(n4), f"consenso de {a.etiquetas.name} (coincide con region_fuera.agrupado.n)")
    filas = []
    for i, v in enumerate(todas):
        c = cons[cons["ventana"] == v]["clase"]
        c4 = c[c.isin(D.CLASES_ENTRENO)]
        fina = (c4 == "coca").mean() if len(c4) else float("nan")
        mun = man[v]["titulo"].split("—")[-1].strip()
        uso = "Ajuste" if v in ventanas_entreno else "Prueba"
        if i == len(ventanas_entreno):
            filas.append("\\midrule")
        filas.append(f"{NOMBRE_VENTANA.get(v, v)} & {mun} & {man[v]['rol']} & {uso} & {man[v]['lotes']} & "
                     f"{len(c)} & {len(c4)} & {num(100 * fina, 0)}\\\\")
    filas.append("\\midrule")
    cc4 = cons[cons["clase"].isin(D.CLASES_ENTRENO)]
    filas.append(f"Total & & & & {entero(sum(x['lotes'] for x in man.values()))} & {entero(len(cons))} & "
                 f"{entero(len(cc4))} & {num(100 * (cc4['clase'] == 'coca').mean(), 0)}\\\\")
    tabla("tabla_ventanas.tex",
          "\\begin{tabular}{@{}llllrrrr@{}}\\toprule\n"
          "Ventana & Municipio & Rol & Uso & Lotes & Leídos & 4 cl. & \\% fina\\\\\\midrule\n"
          + "\n".join(filas) + "\n\\bottomrule\\end{tabular}")
    ctl_fina = [100 * (cons[(cons.ventana == v) & cons.clase.isin(D.CLASES_ENTRENO)]["clase"] == "coca").mean()
                for v in todas if man[v]["rol"] == "control"]
    M("FinaCtrlMin", num(min(ctl_fina), 0), "consenso por ventana de control")
    M("FinaCtrlMax", num(max(ctl_fina), 0), "consenso por ventana de control")

    # AUC de la densidad de copas por ventana: mismo cálculo que scripts/plantilla_rasgos.py
    ruta_pl = C0 / "patrones" / "plantilla.parquet"
    if not ruta_pl.exists():
        falla(f"no existe {ruta_pl}")
    plq = pd.read_parquet(ruta_pl)
    df = D.conjunto("c0", todas, lect)
    df = df[df["clase"].isin(D.CLASES_ENTRENO)].merge(plq, on=["ventana", "objeto_id"], how="left").reset_index(drop=True)
    y = (df["clase"] == "coca").to_numpy()
    por_v = {}
    for v in todas:
        m = (df["ventana"] == v).to_numpy() & df["pl_dens_ha_r20"].notna().to_numpy()
        if m.sum() >= 30 and 0 < y[m].sum() < m.sum():
            por_v[v] = float(roc_auc_score(y[m], df.loc[m, "pl_dens_ha_r20"]))
    media = float(np.mean(list(por_v.values())))
    if abs(media - au["pl_dens_ha_r20"]) > 0.002:
        incoherencia(f"la media del AUC por ventana recalculada ({media:.4f}) no reproduce plantilla.json "
              f"({au['pl_dens_ha_r20']:.4f}): plantilla.json y las etiquetas no son de la misma corrida")
    sobre = [v for v in por_v if por_v[v] > 0.5]
    bajo = [v for v in por_v if por_v[v] <= 0.5]
    M("PlSobre", str(len(sobre)), "AUC por ventana recalculado (plantilla.parquet + etiquetas); media = plantilla.json")
    M("PlVentanas", str(len(por_v)), "ventanas con ambas clases y ≥ 30 lotes")
    M("PlBajo", ("; ".join(f"{NOMBRE_VENTANA.get(v, v)}: {num(por_v[v], 2)}" for v in bajo)) or "ninguna",
      "AUC por ventana ≤ 0,5")
    vmin = min(por_v, key=por_v.get)
    vmax = max(por_v, key=por_v.get)
    M("PlMinV", f"{NOMBRE_VENTANA.get(vmin, vmin)} ({num(por_v[vmin], 2)})", "AUC por ventana mínimo")
    M("PlMaxV", f"{NOMBRE_VENTANA.get(vmax, vmax)} ({num(por_v[vmax], 2)})", "AUC por ventana máximo")

    # ---------------------------------------------------------------- alternativas
    alt = {a_["id"]: a_ for a_ in campo(panel, "alternativas", P)}
    for k in ("fenologia", "swir", "emb_resnet", "norm"):
        if k not in alt:
            falla(f"falta la alternativa «{k}» en {P}")
    filas = [
        f"Bosque aleatorio / XGBoost / ensamble & F1 región fuera {num(mods['rf']['f1_macro_medio'], 2)} / "
        f"{num(mods['xgb']['f1_macro_medio'], 2)} / {num(mods['ens']['f1_macro_medio'], 2)} & equivalentes\\\\",
        f"Regresión logística ($C=0{{,}}01$) & AUC binario {num(am['lr_todo'], 2)} & mejor en binario\\\\",
        f"Rasgos estables + logística & AUC binario {num(am['estables_lr'], 2)} & casi igual, menos rasgos\\\\",
        f"Plantilla de copas añadida & AUC {num(pl['binaria']['base'], 3)} $\\to$ {num(pl['binaria']['base + plantilla'], 3)}; "
        f"F1 {num(pl['cuatro_clases']['base']['xgb'], 3)} $\\to$ {num(pl['cuatro_clases']['base + plantilla']['xgb'], 3)} & marginal\\\\",
    ]
    for k, nombre in (("fenologia", "Fenología (35 rasgos)"), ("swir", "SWIR y \\emph{red-edge}"),
                      ("emb_resnet", "Embeddings ResNet-50"), ("norm", "Normalización por ventana")):
        r = alt[k]["resultado"].replace("→", "$\\to$").replace("–", "--")
        filas.append(f"{nombre} & {r} & {alt[k]['veredicto']}\\\\")
    filas.append(f"AmazonCRIME & F1 {num(ex['f1_macro_cv'], 2)} en sus datos; AUC {num(ex['auc_agrupado'], 2)} con las nuestras & no coincide\\\\")
    tabla("tabla_alternativas.tex",
          "\\begin{tabular}{@{}>{\\raggedright\\arraybackslash}p{2.5cm}>{\\raggedright\\arraybackslash}p{3.2cm}>{\\raggedright\\arraybackslash}p{1.55cm}@{}}\\toprule\nAlternativa & Resultado & Veredicto\\\\\\midrule\n"
          + "\n".join(filas) + "\n\\bottomrule\\end{tabular}")

    # ---------------------------------------------------------------- escribir
    cab = ("% Generado por cifras.py el " + __import__("datetime").datetime.now().strftime("%Y-%m-%d %H:%M")
           + f"; panel generado {panel.get('generado', '?')}. No editar a mano.\n")
    (AQUI / "cifras.tex").write_text(cab + "\n".join(M.lineas) + "\n", encoding="utf-8")
    print(f"cifras.tex: {len(M.lineas)} macros · tablas: kappa, externa, top, regiones, ventanas, alternativas")
    for n, v, f in M.fuentes:
        print(f"  \\{n:22s} = {v:28s} ← {f}")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    principal()
