"""Despliegue en Modal: la app y el etiquetado compartido, con un enlace público.

    # 1) Subir artefactos (manifiestos, PNG, GeoJSON y muestras) al volumen
    uvx modal volume put pdi-coca-runs C:/datos/pdi-coca/runs/c0 /runs/c0 --force
    uvx modal volume put pdi-coca-runs C:/datos/pdi-coca/runs/index.json /runs/index.json --force
    # 2) Desplegar (lee COCA_CLAVE del entorno o de .env; la clave protege las escrituras)
    uv run modal deploy src/coca/remoto/modal_app.py

Las etiquetas viven en un modal.Dict con nombre («pdi-coca-etiquetas»), que persiste aunque el
contenedor se apague. Un solo contenedor (max_containers=1) mantiene coherentes las reservas
de la cola, que viven en memoria; con decenas de peticiones concurrentes sobra.
"""

from __future__ import annotations

import os
from pathlib import Path

import modal

# Las rutas del repositorio solo existen al desplegar desde el equipo local; en el contenedor el
# módulo vive en /root y los archivos ya fueron copiados a la imagen.
RAIZ = Path(__file__).resolve().parents[3] if modal.is_local() else Path("/app")


def _clave() -> str:
    if not modal.is_local():
        return ""
    clave = os.environ.get("COCA_CLAVE", "")
    env = RAIZ / ".env"
    if not clave and env.exists():
        for linea in env.read_text(encoding="utf-8").splitlines():
            if linea.startswith("COCA_CLAVE="):
                clave = linea.split("=", 1)[1].strip()
    return clave


app = modal.App("pdi-coca")
volumen = modal.Volume.from_name("pdi-coca-runs", create_if_missing=True)
# Recortes de muy alta resolución (Esri): volumen aparte; el servidor solo los entrega con la clave de acceso
volumen_alta = modal.Volume.from_name("pdi-coca-alta", create_if_missing=True)

imagen = (
    modal.Image.debian_slim(python_version="3.12")
    .uv_pip_install("fastapi>=0.115", "pydantic>=2.9", "pydantic-settings>=2.5", "pyyaml>=6.0", "pillow>=10.4",
                    "pandas>=2.2", "pyarrow>=17", "numpy>=2.0", "geopandas>=1.0", "shapely>=2.0")
    .env({"COCA_DATA": "/datos", "COCA_ALTA": "/alta/crops", "COCA_ALMACEN": "modal", "COCA_CICLO_ETIQUETADO": "c0",
          "COCA_CICLO_PATRONES": "c0"})
    .add_local_dir(RAIZ / "config", "/app/config")
    .add_local_dir(RAIZ / "web" / "dist", "/app/web/dist")
    .add_local_python_source("coca")
)


def _credencial_ee() -> str:
    """Credencial de Earth Engine del equipo (solo se lee al desplegar; viaja como secreto, nunca al repositorio)."""
    if not modal.is_local():
        return ""
    ruta = Path.home() / ".config" / "earthengine" / "credentials"
    return ruta.read_text(encoding="utf-8") if ruta.exists() else ""


# Contenedor de cálculo para la demostración en vivo: el pipeline completo con la misma versión de cada librería que el
# equipo local (el modelo congelado es un pickle de scikit-learn y XGBoost: las versiones deben coincidir).
imagen_calculo = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("libgl1", "libglib2.0-0")
    .uv_pip_install(
        "earthengine-api==1.7.53", "numpy==2.5.5", "scipy==1.18.1", "scikit-image==0.26.0", "opencv-python-headless==5.1.0.95",
        "scikit-learn==1.9.1", "xgboost==3.4.1", "rasterio==1.5.2", "pyproj==3.8.0", "shapely==2.2.0", "geopandas==1.2.0",
        "pyarrow==26.0.1", "pandas==3.1.1", "matplotlib==3.11.2", "pillow==13.0.0", "pydantic==2.14.4",
        "pydantic-settings==2.16.3", "pyyaml==6.0.4", "typer==0.29.3", "rich==15.0.0", "fastapi==0.165.0", "joblib==1.6.0",
        "requests==2.34.2")
    .env({"COCA_DATA": "/trabajo", "COCA_ALMACEN": "sqlite", "COCA_VIVO": "0", "COCA_RED_RAPIDA": "1"})
    .add_local_dir(RAIZ / "config", "/config")
    .add_local_dir(RAIZ / "config", "/app/config")
    .add_local_python_source("coca")
)


@app.function(image=imagen_calculo, volumes={"/datos": volumen, "/alta": volumen_alta},
              secrets=[modal.Secret.from_dict({"EE_CREDENCIALES": _credencial_ee()})],
              cpu=4.0, memory=8192, timeout=900, max_containers=1)
def analizar_remoto(peticion: dict) -> dict:
    from coca.remoto.trabajo import ejecutar

    return ejecutar(peticion)


@app.function(image=imagen, volumes={"/datos": volumen, "/alta": volumen_alta},
              secrets=[modal.Secret.from_dict({"COCA_CLAVE": _clave()})],
              max_containers=1, scaledown_window=1200, timeout=600)
@modal.concurrent(max_inputs=64)
@modal.asgi_app(label="pdi-coca")
def web():
    from coca.api import app as aplicacion

    return aplicacion
