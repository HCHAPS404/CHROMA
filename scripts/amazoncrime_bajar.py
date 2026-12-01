"""Descarga parcial de AmazonCRIME (Pinto-Hidalgo y Silva-Centeno 2022, MIT): una muestra por clase, sin bajar los 29 GB.

Guarda por recorte las 10 bandas de Sentinel-2 que también tenemos (B2-B8A, B11, B12), reducidas a 64×64, y rasgos
estadísticos del recorte completo. Salida: C:/datos/pdi-coca/externo/amazoncrime/muestra.npz
"""
from __future__ import annotations

import io
import pickle
import random
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import rasterio
from remotezip import RemoteZip

sys.stdout.reconfigure(encoding="utf-8")
RAIZ = Path("C:/datos/pdi-coca/externo/amazoncrime")
URL = "https://drive.usercontent.google.com/download?id=1WmyN9ksi4MrnZSTs9gwrN4LDJNf4fwEY&export=download&confirm=t"
BANDAS = ["B2", "B3", "B4", "B5", "B6", "B7", "B8", "B8A", "B11", "B12"]
POR_CLASE = {"illicit_crops_PCCA": 1000, "forest": 400, "deforestation": 400, "illegal_mining": 400, "airstrips": 400, "water": 400}

idx = [f for f, _ in pickle.load(open(RAIZ / "indice.pkl", "rb")) if f.endswith(".tif")]
rng = random.Random(0)
trabajos = []
for clase, n in POR_CLASE.items():
    fs = sorted(f for f in idx if f"/{clase}/" in f)
    trabajos += [(clase, f) for f in rng.sample(fs, n)]
rng.shuffle(trabajos)


def reducir(a: np.ndarray, k: int = 4) -> np.ndarray:  # 256 -> 64 por promedio
    c, h, w = a.shape
    return a.reshape(c, h // k, k, w // k, k).mean(axis=(2, 4))


_local = threading.local()


def _zip():
    if not hasattr(_local, "z"):
        _local.z = RemoteZip(URL)  # el índice del zip (30.000 entradas) se lee una vez por hilo
    return _local.z


def leer(t):
    clase, nombre = t
    try:
        z = _zip()
        datos = z.read(nombre)
        with rasterio.MemoryFile(datos) as m, m.open() as r:
            desc = list(r.descriptions)
            a = r.read().astype("float32")
        sel = a[[desc.index(b) for b in BANDAS]]
        return clase, nombre, reducir(sel).astype("float16"), sel.mean(axis=(1, 2)), sel.std(axis=(1, 2))
    except Exception as e:  # noqa: BLE001
        print("fallo", nombre, e, flush=True)
        return None


salida = []
with ThreadPoolExecutor(10) as ex:
    for i, r in enumerate(ex.map(leer, trabajos), 1):
        if r:
            salida.append(r)
        if i % 200 == 0:
            print(f"{i}/{len(trabajos)}", flush=True)
np.savez_compressed(RAIZ / "muestra.npz", clase=np.array([s[0] for s in salida]), nombre=np.array([s[1] for s in salida]),
                    chip=np.stack([s[2] for s in salida]), media=np.stack([s[3] for s in salida]), std=np.stack([s[4] for s in salida]))
print("FIN", len(salida), flush=True)
