"""Cola independiente por anotador y acuerdo por parejas."""

from __future__ import annotations

import pytest

from coca.etiquetado import rutas
from coca.etiquetado.almacen import Etiqueta


class AlmacenFalso:
    def __init__(self):
        self.d: dict[str, Etiqueta] = {}

    def guardar(self, e):
        self.d[e.clave] = e

    def borrar(self, clave):
        self.d.pop(clave, None)

    def todas(self):
        return list(self.d.values())


@pytest.fixture
def entorno(monkeypatch):
    muestra = tuple({"ventana": "v", "ciclo": "c0", "objeto_id": i, "bbox": [0, 0, 1, 1], "area_ha": 1.0,
                     "doble": i % 5 == 0, "prioridad": i / 20} for i in range(20))
    alm = AlmacenFalso()
    monkeypatch.setattr(rutas, "almacen", lambda: alm)
    monkeypatch.setattr(rutas, "_muestra", lambda: muestra)
    monkeypatch.setattr(rutas, "_reservas", {})
    return alm


def _etiquetar(alm, quien, ids, clase="pasto"):
    for i in ids:
        alm.guardar(Etiqueta(ventana="v", objeto_id=i, anotador=quien, clase=clase, segundos=5))


def test_cada_persona_parte_de_cero_y_ve_todo_lo_que_no_ha_leido(entorno, monkeypatch):
    monkeypatch.setattr(rutas, "COLA", "independiente")
    _etiquetar(entorno, "Helmut", range(15))
    nueva = rutas.siguientes(anotador="Ana", n=50)
    assert [x.objeto_id for x in nueva] == list(range(20))       # los 20, en el mismo orden, aunque Helmut ya leyó 15
    assert [x.objeto_id for x in rutas.siguientes(anotador="Helmut", n=50)] == [15, 16, 17, 18, 19]
    _etiquetar(entorno, "Ana", [0, 1])
    assert [x.objeto_id for x in rutas.siguientes(anotador="Ana", n=3)] == [2, 3, 4]   # nunca repite lo suyo


def test_lecturas_simultaneas_no_se_bloquean(entorno, monkeypatch):
    monkeypatch.setattr(rutas, "COLA", "independiente")
    a = rutas.siguientes(anotador="Ana", n=5)
    b = rutas.siguientes(anotador="Beto", n=5)
    assert [x.objeto_id for x in a] == [x.objeto_id for x in b]


def test_la_cola_unica_sigue_repartiendo_trabajo(entorno, monkeypatch):
    monkeypatch.setattr(rutas, "COLA", "unica")
    _etiquetar(entorno, "Helmut", range(15))
    nueva = [x.objeto_id for x in rutas.siguientes(anotador="Ana", n=50)]
    assert 1 not in nueva and set(nueva) >= {15, 16, 17, 18, 19}   # solo lo no leído y los de doble lectura (0, 5, 10)


def test_las_revisiones_asistidas_no_cuentan_como_lectura_ciega(entorno, monkeypatch):
    monkeypatch.setattr(rutas, "COLA", "independiente")
    entorno.guardar(Etiqueta(ventana="v", objeto_id=0, anotador="Ana", clase="pasto", segundos=5, modo="revision"))
    assert 0 in [x.objeto_id for x in rutas.siguientes(anotador="Ana", n=50)]


def test_kappa_por_parejas_con_tres_personas(entorno):
    _etiquetar(entorno, "Ana", range(10), "pasto")
    _etiquetar(entorno, "Beto", range(10), "pasto")                       # acuerdo total con Ana
    for i in range(10):                                                    # Carla discrepa de todos
        entorno.guardar(Etiqueta(ventana="v", objeto_id=i, anotador="Carla", clase="mixto" if i % 2 else "coca", segundos=5))
    p = rutas.progreso()
    pj = {(x.a, x.b): x for x in p.parejas}
    assert len(pj) == 3 and pj[("ana", "beto")].acuerdo == 1.0 and pj[("ana", "carla")].acuerdo == 0.0
    assert p.pares_kappa == 30 and p.cola in ("independiente", "unica")
    assert p.por_anotador == {"ana": 10, "beto": 10, "carla": 10}
    assert p.por_anotador_ventana["ana"] == {"v": 10}
