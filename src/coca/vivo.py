"""Demostración en vivo: lanza ``coca analizar`` desde la aplicación y expone su avance.

Dos modos (``COCA_VIVO``):

- ``local`` (por defecto en el equipo): un subproceso ``coca analizar`` con la cuenta de Earth Engine del equipo.
- ``modal`` (por defecto en la nube): un contenedor de cálculo de Modal (``remoto.trabajo``); el avance viaja por un
  ``modal.Dict`` y, al terminar, el servidor recarga los volúmenes para mostrar la corrida nueva.
- ``0`` desactiva el cálculo: solo se abren las zonas ya calculadas.

Un solo análisis a la vez.
"""

from __future__ import annotations

import os
import subprocess
import sys
import threading
import time

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

from . import analizar as AZ

router = APIRouter(prefix="/api/vivo", tags=["vivo"])

# Subzonas rurales de 2 km DENTRO de las ventanas medidas (scripts/zonas_demo.py): ya calculadas y publicadas.
ZONAS = [
    {"nombre": "demo catatumbo a 1", "titulo": "Catatumbo A · zona 1", "ventana_origen": "catatumbo_a", "lon": -72.84546, "lat": 8.76355, "km": 2.0},
    {"nombre": "demo catatumbo b 1", "titulo": "Catatumbo B · zona 1", "ventana_origen": "catatumbo_b", "lon": -72.92008, "lat": 8.61102, "km": 2.0},
    {"nombre": "demo catatumbo b 2", "titulo": "Catatumbo B · zona 2", "ventana_origen": "catatumbo_b", "lon": -72.92906, "lat": 8.62914, "km": 2.0},
    {"nombre": "demo putumayo a 1", "titulo": "Putumayo A · zona 1", "ventana_origen": "putumayo_a", "lon": -76.39554, "lat": 0.39362, "km": 2.0},
]
PASOS = ["Pipeline de 22 etapas", "Imagen de alta resolución por lote", "Textura de cada lote", "Clasificación con el modelo congelado"]
LIMITE_S = 15 * 60  # un trabajo «corriendo» más viejo que esto se da por perdido

_candado = threading.Lock()
_trabajo: dict = {"estado": "inactivo"}
_recargado: dict = {"inicio": None}


class Peticion(BaseModel):
    lon: float
    lat: float
    km: float = Field(default=2.0, ge=AZ.KM_MIN, le=AZ.KM_MAX)
    nombre: str = Field(default="consulta", min_length=1, max_length=40)
    sin_cache: bool = False


def modo() -> str:
    m = os.environ.get("COCA_VIVO")
    if m:
        return m
    return "modal" if os.environ.get("COCA_ALMACEN") == "modal" else "local"


def disponible() -> bool:
    return modo() in ("local", "modal")


# ------------------------------------------------------------------ modo local (subproceso)
def _correr(p: Peticion, ventana: str) -> None:
    cmd = [sys.executable, "-m", "coca.cli", "analizar", "--lon", str(p.lon), "--lat", str(p.lat), "--km", str(p.km), "--nombre", p.nombre]
    if p.sin_cache:
        cmd.append("--sin-cache")
    env = {**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONUTF8": "1", "NO_COLOR": "1", "COLUMNS": "200"}
    try:
        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace", env=env)
        assert proc.stdout is not None
        for linea in proc.stdout:
            linea = linea.rstrip()
            if not linea:
                continue
            with _candado:
                _trabajo["registro"] = (_trabajo["registro"] + [linea])[-40:]
                for k, paso in enumerate(PASOS):
                    if paso in linea:
                        _trabajo["paso"] = k
        codigo = proc.wait()
        with _candado:
            _trabajo["fin"] = time.time()
            if codigo == 0:
                _trabajo.update(estado="listo", paso=len(PASOS), resultado={"ciclo": "adhoc_v0", "ventana": ventana})
            else:
                _trabajo.update(estado="error", error=_trabajo["registro"][-1] if _trabajo["registro"] else f"código {codigo}")
    except Exception as exc:  # noqa: BLE001
        with _candado:
            _trabajo.update(estado="error", error=str(exc), fin=time.time())


# ------------------------------------------------------------------ modo Modal (contenedor de cálculo)
def _dict():
    import modal

    from .remoto.trabajo import DICT_VIVO

    return modal.Dict.from_name(DICT_VIVO, create_if_missing=True)


def _leer_modal() -> dict:
    from .remoto.trabajo import CLAVE

    t = dict(_dict().get(CLAVE) or {"estado": "inactivo"})
    if t.get("estado") == "corriendo" and time.time() - t.get("inicio", 0) > LIMITE_S:
        t.update(estado="error", error="El análisis superó 15 minutos sin terminar")
    if t.get("estado") == "listo" and _recargado["inicio"] != t.get("inicio"):
        _recargar_volumenes()
        _recargado["inicio"] = t.get("inicio")
    return t


def _recargar_volumenes() -> None:
    """El contenedor de cálculo escribió en los volúmenes: este servidor debe verlos y olvidar sus cachés."""
    import modal

    for nombre in ("pdi-coca-runs", "pdi-coca-alta"):
        try:
            modal.Volume.from_name(nombre).reload()
        except Exception:  # noqa: BLE001
            pass
    from .etiquetado import patrones_rutas as PR

    for f in (PR._meta, PR._geometrias):
        f.cache_clear()


def _lanzar_modal(p: Peticion, ventana: str) -> None:
    import modal

    from .remoto.trabajo import CLAVE

    d = _dict()
    actual = d.get(CLAVE) or {}
    if actual.get("estado") == "corriendo" and time.time() - actual.get("inicio", 0) < LIMITE_S:
        raise HTTPException(status_code=409, detail="Ya hay un análisis en curso")
    d[CLAVE] = {"estado": "corriendo", "paso": 0, "registro": ["Arrancando el contenedor de cálculo en Modal…"],
                "inicio": time.time(), "peticion": p.model_dump(), "ventana": ventana}
    modal.Function.from_name("pdi-coca", "analizar_remoto").spawn(p.model_dump())


# ------------------------------------------------------------------ rutas
@router.get("/estado")
def estado() -> dict:
    if modo() == "modal":
        t = _leer_modal()
    else:
        with _candado:
            t = dict(_trabajo)
    if "inicio" in t:
        t["segundos"] = round((t.get("fin") or time.time()) - t["inicio"], 1)
    return {"disponible": disponible(), "modo": modo(),
            "zonas": [{**z, "ventana": AZ.nombre_seguro(z["nombre"]), "ciclo": "adhoc_v0"} for z in ZONAS],
            "pasos": PASOS, "trabajo": t, "km_min": AZ.KM_MIN, "km_max": AZ.KM_MAX}


@router.post("/analizar")
def analizar(p: Peticion, x_clave: str | None = Header(default=None)) -> dict:
    esperada = os.environ.get("COCA_CLAVE")
    if esperada and x_clave != esperada:
        raise HTTPException(status_code=401, detail="Clave de acceso incorrecta")
    if not disponible():
        raise HTTPException(status_code=409, detail="El análisis en vivo está desactivado en este servidor")
    try:
        AZ.validar(p.lon, p.lat, p.km)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    ventana = AZ.nombre_seguro(p.nombre)
    if modo() == "modal":
        _lanzar_modal(p, ventana)
        return {"ok": True, "ventana": ventana}
    with _candado:
        if _trabajo.get("estado") == "corriendo":
            raise HTTPException(status_code=409, detail="Ya hay un análisis en curso")
        _trabajo.clear()
        _trabajo.update(estado="corriendo", paso=0, registro=[], inicio=time.time(), peticion=p.model_dump(), ventana=ventana)
    threading.Thread(target=_correr, args=(p, ventana), daemon=True).start()
    return {"ok": True, "ventana": ventana}
