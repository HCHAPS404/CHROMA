"""Contrato entre el pipeline y la aplicación.

Cada corrida escribe ``runs/<ciclo>/<ventana>/manifest.json`` con este esquema. La app
solo lee artefactos descritos aquí; los tipos TypeScript se generan desde el JSON Schema
de estos modelos (``coca esquema``), de modo que un cambio incompatible falla al compilar.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class Ventana(BaseModel):
    nombre: str
    titulo: str
    region: str
    rol: Literal["coca", "control"]
    lon: float
    lat: float
    km: float
    anio: int
    epsg: int
    ancho: int = Field(description="Columnas (píxeles)")
    alto: int = Field(description="Filas (píxeles)")
    resolucion_m: float
    transform: list[float] = Field(description="Afín GDAL [a, b, c, d, e, f] en la proyección UTM")
    esquinas_wgs84: list[list[float]] = Field(
        description="Cuatro esquinas [lon, lat] en orden: sup-izq, sup-der, inf-der, inf-izq"
    )
    bbox_wgs84: list[float] = Field(description="[oeste, sur, este, norte]")


class Histograma(BaseModel):
    etiqueta: str
    bordes: list[float]
    conteos: list[int]
    umbral: float | None = None
    umbral_etiqueta: str | None = None


class Vista(BaseModel):
    id: str
    titulo: str
    archivo: str = Field(description="Ruta relativa al directorio de la corrida (PNG)")
    rol: Literal["entrada", "salida", "figura"] = "salida"
    descripcion: str | None = None


class Etapa(BaseModel):
    id: str
    orden: int
    titulo: str
    grupo: Literal["adquisicion", "realce", "indices", "segmentacion", "objetos", "frecuencia", "modelo", "salida"]
    tema_temario: str
    semana: list[int] = Field(default_factory=list, description="Semanas del temario que aplica")
    descripcion: str
    formula: str | None = Field(default=None, description="Expresión en texto plano / LaTeX ligero")
    parametros: dict[str, str | float | int | bool | None] = Field(default_factory=dict)
    metricas: dict[str, str | float | int | None] = Field(default_factory=dict)
    vistas: list[Vista] = Field(default_factory=list)
    histogramas: list[Histograma] = Field(default_factory=list)
    duracion_s: float = 0.0


class EntradaLeyenda(BaseModel):
    valor: float | int | str
    color: str
    etiqueta: str


class Leyenda(BaseModel):
    tipo: Literal["continua", "categorica"]
    titulo: str
    unidad: str | None = None
    minimo: float | None = None
    maximo: float | None = None
    colores: list[str] = Field(default_factory=list, description="Rampa (continua), de mínimo a máximo")
    entradas: list[EntradaLeyenda] = Field(default_factory=list, description="Clases (categórica)")


class CapaRaster(BaseModel):
    id: str
    titulo: str
    grupo: Literal["base", "indices", "terreno", "patron", "contexto", "control"]
    archivo: str = Field(description="PNG RGBA alineado con esquinas_wgs84 de la ventana")
    leyenda: Leyenda
    descripcion: str | None = None
    opacidad: float = 0.85
    visible: bool = False


class CampoVector(BaseModel):
    id: str
    titulo: str
    tipo: Literal["numero", "texto", "categoria"]
    unidad: str | None = None
    decimales: int = 2


class CapaVector(BaseModel):
    id: str
    titulo: str
    grupo: Literal["objetos", "patron", "nucleos", "predios"]
    archivo: str = Field(description="GeoJSON en EPSG:4326")
    geometria: Literal["poligono", "punto"] = "poligono"
    campos: list[CampoVector] = Field(default_factory=list)
    campo_color: str | None = None
    leyenda: Leyenda | None = None
    descripcion: str | None = None
    visible: bool = False


class Cifra(BaseModel):
    id: str
    titulo: str
    valor: float | int | str
    unidad: str | None = None
    nota: str | None = None


class Manifiesto(BaseModel):
    version_esquema: Literal["1"] = "1"
    ciclo: str
    presupuesto: str
    creado: str
    duracion_total_s: float
    ventana: Ventana
    etapas: list[Etapa]
    capas: list[CapaRaster]
    vectores: list[CapaVector]
    cifras: list[Cifra]
    advertencias: list[str] = Field(default_factory=list)
    fuentes: list[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------- resultados del Ciclo 1
class MetricasModelo(BaseModel):
    exactitud: float
    f1_macro: float
    kappa: float
    f1_por_clase: dict[str, float]
    f1_coca: float | None = None
    precision_coca: float | None = None
    exhaustividad_coca: float | None = None
    iou_coca: float | None = None
    dice_coca: float | None = None
    ece: float | None = None


class ResultadoModelo(BaseModel):
    id: str
    nombre: str
    descripcion: str
    metricas: MetricasModelo
    ic95: dict[str, list[float]] = Field(default_factory=dict)
    matriz: list[list[int]] = Field(description="Filas = referencia, columnas = predicción, en el orden de `clases`")


class Generalizacion(BaseModel):
    entrena: str
    prueba: str
    n_prueba: int
    metricas: MetricasModelo


class Ablacion(BaseModel):
    familia: str
    modo: Literal["sin", "solo", "todas"]
    f1_macro: float
    f1_coca: float | None = None


class PuntoCurva(BaseModel):
    x: float
    y: float
    y_lo: float | None = None
    y_hi: float | None = None


class PuntoCalibracion(BaseModel):
    confianza: float
    exactitud: float
    n: int


class PuntoCobertura(BaseModel):
    umbral: float
    cobertura: float
    exactitud: float


class FilaTamano(BaseModel):
    rango: str
    n: int
    exactitud: float
    f1_coca: float | None = None


class Importancia(BaseModel):
    rasgo: str
    familia: str
    valor: float


class AreaVentana(BaseModel):
    ventana: str
    titulo: str
    rol: str
    ha: float = Field(description="Área de referencia «coca» estimada con el diseño muestral")
    ic95: list[float]
    ee: float
    n: int
    ha_mapa: float = Field(description="Área que el mapa clasifica como coca (sin corregir)")


class Hipotesis(BaseModel):
    id: str
    enunciado: str
    resultado: Literal["se_sostiene", "no_se_sostiene", "no_concluyente"]
    evidencia: str


class ResultadoModelos(BaseModel):
    ciclo: str
    creado: str
    sintetico: bool = Field(description="True si las etiquetas son sintéticas (solo prueba de mecánica)")
    n_etiquetas: int
    n_objetos: int
    clases: list[str]
    por_clase: dict[str, int]
    kappa_anotadores: float | None
    mejor_modelo: str
    temperatura: float
    umbral_incierto: float
    modelos: list[ResultadoModelo]
    generalizacion: list[Generalizacion]
    control: dict[str, float | int | str]
    ablacion: list[Ablacion]
    curva_aprendizaje: list[PuntoCurva]
    por_tamano: list[FilaTamano]
    calibracion_antes: list[PuntoCalibracion]
    calibracion_despues: list[PuntoCalibracion]
    cobertura: list[PuntoCobertura]
    importancias: list[Importancia]
    areas: list[AreaVentana]
    hipotesis: list[Hipotesis]
    advertencias: list[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------- patrones de textura
class RasgoClave(BaseModel):
    rasgo: str
    titulo: str
    familia: str
    efecto: float = Field(description="Diferencia grupo − resto, en desviaciones estándar (d de Cohen)")
    frase: str = Field(description="Cómo se ve ese rasgo en palabras")


class PrototipoPatron(BaseModel):
    ventana: str
    objeto_id: int
    distancia: float = Field(description="Distancia al centro del grupo (0 = el más típico)")


class GrupoPatron(BaseModel):
    id: int
    n: int
    fraccion: float
    clase_asignada: str | None = Field(default=None, description="Clase visual asignada a este grupo (por mayoría humana)")
    pureza: float | None = Field(default=None, description="Fracción de lotes etiquetados por humanos que coinciden")
    n_etiquetados: int = 0
    resumen: str = Field(description="El patrón en una frase")
    descripcion: list[str]
    rasgos_clave: list[RasgoClave]
    prototipos: list[PrototipoPatron]


class PruebaRepresentacion(BaseModel):
    representacion: str
    k: int
    silueta: float
    estabilidad: float
    puntaje: float
    elegida: bool = False


class RasgoGlobal(BaseModel):
    rasgo: str
    titulo: str
    familia: str
    F: float


class ValidacionPatrones(BaseModel):
    n: int = Field(description="Lotes con etiqueta humana a ciegas usados (4 clases visuales)")
    exactitud: float
    ic95: list[float]
    kappa: float
    por_clase: dict[str, float]
    matriz: list[list[int]]
    clases: list[str]
    exactitud_rf: float = Field(description="Referencia: bosque aleatorio sobre los mismos rasgos de textura")
    ic95_rf: list[float]
    n_excluidos: int = Field(description="Lotes humanos «incierto» o «no es lote», fuera de esta medida")
    nota: str


class ResultadoPatrones(BaseModel):
    ciclo: str
    creado: str
    n_objetos: int
    n_sin_foto: int
    representacion: str
    k: int
    n_rasgos: int
    grupos: list[GrupoPatron]
    pruebas: list[PruebaRepresentacion]
    rasgos_globales: list[RasgoGlobal]
    umbral_rareza: float
    n_raros: int
    validacion: ValidacionPatrones | None = None
    advertencias: list[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------- movimiento satelital
class Fotograma(BaseModel):
    anio: int
    color: str = Field(description="PNG del compuesto anual (mismo estiramiento en todos los años)")
    perdida: str | None = Field(default=None, description="PNG RGBA: pérdida de bosque de ese año (Hansen)")
    cambio: str | None = Field(default=None, description="PNG RGBA: cambio del embedding frente al año anterior")
    ha_perdida: float
    ndvi_medio: float | None = None
    cambio_medio: float | None = None
    escenas: int = 0
    cobertura: float = Field(default=1.0, description="Fracción de píxeles con dato válido en el compuesto")
    confiable: bool = Field(default=True, description="False si hay pocas escenas o cobertura < 90 %")


class PuntoCenso(BaseModel):
    anio: int
    ha: float
    fuente: str


class LineaTiempo(BaseModel):
    id: str
    titulo: str
    escala: Literal["ventana", "region"]
    resolucion_m: float
    esquinas_wgs84: list[list[float]]
    bbox_wgs84: list[float]
    anios: list[int]
    fotogramas: list[Fotograma]
    ha_bosque_2000: float
    municipio_censo: str | None = None
    censo: list[PuntoCenso] = Field(default_factory=list)
    ventanas: list[str] = Field(default_factory=list, description="Ventanas de trabajo contenidas (para dibujar sus recuadros)")
    nota: str | None = None


class EntradaIndice(BaseModel):
    ciclo: str
    ventana: str
    titulo: str
    creado: str
    ruta: str = Field(description="Ruta relativa a /data del manifest.json")


class Indice(BaseModel):
    corridas: list[EntradaIndice]
    modelos: list[str] = Field(default_factory=list,
                               description="Rutas (relativas a /data) de resultados de modelos: <ciclo>/modelos/resultado.json")
    temporales: list[str] = Field(default_factory=list,
                                  description="Rutas (relativas a /data) de líneas de tiempo: temporal/<id>/linea.json")
    patrones: list[str] = Field(default_factory=list,
                                description="Rutas (relativas a /data) de resultados de patrones: <ciclo>/patrones/resumen.json")
    validaciones: list[str] = Field(default_factory=list,
                                    description="Rutas (relativas a /data) del panel de validación: <ciclo>/panel_validacion.json")
