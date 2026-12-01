"""CLI: ``coca correr``, ``coca servir``, ``coca esquema``."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import typer
from rich.console import Console

# La consola de Windows usa cp1252 por defecto; los textos del pipeline llevan → · ≥ etc.
for _flujo in (sys.stdout, sys.stderr):
    if hasattr(_flujo, "reconfigure"):
        _flujo.reconfigure(encoding="utf-8", errors="replace")

app = typer.Typer(add_completion=False, help="Pipeline PDI-COCA")
con = Console()


@app.command()
def correr(
    ventana: str = typer.Option("catatumbo_a", help="Nombre en config/ventanas.yaml"),
    anio: int = typer.Option(2024),
    ciclo: str = typer.Option("c0"),
    presupuesto: str = typer.Option("S"),
    sin_cache: bool = typer.Option(False, help="Volver a descargar de Earth Engine"),
):
    """Ejecuta el pipeline completo sobre una ventana y escribe runs/<ciclo>/<ventana>/."""
    from .pipeline import ejecutar

    ejecutar(ventana=ventana, anio=anio, ciclo=ciclo, presupuesto=presupuesto, usar_cache=not sin_cache)


@app.command()
def muestra(
    ventanas: str = typer.Option("catatumbo_a,catatumbo_b,putumayo_a,control_a", help="Separadas por coma"),
    ciclo: str = typer.Option("c0"),
    n: int = typer.Option(150, help="Objetos por ventana con coca"),
    n_control: int = typer.Option(100, help="Objetos por ventana de control"),
    fase: int = typer.Option(1, help="0 = zonas nuevas (se sirven primero); 1 = muestra original"),
    nucleo: int = typer.Option(0, help="Lotes por ventana que leen TODAS las personas (núcleo común)"),
):
    """Genera la muestra estratificada para fotointerpretación (runs/<ciclo>/<ventana>/muestra.json)."""
    from . import config
    from .etiquetado.muestra import generar

    total = 0
    for v in [x.strip() for x in ventanas.split(",") if x.strip()]:
        rol = config.ventana(v).rol
        r = generar(ciclo, v, n=n_control if rol == "control" else n, fase=fase, nucleo=nucleo)
        total += r["n"]
        con.print(f"{v:14s} {r['n']:4d} objetos · {r['n_doble']} doble lectura · estratos "
                  + ", ".join(f"{h} {d['n_h']}/{d['N_h']}" for h, d in r["estratos"].items()))
    con.print(f"[green]Total {total} objetos en la muestra")


@app.command("etiquetas-bajar")
def etiquetas_bajar(salida: Path = typer.Option(None, help="Archivo .jsonl de destino")):
    """Descarga las etiquetas del almacén de Modal a un archivo local (copia de seguridad y entrenamiento)."""
    from datetime import datetime

    from .config import ajustes
    from .etiquetado.almacen import AlmacenModal, exportar_jsonl

    salida = salida or ajustes().data / "etiquetas" / f"etiquetas_{datetime.now():%Y%m%d_%H%M}.jsonl"
    n = exportar_jsonl(AlmacenModal(), salida)
    con.print(f"[green]{n} etiquetas → {salida}")


@app.command()
def entrenar(
    fuente: str = typer.Option("modal", help="modal | local | sinteticas | ruta a un .jsonl"),
    ventanas: str = typer.Option("catatumbo_a,catatumbo_b,putumayo_a,control_a"),
    origen: str = typer.Option("c0", help="Ciclo cuyas corridas y muestras se usan"),
    destino: str = typer.Option("c1", help="Ciclo nuevo donde se escriben los resultados"),
):
    """Entrena y evalúa los clasificadores (E1–E5, control), calibra y aplica el mejor a todas las ventanas."""
    from . import config
    from .config import ajustes
    from .etiquetado.rutas import acuerdo_por_parejas
    from .modelos import aplicar as ap
    from .modelos import clasificar as cl
    from .modelos import datos as D
    from .pipeline import _actualizar_indice

    lista = [x.strip() for x in ventanas.split(",") if x.strip()]
    sintetico = fuente == "sinteticas"
    if sintetico:
        etiquetas = D.sinteticas(origen, lista)
        destino = destino if destino != "c1" else "c1_sintetico"
    elif fuente == "modal":
        from .etiquetado.almacen import AlmacenModal, exportar_jsonl

        etiquetas = AlmacenModal().todas()
        exportar_jsonl(AlmacenModal(), ajustes().data / "etiquetas" / f"entreno_{destino}.jsonl")
    elif fuente == "local":
        from .etiquetado.almacen import AlmacenSQLite

        etiquetas = AlmacenSQLite(ajustes().data / "etiquetas.db").todas()
    else:
        etiquetas = D.leer_jsonl(Path(fuente))
    etiquetas = D.para_modelo(etiquetas)  # lecturas a ciegas + arbitrajes; sin las personas excluidas (las revisiones asistidas no cuentan)
    ciegas = [e for e in etiquetas if e.modo == "ciego"]
    con.print(f"{len(ciegas)} lecturas a ciegas ({fuente}) de {len({e.anotador.strip().lower() for e in ciegas})} anotadores · "
              f"{len(etiquetas) - len(ciegas)} arbitrajes")
    _, kappa, _, _ = acuerdo_por_parejas(ciegas)

    df = D.conjunto(origen, lista, etiquetas)
    titulos = {v: config.ventana(v).titulo for v in lista}
    roles = {v: config.ventana(v).rol for v in lista}
    res, final = cl.experimentos(df, destino, sintetico, kappa, titulos, roles, {})
    ha_mapa = ap.aplicar(final["modelo"], final["temperatura"], final["clases"], lista, origen, destino,
                         cl.UMBRAL_INCIERTO, sintetico)
    for a in res.areas:
        a.ha_mapa = round(ha_mapa.get(a.ventana, 0.0), 2)
    ap.guardar_resultado(res, destino)
    from .salidas import predios as pr

    for v in lista:  # la señal por predio se recalcula con los candidatos del modelo
        try:
            pr.actualizar_ventana(destino, v)
        except Exception as exc:  # el catastro es contexto: su falla no invalida el entrenamiento
            con.print(f"[yellow]Predios de {v} no actualizados: {exc}")
    _actualizar_indice(ajustes().runs)
    con.print(f"[green]Mejor modelo: {res.mejor_modelo} · T = {res.temperatura:.3f} → runs/{destino}/")
    for h in res.hipotesis:
        con.print(f"  {h.id} {h.resultado}: {h.evidencia}")
    for a in res.areas:
        con.print(f"  {a.ventana:12s} coca (referencia) {a.ha:7.1f} ha IC95 [{a.ic95[0]:.1f}, {a.ic95[1]:.1f}] · mapa {a.ha_mapa:.1f} ha")


@app.command()
def analizar(
    lon: float = typer.Option(..., help="Longitud (WGS84), p. ej. -76.91"),
    lat: float = typer.Option(..., help="Latitud (WGS84), p. ej. 0.43"),
    km: float = typer.Option(3.0, help="Lado del cuadrado en km (0,5 a 6)"),
    nombre: str = typer.Option("consulta", help="Nombre corto de la consulta"),
    anio: int = typer.Option(2024),
    modelo: str = typer.Option("v0", help="Modelo congelado a usar (coca congelar)"),
    sin_cache: bool = typer.Option(False, help="Volver a descargar de Earth Engine"),
):
    """Analiza una coordenada cualquiera de extremo a extremo con el modelo congelado (2–5 min en frío)."""
    from . import analizar as AZ

    r = AZ.analizar(lon, lat, km, nombre, anio, modelo, sin_cache, avisar=con.print)
    con.print(f"[green]{r['lotes']} lotes · {r['area_ha']:.0f} ha · {r['total_s']:.0f} s · ciclo {r['ciclo']} · ventana {r['ventana']}")
    con.print("  lotes por clase: " + ", ".join(f"{k} {n}" for k, n in r["lotes_por_clase"].items()))
    con.print("  mayor probabilidad de textura fina: " + ", ".join(f"#{t['objeto_id']} ({t['prob']:.2f})" for t in r["top_prob_textura_fina"]))
    con.print(f"  [yellow]{r['aviso']}")


@app.command()
def predios(
    ciclo: str = typer.Option("c0"),
    ventanas: str = typer.Option("catatumbo_a,catatumbo_b,putumayo_a,control_a"),
):
    """Descarga el catastro IGAC, lo cruza con los lotes candidatos del ciclo y lo añade a cada manifiesto."""
    from .salidas import predios as pr

    for v in [x.strip() for x in ventanas.split(",") if x.strip()]:
        info = pr.actualizar_ventana(ciclo, v)
        con.print(f"{v:12s} {info['predios']:4d} predios · cobertura {info['cobertura_catastral']:.0%} · "
                  f"{info['predios_con_senal']} con señal · agro sin catastro {info['frac_agro_sin_catastro']:.0%}")


@app.command()
def temporal(
    regiones: str = typer.Option("catatumbo,putumayo,control", help="Claves de config/regiones.yaml"),
    ventanas: str = typer.Option("catatumbo_a,catatumbo_b,putumayo_a,control_a", help="Ventanas a 10 m"),
    desde: int = typer.Option(2018),
    hasta: int = typer.Option(2025),
):
    """Genera la línea de tiempo anual (movimiento satelital) de regiones y ventanas."""
    import yaml

    from . import config
    from .config import RAIZ, ajustes
    from .malla import Malla
    from .pipeline import _actualizar_indice
    from .salidas.temporal import generar

    anios = list(range(desde, hasta + 1))
    regs = yaml.safe_load((RAIZ / "config" / "regiones.yaml").read_text(encoding="utf-8"))
    vent = [v.strip() for v in ventanas.split(",") if v.strip()]
    for r in [x.strip() for x in regiones.split(",") if x.strip()]:
        c = regs[r]
        m = Malla.desde_centro(c["lon"], c["lat"], c["km"], c["epsg"], c["resolucion_m"])
        dentro = [v for v in vent if config.ventana(v).region == r]
        generar(f"region_{r}", c["titulo"], "region", m, anios, c.get("municipio_censo"), dentro)
    for v in vent:
        cfg = config.ventana(v)
        m = Malla.desde_centro(cfg.lon, cfg.lat, cfg.km, cfg.epsg, 10)
        muni = {"catatumbo": "Tibú", "putumayo": "Puerto Asís"}.get(cfg.region)
        generar(f"ventana_{v}", cfg.titulo, "ventana", m, anios, muni, [v])
    _actualizar_indice(ajustes().runs)
    con.print("[green]Líneas de tiempo listas en runs/temporal/")


@app.command("alta-res")
def alta_res_cmd(
    ciclo: str = typer.Option("c0"),
    ventanas: str = typer.Option("catatumbo_a,catatumbo_b,putumayo_a,control_a"),
):
    """Descarga la imagen de muy alta resolución (Esri) de cada lote. Solo local: no se versiona ni se publica."""
    from .ingesta import alta_res

    meta = alta_res.descargar(ciclo, [v.strip() for v in ventanas.split(",") if v.strip()])
    con.print(f"[green]{len(meta)} recortes · {int((meta['frac_teselas_validas'] < 1).sum())} con teselas faltantes")


@app.command()
def patrones(
    ciclo: str = typer.Option("c0"),
    ventanas: str = typer.Option("catatumbo_a,catatumbo_b,putumayo_a,control_a"),
    k: int = typer.Option(0, help="Número de grupos (0 = elegir con las pruebas)"),
    sin_cnn: bool = typer.Option(False, help="Solo rasgos manuales (sin la mirada de la ResNet-18)"),
):
    """Mide la textura de cada lote, prueba representaciones, descubre grupos de patrones y señala los raros."""
    from .modelos import patrones as P

    res = P.descubrir(ciclo, [v.strip() for v in ventanas.split(",") if v.strip()], k=k or None, con_cnn=not sin_cnn)
    for g in res.grupos:
        con.print(f"  grupo {g.id:2d} · {g.n:4d} lotes ({g.fraccion:5.1%}) · {g.resumen}")
    con.print(f"[green]{res.n_objetos} lotes · {res.k} grupos ({res.representacion}) · {res.n_raros} patrones raros → "
              f"runs/{ciclo}/patrones/")


@app.command("patrones-validar")
def patrones_validar(
    ciclo: str = typer.Option("c0"),
    fuente: str = typer.Option("modal", help="modal | local | ruta a .jsonl"),
    ventanas: str = typer.Option("catatumbo_a,catatumbo_b,putumayo_a,control_a"),
):
    """Mide el clasificador automático de textura contra las etiquetas humanas a ciegas y fija la clase de cada grupo."""
    from pathlib import Path as _P

    from .config import ajustes
    from .modelos import datos as D
    from .modelos import patrones as P

    if fuente == "modal":
        from .etiquetado.almacen import AlmacenModal

        et = AlmacenModal().todas()
    elif fuente == "local":
        from .etiquetado.almacen import AlmacenSQLite

        et = AlmacenSQLite(ajustes().data / "etiquetas.db").todas()
    else:
        et = D.leer_jsonl(_P(fuente))
    res = P.validar(ciclo, et, [v.strip() for v in ventanas.split(",") if v.strip()])
    v = res.validacion
    if v is None:
        con.print("[yellow]" + " ".join(res.advertencias))
        return
    con.print(f"[green]n = {v.n} lotes · exactitud {v.exactitud:.1%} (IC95 {v.ic95[0]:.1%}–{v.ic95[1]:.1%}) · κ = {v.kappa:.2f} · "
              f"referencia RF {v.exactitud_rf:.1%}")
    for g in res.grupos:
        con.print(f"  grupo {g.id:2d} → {g.clase_asignada or '—':8s} pureza {('%.0f%%' % (100 * g.pureza)) if g.pureza is not None else '—':>5s} ({g.n_etiquetados} etiquetados)")


@app.command()
def informe(
    ciclo: str = typer.Option("c1", help="Ciclo cuyos artefactos se usan"),
    ventana: str = typer.Option("catatumbo_a", help="Ventana principal para la sección de métodos"),
    compilar: bool = typer.Option(True, help="Compilar con latexmk -xelatex"),
):
    """Genera el informe técnico (LaTeX/PDF) a partir de los artefactos del ciclo."""
    from .informe import generar

    ruta = generar(ciclo, ventana_principal=ventana, compilar=compilar)
    con.print(f"[green]Informe → {ruta}")


@app.command()
def publicar(
    ciclos: str = typer.Option("c0", help="Ciclos a publicar, separados por coma (p. ej. c0,c1)"),
):
    """Sube artefactos a Modal y redespliega. Las corridas sintéticas nunca se publican.

    El redespliegue es obligatorio: el contenedor solo ve los archivos nuevos del volumen al
    reiniciarse. Las etiquetas no se pierden (viven en un modal.Dict); las reservas de la cola sí.
    """
    import subprocess
    import tempfile

    from .config import RAIZ, ajustes
    from .manifiesto import Indice

    lista = [c.strip() for c in ciclos.split(",") if c.strip()]
    if any("sintetico" in c for c in lista):
        con.print("[red]Las corridas sintéticas no se publican.")
        raise typer.Exit(1)
    modal = str(Path(sys.executable).parent / ("modal.exe" if sys.platform == "win32" else "modal"))
    runs = ajustes().runs
    indice = Indice.model_validate_json((runs / "index.json").read_text(encoding="utf-8"))
    filtrado = Indice(corridas=[c for c in indice.corridas if c.ciclo in lista],
                      modelos=[m for m in indice.modelos if m.split("/")[0] in lista],
                      temporales=indice.temporales,
                      patrones=[m for m in indice.patrones if m.split("/")[0] in lista],
                      validaciones=[m for m in indice.validaciones if m.split("/")[0] in lista])
    if indice.temporales:
        lista = [*lista, "temporal"]
    for c in lista:
        if not (runs / c).exists():
            con.print(f"[red]No existe runs/{c}")
            raise typer.Exit(1)
        con.print(f"Subiendo runs/{c} …")
        subprocess.run([modal, "volume", "put", "pdi-coca-runs", str(runs / c), f"/runs/{c}", "--force"], check=True)
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "index.json"
        ruta.write_text(filtrado.model_dump_json(indent=1), encoding="utf-8")
        subprocess.run([modal, "volume", "put", "pdi-coca-runs", str(ruta), "/runs/index.json", "--force"], check=True)
    con.print(f"[green]Índice publicado: {len(filtrado.corridas)} corridas, {len(filtrado.modelos)} resultados de modelos")
    subprocess.run([modal, "deploy", str(RAIZ / "src" / "coca" / "remoto" / "modal_app.py")], check=True)


ORIGINALES = "catatumbo_a,catatumbo_b,putumayo_a,control_a"
NUEVAS = "narino_a,cauca_a,control_b,control_c"


def _etiquetas(fuente: str) -> list:
    from pathlib import Path as _P

    from .config import ajustes
    from .modelos import datos as D

    if fuente == "modal":
        from .etiquetado.almacen import AlmacenModal

        return AlmacenModal().todas()
    if fuente == "local":
        from .etiquetado.almacen import AlmacenSQLite

        return AlmacenSQLite(ajustes().data / "etiquetas.db").todas()
    return D.leer_jsonl(_P(fuente))


@app.command("congelar")
def congelar_cmd(
    nombre: str = typer.Option("v0", help="Nombre del modelo congelado"),
    ventanas: str = typer.Option(ORIGINALES, help="Ventanas de ENTRENAMIENTO"),
    fuente: str = typer.Option("modal", help="modal | local | ruta .jsonl"),
    corte: str = typer.Option("", help="Solo etiquetas creadas hasta este instante ISO (UTC); vacío = todas"),
):
    """Entrena el ensamble con las ventanas indicadas y lo guarda (modelo congelado para la prueba externa)."""
    from .modelos import congelar as CG

    m = CG.congelar(nombre, _etiquetas(fuente), [v.strip() for v in ventanas.split(",") if v.strip()], corte=corte or None)
    con.print(f"[green]Modelo «{nombre}» congelado: {m['n_lotes']} lotes · clases {m['por_clase']} · T = {m['temperatura']:.2f} · "
              f"F1 macro por bloques {m['cv_bloques_f1_macro']:.3f} · huella {m['huella_etiquetas']}")


@app.command("prueba-externa")
def prueba_externa_cmd(
    nombre: str = typer.Option("v0"),
    ventanas: str = typer.Option(NUEVAS, help="Ventanas de PRUEBA (no usadas para entrenar)"),
    fuente: str = typer.Option("modal"),
    ciclo: str = typer.Option("c1", help="Ciclo donde se guarda prueba_externa.json"),
):
    """Aplica el modelo congelado a las ventanas nuevas y mide contra las etiquetas humanas a ciegas."""
    import json as _json

    from .config import ajustes
    from .modelos import congelar as CG

    r = CG.prueba_externa(nombre, _etiquetas(fuente), [v.strip() for v in ventanas.split(",") if v.strip()])
    g = r["global"]
    con.print(f"[green]{r['n_etiquetas_prueba']} etiquetas · F1 macro {g['f1_macro']:.3f} · exactitud {g['exactitud']:.3f} · "
              f"κ {g['kappa']:.2f} · trivial {g['trivial']:.3f}")
    for v, m in r["por_ventana"].items():
        con.print(f"  {v}: n={m['n']} F1 macro {m['f1_macro']:.3f} exactitud {m['exactitud']:.3f}")
    if "control" in r:
        con.print(f"  controles: {r['control']}")
    destino = ajustes().runs / ciclo
    destino.mkdir(parents=True, exist_ok=True)
    (destino / "prueba_externa.json").write_text(_json.dumps(r, ensure_ascii=False, indent=1), encoding="utf-8")


@app.command("loro")
def loro_cmd(
    ciclo: str = typer.Option("c1"),
    origen: str = typer.Option("c0"),
    fuente: str = typer.Option("modal"),
    ventanas: str = typer.Option(ORIGINALES + "," + NUEVAS),
    normalizar: bool = typer.Option(False, help="Estandariza los rasgos por ventana (mediana/IQR de todos sus lotes)"),
):
    """Región fuera (leave-one-region-out): cada región se predice sin haberla visto."""
    import json as _json

    from .config import ajustes
    from .modelos import datos as D
    from .modelos import robustez as RB

    et = D.para_modelo(_etiquetas(fuente))
    df = D.conjunto(origen, [v.strip() for v in ventanas.split(",") if v.strip()], et)
    df = df[df["clase"].isin(D.CLASES_ENTRENO)].reset_index(drop=True)
    clases = [c for c in D.CLASES_ENTRENO if c in set(df["clase"])]
    cols = [c for c in D.columnas() if c in df.columns]
    r = RB.loro(df, cols, clases, origen, normalizar=normalizar)
    for t, m in r["modelos"].items():
        con.print(f"[green]{t}: F1 macro medio por región {m['f1_macro_medio']:.3f} · agrupado {m['agrupado']['f1_macro']:.3f}")
        for g, x in m["por_region"].items():
            con.print(f"   {g}: n={x['n']} F1 {x['f1_macro']:.3f} exactitud {x['exactitud']:.3f} (trivial {x['trivial']:.3f})")
    destino = ajustes().runs / ciclo
    destino.mkdir(parents=True, exist_ok=True)
    (destino / ("loro_norm.json" if normalizar else "loro.json")).write_text(_json.dumps(r, ensure_ascii=False, indent=1), encoding="utf-8")


@app.command("panel-validacion")
def panel_validacion(
    ciclo: str = typer.Option("c1"),
    fuente: str = typer.Option("modal", help="modal | local | ruta .jsonl"),
):
    """Reúne prueba externa, región fuera, binaria, acuerdo y alternativas en runs/<ciclo>/panel_validacion.json."""
    from .config import ajustes
    from .modelos import panel as PN
    from .pipeline import _actualizar_indice

    ruta = PN.construir(ciclo, _etiquetas(fuente))
    _actualizar_indice(ajustes().runs)
    con.print(f"[green]Panel de validación → {ruta}")


@app.command("validar-anidada")
def validar_anidada(
    ciclo: str = typer.Option("c1", help="Ciclo donde se guarda anidada.json"),
    origen: str = typer.Option("c0", help="Ciclo con los objetos y las muestras"),
    fuente: str = typer.Option("modal", help="modal | local | ruta a un .jsonl"),
    ventanas: str = typer.Option("catatumbo_a,catatumbo_b,putumayo_a,control_a"),
    bloques_px: str = typer.Option("100,250", help="Tamaños de bloque espacial en píxeles de 10 m (100 = 1 km)"),
    reusar: bool = typer.Option(False, help="Reutiliza las validaciones ya guardadas y solo recalcula las pruebas adicionales"),
):
    """Validación anidada por bloques (sin sesgo de selección de modelo), con bloques de 1 km y de 2,5 km."""
    from pathlib import Path as _P

    from .config import ajustes
    from .modelos import anidada as AN
    from .modelos import datos as D

    if fuente == "modal":
        from .etiquetado.almacen import AlmacenModal

        et = AlmacenModal().todas()
    elif fuente == "local":
        from .etiquetado.almacen import AlmacenSQLite

        et = AlmacenSQLite(ajustes().data / "etiquetas.db").todas()
    else:
        et = D.leer_jsonl(_P(fuente))
    et = D.para_modelo(et)
    lista = [v.strip() for v in ventanas.split(",") if v.strip()]
    df = D.conjunto(origen, lista, et)
    df = df[df["clase"].isin(D.CLASES_ENTRENO)].reset_index(drop=True)
    clases = [c for c in D.CLASES_ENTRENO if c in set(df["clase"])]
    cols = [c for c in D.columnas() if c in df.columns]
    con.print(f"{len(et)} etiquetas a ciegas · {len(df)} lotes en {len(clases)} clases · {len(cols)} rasgos")
    res = AN.cargar_validaciones(ciclo) if reusar else []
    for px in [] if res else [int(x) for x in bloques_px.split(",")]:
        r = AN.validar(df, cols, clases, px_bloque=px)
        res.append(r)
        a, nb = r["anidada"], r["no_anidada_mejor_de_4"]
        con.print(f"[green]Bloques de {r['bloque_km']:.1f} km ({r['grupos']} bloques): ANIDADA F1 macro {a['f1_macro']:.3f} "
                  f"(IC {a['ic95_f1_macro'][0]:.2f}–{a['ic95_f1_macro'][1]:.2f}) · exactitud {a['exactitud']:.3f} · κ {a['kappa']:.2f} | "
                  f"no anidada ({nb['modelo']}) {nb['f1_macro']:.3f} → sesgo {r['sesgo_de_seleccion_f1']:+.3f} | "
                  f"trivial {r['referencia_trivial']:.3f} (p = {r['p_vs_trivial']:.1e}) | elegidos {r['modelos_elegidos_por_pliegue']}")
    import json as _json

    resultado = _json.loads((ajustes().runs / ciclo / "modelos" / "resultado.json").read_text(encoding="utf-8"))
    extra = AN.adicionales(df, cols, clases, resultado)
    AN.guardar(ciclo, res, extra)
    h, c_ = extra["heuristico"], extra["control"]
    con.print(f"Índice del ciclo 0: exactitud {h['exactitud']:.3f} vs trivial {h['referencia_trivial']:.3f} (p = {h['p_vs_trivial']:.2f}) · "
              f"control: textura fina {c_['coca'][0]}/{c_['coca'][1]} vs {c_['control'][0]}/{c_['control'][1]} (Fisher p = {c_['p_fisher']:.4f}) · "
              f"peso del embedding {extra['peso_no_pdi']:.1%}")


@app.command()
def servir(puerto: int = 8000, recargar: bool = False):
    """Sirve la API y los artefactos en http://localhost:<puerto>."""
    import uvicorn

    uvicorn.run("coca.api:app", host="127.0.0.1", port=puerto, reload=recargar)


@app.command()
def esquema(salida: Path = typer.Option(Path("web/src/tipos/manifiesto.schema.json"))):
    """Exporta el JSON Schema del manifiesto (fuente de los tipos TypeScript)."""
    from .manifiesto import Indice, LineaTiempo, Manifiesto, ResultadoModelos, ResultadoPatrones

    esquema = Manifiesto.model_json_schema()
    extra = {}
    for nombre, modelo in (("Indice", Indice), ("ResultadoModelos", ResultadoModelos), ("LineaTiempo", LineaTiempo),
                    ("ResultadoPatrones", ResultadoPatrones)):
        s = modelo.model_json_schema()
        # Las definiciones anidadas se suben al nivel superior para que las $ref resuelvan
        extra.update(s.pop("$defs", {}))
        extra[nombre] = s
    esquema["$defs"] = {**esquema.get("$defs", {}), **extra}
    salida.parent.mkdir(parents=True, exist_ok=True)
    salida.write_text(json.dumps(esquema, ensure_ascii=False, indent=2), encoding="utf-8")
    con.print(f"[green]Esquema escrito en {salida}")


if __name__ == "__main__":
    app()
