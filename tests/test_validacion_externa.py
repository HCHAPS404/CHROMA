"""Región fuera, métricas ponderadas, fenología, modelo congelado (partes puras) y análisis de una coordenada."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from coca import analizar as AZ
from coca import config
from coca.modelos import robustez as RB
from coca.pdi import fenologia as FEN


def _datos(n_por_region: int = 80, semilla: int = 0) -> pd.DataFrame:
    """Tres regiones con un rasgo informativo (x0 separa «coca» de «pasto») y otro de ruido."""
    rng = np.random.default_rng(semilla)
    filas = []
    for region, rol in (("a", "coca"), ("b", "coca"), ("c", "control")):
        for i in range(n_por_region):
            clase = "coca" if i % 2 else "pasto"
            filas.append({"region": region, "rol": rol, "ventana": f"{region}_1", "clase": clase,
                          "peso": 1.0 + (i % 3), "x0": (2.0 if clase == "coca" else -2.0) + rng.normal(), "x1": rng.normal()})
    return pd.DataFrame(filas)


def test_grupo_region_junta_los_controles():
    df = pd.DataFrame({"region": ["catatumbo", "control_huila", "control_casanare"], "rol": ["coca", "control", "control"]})
    assert RB.grupo_region(df).tolist() == ["catatumbo", "control", "control"]


def test_precision_top_frente_a_la_base():
    es_fina = np.array([1, 1, 1, 0, 0, 0, 0, 0, 0, 0], dtype=bool)
    score = np.array([0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1, 0.0])
    r = RB.precision_top(es_fina, score, ks=(3, 5, 50))
    assert [x["k"] for x in r] == [3, 5]  # k mayor que n se omite
    assert r[0]["precision"] == 1.0 and r[0]["base"] == pytest.approx(0.3) and r[0]["mejora"] == pytest.approx(1 / 0.3)
    assert r[1]["precision"] == pytest.approx(0.6)


def test_metricas_ponderadas_usan_los_pesos():
    y = np.array(["a", "a", "b", "b"])
    pred = np.array(["a", "b", "b", "b"])
    sin = RB.ponderadas(y, pred, np.ones(4), ["a", "b"])["exactitud"]
    con = RB.ponderadas(y, pred, np.array([1.0, 9.0, 1.0, 1.0]), ["a", "b"])["exactitud"]
    assert sin == 0.75 and con == pytest.approx(3 / 12)  # el lote mal clasificado pesa 9


def test_loro_aprende_lo_que_se_transfiere_y_no_mezcla_regiones():
    df = _datos()
    r = RB.loro(df, ["x0", "x1"], ["pasto", "coca"], tipos=("rf", "ens"))
    assert set(r["regiones"]) == {"a", "b", "control"}
    for t in ("rf", "ens"):
        m = r["modelos"][t]
        assert set(m["por_region"]) == {"a", "b", "control"}
        assert all(x["n"] == 80 for x in m["por_region"].values())       # cada región se predice completa, sin haberla visto
        assert m["f1_macro_medio"] > 0.85                                  # la señal es fuerte y compartida
        assert m["precision_top"][0]["precision"] >= 0.9
    # con el rasgo informativo barajado entre regiones, la transferencia desaparece
    roto = df.copy()
    roto["x0"] = np.random.default_rng(1).permutation(roto["x0"].to_numpy())
    r2 = RB.loro(roto, ["x0", "x1"], ["pasto", "coca"], tipos=("rf",))
    assert r2["modelos"]["rf"]["f1_macro_medio"] < 0.7


def test_fenologia_mide_la_forma_de_la_serie():
    estable = {f"t{t}_{b}": v for t in range(6) for b, v in (("B8", 0.3), ("B4", 0.06), ("B5", 0.1), ("B8A", 0.3),
                                                           ("B11", 0.2), ("VH", -15.0), ("VV", -9.0))}
    oscila = dict(estable)
    for t in range(6):
        oscila[f"t{t}_B8"] = 0.2 if t % 2 else 0.4
    d = FEN.derivar(pd.DataFrame([estable, oscila]))
    assert set(FEN.COLUMNAS) <= set(d.columns) and len(FEN.COLUMNAS) == 35
    assert d.loc[0, "fen_ndvi_std"] == pytest.approx(0, abs=1e-9)
    assert d.loc[1, "fen_ndvi_std"] > 0.05 and d.loc[1, "fen_ndvi_oscil"] >= 4
    assert FEN.derivar(d) is d  # idempotente: no recalcula


def test_epsg_utm_y_validacion_de_coordenadas():
    assert AZ.epsg_utm(-76.4, 0.38) == 32618 and AZ.epsg_utm(-72.9, 8.7) == 32618
    assert AZ.epsg_utm(-79.0, 0.0) == 32617 and AZ.epsg_utm(-70.0, -3.0) == 32719
    AZ.validar(-76.4, 0.38, 3)
    for lon, lat, km in ((10.0, 0.0, 3), (-76.0, 40.0, 3), (-76.0, 1.0, 20), (-76.0, 1.0, 0.1)):
        with pytest.raises(ValueError):
            AZ.validar(lon, lat, km)


def test_registrar_ventana_de_consulta_fuera_del_repositorio(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "ruta_adhoc", lambda: tmp_path / "ventanas_adhoc.yaml")
    v = AZ.registrar("Zona Prueba ñandú!", -76.91, 0.43, 3)
    assert v == "ad_zona_prueba_and" or v.startswith("ad_zona_prueba")
    cfg = config.ventana(v)
    assert cfg.epsg == 32618 and cfg.km == 3 and cfg.rol == "coca" and "no participa" in (cfg.nota or "")
    assert config.ventana("catatumbo_a").nombre == "catatumbo_a"  # las ventanas del estudio siguen resolviéndose
    with pytest.raises(KeyError):
        config.ventana("no_existe")
