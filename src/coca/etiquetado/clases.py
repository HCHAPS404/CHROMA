"""Leyenda de la capa 2 para fotointerpretación.

Cambios frente a la tabla 2 de la propuesta (justificados en ESTADO.md):
- «Pasto o rastrojo» tiene clase propia: es la mayor parte del paisaje agropecuario y, sin ella, el
  anotador tendría que forzarlo en «bloque homogéneo» o «incierto». Se puede fusionar después.
- «No es lote» registra errores de la segmentación (bosque, agua, vía, construcción): miden la
  calidad de la capa 1 y se excluyen del entrenamiento de la capa 2.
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
    ClaseEtiqueta(id="bloque", nombre="Bloque homogéneo", tecla="1", color="#E69F00",
                  descripcion="Cultivo extenso y uniforme de borde recto.",
                  pistas=["Palma de aceite, cacao en bloque, pasto mejorado en hileras", "Textura uniforme, lindero rectilíneo"]),
    ClaseEtiqueta(id="pasto", nombre="Pasto o rastrojo", tecla="2", color="#F0E442",
                  descripcion="Potrero abierto o vegetación baja sin cultivo visible.",
                  pistas=["Tono claro y liso, árboles dispersos", "Rastrojo: matorral irregular sin patrón de siembra"]),
    ClaseEtiqueta(id="mixto", nombre="Cultivo mixto denso", tecla="3", color="#009E73",
                  descripcion="Cultivos asociados de dosel denso (plátano, yuca, cacao, frutales).",
                  pistas=["Textura gruesa, copas de distinto tamaño", "Suele estar junto a la vivienda"]),
    ClaseEtiqueta(id="coca", nombre="Compatible con coca", tecla="4", color="#D55E00",
                  descripcion="Lote pequeño de arbustos en surcos finos y apretados, a menudo encajado en el bosque.",
                  pistas=["Verde claro, textura fina y granulada; surcos visibles en imagen de muy alta resolución",
                          "Lote de pocas hectáreas, borde irregular, claro reciente o rodeado de bosque"]),
    ClaseEtiqueta(id="incierto", nombre="Incierto", tecla="5", color="#999999",
                  descripcion="No se puede decidir con la imagen disponible.",
                  pistas=["Imagen base nubosa, borrosa o de otro año", "Cultivo bajo dosel o intercalado"]),
    ClaseEtiqueta(id="no_lote", nombre="No es lote", tecla="6", color="#56B4E9",
                  descripcion="Error de segmentación: bosque, agua, vía, construcción o suelo desnudo.",
                  pistas=["El polígono no corresponde a un uso agropecuario"]),
]

IDS = {c.id for c in CLASES}
