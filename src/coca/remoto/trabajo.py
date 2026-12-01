"""Análisis en vivo dentro de Modal: corre ``analizar`` en un contenedor de cálculo y publica el resultado en los volúmenes.

El contenedor trabaja en un disco temporal (``COCA_DATA=/trabajo``) y al terminar copia a los volúmenes solo lo que la aplicación
necesita: las corridas ``adhoc`` y ``adhoc_v0`` de la ventana, sus recortes de alta resolución y el índice. El avance se escribe en
un ``modal.Dict`` que la aplicación consulta cada dos segundos.
"""

from __future__ import annotations

import os
import shutil
import time
import traceback
from pathlib import Path

DICT_VIVO = "pdi-coca-vivo"
CLAVE = "trabajo"
RUNS_VOL = Path("/datos/runs")
MODELOS_VOL = Path("/datos/modelos")
ALTA_VOL = Path("/alta/crops")


def _credenciales_ee() -> None:
    """Escribe la credencial de Earth Engine (secreto de Modal) donde la busca ``ee.Initialize``."""
    texto = os.environ.get("EE_CREDENCIALES")
    if not texto:
        raise RuntimeError("Falta el secreto EE_CREDENCIALES con la credencial de Earth Engine")
    ruta = Path.home() / ".config" / "earthengine" / "credentials"
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(texto, encoding="utf-8")


def _copiar(origen: Path, destino: Path) -> None:
    if destino.exists():
        shutil.rmtree(destino)
    shutil.copytree(origen, destino)


def ejecutar(peticion: dict) -> dict:
    import modal
    import pandas as pd

    estado = modal.Dict.from_name(DICT_VIVO, create_if_missing=True)
    t = dict(estado.get(CLAVE) or {})

    def actualizar(**cambios) -> None:
        t.update(cambios)
        estado[CLAVE] = t

    def avisar(linea: str) -> None:
        from .. import vivo

        for k, paso in enumerate(vivo.PASOS):
            if paso in linea:
                t["paso"] = k
        actualizar(registro=(t.get("registro", []) + [str(linea)])[-40:])

    try:
        _credenciales_ee()
        from .. import analizar as AZ
        from ..config import ajustes
        from ..pipeline import _actualizar_indice

        datos = ajustes().data
        (datos / "modelos").mkdir(parents=True, exist_ok=True)
        modelo = peticion.get("modelo", "v0")
        shutil.copy(MODELOS_VOL / f"{modelo}.joblib", datos / "modelos" / f"{modelo}.joblib")

        r = AZ.analizar(float(peticion["lon"]), float(peticion["lat"]), float(peticion.get("km", 2.0)),
                        str(peticion.get("nombre", "consulta")), modelo=modelo, avisar=avisar)
        v = r["ventana"]
        avisar("Publicando el resultado…")
        _copiar(datos / "runs" / "adhoc" / v, RUNS_VOL / "adhoc" / v)
        _copiar(datos / "runs" / f"adhoc_{modelo}" / v, RUNS_VOL / f"adhoc_{modelo}" / v)
        _copiar(datos / "alta_res" / v, ALTA_VOL / v)
        meta_nueva = pd.read_parquet(datos / "alta_res" / "meta.parquet")
        ruta_meta = ALTA_VOL / "meta.parquet"
        if ruta_meta.exists():
            previa = pd.read_parquet(ruta_meta)
            meta_nueva = pd.concat([previa[previa["ventana"] != v], meta_nueva[meta_nueva["ventana"] == v]], ignore_index=True)
        meta_nueva.to_parquet(ruta_meta)
        _actualizar_indice(RUNS_VOL)
        modal.Volume.from_name("pdi-coca-runs").commit()
        modal.Volume.from_name("pdi-coca-alta").commit()
        actualizar(estado="listo", paso=4, fin=time.time(), resultado={"ciclo": f"adhoc_{modelo}", "ventana": v},
                   resumen={k: r[k] for k in ("lotes", "area_ha", "lotes_por_clase", "total_s")})
        return {"ok": True, "ventana": v}
    except Exception as exc:  # noqa: BLE001
        actualizar(estado="error", fin=time.time(), error=f"{type(exc).__name__}: {exc}",
                   registro=(t.get("registro", []) + traceback.format_exc().splitlines()[-6:])[-40:])
        return {"ok": False, "error": str(exc)}
