"""API: sirve los artefactos de las corridas (/data) y, en producción, la app compilada.

Los artefactos son archivos estáticos (manifest.json, PNG, GeoJSON). La app solo lee;
ninguna petición dispara cómputo pesado, salvo la demostración en vivo (/api/vivo), que solo
existe en el servidor local y lanza ``coca analizar`` en un proceso aparte.
"""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .config import RAIZ, ajustes
from .etiquetado.patrones_rutas import router as router_patrones
from .etiquetado.rutas import router as router_etiquetado
from .vivo import router as router_vivo

app = FastAPI(title="PDI-COCA", version="0.2.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["GET", "POST", "DELETE"], allow_headers=["*"])
app.include_router(router_etiquetado)
app.include_router(router_patrones)
app.include_router(router_vivo)


@app.get("/api/codigo")
def codigo(archivo: str) -> dict:
    """Código fuente de un módulo del paquete (para la guía por etapa de la pestaña Proceso). Solo src/coca/**/*.py."""
    import coca

    if not archivo.startswith("src/coca/") or not archivo.endswith(".py") or ".." in archivo or "\\" in archivo:
        raise HTTPException(status_code=400, detail="Solo archivos .py del paquete src/coca")
    base = Path(coca.__file__).resolve().parent
    ruta = (base / archivo.removeprefix("src/coca/")).resolve()
    if base not in ruta.parents or not ruta.is_file():
        raise HTTPException(status_code=404, detail="Archivo no encontrado")
    return {"archivo": archivo, "texto": ruta.read_text(encoding="utf-8")}


@app.get("/api/salud")
def salud() -> dict:
    a = ajustes()
    return {"ok": True, "runs": str(a.runs), "indice": (a.runs / "index.json").exists()}


a = ajustes()
a.runs.mkdir(parents=True, exist_ok=True)
app.mount("/data", StaticFiles(directory=a.runs), name="data")

DIST = RAIZ / "web" / "dist"
if not DIST.exists():  # en Modal la app compilada se copia a /app/web/dist
    DIST = Path("/app/web/dist")
if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{ruta:path}")
    def spa(ruta: str):
        archivo = DIST / ruta
        if ruta and archivo.is_file():
            return FileResponse(archivo)
        return FileResponse(DIST / "index.html")
