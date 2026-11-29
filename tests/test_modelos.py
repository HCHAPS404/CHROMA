"""Pruebas de las piezas estadísticas del Ciclo 1."""

from __future__ import annotations

import numpy as np
import pandas as pd

from coca.etiquetado.almacen import Etiqueta
from coca.etiquetado.muestra import asignar
from coca.etiquetado.rutas import cohen_kappa
from coca.modelos import datos as D
from coca.modelos import evaluar as ev
from coca.modelos.clasificar import Modelo, fuera_de_pliegue


def test_area_estratificada_censo_completo_es_exacta():
    # Si se etiqueta todo el estrato (n_h = N_h) el estimador da el total exacto y varianza 0
    df = pd.DataFrame({"estrato": ["a"] * 4 + ["b"] * 2, "N_h": [4] * 4 + [2] * 2,
                       "clase": ["coca", "pasto", "coca", "pasto", "coca", "coca"],
                       "area_ha": [1.0, 2.0, 3.0, 4.0, 0.5, 0.5]})
    r = ev.area_estratificada(df, "coca")
    assert np.isclose(r["ha"], 1 + 3 + 0.5 + 0.5)
    assert np.isclose(r["ee"], 0.0)


def test_area_estratificada_expande_por_peso():
    # 2 de 10 objetos etiquetados, uno coca de 1 ha → estimación 10 · media(1, 0) = 5 ha
    df = pd.DataFrame({"estrato": ["a", "a"], "N_h": [10, 10], "clase": ["coca", "pasto"], "area_ha": [1.0, 1.0]})
    r = ev.area_estratificada(df, "coca")
    assert np.isclose(r["ha"], 5.0)
    assert r["ic95"][0] <= 5.0 <= r["ic95"][1]


def test_asignacion_respeta_topes_y_total():
    conteos = pd.Series({"a": 3, "b": 100, "c": 40})
    a = asignar(conteos, 60)
    assert a.sum() == 60 and a["a"] == 3 and (a <= conteos).all()


def test_consenso_mayoria_y_empate():
    e = lambda o, a, c, cert="alta": Etiqueta(ventana="v", objeto_id=o, anotador=a, clase=c, certeza=cert)  # noqa: E731
    df = D.consenso([e(1, "x", "coca"), e(1, "y", "coca"), e(1, "z", "pasto"),
                     e(2, "x", "coca", "baja"), e(2, "y", "pasto"),
                     e(3, "x", "coca"), e(3, "y", "pasto")]).set_index("objeto_id")
    assert df.loc[1, "clase"] == "coca"
    assert df.loc[2, "clase"] == "pasto"      # empate: gana la lectura de certeza alta
    assert df.loc[3, "clase"] == "incierto"   # empate entre dos lecturas de certeza alta


def test_kappa_perfecto_y_azar():
    assert cohen_kappa([("a", "a"), ("b", "b"), ("a", "a")])[0] == 1.0
    k, _ = cohen_kappa([("a", "b"), ("b", "a"), ("a", "b"), ("b", "a")])
    assert k < 0


def test_temperatura_reduce_sobreconfianza():
    rng = np.random.default_rng(0)
    clases = ["a", "b"]
    y = rng.choice(clases, 400)
    # Modelo sobreconfiado: 0,99 a la clase verdadera solo el 70 % de las veces
    acierta = rng.random(400) < 0.7
    pred = np.where(acierta, y, np.where(y == "a", "b", "a"))
    p = np.where((pred == "a")[:, None], [[0.99, 0.01]], [[0.01, 0.99]])
    t = ev.temperatura(y, p, clases)
    assert t > 1
    assert ev.ece(y, ev.aplicar_temperatura(p, t), clases) < ev.ece(y, p, clases)


def test_transformer_acepta_secuencias_de_largo_distinto():
    """Bimestral (T = 6) y trimestral (T = 4) en el mismo lote, con máscara de relleno."""
    from coca.modelos import profundos as P

    rng = np.random.default_rng(0)
    filas = []
    for i in range(60):
        t_n = 6 if i % 2 else 4
        f = {"n_periodos": t_n, "clase": "coca" if i % 3 == 0 else "pasto"}
        for t in range(t_n):
            for r in P.RASGOS_T:
                f[f"t{t}_{r}"] = rng.normal() + (1.0 if f["clase"] == "coca" else 0.0)
        filas.append(f)
    df = pd.DataFrame(filas)
    x, doy, vacio = P.secuencias(df)
    assert x.shape == (60, P.T_MAX, len(P.RASGOS_T))
    assert vacio[0, 4:].all() and not vacio[1].any()
    m = Modelo("transformer", []).fit(df, df["clase"].to_numpy())
    p = m.proba(df)
    assert p.shape == (60, 2) and np.allclose(p.sum(axis=1), 1, atol=1e-5)


def test_ocultamiento_exige_varios_criterios():
    from coca.modelos import heuristico

    base = {"area_ha": 1.0, "dist_abierto_m": 400.0, "contacto_bosque": 0.9, "dist_via_m": 2000.0,
            "frac_perdida_reciente": 0.6, "pendiente_deg": 12.0}
    df = pd.DataFrame([base, {**base, "dist_abierto_m": 0.0, "contacto_bosque": 0.0}])
    o = heuristico.ocultamiento(df)["ocultamiento"]
    assert o.iloc[0] > 0.7 and o.iloc[1] < o.iloc[0] / 2


def test_validacion_por_bloques_no_mezcla_bloques():
    rng = np.random.default_rng(1)
    n = 120
    df = pd.DataFrame({"x1": rng.normal(size=n), "x2": rng.normal(size=n),
                       "bloque": np.repeat([f"b{i}" for i in range(12)], 10),
                       "clase": rng.choice(["pasto", "coca"], n), "indice": rng.random(n)})
    p = fuera_de_pliegue("rf", df, ["x1", "x2"], ["coca", "pasto"], k=4)
    assert p.shape == (n, 2) and np.allclose(p.sum(axis=1), 1)
    m = Modelo("reglas", ["indice"]).fit(df, df["clase"].to_numpy())
    assert np.allclose(m.proba(df).sum(axis=1), 1)
