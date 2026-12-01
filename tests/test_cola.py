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
    assert p.pares_kappa == 30 and p.cola in ("independiente", "unica", "doble")
    assert p.por_anotador == {"ana": 10, "beto": 10, "carla": 10}
    assert p.por_anotador_ventana["ana"] == {"v": 10}


# ---------------------------------------------------------------------------------------------- cola «doble»
@pytest.fixture
def entorno_doble(monkeypatch):
    muestra = tuple({"ventana": "v", "ciclo": "c0", "objeto_id": i, "bbox": [0, 0, 1, 1], "area_ha": 1.0, "doble": False,
                     "prioridad": i / 20, "fase": 0, "nucleo": i < 2, "lectores": 3 if i < 2 else 2} for i in range(20))
    alm = AlmacenFalso()
    monkeypatch.setattr(rutas, "almacen", lambda: alm)
    monkeypatch.setattr(rutas, "_muestra", lambda: muestra)
    monkeypatch.setattr(rutas, "_reservas", {})
    monkeypatch.setattr(rutas, "COLA", "doble")
    return alm


def test_doble_cada_lote_necesita_dos_lecturas_y_el_nucleo_tres(entorno_doble):
    _etiquetar(entorno_doble, "Ana", range(6))
    _etiquetar(entorno_doble, "Beto", range(6))
    carla = [x.objeto_id for x in rutas.siguientes(anotador="Carla", n=50)]
    assert carla[:2] == [0, 1]                      # el núcleo (3 lecturas) aún le falta a Carla
    assert not set(range(2, 6)) & set(carla)         # los demás ya tienen sus 2 lecturas: no se vuelven a servir
    assert 6 in carla
    _etiquetar(entorno_doble, "Carla", [0, 1])
    # con el núcleo completo (3 lecturas) y los lotes 2-5 con 2, el cuarto anotador solo recibe lo que aún necesita lecturas
    dani = [x.objeto_id for x in rutas.siguientes(anotador="Dani", n=50)]
    assert not ({0, 1} | set(range(2, 6))) & set(dani) and dani[0] == 6


def test_doble_no_entrega_de_mas_a_la_vez(entorno_doble):
    a = {x.objeto_id for x in rutas.siguientes(anotador="Ana", n=6)}
    b = {x.objeto_id for x in rutas.siguientes(anotador="Beto", n=6)}
    c = {x.objeto_id for x in rutas.siguientes(anotador="Carla", n=6)}
    # lotes de 2 lecturas: ya entregados a Ana y a Beto, Carla no los recibe; los del núcleo (3 lecturas) sí
    assert (a & b) - {0, 1} == a - {0, 1}
    assert not (c - {0, 1}) & (a & b)
    assert {0, 1} <= c


def test_la_reserva_vence_y_se_libera_al_guardar(entorno_doble, monkeypatch):
    rutas.siguientes(anotador="Ana", n=4)
    assert rutas._reservas[("v", 2)]["ana"] > 0
    _etiquetar(entorno_doble, "Ana", [2])
    rutas.guardar(Etiqueta(ventana="v", objeto_id=3, anotador="Ana", clase="pasto", segundos=5))
    assert "ana" not in rutas._reservas.get(("v", 3), {})


def test_progreso_cuenta_lecturas_necesarias(entorno_doble):
    _etiquetar(entorno_doble, "Ana", range(4))
    _etiquetar(entorno_doble, "Beto", range(2))
    p = rutas.progreso()
    assert p.cola == "doble" and p.lecturas_necesarias == 2 * 3 + 18 * 2
    assert p.lecturas_hechas == 6 and p.lotes_completos == 0          # los 2 del núcleo aún no tienen sus 3 lecturas
    assert p.por_ventana["v"]["necesarias"] == p.lecturas_necesarias


def test_las_zonas_nuevas_se_sirven_primero(tmp_path, monkeypatch):
    import json

    from coca.etiquetado import muestra as mu

    for v, fase in (("vieja", 1), ("nueva", 0)):
        d = tmp_path / "c0" / v
        d.mkdir(parents=True)
        (d / "muestra.json").write_text(json.dumps({"objetos": [{"ventana": v, "objeto_id": 1, "prioridad": 0.0, "fase": fase},
                                                                {"ventana": v, "objeto_id": 2, "prioridad": 0.5, "fase": fase}]}))

    class Aj:
        runs = tmp_path

    monkeypatch.setattr(mu, "ajustes", lambda: Aj())
    orden = [(o["ventana"], o["objeto_id"]) for o in mu.cargar_todas("c0")]
    assert orden[:2] == [("nueva", 1), ("nueva", 2)] and orden[2:] == [("vieja", 1), ("vieja", 2)]


def test_almacen_modal_lee_el_dict_una_sola_vez():
    """La cola y el progreso se piden constantemente: no pueden releer el Dict remoto en cada petición."""
    import threading

    from coca.etiquetado.almacen import AlmacenModal, Etiqueta

    class DictFalso(dict):
        lecturas = 0

        def items(self):
            DictFalso.lecturas += 1
            return super().items()

    a = AlmacenModal.__new__(AlmacenModal)
    a.d, a._candado, a._cache, a._cargada = DictFalso(), threading.Lock(), None, 0.0
    e = Etiqueta(ventana="v", objeto_id=1, anotador="ana", clase="mixto")
    a.guardar(e)
    for _ in range(5):
        assert len(a.todas()) == 1
    assert DictFalso.lecturas == 1
    a.borrar(e.clave)
    assert a.todas() == [] and e.clave not in a.d


def test_discordantes_y_arbitraje(entorno):
    """Lotes con lecturas distintas aparecen; tras el arbitraje salen de la lista y la decisión manda en el consenso."""
    from coca.modelos import datos as D

    _etiquetar(entorno, "Helmut", [1, 2, 3], "coca")
    _etiquetar(entorno, "Daniel", [1], "mixto")        # discorde
    _etiquetar(entorno, "Daniel", [2], "coca")         # coincide
    _etiquetar(entorno, "Diego", [3], "pasto")         # lote 3: Helmut «coca» y Diego «pasto» también discrepan
    d = rutas.discordantes(n=10)
    assert [i.objeto_id for i in d] == [1, 3] and d[0].lecturas == {"helmut": "coca", "daniel": "mixto"}
    assert rutas.discordantes(n=10, ventana="otra") == []
    rutas.arbitrar(rutas.Arbitraje(ventana="v", objeto_id=1, clase="mixto", por="Helmut y Daniel"))
    assert [i.objeto_id for i in rutas.discordantes(n=10)] == [3]
    todas = D.para_modelo(entorno.todas())
    assert any(e.anotador.lower() == "diego" for e in todas)  # por defecto nadie queda fuera
    assert not any(e.anotador.lower() == "diego" for e in D.para_modelo(entorno.todas(), excluir=("diego",)))
    c = D.consenso([e for e in todas if e.objeto_id == 1]).iloc[0]
    assert c["clase"] == "mixto"
    # las lecturas independientes siguen siendo la base del kappa y de la cola: el arbitraje no cuenta como lectura
    p = rutas.progreso()
    assert p.etiquetas == 6 and p.kappa is not None  # 6 lecturas ciegas (el arbitraje no suma)
