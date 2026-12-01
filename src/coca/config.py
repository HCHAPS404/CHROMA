"""Configuración compartida. Todo se puede sobrescribir con variables de entorno (prefijo COCA_)."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

import yaml
from pydantic import BaseModel
from pydantic_settings import BaseSettings, SettingsConfigDict

RAIZ = Path(__file__).resolve().parents[2]


class Ajustes(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="COCA_", env_file=RAIZ / ".env", extra="ignore")

    data: Path = Path("C:/datos/pdi-coca")
    gee_project: str = "project-a8371d13-7bd3-4cd4-9e2"
    resolucion_m: float = 10.0

    @property
    def runs(self) -> Path:
        return self.data / "runs"

    @property
    def cache(self) -> Path:
        return self.data / "cache"


class ConfigVentana(BaseModel):
    nombre: str
    titulo: str
    region: str
    lon: float
    lat: float
    km: float
    epsg: int
    rol: str = "coca"
    nota: str | None = None


class Presupuesto(BaseModel):
    nombre: str
    descripcion: str
    periodos: str
    cobertura_minima: float
    cs_umbral: float
    k_clusters: int
    min_objeto_px: int


@lru_cache
def ajustes() -> Ajustes:
    return Ajustes()


def ruta_adhoc() -> Path:
    """Ventanas registradas al vuelo por ``coca analizar`` (fuera del repositorio: son consultas, no parte del estudio)."""
    return ajustes().data / "ventanas_adhoc.yaml"


def ventana(nombre: str) -> ConfigVentana:
    datos = yaml.safe_load((RAIZ / "config" / "ventanas.yaml").read_text(encoding="utf-8")) or {}
    if ruta_adhoc().exists():
        datos = {**(yaml.safe_load(ruta_adhoc().read_text(encoding="utf-8")) or {}), **datos}
    if nombre not in datos:
        raise KeyError(f"Ventana desconocida: {nombre}. Disponibles: {', '.join(datos)}")
    return ConfigVentana(nombre=nombre, **datos[nombre])


def presupuesto(nombre: str) -> Presupuesto:
    datos = yaml.safe_load((RAIZ / "config" / "presupuestos.yaml").read_text(encoding="utf-8"))
    return Presupuesto(nombre=nombre, **datos[nombre])
