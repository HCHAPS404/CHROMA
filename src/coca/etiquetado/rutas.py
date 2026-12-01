"""Endpoints de etiquetado: cola por anotador, guardar/deshacer, progreso y acuerdo (kappa)."""

from __future__ import annotations

import os
import time
from collections import Counter, defaultdict
from functools import lru_cache
from itertools import combinations

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

from ..config import ajustes
from . import muestra as mu
from .almacen import Almacen, AlmacenModal, AlmacenSQLite, Etiqueta
from .clases import CLASES, IDS, ClaseEtiqueta

router = APIRouter(prefix="/api/etiquetado", tags=["etiquetado"])
CICLO = os.environ.get("COCA_CICLO_ETIQUETADO", "c0")
RESERVA_S = 180  # un objeto entregado a un anotador no se entrega a otro durante 3 min (solo en la cola «unica»)
# Modos de cola (COCA_COLA):
#  «doble» (por defecto): cada lote necesita 2 lecturas de personas distintas (3 en los lotes del núcleo común) y se
#      reparte el trabajo; las zonas nuevas (fase 0) van primero y cualquier tramo inicial queda estratificado.
#  «independiente»: cada anotador lee TODA la muestra por su cuenta, en el mismo orden.
#  «unica»: reparto de trabajo (una lectura por lote; dos en los marcados como doble lectura).
COLA = os.environ.get("COCA_COLA", "doble")
_reservas: dict[tuple[str, int], dict[str, float]] = {}  # lote -> {anotador: instante de entrega}


@lru_cache
def almacen() -> Almacen:
    if os.environ.get("COCA_ALMACEN") == "modal":
        return AlmacenModal()
    return AlmacenSQLite(ajustes().data / "etiquetas.db")


@lru_cache
def _muestra() -> tuple[dict, ...]:
    return tuple(mu.cargar_todas(CICLO))


def _verificar_clave(clave: str | None) -> None:
    esperada = os.environ.get("COCA_CLAVE")
    if esperada and clave != esperada:
        raise HTTPException(status_code=401, detail="Clave de acceso incorrecta")


class Config(BaseModel):
    ciclo: str
    clases: list[ClaseEtiqueta]
    requiere_clave: bool
    total_muestra: int


class ItemCola(BaseModel):
    ventana: str
    ciclo: str
    objeto_id: int
    bbox: list[float]
    area_ha: float
    doble: bool
    ya_etiquetado_por: int


class Pareja(BaseModel):
    a: str
    b: str
    n: int
    kappa: float | None
    acuerdo: float | None


class Progreso(BaseModel):
    total_muestra: int
    objetos_etiquetados: int
    etiquetas: int
    dobles_objetivo: int
    dobles_completos: int
    por_anotador: dict[str, int]
    por_ventana: dict[str, dict[str, int]]
    por_clase: dict[str, int]
    kappa: float | None
    acuerdo_observado: float | None
    pares_kappa: int
    segundos_medios: float | None
    por_anotador_ventana: dict[str, dict[str, int]] = {}
    lecturas_necesarias: int = 0
    lecturas_hechas: int = 0  # cada lote cuenta como máximo sus lecturas necesarias
    lotes_completos: int = 0
    parejas: list[Pareja] = []
    cola: str = "independiente"


def necesarias(o: dict) -> int:
    """Lecturas independientes que necesita un lote según el modo de cola."""
    if COLA == "independiente":
        return 1
    if COLA == "unica":
        return 2 if o.get("doble") else 1
    return int(o.get("lectores") or 2)


@router.get("/config", response_model=Config)
def config() -> Config:
    return Config(ciclo=CICLO, clases=CLASES, requiere_clave=bool(os.environ.get("COCA_CLAVE")),
                  total_muestra=len(_muestra()))


@router.get("/siguientes", response_model=list[ItemCola])
def siguientes(anotador: str, n: int = 10, ventana: str | None = None) -> list[ItemCola]:
    quien = anotador.strip().lower()
    por_objeto: dict[tuple[str, int], set[str]] = defaultdict(set)
    for e in almacen().todas():
        if e.modo == "ciego":  # las revisiones asistidas no cuentan para la lectura a ciegas
            por_objeto[(e.ventana, e.objeto_id)].add(e.anotador.strip().lower())
    ahora = time.time()
    out: list[ItemCola] = []
    for o in _muestra():
        if ventana and o["ventana"] != ventana:
            continue
        k = (o["ventana"], o["objeto_id"])
        hechos = por_objeto.get(k, set())
        if quien in hechos:  # cada persona lee cada lote una sola vez
            continue
        if COLA != "independiente":
            necesarios = necesarias(o)
            if len(hechos) >= necesarios:
                continue
            # lecturas ya hechas + entregas recientes a OTRAS personas: si ya cubren lo necesario, no se entrega más
            activas = [q for q, t in _reservas.get(k, {}).items() if q != quien and ahora - t < RESERVA_S]
            if len(hechos) + len(activas) >= necesarios:
                continue
            _reservas.setdefault(k, {})[quien] = ahora
        out.append(ItemCola(ventana=o["ventana"], ciclo=o["ciclo"], objeto_id=o["objeto_id"], bbox=o["bbox"],
                            area_ha=o["area_ha"], doble=o["doble"], ya_etiquetado_por=len(hechos)))
        if len(out) >= n:
            break
    return out


@router.post("/etiqueta")
def guardar(e: Etiqueta, x_clave: str | None = Header(default=None)) -> dict:
    _verificar_clave(x_clave)
    if e.clase not in IDS:
        raise HTTPException(status_code=422, detail=f"Clase desconocida: {e.clase}")
    if 0 <= e.segundos < 0.5:  # ráfagas de teclas accidentales, no decisiones
        raise HTTPException(status_code=422, detail="Etiqueta demasiado rápida (< 0,5 s): se descarta")
    if e.modo == "revision":
        from .patrones_rutas import existe_en_patrones

        if not existe_en_patrones(e.ventana, e.objeto_id):
            raise HTTPException(status_code=404, detail="El objeto no está en la tabla de patrones")
    elif not any(o["ventana"] == e.ventana and o["objeto_id"] == e.objeto_id for o in _muestra()):
        raise HTTPException(status_code=404, detail="El objeto no está en la muestra")
    almacen().guardar(e)
    _reservas.get((e.ventana, e.objeto_id), {}).pop(e.anotador.strip().lower(), None)
    return {"ok": True, "clave": e.clave}


EXCLUIDOS = tuple(x.strip().lower() for x in os.environ.get("COCA_EXCLUIR", "").split(",") if x.strip())


class ItemDiscordante(BaseModel):
    ventana: str
    ciclo: str
    objeto_id: int
    bbox: list[float]
    area_ha: float
    nucleo: bool
    lecturas: dict[str, str]  # anotador -> clase leída (sin las personas excluidas)


class Arbitraje(BaseModel):
    ventana: str
    objeto_id: int
    clase: str
    por: str = Field(min_length=1, max_length=80, description="Quiénes decidieron juntos")
    nota: str | None = None


@router.get("/discordantes", response_model=list[ItemDiscordante])
def discordantes(n: int = 20, ventana: str | None = None) -> list[ItemDiscordante]:
    """Lotes que dos o más personas leyeron con clases distintas y que aún no tienen decisión conjunta (arbitraje)."""
    lecturas: dict[tuple[str, int], dict[str, str]] = defaultdict(dict)
    arbitrados: set[tuple[str, int]] = set()
    for e in sorted(almacen().todas(), key=lambda x: x.creado):
        k = (e.ventana, e.objeto_id)
        if e.modo == "arbitraje":
            arbitrados.add(k)
        elif e.modo == "ciego" and not (EXCLUIDOS and e.anotador.strip().lower().startswith(EXCLUIDOS)):
            lecturas[k][e.anotador.strip().lower()] = e.clase
    out: list[ItemDiscordante] = []
    for o in _muestra():
        k = (o["ventana"], o["objeto_id"])
        if (ventana and o["ventana"] != ventana) or k in arbitrados:
            continue
        lec = lecturas.get(k, {})
        if len(lec) >= 2 and len(set(lec.values())) > 1:
            out.append(ItemDiscordante(ventana=o["ventana"], ciclo=o["ciclo"], objeto_id=o["objeto_id"], bbox=o["bbox"],
                                       area_ha=o["area_ha"], nucleo=bool(o.get("nucleo")), lecturas=dict(lec)))
    out.sort(key=lambda i: (not i.nucleo, i.ventana, i.objeto_id))  # primero el núcleo común
    return out[:n]


@router.post("/arbitraje")
def arbitrar(a: Arbitraje, x_clave: str | None = Header(default=None)) -> dict:
    _verificar_clave(x_clave)
    if a.clase not in IDS:
        raise HTTPException(status_code=422, detail=f"Clase desconocida: {a.clase}")
    if not any(o["ventana"] == a.ventana and o["objeto_id"] == a.objeto_id for o in _muestra()):
        raise HTTPException(status_code=404, detail="El objeto no está en la muestra")
    e = Etiqueta(ventana=a.ventana, objeto_id=a.objeto_id, anotador="arbitraje", clase=a.clase, certeza="alta",
                 nota=f"por {a.por}" + (f": {a.nota}" if a.nota else ""), modo="arbitraje")
    almacen().guardar(e)
    return {"ok": True, "clave": e.clave}


@router.delete("/etiqueta")
def borrar(ventana: str, objeto_id: int, anotador: str, modo: str = "ciego",
           x_clave: str | None = Header(default=None)) -> dict:
    _verificar_clave(x_clave)
    base = f"{ventana}|{objeto_id}|{anotador.strip().lower()}"
    almacen().borrar(base if modo == "ciego" else f"{base}|{modo}")
    return {"ok": True}


def acuerdo_por_parejas(todas: list[Etiqueta]) -> tuple[list[Pareja], float | None, float | None, int]:
    """κ de Cohen por cada pareja de anotadores sobre los lotes que ambos leyeron, y el κ agrupado de todas las parejas.

    Cada lectura es independiente (cada persona etiqueta por su cuenta). Con 3 personas hay 3 parejas; el κ agrupado
    junta todos los pares de lecturas. Devuelve (parejas, κ agrupado, acuerdo observado agrupado, n de pares).
    """
    lect: dict[str, dict[tuple[str, int], str]] = defaultdict(dict)
    for e in sorted(todas, key=lambda x: x.creado):
        lect[e.anotador.strip().lower()][(e.ventana, e.objeto_id)] = e.clase
    parejas, todos_los_pares = [], []
    for a, b in combinations(sorted(lect), 2):
        comunes = lect[a].keys() & lect[b].keys()
        pares = [(lect[a][k], lect[b][k]) for k in sorted(comunes)]
        k_, po = cohen_kappa(pares)
        parejas.append(Pareja(a=a, b=b, n=len(pares), kappa=k_, acuerdo=po))
        todos_los_pares += pares
    k_all, po_all = cohen_kappa(todos_los_pares)
    return parejas, k_all, po_all, len(todos_los_pares)


@router.get("/progreso", response_model=Progreso)
def progreso() -> Progreso:
    muestra = _muestra()
    todas = [e for e in almacen().todas() if e.modo == "ciego"]
    por_objeto: dict[tuple[str, int], list[Etiqueta]] = defaultdict(list)
    for e in todas:
        por_objeto[(e.ventana, e.objeto_id)].append(e)
    dobles = {(o["ventana"], o["objeto_id"]) for o in muestra if o["doble"]}
    parejas, kappa, p_o, n_pares = acuerdo_por_parejas(todas)
    por_ventana: dict[str, dict[str, int]] = defaultdict(lambda: {"muestra": 0, "etiquetados": 0, "necesarias": 0, "lecturas": 0})
    lect_nec = lect_hechas = completos = 0
    for o in muestra:
        k = (o["ventana"], o["objeto_id"])
        nec = necesarias(o)
        hechas = min(len({e.anotador.strip().lower() for e in por_objeto.get(k, [])}), nec)
        por_ventana[o["ventana"]]["muestra"] += 1
        por_ventana[o["ventana"]]["necesarias"] += nec
        por_ventana[o["ventana"]]["lecturas"] += hechas
        lect_nec += nec
        lect_hechas += hechas
        completos += int(hechas >= nec)
        if k in por_objeto:
            por_ventana[o["ventana"]]["etiquetados"] += 1
    por_anot_ventana: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for e in todas:
        por_anot_ventana[e.anotador.strip().lower()][e.ventana] += 1
    segs = [e.segundos for e in todas if 0 < e.segundos < 600]
    return Progreso(
        total_muestra=len(muestra), objetos_etiquetados=len(por_objeto), etiquetas=len(todas),
        dobles_objetivo=len(dobles), dobles_completos=sum(1 for k in dobles if len(por_objeto.get(k, [])) >= 2),
        por_anotador=dict(Counter(e.anotador.strip().lower() for e in todas)),
        por_ventana=dict(por_ventana), por_clase=dict(Counter(e.clase for e in todas)),
        kappa=kappa, acuerdo_observado=p_o, pares_kappa=n_pares,
        segundos_medios=round(sum(segs) / len(segs), 1) if segs else None,
        por_anotador_ventana={a: dict(v) for a, v in por_anot_ventana.items()}, parejas=parejas, cola=COLA,
        lecturas_necesarias=lect_nec, lecturas_hechas=lect_hechas, lotes_completos=completos,
    )


@router.get("/exportar", response_model=list[Etiqueta])
def exportar() -> list[Etiqueta]:
    return almacen().todas()


def cohen_kappa(pares: list[tuple[str, str]]) -> tuple[float | None, float | None]:
    """κ = (p_o − p_e)/(1 − p_e) entre la primera y la segunda lectura de cada objeto."""
    n = len(pares)
    if n < 2:
        return None, None
    p_o = sum(a == b for a, b in pares) / n
    ca = Counter(a for a, _ in pares)
    cb = Counter(b for _, b in pares)
    p_e = sum(ca[k] * cb[k] for k in set(ca) | set(cb)) / (n * n)
    if p_e >= 1:
        return 1.0, round(p_o, 4)
    return round((p_o - p_e) / (1 - p_e), 4), round(p_o, 4)
