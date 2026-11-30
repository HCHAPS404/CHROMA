"""Almacenamiento de etiquetas con la misma interfaz en local (SQLite) y en la nube (Modal Dict).

Clave natural: (ventana, objeto_id, anotador). Volver a etiquetar el mismo objeto reemplaza la
etiqueta anterior de ese anotador (corregir un error no duplica filas).
"""

from __future__ import annotations

import json
import sqlite3
import threading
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

    def __init__(self, nombre: str = "pdi-coca-etiquetas"):
        import modal

        self.d = modal.Dict.from_name(nombre, create_if_missing=True)

    def guardar(self, e: Etiqueta) -> None:
        self.d[e.clave] = e.model_dump_json()

    def borrar(self, clave: str) -> None:
        self.d.pop(clave, None)

    def todas(self) -> list[Etiqueta]:
        return [Etiqueta.model_validate_json(v) for _, v in self.d.items()]


def exportar_jsonl(almacen: Almacen, ruta: Path) -> int:
    filas = almacen.todas()
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text("\n".join(json.dumps(e.model_dump(), ensure_ascii=False) for e in filas), encoding="utf-8")
    return len(filas)
