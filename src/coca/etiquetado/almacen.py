"""Almacenamiento de etiquetas con la misma interfaz en local (SQLite) y en la nube (Modal Dict).

Clave natural: (ventana, objeto_id, anotador). Volver a etiquetar el mismo objeto reemplaza la
etiqueta anterior de ese anotador (corregir un error no duplica filas).
"""

from __future__ import annotations

import json
import sqlite3
import threading
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Protocol

from pydantic import BaseModel, Field


class Etiqueta(BaseModel):
    ventana: str
    objeto_id: int
    anotador: str = Field(min_length=1, max_length=40)
    clase: str
    certeza: str = "alta"  # alta | baja
    segundos: float = 0.0
    nota: str | None = None
    fondo_fecha: str | None = Field(default=None, description="Fecha de la imagen base usada, si se conoce")
    modo: str = Field(default="ciego", description="«ciego» (validación) o «revision» (con referencias a la vista)")
    creado: str = Field(default_factory=lambda: datetime.now(UTC).isoformat(timespec="seconds"))

    @property
    def clave(self) -> str:
        base = f"{self.ventana}|{self.objeto_id}|{self.anotador.strip().lower()}"
        return base if self.modo == "ciego" else f"{base}|{self.modo}"  # las claves ciegas no cambian


class Almacen(Protocol):
    def guardar(self, e: Etiqueta) -> None: ...
    def borrar(self, clave: str) -> None: ...
    def todas(self) -> list[Etiqueta]: ...


class AlmacenSQLite:
    def __init__(self, ruta: Path):
        ruta.parent.mkdir(parents=True, exist_ok=True)
        self.ruta = ruta
        self._candado = threading.Lock()
        with self._con() as c:
            c.execute("CREATE TABLE IF NOT EXISTS etiqueta (clave TEXT PRIMARY KEY, datos TEXT NOT NULL)")

    def _con(self):
        return sqlite3.connect(self.ruta, timeout=10)

    def guardar(self, e: Etiqueta) -> None:
        with self._candado, self._con() as c:
            c.execute("INSERT OR REPLACE INTO etiqueta (clave, datos) VALUES (?, ?)", (e.clave, e.model_dump_json()))

    def borrar(self, clave: str) -> None:
        with self._candado, self._con() as c:
            c.execute("DELETE FROM etiqueta WHERE clave = ?", (clave,))

    def todas(self) -> list[Etiqueta]:
        with self._con() as c:
            return [Etiqueta.model_validate_json(d) for (d,) in c.execute("SELECT datos FROM etiqueta")]


class AlmacenModal:
    """Diccionario persistente con nombre de Modal: sobrevive a reinicios del contenedor."""

    # Leer todo el Dict en cada petición (cola, progreso) cuesta una ronda de red por entrada: con ~1.400 etiquetas
    # tardaba más de un minuto. El servidor corre con un solo contenedor, así que una caché con escritura inmediata
    # es coherente; se refresca por completo cada REFRESCO_S (6 h) por si algo escribió desde fuera.
    REFRESCO_S = 6 * 3600.0

    def __init__(self, nombre: str = "pdi-coca-etiquetas"):
        import modal

        self.d = modal.Dict.from_name(nombre, create_if_missing=True)
        self._candado = threading.Lock()
        self._cache: dict[str, Etiqueta] | None = None
        self._cargada = 0.0

    def _cargar(self) -> dict[str, Etiqueta]:
        ahora = time.monotonic()
        if self._cache is None or ahora - self._cargada > self.REFRESCO_S:
            self._cache = {k: Etiqueta.model_validate_json(v) for k, v in self.d.items()}
            self._cargada = ahora
        return self._cache

    def guardar(self, e: Etiqueta) -> None:
        with self._candado:
            cache = self._cargar()
            self.d[e.clave] = e.model_dump_json()
            cache[e.clave] = e

    def borrar(self, clave: str) -> None:
        with self._candado:
            cache = self._cargar()
            self.d.pop(clave, None)
            cache.pop(clave, None)

    def todas(self) -> list[Etiqueta]:
        with self._candado:
            return list(self._cargar().values())


def exportar_jsonl(almacen: Almacen, ruta: Path) -> int:
    filas = almacen.todas()
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text("\n".join(json.dumps(e.model_dump(), ensure_ascii=False) for e in filas), encoding="utf-8")
    return len(filas)
