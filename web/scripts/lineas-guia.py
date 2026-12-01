"""Recalcula los números de línea de la guía por etapa (web/src/datos/guiaEtapas.ts) a partir del código actual.

Para «ejecutar · bloque «id»» busca `reg.etapa("id"` en pipeline.py (o aplicar.py); para «Clase.metodo» o «funcion» busca su `def`.
Uso: python web/scripts/lineas-guia.py   (falla si alguna referencia no se encuentra)
"""
import re
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
G = RAIZ / "web/src/datos/guiaEtapas.ts"
s = G.read_text(encoding="utf-8")
consts = dict(re.findall(r"const (\w+) = '([^']+)'", s))
cache: dict[str, list[str]] = {}


def lineas(archivo: str) -> list[str]:
    if archivo not in cache:
        cache[archivo] = (RAIZ / archivo).read_text(encoding="utf-8").split("\n")
    return cache[archivo]


def buscar(archivo: str, funcion: str) -> int:
    ls = lineas(archivo)
    m = re.match(r"\w+ · bloque «(\w+)»", funcion)
    if m:
        pat = re.compile(rf'reg\.etapa\(\s*"{m.group(1)}"')
    else:
        nombre = funcion.split(" ")[0].split(".")[-1]
        pat = re.compile(rf"^\s*(?:def|class)\s+{re.escape(nombre)}\b")
    for i, l in enumerate(ls, 1):
        if pat.search(l):
            return i
    raise SystemExit(f"No encontrado: {archivo} · {funcion}")


cambios = 0


def bloque(m: re.Match) -> str:
    global cambios
    nueva = buscar(consts["PIPELINE"], f"ejecutar · bloque «{m.group(1)}»")
    cambios += int(nueva != int(m.group(2)))
    return f"bloque('{m.group(1)}', {nueva})"


def ref(m: re.Match) -> str:
    global cambios
    archivo = m.group(2) or consts[m.group(3)]
    nueva = buscar(archivo, m.group(4))
    cambios += int(nueva != int(m.group(5)))
    return f"{m.group(1)}linea: {nueva}"


s = re.sub(r"bloque\('(\w+)', (\d+)\)", bloque, s)
s = re.sub(r"(\{\s*archivo:\s*(?:'([^']+)'|(\w+)),\s*funcion:\s*'([^']+)',\s*)linea:\s*(\d+)", ref, s)
G.write_text(s, encoding="utf-8")
print(f"guiaEtapas.ts: {cambios} números de línea corregidos")
sys.exit(0)
