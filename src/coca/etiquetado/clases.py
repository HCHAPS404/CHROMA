"""Leyenda de la capa 2 para fotointerpretación: clases VISUALES (textura y forma), no especies.

Decisión del 29-nov: desde la imagen de muy alta resolución (0,5–1 m, fecha variable) no se puede
reconocer la especie (plátano, yuca, coca) de forma confiable, y pedirlo produce etiquetas
inconsistentes entre anotadores. Por eso cada clase se define por lo que SÍ se ve —liso, ordenado,
copas grandes, grano fino— y la interpretación agronómica va entre paréntesis. Es coherente con la
propuesta: el proyecto caracteriza patrones de forma, textura y contexto, no la planta.

Los identificadores no cambian (bloque, pasto, mixto, coca, incierto, no_lote): el entrenamiento y
los resultados siguen igual. «coca» = patrón de textura fina compatible con coca (también yuca, maíz).
"""

from __future__ import annotations

from pydantic import BaseModel


class ClaseEtiqueta(BaseModel):
    id: str
    nombre: str
    tecla: str
    color: str
    descripcion: str
    pistas: list[str]


CLASES: list[ClaseEtiqueta] = [
    ClaseEtiqueta(id="bloque", nombre="Ordenado y uniforme", tecla="1", color="#E69F00",
                  descripcion="Patrón regular repetido: puntos en cuadrícula o hileras parejas, borde recto, lote grande.",
                  pistas=["Se ve «dibujado con regla»: todo igual de un extremo al otro",
                          "Interpretación probable: palma, cultivo comercial, pasto sembrado en franjas"]),
    ClaseEtiqueta(id="pasto", nombre="Abierto liso", tecla="2", color="#F0E442",
                  descripcion="Superficie lisa, sin grano, de un tono casi parejo; puede tener árboles sueltos con su sombra.",
                  pistas=["Acercándote no aparece textura: parece pintado con brocha ancha",
                          "Caminos de ganado, cercas (líneas finas rectas), árboles aislados",
                          "Interpretación probable: potrero o rastrojo bajo"]),
    ClaseEtiqueta(id="mixto", nombre="Copas grandes mezcladas", tecla="3", color="#009E73",
                  descripcion="Manchas redondas de distintos tamaños, cada una con su sombra, desordenadas.",
                  pistas=["Se distinguen «bolitas» individuales (copas) con sombra al lado",
                          "Suele estar junto a una casa o en el borde del bosque",
                          "Interpretación probable: plátano, frutales, cacao, rastrojo alto"]),
    ClaseEtiqueta(id="coca", nombre="Textura fina y apretada", tecla="4", color="#D55E00",
                  descripcion="Verde claro con textura fina, como lija o granulada, sin copas individuales; "
                              "a veces rayitas paralelas muy juntas o tierra entre hileras.",
                  pistas=["Más claro y más «granulado» que el potrero vecino; no se ven árboles sueltos",
                          "Lote pequeño de borde irregular, metido en el bosque o en ladera, a veces con troncos "
                          "o tierra de una tala reciente",
                          "Es el patrón compatible con coca (también puede ser yuca o maíz: por eso es «compatible»)"]),
    ClaseEtiqueta(id="incierto", nombre="Incierto", tecla="5", color="#999999",
                  descripcion="No se distingue el patrón con la imagen disponible.",
                  pistas=["Borroso, con nubes o sombra fuerte",
                          "La foto de la derecha no coincide con la de 2024 de la izquierda (p. ej. bosque frente a claro)"]),
    ClaseEtiqueta(id="no_lote", nombre="No es lote", tecla="6", color="#56B4E9",
                  descripcion="Error del recorte: bosque cerrado, agua, vía, casas o suelo desnudo extenso.",
                  pistas=["El contorno no encierra un uso agropecuario"]),
]

IDS = {c.id for c in CLASES}
