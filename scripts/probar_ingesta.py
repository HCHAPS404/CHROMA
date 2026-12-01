"""Prueba rápida de la ingesta GEE sobre la ventana de desarrollo (descarga y cachea)."""
import time

import numpy as np

from coca import config
from coca.ingesta.gee import FuenteGEE
from coca.malla import Malla

v = config.ventana("catatumbo_a")
m = Malla.desde_centro(v.lon, v.lat, v.km, v.epsg)
print("malla", m.ancho, m.alto, m.x0, m.y0)
f = FuenteGEE(m, v.nombre)
t = time.time()
for tipo in ("bimestral", "trimestral", "semestral"):
    c = f.cobertura_s2(2024, tipo, 0.60)
    print(tipo, "cobertura", [round(x, 3) for x in c["cobertura"]], "escenas", c["escenas"], "%.1fs" % (time.time() - t))
cr = f.crudo_s2("2024-01-01", "2024-03-01"); print("crudo", cr["bandas"].shape, str(cr["fecha"]), "nan", np.isnan(cr["bandas"]).mean().round(3))
s1 = f.compuestos_s1(2024, "bimestral"); print("s1", s1["serie_lin"].shape, str(s1["pase"]), int(s1["escenas"]), "nan", np.isnan(s1["serie_lin"]).mean().round(3))
ctx = f.contexto(2024); print("ctx dem", np.nanmin(ctx["dem"]), np.nanmax(ctx["dem"]), "dw", ctx["dw"].shape, "wc", np.unique(ctx["worldcover"][~np.isnan(ctx["worldcover"])]))
e = f.embedding(2024); n = np.sqrt((e**2).sum(0)); print("emb", e.shape, "norma", np.nanmean(n).round(3), "nan", np.isnan(e).mean().round(3))
print("total %.1fs" % (time.time() - t))
