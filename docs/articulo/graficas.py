"""Gráficas del artículo IEEE de CHROMA (PDF vectorial) a partir de los mismos archivos de resultados que cifras.py.

Uso: C:\\datos\\pdi-coca\\.venv\\Scripts\\python.exe docs\\articulo\\graficas.py
Lee runs/c1/panel_validacion.json; escribe figuras/g_*.pdf. Si falta un campo, falla con mensaje claro.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from matplotlib.colors import LinearSegmentedColormap  # noqa: E402

PANEL = Path(r"C:\datos\pdi-coca\runs\c1\panel_validacion.json")
SALIDA = Path(__file__).resolve().parent / "figuras"

# Okabe-Ito
AZUL, NARANJA, BERMELLON, CELESTE, VERDE = "#0072B2", "#E69F00", "#D55E00", "#56B4E9", "#009E73"
GRIS, TINTA, TINTA2 = "#BBBBBB", "#222222", "#555555"

NOMBRE_VENTANA = {"narino_a": "Nariño A", "cauca_a": "Cauca A", "control_b": "Control B", "control_c": "Control C"}
NOMBRE_REGION = {"catatumbo": "Catatumbo", "cauca": "Cauca", "control": "Control", "narino": "Nariño",
                 "putumayo": "Putumayo"}
CLASES = {"bloque": "Ordenado", "pasto": "Liso", "mixto": "Copas", "coca": "T. fina"}

ANCHO = 3.45  # pulgadas: una columna IEEE


def falla(msg: str):
    raise SystemExit(f"\n[graficas.py] ERROR: {msg}\n")


def campo(d, ruta: str):
    x = d
    for p in ruta.split("."):
        if isinstance(x, dict) and p in x:
            x = x[p]
        else:
            falla(f"falta el campo «{ruta}» en {PANEL}")
    if x is None:
        falla(f"el campo «{ruta}» vale null en {PANEL}")
    return x


def coma(x: float, d: int = 2) -> str:
    return f"{x:.{d}f}".replace(".", ",")


def estilo():
    plt.rcParams.update({
        "font.family": "serif",
        "font.serif": ["Times New Roman", "Nimbus Roman", "DejaVu Serif"],
        "mathtext.fontset": "stix",
        "font.size": 8, "axes.titlesize": 8, "axes.labelsize": 8,
        "xtick.labelsize": 7.5, "ytick.labelsize": 7.5, "legend.fontsize": 7,
        "axes.edgecolor": TINTA2, "axes.linewidth": 0.6, "axes.labelcolor": TINTA,
        "xtick.color": TINTA2, "ytick.color": TINTA2, "xtick.major.width": 0.6, "ytick.major.width": 0.6,
        "axes.spines.top": False, "axes.spines.right": False,
        "axes.grid": False, "legend.frameon": False,
        "pdf.fonttype": 42, "savefig.bbox": "tight", "savefig.pad_inches": 0.02,
        "axes.formatter.use_locale": False,
    })


def eje_coma(ax, eje="y", d=1):
    from matplotlib.ticker import FuncFormatter
    f = FuncFormatter(lambda v, _: coma(v, d))
    (ax.yaxis if eje == "y" else ax.xaxis).set_major_formatter(f)


def rejilla(ax, eje="y"):
    ax.grid(axis=eje, color="#E6E6E6", linewidth=0.5)
    ax.set_axisbelow(True)


def exactitud_ventanas(pe):
    ventanas = campo(pe, "ventanas")
    pv = campo(pe, "por_ventana")
    g = campo(pe, "global")
    nombres = [NOMBRE_VENTANA.get(v, v) for v in ventanas] + ["Las cuatro"]
    ex = [campo(pv, f"{v}.exactitud") for v in ventanas] + [campo(g, "exactitud")]
    tr = [campo(pv, f"{v}.trivial") for v in ventanas] + [campo(g, "trivial")]
    x = np.arange(len(nombres))
    w = 0.36
    fig, ax = plt.subplots(figsize=(ANCHO, 1.85))
    ax.bar(x - w / 2 - 0.01, ex, w, color=AZUL, label="Modelo v0 (exactitud)")
    ax.bar(x + w / 2 + 0.01, tr, w, color=GRIS, label="Trivial (clase más frecuente)")
    for i, (e, t) in enumerate(zip(ex, tr)):
        ax.text(i - w / 2 - 0.01, e + 0.015, coma(e), ha="center", va="bottom", fontsize=6.3, color=TINTA)
        ax.text(i + w / 2 + 0.01, t + 0.015, coma(t), ha="center", va="bottom", fontsize=6.3, color=TINTA2)
    ax.axvline(len(ventanas) - 0.5, color=TINTA2, linewidth=0.5, linestyle=":")
    ax.set_xticks(x, nombres)
    ax.set_ylim(0, 1)
    ax.set_ylabel("Exactitud")
    eje_coma(ax)
    rejilla(ax)
    ax.legend(loc="upper left", ncol=2, bbox_to_anchor=(0, 1.12), handlelength=1.2, columnspacing=1.0)
    fig.savefig(SALIDA / "g_exactitud_ventanas.pdf")
    plt.close(fig)


def auc_regiones(b, regiones):
    auc = campo(b, "auc_por_region")
    am = campo(b, "auc_medio")
    nombres = [NOMBRE_REGION.get(r, r) for r in regiones] + ["Media"]
    lr = [campo(auc, f"{r}.lr_todo") for r in regiones] + [campo(am, "lr_todo")]
    xg = [campo(auc, f"{r}.xgb_todo") for r in regiones] + [campo(am, "xgb_todo")]
    y = np.arange(len(nombres))[::-1]
    fig, ax = plt.subplots(figsize=(ANCHO, 1.95))
    h = 0.36
    ax.barh(y + h / 2 + 0.01, lr, h, color=AZUL, label="Regresión logística")
    ax.barh(y - h / 2 - 0.01, xg, h, color=NARANJA, label="XGBoost")
    for yi, a_, b_ in zip(y, lr, xg):
        ax.text(a_ + 0.008, yi + h / 2 + 0.01, coma(a_), va="center", fontsize=6.3, color=TINTA)
        ax.text(b_ + 0.008, yi - h / 2 - 0.01, coma(b_), va="center", fontsize=6.3, color=TINTA2)
    ax.axvline(0.5, color=BERMELLON, linewidth=0.9, linestyle="--", label="Azar")
    ax.axhline(0.5, color=TINTA2, linewidth=0.5, linestyle=":")
    ax.set_yticks(y, nombres)
    ax.set_xlim(0.4, 0.95)
    ax.set_xlabel("AUC «textura fina» frente al resto (región fuera)")
    eje_coma(ax, "x")
    rejilla(ax, "x")
    ax.legend(loc="lower left", ncol=3, bbox_to_anchor=(0, 1.0), handlelength=1.4, columnspacing=1.0)
    fig.savefig(SALIDA / "g_auc_regiones.pdf")
    plt.close(fig)


def matriz(pe):
    clases = campo(pe, "clases")
    m = np.array(campo(pe, "matriz"), dtype=float)
    if m.shape != (len(clases), len(clases)):
        falla("prueba_externa.matriz no es cuadrada")
    filas = m.sum(axis=1, keepdims=True)
    n = np.divide(m, filas, out=np.zeros_like(m), where=filas > 0)
    cmap = LinearSegmentedColormap.from_list("azules", ["#FFFFFF", "#9CC7E4", AZUL, "#003A5C"])
    fig, ax = plt.subplots(figsize=(ANCHO * 0.82, 2.35))
    ax.imshow(n, cmap=cmap, vmin=0, vmax=1)
    for i in range(len(clases)):
        for j in range(len(clases)):
            col = "white" if n[i, j] > 0.5 else TINTA
            ax.text(j, i - 0.12, coma(n[i, j]), ha="center", va="center", fontsize=7.5, color=col,
                    fontweight="bold" if i == j else "normal")
            ax.text(j, i + 0.22, f"({int(m[i, j])})", ha="center", va="center", fontsize=6, color=col)
    et = [CLASES.get(c, c) for c in clases]
    ax.set_xticks(range(len(clases)), et)
    ax.set_yticks(range(len(clases)), [f"{e} ({int(t)})" for e, t in zip(et, filas[:, 0])])
    ax.set_xlabel("Clase predicha por el modelo v0")
    ax.set_ylabel("Consenso humano (lotes)")
    for s in ax.spines.values():
        s.set_visible(False)
    ax.tick_params(length=0)
    fig.savefig(SALIDA / "g_matriz_confusion.pdf")
    plt.close(fig)


def precision_k(pe):
    top = sorted(campo(pe, "precision_top"), key=lambda t: t["k"])
    if not top:
        falla("prueba_externa.precision_top está vacío")
    ks = [t["k"] for t in top]
    pr = [t["precision"] for t in top]
    base = top[0]["base"]
    x = np.arange(len(ks))
    fig, ax = plt.subplots(figsize=(ANCHO, 1.75))
    ax.bar(x, pr, 0.55, color=AZUL, label="Precisión entre los $k$ primeros")
    for i, p in enumerate(pr):
        ax.text(i, p + 0.015, coma(p), ha="center", va="bottom", fontsize=6.8, color=TINTA)
    ax.axhline(base, color=BERMELLON, linewidth=0.9, linestyle="--",
               label=f"Base (proporción en la prueba): {coma(base, 3)}")
    ax.set_xticks(x, [f"$k$ = {k}" for k in ks])
    ax.set_ylim(0, 1)
    ax.set_ylabel("Proporción con «textura fina»")
    eje_coma(ax)
    rejilla(ax)
    ax.legend(loc="upper right", handlelength=1.6)
    fig.savefig(SALIDA / "g_precision_k.pdf")
    plt.close(fig)


def principal():
    if not PANEL.exists():
        falla(f"no existe {PANEL}")
    panel = json.loads(PANEL.read_text(encoding="utf-8"))
    SALIDA.mkdir(exist_ok=True)
    estilo()
    pe = campo(panel, "prueba_externa")
    exactitud_ventanas(pe)
    auc_regiones(campo(panel, "binaria"), campo(panel, "region_fuera.regiones"))
    matriz(pe)
    precision_k(pe)
    print("graficas.py: 4 figuras en", SALIDA)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    principal()
