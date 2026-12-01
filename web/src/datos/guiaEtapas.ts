/**
 * Guía de etapas: por qué existe cada etapa del pipeline, cómo funciona, por qué sus parámetros
 * valen lo que valen y dónde está su código.
 *
 * Fuente: lectura de src/coca/pipeline.py y de los módulos que llama, config/presupuestos.yaml,
 * README.md, PLAN.md y ESTADO.md. Las claves son los `id` de las etapas del manifiesto.
 *
 * Regla de honestidad: si ni el código ni los documentos explican el valor de un parámetro, la
 * razón es exactamente NO_CALIBRADO. No se afirma ninguna validación que no esté en el repositorio.
 *
 * docs/MAPA_ETAPAS.md se genera a partir de este archivo con `node web/scripts/mapa-etapas.mjs`.
 * Las líneas (`linea`) corresponden al código leído el 1 de diciembre de 2026.
 */

export interface ParametroGuia {
  nombre: string
  valor: string
  razon: string
}

export interface CodigoGuia {
  /** Ruta relativa a la raíz del repositorio. */
  archivo: string
  funcion: string
  linea?: number
}

export interface PreguntaGuia {
  pregunta: string
  respuesta: string
}

export interface GuiaEtapa {
  /** Nombre corto de la etapa (para el documento). */
  titulo: string
  /** Una frase: qué hace (columna «Qué hace» del documento). */
  queHace: string
  porQue: string
  comoFunciona: string
  parametros: ParametroGuia[]
  codigo: CodigoGuia[]
  temaDelCurso: string
  preguntaTipica: PreguntaGuia
}

export const REPO_URL = 'https://github.com/HCHAPS404/CHROMA'

/** Vista «blame» de GitHub: muestra el archivo con números de línea y salta al ancla. Se usa en lugar de «blob» porque la
 *  vista normal de archivos de GitHub devolvió error 503 de forma intermitente (1-dic-2026) y «blame» cargó siempre. */
export function urlCodigo(c: CodigoGuia): string {
  return `${REPO_URL}/blame/main/${c.archivo}${c.linea ? `#L${c.linea}` : ''}`
}

export const NO_CALIBRADO = 'valor convencional; no se calibró'
const NC = NO_CALIBRADO

const PIPELINE = 'src/coca/pipeline.py'
const OPERACIONES = 'src/coca/pdi/operaciones.py'
const GEE = 'src/coca/ingesta/gee.py'

function bloque(id: string, linea: number): CodigoGuia {
  return { archivo: PIPELINE, funcion: `ejecutar · bloque «${id}»`, linea }
}

export const GUIA_ETAPAS: Record<string, GuiaEtapa> = {
  adquisicion: {
    titulo: 'Adquisición: Sentinel-2 crudo',
    queHace: 'Descarga una escena Sentinel-2 L2A sin procesar y su Cloud Score+ sobre la malla UTM de 10 m.',
    porQue:
      'Es el dato de partida: muestra qué mide el sensor (bandas, tamaño de píxel, nubes) antes de cualquier procesamiento. Sin verla no se puede justificar ninguna etapa posterior, porque no se sabría qué ruido hay que quitar ni qué detalle cabe en un píxel.',
    comoFunciona:
      'Se pide a Google Earth Engine (computePixels) la escena con menor porcentaje de nubes entre el 1 de enero y el 1 de marzo del año, sobre una malla explícita (origen, tamaño de píxel y sistema de referencia UTM), de modo que todas las fuentes llegan alineadas píxel a píxel. El número digital se divide por 10 000 para obtener reflectancia de superficie (0–1) y se descarga la banda cs_cdf de Cloud Score+ de esa misma escena. Esta escena solo se muestra: el análisis usa los compuestos de la etapa siguiente.',
    parametros: [
      {
        nombre: 'Producto',
        valor: 'COPERNICUS/S2_SR_HARMONIZED (nivel L2A)',
        razon: 'Los índices se calculan sobre reflectancia de superficie (0–1), no sobre números digitales.',
      },
      {
        nombre: 'Tamaño de píxel de la malla',
        valor: '10 m (config.py, resolucion_m)',
        razon: 'Es la resolución nativa de B2, B3, B4 y B8; las bandas de 20 m se interpolan a esta malla.',
      },
      { nombre: 'Bandas', valor: 'B2, B3, B4, B8 (10 m) y B5, B6, B7, B8A, B11, B12 (20 m)', razon: NC },
      { nombre: 'Escena cruda', valor: 'la menos nubosa entre el 1 de enero y el 1 de marzo', razon: NC },
    ],
    codigo: [
      bloque('adquisicion', 112),
      { archivo: GEE, funcion: 'FuenteGEE.crudo_s2', linea: 150 },
      { archivo: GEE, funcion: 'FuenteGEE._pixeles', linea: 73 },
      { archivo: 'src/coca/pdi/visual.py', funcion: 'rgb', linea: 54 },
    ],
    temaDelCurso: 'Formación y adquisición de la imagen: muestreo espacial, cuantización y ruido',
    preguntaTipica: {
      pregunta: '¿Qué resolución espacial y radiométrica tiene la imagen y qué implica para el proyecto?',
      respuesta:
        'Cada píxel mide 10 m × 10 m (0,01 ha) y el sensor cuantiza con 12 bits. Una ventana de 5 × 5 km son 500 × 500 píxeles, y un lote de 0,25 ha son apenas 25 píxeles. Por eso el proyecto describe lotes (forma, fenología, contexto) y no plantas: la planta no cabe en el muestreo.',
    },
  },

  compuestos: {
    titulo: 'Máscara de nubes y compuestos temporales',
    queHace: 'Descarta los píxeles nubosos de cada escena y toma la mediana temporal por periodo y por año.',
    porQue:
      'En el Catatumbo casi ninguna escena está libre de nubes. Sin esta etapa las nubes y sus sombras entrarían a los índices como si fueran cambios de cobertura.',
    comoFunciona:
      'Cada escena se enmascara píxel a píxel con Cloud Score+ (se conserva el píxel si cs_cdf ≥ umbral) y, con las observaciones que quedan, se toma la mediana por periodo y por banda: un filtro no lineal (estadístico de orden) aplicado en el eje del tiempo. Una compuerta prueba la agrupación bimestral, luego la trimestral y luego la semestral, y se queda con la más fina cuyo periodo peor cubierto alcanza la cobertura mínima. Además de la serie por periodos se calcula el compuesto anual (mediana de todo el año).',
    parametros: [
      { nombre: 'Umbral de Cloud Score+ (cs_cdf)', valor: '0,60 (presupuestos.yaml, cs_umbral)', razon: NC },
      { nombre: 'Cobertura mínima por periodo', valor: '0,70 (presupuestos.yaml, cobertura_minima)', razon: NC },
      {
        nombre: 'Agrupación temporal',
        valor: 'bimestral (6 periodos); se degrada a trimestral o semestral',
        razon:
          'Se usa la agrupación más fina que alcanza la cobertura mínima en todos los periodos; en Catatumbo A la bimestral cubre como mínimo el 99,4 %.',
      },
      {
        nombre: 'Estadístico del compuesto',
        valor: 'mediana temporal',
        razon: 'Elimina nubes y sombras residuales sin promediar los valores atípicos.',
      },
    ],
    codigo: [
      bloque('compuestos', 152),
      { archivo: GEE, funcion: 'FuenteGEE._coleccion_s2', linea: 93 },
      { archivo: GEE, funcion: 'FuenteGEE.cobertura_s2', linea: 109 },
      { archivo: GEE, funcion: 'FuenteGEE.compuestos_s2', linea: 135 },
      { archivo: GEE, funcion: 'periodos', linea: 43 },
    ],
    temaDelCurso: 'Filtros no lineales: mediana (aplicada en el eje del tiempo)',
    preguntaTipica: {
      pregunta: '¿Por qué la mediana y no la media para armar el compuesto?',
      respuesta:
        'La media arrastra los extremos: una nube brillante o una sombra oscura que escape a la máscara sesga el promedio. La mediana es un estadístico de orden: mientras más de la mitad de las observaciones sean válidas, el valor atípico no cambia el resultado. Es el mismo principio del filtro de mediana espacial, aplicado en el tiempo.',
    },
  },

  muestreo: {
    titulo: 'Remuestreo y aliasing',
    queHace: 'Lleva las bandas de 20 m a 10 m y demuestra el aliasing al submuestrear el NDVI con y sin prefiltro.',
    porQue:
      'Explica dos cosas que el resto del pipeline da por hechas: cómo llegan las bandas de 20 m a la malla de 10 m y por qué no se puede reducir la resolución tomando píxeles salteados. Es demostrativa: su salida no alimenta ninguna etapa posterior.',
    comoFunciona:
      'Las bandas de 20 m se remuestrean a 10 m por interpolación bilineal en Earth Engine. Para la demostración, un recorte de 160 × 160 px del NDVI anual se submuestrea ×4 de dos formas: decimación directa (un píxel de cada cuatro) y decimación tras un filtro gaussiano paso bajo. Las dos se comparan, con la raíz del error cuadrático medio, contra el promedio por bloques de 4 × 4. Sin prefiltro, las frecuencias por encima del nuevo límite de Nyquist (0,0125 ciclos/m a 40 m) se pliegan sobre las bajas.',
    parametros: [
      { nombre: 'Factor de submuestreo', valor: '4 (de 10 m a 40 m)', razon: NC },
      { nombre: 'σ del prefiltro gaussiano', valor: '0,5 × factor = 2 px', razon: NC },
      { nombre: 'Interpolación de 20 m a 10 m', valor: 'bilineal', razon: NC },
    ],
    codigo: [
      bloque('muestreo', 182),
      { archivo: GEE, funcion: 'FuenteGEE._coleccion_s2 (resample bilineal)', linea: 93 },
      { archivo: OPERACIONES, funcion: 'rellenar_nan', linea: 14 },
    ],
    temaDelCurso: 'Muestreo, teorema de Nyquist y aliasing',
    preguntaTipica: {
      pregunta: '¿Qué es el aliasing y cómo se evita?',
      respuesta:
        'Es el plegamiento de las frecuencias superiores a la de Nyquist, 1/(2Δx), sobre frecuencias bajas cuando se muestrea sin filtrar: aparecen patrones que no existen en la escena. Se evita con un filtro paso bajo antes de submuestrear; aquí, un gaussiano de σ = 2 px antes de tomar un píxel de cada cuatro.',
    },
  },

  realce: {
    titulo: 'Realce de contraste (solo visualización)',
    queHace: 'Compara estiramiento por percentiles, ecualización del histograma y CLAHE para mostrar la imagen.',
    porQue:
      'La reflectancia ocupa una fracción pequeña del rango 0–1 y, mostrada tal cual, la imagen se ve casi negra. Sin realce no hay imagen base legible; y si se calcularan índices sobre la imagen realzada se perdería el valor físico.',
    comoFunciona:
      'Tres transformaciones de intensidad: estiramiento lineal entre los percentiles 2 y 98 (con los mismos límites para las tres bandas, para conservar el color), ecualización global del histograma y CLAHE (ecualización adaptativa por bloques con recorte del histograma). La ecualización y CLAHE se aplican solo al canal L del espacio CIE Lab y después se vuelve a RGB. El resultado es únicamente visual: índices, umbrales y clasificadores usan la reflectancia sin realzar.',
    parametros: [
      { nombre: 'Percentiles del estiramiento', valor: '2 y 98', razon: NC },
      { nombre: 'Límite de recorte de CLAHE', valor: '0,01', razon: NC },
      {
        nombre: 'Espacio de color',
        valor: 'CIE Lab, canal L',
        razon: 'Se realza solo la luminancia para no alterar el matiz.',
      },
    ],
    codigo: [
      bloque('realce', 208),
      { archivo: 'src/coca/pdi/visual.py', funcion: 'percentiles', linea: 37 },
      { archivo: 'src/coca/pdi/visual.py', funcion: 'estirar', linea: 45 },
      { archivo: 'src/coca/pdi/visual.py', funcion: 'lineal_sin_estirar', linea: 65 },
      { archivo: OPERACIONES, funcion: 'ecualizar', linea: 65 },
      { archivo: OPERACIONES, funcion: 'clahe_luminancia', linea: 56 },
    ],
    temaDelCurso: 'Operaciones de punto y procesamiento del histograma',
    preguntaTipica: {
      pregunta: '¿El realce de contraste cambia los resultados del análisis?',
      respuesta:
        'No. El realce solo se usa para mostrar la imagen. Los índices, la umbralización y los clasificadores trabajan con la reflectancia original; por eso la etapa se titula «solo visualización».',
    },
  },

  ruido: {
    titulo: 'Reducción de ruido: mediana, gaussiano y Lee',
    queHace: 'Muestra tres filtros espaciales: mediana y gaussiano sobre el NDVI, y Lee sobre el radar.',
    porQue:
      'Cada fuente tiene un ruido distinto: valores aislados en el NDVI y moteado multiplicativo en el radar. Sin suavizar, Otsu y Canny responderían a píxeles sueltos y no a linderos.',
    comoFunciona:
      'Mediana 3 × 3: filtro no lineal de orden que elimina valores aislados y conserva los bordes. Gaussiano σ = 1 px: filtro lineal paso bajo por convolución. Lee 7 × 7: filtro adaptativo para el moteado del radar, x̂ = μ + k(x − μ), con k calculado a partir de la media y la varianza locales y del número de looks; se aplica sobre intensidad lineal, no en decibelios. En esta etapa los tres se muestran y se mide el moteado (coeficiente de variación local) antes y después. La mediana y el gaussiano se vuelven a aplicar en Umbralización y Bordes; el VH que usan las etapas siguientes es el promedio de las medianas por periodo, sin filtro de Lee.',
    parametros: [
      { nombre: 'Ventana de la mediana', valor: '3 × 3', razon: NC },
      { nombre: 'σ del gaussiano', valor: '1 px', razon: NC },
      { nombre: 'Ventana del filtro de Lee', valor: '7 × 7', razon: NC },
      {
        nombre: 'Número de looks (L)',
        valor: '4,4',
        razon:
          'El código no lo documenta; 4,4 es el número equivalente de looks que la ESA publica para Sentinel-1 IW GRD de alta resolución. No se calibró.',
      },
      {
        nombre: 'Órbita de Sentinel-1',
        valor: 'solo la más frecuente (descendente en Catatumbo A)',
        razon: 'Una sola geometría de observación evita mezclar ángulos.',
      },
    ],
    codigo: [
      bloque('ruido', 240),
      { archivo: OPERACIONES, funcion: 'mediana', linea: 24 },
      { archivo: OPERACIONES, funcion: 'gaussiano', linea: 28 },
      { archivo: OPERACIONES, funcion: 'lee', linea: 32 },
      { archivo: OPERACIONES, funcion: 'indice_moteado', linea: 47 },
      { archivo: GEE, funcion: 'FuenteGEE.compuestos_s1', linea: 167 },
    ],
    temaDelCurso: 'Filtrado espacial: convolución, filtros lineales, no lineales y adaptativos',
    preguntaTipica: {
      pregunta: '¿Por qué el radar necesita el filtro de Lee y no un gaussiano?',
      respuesta:
        'El moteado del radar es ruido multiplicativo: su varianza crece con la señal. Un gaussiano promedia igual en todas partes y borra los bordes. El filtro de Lee estima la varianza local: donde la zona es homogénea devuelve la media y donde la varianza es alta (un borde) conserva el valor original.',
    },
  },

  indices: {
    titulo: 'Índices espectrales y fenología',
    queHace: 'Calcula seis índices por periodo y sus estadísticas anuales por píxel; pasa el radar a decibelios.',
    porQue:
      'Las bandas sueltas dependen de la iluminación; los cocientes normalizados aíslan propiedades físicas (verdor, humedad, agua) y su variación en el año describe la fenología. Sin ellos no hay con qué separar bosque, cultivo, suelo y agua.',
    comoFunciona:
      'Aritmética entre bandas píxel a píxel: diferencias normalizadas (a − b)/(a + b) para NDVI, NDWI, NDMI y NDRE, más SAVI y EVI. Se calculan en cada periodo y se resumen por píxel con media, desviación, mínimo, máximo y amplitud (máximo − mínimo). El radar se pasa de intensidad lineal a decibelios (10·log₁₀). Dentro de pipeline.py solo NDVI, NDMI, NDWI, VH y VH − VV alimentan etapas posteriores; NDRE, SAVI y EVI se calculan pero no se usan después.',
    parametros: [
      {
        nombre: 'Periodos',
        valor: '6 (bimestral) en Catatumbo A',
        razon: 'Lo decide la compuerta de cobertura de la etapa de compuestos.',
      },
      { nombre: 'Constantes de SAVI', valor: 'L = 0,5 y factor 1,5', razon: NC },
      { nombre: 'Constantes de EVI', valor: '2,5 · 6 · 7,5 · 1; resultado recortado a [−1, 1]', razon: NC },
      { nombre: 'Mínimo de píxeles por cobertura en el perfil fenológico', valor: '50 px', razon: NC },
    ],
    codigo: [
      bloque('indices', 263),
      { archivo: 'src/coca/pdi/indices.py', funcion: 'indices', linea: 31 },
      { archivo: 'src/coca/pdi/indices.py', funcion: 'estadisticas_temporales', linea: 48 },
      { archivo: 'src/coca/pdi/indices.py', funcion: 'a_db', linea: 62 },
      { archivo: GEE, funcion: 'FuenteGEE.contexto', linea: 200 },
    ],
    temaDelCurso: 'Procesamiento de píxeles: aritmética entre bandas',
    preguntaTipica: {
      pregunta: '¿Por qué el NDVI es una diferencia normalizada y no una simple resta?',
      respuesta:
        'La vegetación refleja mucho en el infrarrojo cercano (B8) y absorbe en el rojo (B4). Dividir la diferencia por la suma cancela en buena parte los cambios de iluminación y deja el índice acotado entre −1 y 1, comparable entre fechas. La amplitud anual (máximo − mínimo) es el rasgo de fenología que se usa después.',
    },
  },

  registro: {
    titulo: 'Registro: correlación de fase, ORB y RANSAC',
    queHace: 'Comprueba la alineación entre periodos y mide el error del registro por puntos de interés con una transformación conocida.',
    porQue:
      'Todo el análisis temporal supone que el mismo píxel es el mismo lugar en todos los periodos. Esta etapa lo comprueba y mide, con una deformación conocida, cuánto se equivoca el registro por puntos de interés. Es una verificación: no corrige los datos.',
    comoFunciona:
      '(1) Correlación de fase: el espectro cruzado normalizado de dos imágenes tiene su pico en el desplazamiento entre ellas; se estima con precisión de 1/20 de píxel entre el NDVI del primer periodo y el de cada uno de los demás. (2) Se rota 4° y se traslada una copia de la banda NIR anual; ORB (detector FAST orientado y descriptor BRIEF rotado) extrae hasta 600 puntos por imagen, los descriptores binarios se emparejan con verificación cruzada y RANSAC ajusta una transformación afín descartando las correspondencias con residuo mayor a 1,5 px. El error se mide sobre una rejilla de puntos contra la transformación real.',
    parametros: [
      { nombre: 'Residuo máximo de RANSAC', valor: '1,5 px (2 000 intentos)', razon: NC },
      { nombre: 'Puntos de interés ORB', valor: '600 por imagen (umbral FAST 0,05)', razon: NC },
      {
        nombre: 'Muestra mínima de RANSAC',
        valor: '3 correspondencias',
        razon: 'Una transformación afín tiene 6 parámetros: tres pares de puntos la determinan.',
      },
      { nombre: 'Emparejamiento de descriptores', valor: 'verificación cruzada, razón máxima 0,85', razon: NC },
      { nombre: 'Transformación de prueba', valor: 'rotación 4° y traslación (14,3; −9,1) px', razon: NC },
      { nombre: 'Sobremuestreo de la correlación de fase', valor: '20 (precisión de 1/20 px)', razon: NC },
    ],
    codigo: [
      bloque('registro', 317),
      { archivo: 'src/coca/pdi/registro.py', funcion: 'fase', linea: 21 },
      { archivo: 'src/coca/pdi/registro.py', funcion: 'demo_orb_ransac', linea: 26 },
      { archivo: 'src/coca/pdi/registro.py', funcion: 'tablero', linea: 61 },
    ],
    temaDelCurso: 'Correlación y dominio de la frecuencia; puntos de interés, correspondencias y RANSAC',
    preguntaTipica: {
      pregunta: '¿Para qué sirve RANSAC si los descriptores ya están emparejados?',
      respuesta:
        'El emparejamiento por descriptor deja correspondencias falsas, y un ajuste por mínimos cuadrados con todas quedaría sesgado. RANSAC toma muchas veces el mínimo de pares (3 para una afín), ajusta el modelo, cuenta cuántas correspondencias quedan a menos de 1,5 px (inliers) y se queda con el modelo de mayor consenso. El modelo que se ajusta es afín, no una homografía.',
    },
  },

  umbral: {
    titulo: 'Umbralización: Otsu y umbral adaptativo',
    queHace: 'Obtiene las máscaras de vegetación, bosque candidato y agua a partir de NDVI, NDMI y NDWI.',
    porQue:
      'Convierte índices continuos en máscaras (vegetación, bosque candidato, agua). Sin ella no existe la máscara agropecuaria dentro de la cual se segmentan los lotes.',
    comoFunciona:
      'Otsu recorre el histograma y elige el umbral que maximiza la varianza entre clases. Se aplica al NDVI medio filtrado con mediana 3 × 3 y el resultado se acota al intervalo [0,25; 0,50]: en Catatumbo A Otsu da 0,684 y el umbral realmente usado es el tope, 0,50. Un segundo Otsu, calculado solo sobre los píxeles de vegetación, separa por NDMI el dosel húmedo; el bosque candidato exige además que el NDVI mínimo del año supere el umbral de vegetación. El agua es NDWI medio > 0,2. El umbral adaptativo (media gaussiana local en bloques de 51 × 51 px) se muestra como comparación y no se usa en las etapas siguientes.',
    parametros: [
      { nombre: 'Umbral de NDVI (vegetación)', valor: 'Otsu acotado a [0,25; 0,50] (0,50 en Catatumbo A)', razon: NC },
      {
        nombre: 'Umbral de NDMI (bosque)',
        valor: 'Otsu sobre la vegetación (0,201 en Catatumbo A)',
        razon: 'Es automático: lo fija el histograma de cada ventana, no un valor puesto a mano.',
      },
      {
        nombre: 'Condición de NDVI mínimo anual',
        valor: 'mayor que el umbral de vegetación',
        razon: 'El bosque no se cosecha: su verdor no cae en ningún periodo.',
      },
      { nombre: 'Umbral de NDWI (agua)', valor: '0,2', razon: NC },
      { nombre: 'Mediana previa', valor: '3 × 3', razon: NC },
      { nombre: 'Bloque del umbral adaptativo', valor: '51 × 51 px, media gaussiana, desplazamiento 0', razon: NC },
    ],
    codigo: [
      bloque('umbral', 364),
      { archivo: OPERACIONES, funcion: 'otsu', linea: 74 },
      { archivo: OPERACIONES, funcion: 'umbral_adaptativo', linea: 79 },
      { archivo: OPERACIONES, funcion: 'mediana', linea: 24 },
    ],
    temaDelCurso: 'Segmentación por umbral: global (Otsu) y adaptativo',
    preguntaTipica: {
      pregunta: '¿Qué criterio usa Otsu y cuándo falla?',
      respuesta:
        'Maximiza la varianza entre las dos clases del histograma, σ²(t) = ω₀·ω₁·(μ₀ − μ₁)². Funciona bien cuando el histograma es bimodal. En Catatumbo A Otsu da 0,684 sobre el NDVI, pero el código acota el umbral a [0,25; 0,50], así que el valor realmente usado es 0,50 y no el de Otsu. Ese acotamiento no está calibrado.',
    },
  },

  bordes: {
    titulo: 'Bordes: Sobel, gradiente multibanda y Canny',
    queHace: 'Calcula el gradiente (Sobel) del NDVI y de cinco capas, y los bordes finos de Canny.',
    porQue:
      'Los linderos entre lotes son cambios bruscos de intensidad. Sin un mapa de bordes la segmentación no tendría dónde poner la división entre dos lotes vecinos.',
    comoFunciona:
      'Sobel: convolución con dos máscaras 3 × 3 que aproximan las derivadas horizontal y vertical; se obtiene la magnitud √(Gx² + Gy²) y la dirección atan2(Gy, Gx). Gradiente multibanda: cada capa se normaliza a [0, 1] por percentiles 2–98, se calcula Sobel en cada una y se toma el máximo por píxel. Canny: suavizado gaussiano, gradiente, supresión de no máximos y umbralización por histéresis con dos umbrales, fijados aquí como cuantiles de la magnitud del gradiente. Canny recibe el NDVI ya suavizado con σ = 1 y vuelve a suavizar internamente con σ = 1.',
    parametros: [
      { nombre: 'Cuantiles de histéresis de Canny', valor: '0,75 (bajo) y 0,92 (alto)', razon: NC },
      { nombre: 'σ de Canny', valor: '1,0 px', razon: NC },
      {
        nombre: 'Capas del gradiente multibanda',
        valor: 'NDVI medio, amplitud del NDVI, NDMI medio, B11 y VH medio; máximo por píxel',
        razon: 'Un lindero puede verse en una banda y no en otra.',
      },
      { nombre: 'Gaussiano previo a Sobel y Canny', valor: 'σ = 1 px', razon: NC },
      { nombre: 'Normalización de cada capa', valor: 'percentiles 2–98', razon: NC },
    ],
    codigo: [
      bloque('bordes', 396),
      { archivo: OPERACIONES, funcion: 'sobel', linea: 84 },
      { archivo: OPERACIONES, funcion: 'gradiente_multibanda', linea: 91 },
      { archivo: OPERACIONES, funcion: 'canny', linea: 102 },
      { archivo: OPERACIONES, funcion: 'gaussiano', linea: 28 },
    ],
    temaDelCurso: 'Detección de bordes: gradiente (Sobel) y Canny',
    preguntaTipica: {
      pregunta: '¿Para qué sirven los dos umbrales de Canny?',
      respuesta:
        'Son la histéresis: los píxeles con gradiente por encima del umbral alto son bordes seguros; los que quedan entre los dos umbrales solo se aceptan si están conectados a un borde seguro. Así se conservan los tramos débiles de un lindero sin aceptar ruido aislado. Aquí los umbrales son los cuantiles 0,75 y 0,92 de la magnitud del gradiente.',
    },
  },

  morfologia: {
    titulo: 'Morfología matemática',
    queHace: 'Limpia las máscaras con apertura y cierre, define la zona agropecuaria y halla los claros encerrados por bosque.',
    porQue:
      'Las máscaras que salen del umbral tienen píxeles sueltos, huecos y bordes dentados. Sin limpiarlas, cada píxel suelto sería un «lote» y los linderos cortados dejarían que la cuenca de un lote se derrame sobre el vecino.',
    comoFunciona:
      'Bosque: apertura (erosión seguida de dilatación) y cierre (dilatación seguida de erosión) con un disco de radio 2 px; después se eliminan las componentes de menos de 100 px y se rellenan los huecos de menos de 25 px. Agua y zona agropecuaria: apertura con un disco de radio 1 y descarte de componentes pequeñas. La máscara agropecuaria es vegetación − bosque − agua. Los bordes de Canny se cierran con un disco de radio 1 para unir cortes. Los claros encerrados son el relleno de huecos del bosque menos el bosque, filtrados por tamaño con etiquetado de componentes conexas.',
    parametros: [
      { nombre: 'Elemento estructurante del bosque', valor: 'disco de radio 2 px (20 m)', razon: NC },
      { nombre: 'Parche mínimo de bosque', valor: '100 px = 1 ha', razon: NC },
      { nombre: 'Objeto agropecuario mínimo', valor: '25 px = 0,25 ha (presupuestos.yaml, min_objeto_px)', razon: NC },
      { nombre: 'Disco de agua, zona agropecuaria y cierre de bordes', valor: 'radio 1 px', razon: NC },
      { nombre: 'Relleno de huecos del bosque', valor: 'menores de 25 px', razon: NC },
      { nombre: 'Mancha mínima de agua', valor: '10 px', razon: NC },
      { nombre: 'Tamaño de los claros encerrados', valor: '10 a 600 px (0,1 a 6 ha)', razon: NC },
    ],
    codigo: [
      bloque('morfologia', 424),
      { archivo: OPERACIONES, funcion: 'limpiar', linea: 109 },
      { archivo: OPERACIONES, funcion: 'claros_encerrados', linea: 117 },
    ],
    temaDelCurso: 'Morfología matemática: erosión, dilatación, apertura, cierre y relleno de huecos',
    preguntaTipica: {
      pregunta: '¿Qué diferencia hay entre apertura y cierre?',
      respuesta:
        'La apertura (erosión y luego dilatación) elimina lo que es más pequeño que el elemento estructurante: píxeles sueltos, salientes y puentes finos. El cierre (dilatación y luego erosión) hace lo contrario: rellena huecos y entradas más pequeños que el elemento. Aquí la apertura quita ruido de las máscaras y el cierre une los cortes de los bordes de Canny.',
    },
  },

  segmentacion: {
    titulo: 'Segmentación en objetos (cuenca + grafo de regiones)',
    queHace: 'Divide la zona agropecuaria en lotes con la transformada de cuenca y fusiona regiones vecinas parecidas.',
    porQue:
      'La unidad de análisis es el lote, no el píxel: forma, textura y contexto solo existen por objeto. Sin esta etapa no hay objetos que describir ni que clasificar.',
    comoFunciona:
      'Transformada de cuenca (watershed) con marcadores: el gradiente multibanda, suavizado con un gaussiano σ = 1, se trata como un relieve; los marcadores son sus mínimos locales separados al menos 6 px, y los bordes de Canny cerrados se elevan al máximo para que actúen como divisorias. Después un grafo de adyacencia de regiones (4-vecindad) une las regiones vecinas cuya distancia euclídea entre vectores medios (NDVI medio, amplitud, NDMI y B11, normalizados a [0, 1]) es menor que 0,12; cada componente conexa del grafo es un objeto. Los objetos de menos de 25 px se absorben en el vecino por expansión de etiquetas.',
    parametros: [
      { nombre: 'Separación entre marcadores', valor: '6 px (60 m)', razon: NC },
      { nombre: 'Umbral de fusión del grafo', valor: '0,12', razon: NC },
      { nombre: 'Objeto mínimo', valor: '25 px = 0,25 ha (presupuestos.yaml, min_objeto_px)', razon: NC },
      { nombre: 'Suavizado del gradiente', valor: 'gaussiano σ = 1 px', razon: NC },
      { nombre: 'Distancia de absorción de objetos pequeños', valor: '6 px', razon: NC },
    ],
    codigo: [
      bloque('segmentacion', 452),
      { archivo: 'src/coca/objetos/segmentar.py', funcion: 'segmentar', linea: 20 },
      { archivo: 'src/coca/objetos/segmentar.py', funcion: 'fusion_rag', linea: 62 },
    ],
    temaDelCurso: 'Segmentación por regiones: transformada de cuenca y fusión de regiones',
    preguntaTipica: {
      pregunta: '¿Por qué una cuenca con marcadores y, después, una fusión?',
      respuesta:
        'La cuenca sin marcadores crea una región por cada mínimo local del gradiente y sobresegmenta. Los marcadores (mínimos separados 6 px) limitan el número de regiones, pero todavía parten lotes homogéneos; el grafo de adyacencia vuelve a unir los vecinos espectralmente parecidos. Los dos valores (6 px y 0,12) no se calibraron y están congelados porque las etiquetas se refieren al identificador de cada objeto.',
    },
  },

  poligonos: {
    titulo: 'Contornos y poligonización',
    queHace: 'Convierte cada objeto en un polígono georreferenciado y simplifica su contorno.',
    porQue:
      'Un ráster de etiquetas no se puede cruzar con predios ni mostrar como capa con ficha por lote. Sin polígonos georreferenciados no hay capa vectorial ni núcleos.',
    comoFunciona:
      'El ráster de etiquetas se vectoriza siguiendo el contorno de los píxeles (conectividad 4) con la transformación afín de la malla UTM; las partes de un mismo objeto se unen. El contorno resultante es una escalera, así que se simplifica con Douglas-Peucker: se elimina un vértice cuando su distancia a la cuerda es menor que la tolerancia, preservando la topología.',
    parametros: [
      {
        nombre: 'Tolerancia de Douglas-Peucker',
        valor: '5 m',
        razon: 'Es medio píxel: quita la escalera del contorno ráster sin deformar el lindero.',
      },
      { nombre: 'Conectividad de la vectorización', valor: '4', razon: NC },
    ],
    codigo: [
      bloque('poligonos', 481),
      { archivo: 'src/coca/objetos/poligonizar.py', funcion: 'poligonos', linea: 18 },
      { archivo: 'src/coca/objetos/poligonizar.py', funcion: 'escribir_geojson', linea: 41 },
    ],
    temaDelCurso: 'Extracción y representación de contornos',
    preguntaTipica: {
      pregunta: '¿Cómo funciona la simplificación de Douglas-Peucker?',
      respuesta:
        'Une los extremos de la línea con una cuerda y busca el vértice más alejado de ella. Si esa distancia supera la tolerancia ε, conserva el vértice y repite el proceso en los dos tramos; si no, elimina todos los vértices intermedios. Con ε = 5 m (medio píxel), en la corrida de Catatumbo A los vértices bajan de 27 268 a 20 334.',
    },
  },

  forma: {
    titulo: 'Propiedades geométricas y momentos invariantes',
    queHace: 'Mide por lote área, perímetro, compacidad, rectangularidad, excentricidad, solidez y momentos de Hu.',
    porQue:
      'La forma del lote es evidencia: la parcela estructurada tiende a ser rectangular y el lote compatible con coca se describe como pequeño y de borde irregular. Sin descriptores de forma, la capa 1 y el índice heurístico no tendrían con qué distinguirlos.',
    comoFunciona:
      'Por objeto se calculan área, perímetro, compacidad 4πA/P² (1 = círculo), rectangularidad (área sobre el rectángulo mínimo rotado), excentricidad de la elipse equivalente, solidez (área sobre la envolvente convexa) y orientación. Los siete momentos de Hu son combinaciones de momentos centrales normalizados, invariantes a traslación, escala y rotación; se guardan en escala logarítmica con signo.',
    parametros: [
      { nombre: 'Rectángulo mínimo rotado', valor: 'lados de cv2.minAreaRect + 1 px', razon: NC },
      { nombre: 'Escala de los momentos de Hu', valor: '−signo(h) · log₁₀|h|', razon: NC },
    ],
    codigo: [
      bloque('forma', 517),
      { archivo: 'src/coca/objetos/rasgos.py', funcion: 'forma', linea: 13 },
    ],
    temaDelCurso: 'Descriptores de forma: propiedades geométricas y momentos invariantes',
    preguntaTipica: {
      pregunta: '¿Qué significa que los momentos de Hu sean invariantes?',
      respuesta:
        'Que no cambian si el objeto se traslada, se escala o se rota. Se construyen con momentos centrales (invariantes a traslación), normalizados por el área (invariantes a escala) y combinados de modo que la rotación se cancela. Sirven para comparar formas sin importar posición, tamaño ni orientación; se guardan en logaritmo porque sus magnitudes difieren en varios órdenes.',
    },
  },

  hough: {
    titulo: 'Transformada de Hough: rectas y orientación de linderos',
    queHace: 'Extrae segmentos rectos de los bordes y mide, por lote, qué tan concentradas están las orientaciones de su contorno.',
    porQue:
      'Complementa la rectangularidad con un descriptor basado en los bordes: mide si los linderos de un lote son rectos y están alineados. Sin ella ese rasgo de «estructura» no existiría para los clasificadores.',
    comoFunciona:
      'Cada píxel de borde vota por todas las rectas ρ = x·cos θ + y·sin θ que pasan por él; los máximos del acumulador (ρ, θ) son rectas. Sobre toda la ventana, el Hough probabilístico extrae segmentos de los bordes de Canny. Por objeto, el Hough estándar se aplica al contorno del propio objeto (no a Canny) con 90 ángulos: se suma el cuadrado de los votos por ángulo, se pliega a 90°, se suaviza con una media móvil de 5 ángulos y la concentración es el máximo del perfil dividido por su media.',
    parametros: [
      { nombre: 'Umbral de votos (ventana)', valor: '12', razon: NC },
      { nombre: 'Largo mínimo del segmento', valor: '12 px (120 m)', razon: NC },
      { nombre: 'Hueco máximo dentro de un segmento', valor: '2 px', razon: NC },
      { nombre: 'Ángulos del acumulador', valor: '90 (paso de 2°)', razon: NC },
      {
        nombre: 'Plegado del perfil angular',
        valor: 'a 90°',
        razon: 'Los linderos perpendiculares cuentan como la misma retícula.',
      },
      {
        nombre: 'Energía por ángulo',
        valor: 'suma de los votos al cuadrado',
        razon: 'Premia las rectas largas sobre los votos dispersos.',
      },
      { nombre: 'Suavizado del perfil angular', valor: 'media móvil de 5 ángulos', razon: NC },
    ],
    codigo: [
      bloque('hough', 538),
      { archivo: 'src/coca/pdi/hough.py', funcion: 'rectas_ventana', linea: 19 },
      { archivo: 'src/coca/pdi/hough.py', funcion: 'orientacion_objetos', linea: 25 },
    ],
    temaDelCurso: 'Transformada de Hough',
    preguntaTipica: {
      pregunta: '¿Qué es el acumulador de Hough y cómo se interpreta?',
      respuesta:
        'Es una matriz indexada por (ρ, θ): cada celda cuenta cuántos píxeles de borde son compatibles con esa recta. Un pico es una recta con muchos píxeles alineados. Si el contorno de un lote concentra sus votos en pocos ángulos, sus lados son rectos y paralelos o perpendiculares (concentración alta); si los reparte, el borde es irregular.',
    },
  },

  capa1: {
    titulo: 'Capa 1: terreno (4 clases) y control externo',
    queHace: 'Combina máscaras y forma en cuatro clases de terreno y compara el bosque con dos productos externos.',
    porQue:
      'Da el contexto del terreno antes de hablar de patrones: qué es bosque, qué es suelo o agua y qué lotes tienen geometría de parcela. Sin ella no se sabría sobre qué fondo está cada lote ni habría un contraste con productos independientes.',
    comoFunciona:
      'Integración por reglas: bosque y «sin vegetación o agua» salen de las máscaras morfológicas; cada objeto agropecuario es parcela estructurada si mide al menos 0,5 ha y su rectangularidad es ≥ 0,65, y mosaico no estructurado en otro caso. Como control externo, la máscara de bosque se compara con la clase árboles de Dynamic World (clase más probable del promedio anual) y de ESA WorldCover 2021 mediante precisión, exhaustividad y coeficiente de Dice. Esos productos no entran al cálculo: solo se comparan.',
    parametros: [
      { nombre: 'Área mínima de parcela estructurada', valor: '0,5 ha', razon: NC },
      { nombre: 'Rectangularidad mínima de parcela estructurada', valor: '0,65', razon: NC },
      {
        nombre: 'Productos de control',
        valor: 'Dynamic World (árboles) y ESA WorldCover 2021 (código 10)',
        razon: 'Son un control externo, nunca datos de entrenamiento: tienen otra leyenda y otra fecha.',
      },
    ],
    codigo: [
      bloque('capa1', 564),
      { archivo: 'src/coca/objetos/rasgos.py', funcion: 'forma', linea: 13 },
      { archivo: GEE, funcion: 'FuenteGEE.contexto', linea: 200 },
    ],
    temaDelCurso: 'Integración: umbral, morfología y descriptores de objeto',
    preguntaTipica: {
      pregunta: '¿Dynamic World y WorldCover se usan para entrenar o para clasificar?',
      respuesta:
        'No. Son un control externo: se mide cuánto coincide el bosque obtenido por umbral y morfología con dos productos independientes, que tienen otra leyenda y otra fecha. La coincidencia se reporta con el coeficiente de Dice, 2|A∩B|/(|A| + |B|); no es una exactitud contra verdad de campo.',
    },
  },

  textura: {
    titulo: 'Textura: matriz de coocurrencia (GLCM)',
    queHace: 'Calcula por lote contraste, homogeneidad, energía y correlación de la matriz de coocurrencia del NDVI.',
    porQue:
      'Dos lotes con el mismo NDVI medio pueden ser uno liso y otro moteado. Sin un descriptor de textura esa diferencia espacial no queda en ningún rasgo.',
    comoFunciona:
      'El NDVI medio se cuantiza a 32 niveles entre sus percentiles 2 y 98. Para cada objeto se construye la matriz de coocurrencia de niveles de gris: cuántas veces el nivel i aparece junto al nivel j a 1 píxel de distancia, en 0°, 45°, 90° y 135°, simétrica. Los píxeles de fuera del lote llevan el nivel reservado 0, cuya fila y columna se descartan. De la matriz salen contraste, homogeneidad, energía y correlación, promediadas sobre las cuatro direcciones.',
    parametros: [
      { nombre: 'Niveles de gris', valor: '32', razon: NC },
      { nombre: 'Distancia', valor: '1 px', razon: NC },
      { nombre: 'Direcciones', valor: '0°, 45°, 90° y 135°, promediadas', razon: NC },
      {
        nombre: 'Nivel reservado para «fuera del objeto»',
        valor: '0 (se descarta su fila y su columna)',
        razon: 'Para medir solo el interior del lote.',
      },
      { nombre: 'Imagen de entrada', valor: 'NDVI medio anual, cuantizado entre percentiles 2 y 98', razon: NC },
    ],
    codigo: [
      bloque('textura', 603),
      { archivo: 'src/coca/pdi/textura.py', funcion: 'cuantizar', linea: 20 },
      { archivo: 'src/coca/pdi/textura.py', funcion: 'glcm_objetos', linea: 26 },
    ],
    temaDelCurso: 'Descriptores de textura (complemento del temario)',
    preguntaTipica: {
      pregunta: '¿Qué es la GLCM y qué miden el contraste y la homogeneidad?',
      respuesta:
        'Es el histograma conjunto de pares de niveles de gris vecinos. Contraste = Σ(i − j)²·P(i, j): alto cuando los vecinos difieren mucho. Homogeneidad = ΣP(i, j)/(1 + |i − j|): alta cuando los vecinos son casi iguales. A diferencia del histograma simple, tiene en cuenta la disposición espacial. A 10 m describe la variación entre píxeles de 10 m, no la textura del cultivo.',
    },
  },

  desmezcla: {
    titulo: 'Desmezcla espectral lineal (dosel, suelo, cultivo)',
    queHace: 'Estima en cada píxel agropecuario las fracciones de dosel, suelo y cultivo, y marca los píxeles de mezcla.',
    porQue:
      'Un píxel de 10 m suele contener varias coberturas, y en los lotes pequeños eso es lo habitual. Sin esta etapa la mezcla se confundiría con una cobertura intermedia.',
    comoFunciona:
      'Modelo lineal de mezcla: el espectro de 10 bandas de cada píxel se escribe como x = M·f + ε, donde M contiene los espectros de tres miembros puros. Las fracciones f se obtienen por mínimos cuadrados no negativos (NNLS) con una fila adicional que empuja la suma a 1, y después se normalizan para que sumen exactamente 1. Los miembros puros se eligen sin etiquetas como la mediana de 15 píxeles extremos: bosque con mayor NDMI, suelo sin vegetación con menor NDVI y parcela estructurada de NDVI alto y menor amplitud. Solo se desmezcla la zona agropecuaria.',
    parametros: [
      {
        nombre: 'Miembros puros',
        valor: 'dosel, suelo y cultivo',
        razon: 'Se eligen automáticamente de la propia imagen, sin etiquetas.',
      },
      { nombre: 'Píxeles por miembro puro', valor: '15 (se toma su mediana)', razon: NC },
      { nombre: 'Umbral de píxel puro', valor: '0,60 (por debajo, el píxel es mezcla)', razon: NC },
      { nombre: 'Peso de la restricción de suma 1', valor: '1,0', razon: NC },
      { nombre: 'NDVI mínimo del miembro cultivo', valor: 'percentil 75 de las parcelas estructuradas', razon: NC },
    ],
    codigo: [
      bloque('desmezcla', 627),
      { archivo: 'src/coca/pdi/desmezcla.py', funcion: 'miembros_puros', linea: 31 },
      { archivo: 'src/coca/pdi/desmezcla.py', funcion: '_extremos', linea: 21 },
      { archivo: 'src/coca/pdi/desmezcla.py', funcion: 'desmezclar', linea: 42 },
      { archivo: 'src/coca/objetos/rasgos.py', funcion: 'medias', linea: 42 },
    ],
    temaDelCurso: 'Procesamiento multibanda: modelo lineal de mezcla (complemento del temario)',
    preguntaTipica: {
      pregunta: '¿Por qué mínimos cuadrados no negativos y no mínimos cuadrados ordinarios?',
      respuesta:
        'Porque las fracciones son proporciones de área y no pueden ser negativas. Los mínimos cuadrados ordinarios pueden dar fracciones negativas o mayores que 1 cuando el espectro del píxel no es una combinación exacta de los miembros puros. NNLS impone f ≥ 0, y la fila adicional impone de forma blanda que las fracciones sumen 1.',
    },
  },

  fourier: {
    titulo: 'Transformada de Fourier 2D y límite de resolución',
    queHace: 'Calcula el espectro del NDVI, su perfil radial y angular, y filtra en frecuencia (paso bajo y paso alto).',
    porQue:
      'Demuestra con el propio espectro el límite del sensor: con píxel de 10 m no existe ninguna frecuencia por encima de 0,05 ciclos/m, y el surco de coca (~1 m) queda 20 veces más allá. Sin esta etapa no se podría justificar por qué el proyecto caracteriza forma, fenología y contexto en lugar de «ver la planta».',
    comoFunciona:
      'A un recorte de 256 × 256 px del NDVI medio se le resta la media, se multiplica por una ventana de Hann 2D (atenúa los bordes del recorte para reducir la fuga espectral) y se le calcula la FFT 2D centrada. De ahí salen el espectro de magnitud log(1 + |F|), el perfil radial de potencia (promedio de |F|² en 60 anillos) y la energía por orientación en 36 sectores de 5°, sin las frecuencias más bajas. El filtrado multiplica la FFT por una máscara gaussiana H = exp(−D²/2D₀²) (paso bajo) o 1 − H (paso alto) y aplica la transformada inversa.',
    parametros: [
      {
        nombre: 'Frecuencia de Nyquist',
        valor: '0,05 ciclos/m (periodo mínimo de 20 m)',
        razon: 'No se elige: se deduce del muestreo, 1/(2 × 10 m).',
      },
      { nombre: 'Corte D₀ del filtro gaussiano', valor: '0,08 del radio (≈ 10 px en un recorte de 256)', razon: NC },
      { nombre: 'Tamaño del recorte', valor: '256 × 256 px (2,56 km)', razon: NC },
      { nombre: 'Ventana', valor: 'Hann', razon: NC },
      { nombre: 'Resolución de los perfiles', valor: '60 anillos y 36 sectores de 5°', razon: NC },
    ],
    codigo: [
      bloque('fourier', 661),
      { archivo: 'src/coca/pdi/fourier.py', funcion: 'espectro', linea: 13 },
      { archivo: 'src/coca/pdi/fourier.py', funcion: 'frecuencias', linea: 23 },
      { archivo: 'src/coca/pdi/fourier.py', funcion: 'perfil_radial', linea: 27 },
      { archivo: 'src/coca/pdi/fourier.py', funcion: 'energia_angular', linea: 40 },
      { archivo: 'src/coca/pdi/fourier.py', funcion: 'filtro_gaussiano_frecuencia', linea: 53 },
    ],
    temaDelCurso: 'Dominio de la frecuencia: transformada de Fourier 2D y filtrado en frecuencia',
    preguntaTipica: {
      pregunta: '¿Por qué no se puede ver el surco de coca en Sentinel-2?',
      respuesta:
        'Por el teorema de muestreo: con un píxel de Δx = 10 m, la frecuencia máxima representable es 1/(2Δx) = 0,05 ciclos/m, es decir, un periodo mínimo de 20 m. El surco se repite cada ~1 m (1 ciclo/m), 20 veces por encima de Nyquist: esa información no está en la imagen y ningún procesamiento la recupera.',
    },
  },

  embedding: {
    titulo: 'Embedding AlphaEarth y agrupamiento no supervisado',
    queHace: 'Descarga el vector de 64 dimensiones por píxel, lo proyecta a color con PCA y lo agrupa con K-medias.',
    porQue:
      'Aporta una representación aprendida que resume un año de observaciones por píxel y deja ver cómo se agrupa el paisaje sin ninguna etiqueta. Sin ella los clasificadores del Ciclo 1 solo tendrían rasgos diseñados a mano.',
    comoFunciona:
      'AlphaEarth Foundations entrega un vector de 64 dimensiones por píxel de 10 m; la red no se entrena aquí, solo se usa su salida (transferencia). El análisis de componentes principales, ajustado sobre una muestra de 60 000 píxeles, proyecta a 3 componentes que se muestran como RGB. K-medias (MiniBatchKMeans de scikit-learn, distancia euclídea, 5 inicializaciones) agrupa los píxeles en k grupos; se reporta el coeficiente de silueta con distancia coseno sobre 8 000 píxeles. La media del vector por objeto es un rasgo de los clasificadores.',
    parametros: [
      { nombre: 'Número de grupos k', valor: '12 (presupuesto S) o 16 (presupuesto M), presupuestos.yaml', razon: NC },
      {
        nombre: 'Componentes de PCA',
        valor: '3',
        razon: 'Son los tres canales de la composición RGB con la que se muestra el embedding.',
      },
      { nombre: 'Muestra para ajustar PCA y K-medias', valor: '60 000 píxeles', razon: NC },
      { nombre: 'Semilla', valor: '0', razon: NC },
      {
        nombre: 'Dimensiones del embedding',
        valor: '64',
        razon: 'Las fija el producto GOOGLE/SATELLITE_EMBEDDING/V1/ANNUAL; no es un parámetro del proyecto.',
      },
    ],
    codigo: [
      bloque('embedding', 712),
      { archivo: GEE, funcion: 'FuenteGEE.embedding', linea: 267 },
      { archivo: 'src/coca/modelos/nosupervisado.py', funcion: 'pca_rgb', linea: 15 },
      { archivo: 'src/coca/modelos/nosupervisado.py', funcion: 'kmedias', linea: 30 },
    ],
    temaDelCurso: 'Redes neuronales y transferencia: representación aprendida y agrupamiento',
    preguntaTipica: {
      pregunta: '¿Cómo se eligió k en K-medias?',
      respuesta:
        'No se eligió con un criterio: k = 12 es el valor del presupuesto S en config/presupuestos.yaml (16 en el M) y no se calibró. El pipeline reporta la inercia y el coeficiente de silueta, pero no los usa para escoger k. El agrupamiento es exploratorio: los grupos no tienen nombre de clase.',
    },
  },

  indice: {
    titulo: 'Índice heurístico de patrón compatible (sin calibrar)',
    queHace: 'Puntúa cada lote en [0, 1] con cuatro reglas ponderadas y un filtro de vegetación.',
    porQue:
      'Es la línea de base sin etiquetas: ordena los lotes para revisión con reglas explícitas y auditables. Sin él no habría con qué comparar los clasificadores entrenados ni con qué estratificar la muestra de etiquetado.',
    comoFunciona:
      'Suma ponderada de cuatro componentes en [0, 1] por objeto (tamaño típico, irregularidad del borde, fracción del borde en contacto con bosque y fracción del lote con pérdida de bosque reciente según Hansen), multiplicada por un filtro de vegetación activa, que es una función trapezoidal del NDVI medio. El contacto con el bosque se obtiene dilatando la máscara de bosque con un elemento 3 × 3, y los promedios por lote con estadísticas zonales sobre el ráster de etiquetas. No es una probabilidad: es un puntaje que ordena. Un objeto es candidato si su índice es ≥ 0,75.',
    parametros: [
      { nombre: 'Pesos', valor: 'bosque 0,30 · tamaño 0,25 · apertura 0,25 · irregularidad 0,20', razon: NC },
      {
        nombre: 'Umbral de candidato',
        valor: '0,75',
        razon:
          'Equivale aproximadamente a tres de cuatro criterios fuertes; no se calibró (la etapa reporta la sensibilidad entre 0,60 y 0,85).',
      },
      {
        nombre: 'Componente de tamaño',
        valor: '1 entre 0,25 y 2 ha; baja linealmente hasta 0 en 6 ha',
        razon: 'Rango típico según el comentario del código (lote medio del censo: 1,27 ha); no se calibró.',
      },
      {
        nombre: 'Contacto y apertura como fracciones del lote',
        valor: 'contacto × 1,5 y pérdida reciente × 2, con tope en 1',
        razon:
          'En la primera corrida las distancias al bosque y a la pérdida valían casi 1 en todos los lotes del Catatumbo y no discriminaban; los factores 1,5 y 2 no se calibraron.',
      },
      { nombre: 'Componente de irregularidad', valor: '1 − (rectangularidad − 0,5)/0,4', razon: NC },
      { nombre: 'Filtro de vegetación (NDVI medio)', valor: '0 en 0,30; 1 entre 0,50 y 0,85; 0 en 0,92', razon: NC },
      { nombre: 'Ventana de pérdida reciente (Hansen)', valor: 'del año − 3 al año + 1 (2021–2025 para 2024)', razon: NC },
    ],
    codigo: [
      bloque('indice', 743),
      { archivo: 'src/coca/modelos/heuristico.py', funcion: 'componentes', linea: 36 },
      { archivo: 'src/coca/modelos/heuristico.py', funcion: 'indice', linea: 79 },
      { archivo: 'src/coca/objetos/rasgos.py', funcion: 'contexto', linea: 51 },
      { archivo: 'src/coca/objetos/rasgos.py', funcion: 'medias', linea: 42 },
    ],
    temaDelCurso: 'Integración: descriptores de objeto combinados por reglas',
    preguntaTipica: {
      pregunta: '¿El índice es una probabilidad de que haya coca?',
      respuesta:
        'No. Es un puntaje heurístico en [0, 1] construido con reglas y pesos escritos a mano, sin calibrar contra ninguna verdad de campo. Sirve para ordenar qué lotes revisar primero y como línea de base («reglas») frente a los clasificadores. El umbral 0,75 tampoco está calibrado; por eso la etapa muestra cuántos lotes cambian al moverlo.',
    },
  },

  ocultamiento: {
    titulo: 'Índice de propensión a ocultamiento',
    queHace: 'Puntúa cada lote según qué tan adentro del bosque, lejos de vías y recién abierto está.',
    porQue:
      'Responde otra pregunta: no qué hay en el lote, sino dónde mirar primero. Sin esta capa la revisión no tendría un criterio para priorizar los lotes metidos en el bosque y lejos del acceso.',
    comoFunciona:
      'Se etiquetan las componentes conexas de la zona sin bosque; las de al menos 5 000 px forman el «paisaje abierto principal», y la transformada de distancia euclídea da qué tan lejos está cada lote de él. Lo mismo se hace con las vías y ríos de OpenStreetMap rasterizados. Seis componentes en [0, 1] se combinan por media geométrica ponderada, exp(Σ wₖ·log(cₖ + 0,05)), que exige que varios criterios se cumplan a la vez. La pendiente sale del gradiente del modelo de elevación Copernicus GLO-30.',
    parametros: [
      {
        nombre: 'Pesos',
        valor: 'adentro 0,30 · bosque 0,20 · tamaño 0,15 · apertura 0,15 · acceso 0,10 · pendiente 0,10',
        razon: NC,
      },
      {
        nombre: 'Peso del acceso (OpenStreetMap)',
        valor: '0,10',
        razon: 'OpenStreetMap está muy incompleto en estas zonas rurales; por eso pesa poco.',
      },
      {
        nombre: 'Combinación',
        valor: 'media geométrica ponderada',
        razon: 'Exige que se cumplan varios criterios a la vez: un claro grande junto a la vía no es «oculto» aunque toque bosque.',
      },
      { nombre: 'Paisaje abierto principal', valor: 'componentes sin bosque de al menos 5 000 px (50 ha)', razon: NC },
      { nombre: 'Saturación de las distancias', valor: '300 m (adentro) y 1 500 m (acceso)', razon: NC },
      { nombre: 'Componente de pendiente', valor: '0 en 0°; 1 entre 5° y 25°; 0,4 en 40°', razon: NC },
      {
        nombre: 'Distancia a vías cuando no hay datos',
        valor: '750 m (componente = 0,5)',
        razon: 'Valor neutro: sin OpenStreetMap el componente ni suma ni resta.',
      },
    ],
    codigo: [
      bloque('ocultamiento', 813),
      { archivo: 'src/coca/modelos/heuristico.py', funcion: 'ocultamiento', linea: 60 },
      { archivo: 'src/coca/ingesta/osm.py', funcion: 'lineas', linea: 22 },
      { archivo: GEE, funcion: 'FuenteGEE.contexto', linea: 200 },
    ],
    temaDelCurso: 'Componentes conexas y transformada de distancia; integración',
    preguntaTipica: {
      pregunta: '¿Por qué una media geométrica y no una suma ponderada?',
      respuesta:
        'Porque la suma deja que un criterio muy alto compense a otro nulo. La media geométrica es un producto de potencias: si un componente es cercano a cero, el resultado cae. Así un claro grande junto a una vía no sale como «oculto» aunque toque bosque. La constante 0,05 evita el logaritmo de cero.',
    },
  },

  calor: {
    titulo: 'Mapa de calor, núcleos y agregación',
    queHace: 'Suaviza los candidatos en un mapa de densidad, los agrupa en núcleos por cercanía y los suma en celdas de 500 m.',
    porQue:
      'Convierte la lista de lotes candidatos en una lectura territorial: dónde se concentran y si están aislados o forman núcleos. Sin ella el resultado sería un conjunto de polígonos sueltos, difícil de leer a la escala de la ventana.',
    comoFunciona:
      'Estimación de densidad por núcleo gaussiano: se rasteriza el índice de los objetos candidatos (0 en el resto), se convoluciona con un gaussiano de σ = 15 px y el resultado se divide por su máximo. Para los núcleos se construye un grafo: cada candidato es un nodo y hay arista entre dos polígonos a 100 m o menos; cada componente conexa es aislado (1 lote), agrupación (2 a 5) o núcleo (más de 5 lotes o al menos 5 ha). Además, los candidatos se intersecan con una rejilla de 500 m para dar hectáreas candidatas por celda.',
    parametros: [
      { nombre: 'σ del núcleo gaussiano', valor: '15 px = 150 m', razon: NC },
      { nombre: 'Distancia de conexión del grafo', valor: '100 m', razon: NC },
      { nombre: 'Criterio de núcleo', valor: 'más de 5 lotes o al menos 5 ha', razon: NC },
      {
        nombre: 'Umbral de candidato',
        valor: '0,75 (el mismo del índice heurístico)',
        razon: 'Equivale aproximadamente a tres de cuatro criterios fuertes; no se calibró.',
      },
      { nombre: 'Lado de la celda de agregación', valor: '500 m', razon: NC },
    ],
    codigo: [
      bloque('calor', 871),
      { archivo: 'src/coca/salidas/calor.py', funcion: 'densidad', linea: 13 },
      { archivo: 'src/coca/salidas/calor.py', funcion: 'celdas', linea: 26 },
      { archivo: 'src/coca/objetos/grafo.py', funcion: 'nucleos', linea: 16 },
    ],
    temaDelCurso: 'Filtrado gaussiano (densidad), componentes conexas e integración de la salida',
    preguntaTipica: {
      pregunta: '¿El mapa de calor es una probabilidad?',
      respuesta:
        'No. Es una densidad relativa: el índice de los lotes candidatos suavizado con un gaussiano de 150 m y dividido por su máximo, de modo que el valor 1 es el punto más denso de esa ventana y no es comparable entre ventanas. Cambia con σ y con el umbral de candidato, y ninguno de los dos está calibrado.',
    },
  },

  clasificacion: {
    titulo: 'Clasificación calibrada (capa 2)',
    queHace: 'Aplica a cada lote el mejor clasificador entrenado, calibra sus probabilidades y marca los inciertos.',
    porQue:
      'Sustituye las reglas escritas a mano por un clasificador entrenado con las etiquetas de fotointerpretación, y da a cada lote una probabilidad y una medida de incertidumbre. Sin ella el producto final sería solo el índice heurístico sin calibrar.',
    comoFunciona:
      'Se comparan varios modelos (bosque aleatorio, XGBoost, perceptrón multicapa, ResNet-18 por transferencia, transformer temporal y un ensamble) con validación cruzada de 5 pliegues agrupada por bloques espaciales de 1 km, de modo que los lotes de un mismo bloque no quedan a la vez en entrenamiento y en prueba. El de mayor F1 macro se entrena con todas las etiquetas y se aplica a cada objeto. Las probabilidades se calibran con escalado de temperatura, p = softmax(log p̂ / T), con T ajustada minimizando la log-verosimilitud negativa de las predicciones fuera de pliegue. Si la probabilidad máxima no alcanza el umbral, el objeto queda «incierto»; la entropía normalizada es el mapa de incertidumbre.',
    parametros: [
      {
        nombre: 'Modelo',
        valor: 'el de mayor F1 macro en la validación (bosque aleatorio en la corrida c1)',
        razon: 'Se selecciona por F1 macro porque el F1 de una sola clase (≈ 60 ejemplos) es demasiado ruidoso y cambiaba el ganador.',
      },
      {
        nombre: 'Umbral de «incierto»',
        valor: '0,40',
        razon:
          'Con 4 clases la confianza mediana ronda 0,44: un umbral de 0,50 dejaba el 68 % de los lotes en «incierto» sin ganar exactitud.',
      },
      {
        nombre: 'Temperatura T',
        valor: 'ajustada en cada entrenamiento (0,717 en la corrida c1)',
        razon:
          'Se ajusta sobre las predicciones fuera de pliegue; el README advierte que no es estable entre corridas (2,07 → 1,73 → 0,72 → 0,96 → 0,72).',
      },
      { nombre: 'Validación', valor: '5 pliegues por bloques de 100 px (1 km)', razon: NC },
      { nombre: 'Mapa de calor y núcleos del modelo', valor: 'σ = 15 px, grafo a 100 m, núcleo ≥ 5 ha', razon: NC },
    ],
    codigo: [
      { archivo: 'src/coca/modelos/aplicar.py', funcion: 'aplicar · bloque «clasificacion»', linea: 87 },
      { archivo: 'src/coca/modelos/aplicar.py', funcion: 'aplicar', linea: 34 },
      { archivo: 'src/coca/modelos/clasificar.py', funcion: 'experimentos', linea: 180 },
      { archivo: 'src/coca/modelos/clasificar.py', funcion: 'fuera_de_pliegue', linea: 157 },
      { archivo: 'src/coca/modelos/clasificar.py', funcion: 'Modelo.proba', linea: 117 },
      { archivo: 'src/coca/modelos/evaluar.py', funcion: 'temperatura', linea: 62 },
      { archivo: 'src/coca/modelos/evaluar.py', funcion: 'aplicar_temperatura', linea: 76 },
    ],
    temaDelCurso: 'Clasificación: perceptrón multicapa, transferencia, entrenamiento y validación',
    preguntaTipica: {
      pregunta: '¿Qué hace el escalado de temperatura? ¿Cambia la clase predicha?',
      respuesta:
        'Divide los logaritmos de las probabilidades por un escalar T antes del softmax: con T > 1 las probabilidades se aplanan y con T < 1 se afilan. Es una transformación monótona, así que no cambia cuál es la clase más probable; solo corrige qué tan creíble es el número. Sí cambia cuántos lotes quedan «inciertos», porque ese umbral se aplica a la probabilidad calibrada.',
    },
  },
}

/** Ids en el orden del pipeline (el del manifiesto), con «clasificacion» al final. */
export const ORDEN_GUIA = Object.keys(GUIA_ETAPAS)

export function guiaDeEtapa(id: string): GuiaEtapa | null {
  return Object.prototype.hasOwnProperty.call(GUIA_ETAPAS, id) ? (GUIA_ETAPAS[id] ?? null) : null
}
