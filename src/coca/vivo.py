"""Demostración en vivo: lanza ``coca analizar`` desde la aplicación y expone su avance.

Solo funciona en el servidor local (necesita las credenciales de Earth Engine del equipo y los modelos congelados en disco). En la
nube el estado dice ``disponible: false`` y la aplicación muestra las zonas ya calculadas. Un solo análisis a la vez.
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

_candado = threading.Lock()
_trabajo: dict = {"estado": "inactivo"}


class Peticion(BaseModel):
    lon: float
    lat: float
    km: float = Field(default=2.0, ge=0.5, le=AZ.KM_MAX)
    nombre: str = Field(default="consulta", min_length=1, max_length=40)
    sin_cache: bool = False


def disponible() -> bool:
    return os.environ.get("COCA_ALMACEN") != "modal" and os.environ.get("COCA_VIVO", "1") != "0"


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


@router.get("/estado")
def estado() -> dict:
    with _candado:
        t = dict(_trabajo)
    if "inicio" in t:
        t["segundos"] = round((t.get("fin") or time.time()) - t["inicio"], 1)
    return {"disponible": disponible(), "zonas": [{**z, "ventana": AZ.nombre_seguro(z["nombre"]), "ciclo": "adhoc_v0"} for z in ZONAS],
            "pasos": PASOS, "trabajo": t, "km_max": AZ.KM_MAX}


@router.post("/analizar")
def analizar(p: Peticion, x_clave: str | None = Header(default=None)) -> dict:
    esperada = os.environ.get("COCA_CLAVE")
    if esperada and x_clave != esperada:
        raise HTTPException(status_code=401, detail="Clave de acceso incorrecta")
    if not disponible():
        raise HTTPException(status_code=409, detail="El análisis en vivo solo corre en el servidor local")
    try:
        AZ.validar(p.lon, p.lat, p.km)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    ventana = AZ.nombre_seguro(p.nombre)
    with _candado:
        if _trabajo.get("estado") == "corriendo":
            raise HTTPException(status_code=409, detail="Ya hay un análisis en curso")
        _trabajo.clear()
        _trabajo.update(estado="corriendo", paso=0, registro=[], inicio=time.time(), peticion=p.model_dump(), ventana=ventana)
    threading.Thread(target=_correr, args=(p, ventana), daemon=True).start()
    return {"ok": True, "ventana": ventana}
