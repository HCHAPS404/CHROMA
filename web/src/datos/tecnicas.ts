/**
 * Qué técnica de procesamiento digital de imágenes (PDI) y qué herramienta de inteligencia artificial (IA) usa cada etapa del
 * pipeline y cada capa del mapa, y por qué. Es una referencia rápida para exponer; el detalle está en guiaEtapas.ts.
 *
 * «IA» incluye aprendizaje automático (bosques, gradiente, agrupamiento) y redes neuronales. Los productos externos
 * (Cloud Score+, AlphaEarth, Dynamic World, WorldCover, Hansen) son modelos ajenos al proyecto: se dice así.
 */

export type TipoTecnica = 'pdi' | 'ia' | 'mixta' | 'reglas'

export interface UsoIA {
  nombre: string
  /** Familia: red neuronal, aprendizaje automático, no supervisado, producto externo… */
  clase: string
  porQue: string
}

export interface Tecnica {
  tipo: TipoTecnica
  pdi: string[]
  ia: UsoIA[]
  /** Aclaración corta (por ejemplo, «solo demostrativa» o «se compara, no alimenta»). */
  nota?: string
}

const CLOUD_SCORE: UsoIA = {
  nombre: 'Cloud Score+',
  clase: 'Red neuronal externa (Google)',
  porQue: 'Estima por píxel qué tan despejada está cada observación; distingue nube y sombra mejor que un umbral fijo de bandas.',
}

export const TECNICA_ETAPA: Record<string, Tecnica> = {
  adquisicion: {
    tipo: 'pdi',
    pdi: ['Formación de la imagen', 'Muestreo espacial (10 m)', 'Cuantización (12 bits)', 'Composición en falso color'],
    ia: [],
    nota: 'La banda de Cloud Score+ solo se muestra aquí; se usa en la etapa siguiente.',
  },
  compuestos: {
    tipo: 'mixta',
    pdi: ['Enmascaramiento por umbral', 'Mediana temporal por píxel (filtro no lineal en el tiempo)'],
    ia: [CLOUD_SCORE],
  },
  muestreo: { tipo: 'pdi', pdi: ['Interpolación bilineal (20 → 10 m)', 'Submuestreo', 'Filtro gaussiano antialiasing', 'Teorema de Nyquist'], ia: [] },
  realce: {
    tipo: 'pdi',
    pdi: ['Estiramiento por percentiles', 'Ecualización del histograma', 'CLAHE en espacio Lab'],
    ia: [],
    nota: 'Solo para visualizar; el análisis usa los valores sin realzar.',
  },
  ruido: {
    tipo: 'pdi',
    pdi: ['Filtro de mediana 3 × 3', 'Filtro gaussiano σ = 1', 'Filtro adaptativo de Lee (moteado del radar)'],
    ia: [],
    nota: 'Demostrativa: estos filtrados no alimentan las etapas siguientes.',
  },
  indices: {
    tipo: 'pdi',
    pdi: ['Aritmética entre bandas: NDVI, NDMI, NDWI, NDRE, SAVI, EVI', 'Estadísticas temporales por píxel', 'Radar a decibelios'],
    ia: [],
    nota: 'NDRE, SAVI y EVI se calculan pero no alimentan las etapas siguientes.',
  },
  registro: {
    tipo: 'pdi',
    pdi: ['Correlación de fase (dominio de la frecuencia)', 'Puntos de interés ORB', 'Correspondencias', 'RANSAC con transformación afín'],
    ia: [],
  },
  umbral: { tipo: 'pdi', pdi: ['Umbral global de Otsu (acotado a 0,25–0,50)', 'Umbral adaptativo gaussiano'], ia: [] },
  bordes: { tipo: 'pdi', pdi: ['Gradiente de Sobel', 'Gradiente multibanda', 'Detector de Canny'], ia: [] },
  morfologia: {
    tipo: 'pdi',
    pdi: ['Apertura y cierre (disco)', 'Eliminación de objetos pequeños', 'Relleno de huecos', 'Componentes conexas'],
    ia: [],
  },
  segmentacion: {
    tipo: 'pdi',
    pdi: ['Transformada de cuenca (watershed) con marcadores', 'Grafo de adyacencia de regiones', 'Fusión de regiones'],
    ia: [],
  },
  poligonos: { tipo: 'pdi', pdi: ['Extracción de contornos', 'Vectorización', 'Simplificación de Douglas-Peucker'], ia: [] },
  forma: { tipo: 'pdi', pdi: ['Propiedades geométricas', 'Momentos invariantes de Hu'], ia: [] },
  hough: { tipo: 'pdi', pdi: ['Transformada de Hough probabilística', 'Concentración de orientaciones'], ia: [] },
  capa1: {
    tipo: 'mixta',
    pdi: ['Reglas sobre máscaras de umbral y morfología', 'Descriptores de forma'],
    ia: [
      { nombre: 'Dynamic World', clase: 'Red neuronal externa (Google y WRI)', porQue: 'Control independiente: se compara con nuestro bosque, no alimenta la Capa 1.' },
      { nombre: 'ESA WorldCover', clase: 'Aprendizaje automático externo (ESA)', porQue: 'Segundo control independiente de cobertura.' },
    ],
    nota: 'La Capa 1 se hace con PDI clásico; la IA externa solo sirve para compararla.',
  },
  textura: { tipo: 'pdi', pdi: ['Matriz de coocurrencia de niveles de gris (GLCM)', 'Contraste, homogeneidad, energía y correlación'], ia: [] },
  desmezcla: { tipo: 'pdi', pdi: ['Modelo lineal de mezcla espectral', 'Mínimos cuadrados no negativos'], ia: [] },
  fourier: { tipo: 'pdi', pdi: ['Transformada de Fourier 2D', 'Espectro y perfil radial', 'Filtros paso bajo y paso alto en frecuencia', 'Límite de Nyquist'], ia: [] },
  embedding: {
    tipo: 'ia',
    pdi: ['Análisis de componentes principales (PCA) para verlo en color'],
    ia: [
      {
        nombre: 'AlphaEarth Foundations',
        clase: 'Red neuronal fundacional externa (Google DeepMind)',
        porQue: 'Resume en 64 números por píxel la información espectral y temporal de varios sensores; es una representación aprendida que no tenemos que entrenar.',
      },
      { nombre: 'K-medias', clase: 'Aprendizaje no supervisado', porQue: 'Agrupa los píxeles por parecido sin usar etiquetas, para explorar qué patrones hay.' },
    ],
  },
  indice: {
    tipo: 'reglas',
    pdi: ['Descriptores por lote combinados con pesos fijos'],
    ia: [],
    nota: 'Reglas escritas a mano, sin aprendizaje: línea de base. No tiene habilidad (exactitud igual a la trivial).',
  },
  ocultamiento: { tipo: 'pdi', pdi: ['Transformada de distancia', 'Componentes conexas', 'Combinación ponderada'], ia: [] },
  calor: { tipo: 'pdi', pdi: ['Filtro gaussiano como estimador de densidad', 'Componentes conexas (núcleos)', 'Agregación en celdas de 500 m'], ia: [] },
  clasificacion: {
    tipo: 'ia',
    pdi: ['Usa como entrada los rasgos de las etapas anteriores y los 75 rasgos de textura de 0,6 m (GLCM, LBP, Gabor, Fourier, plantilla de copas)'],
    ia: [
      { nombre: 'Bosque aleatorio', clase: 'Aprendizaje automático', porQue: 'Modelo elegido en el Ciclo 1 (mejor F1 macro). Con ~1.000 lotes y rasgos tabulares, los árboles rinden mejor que las redes y se pueden interpretar.' },
      { nombre: 'XGBoost', clase: 'Aprendizaje automático (gradiente de árboles)', porQue: 'Mejor F1 en región fuera; forma parte del modelo congelado v0.' },
      { nombre: 'Perceptrón multicapa', clase: 'Red neuronal', porQue: 'Red pequeña (32 neuronas) que entra al ensamble v0 junto con los árboles.' },
      { nombre: 'ResNet-18 y transformer temporal', clase: 'Redes neuronales (comparadas)', porQue: 'Se probaron con los mismos datos y quedaron por debajo de los árboles (hipótesis H3): no se usan en el resultado.' },
      { nombre: 'Escalado de temperatura', clase: 'Calibración', porQue: 'Ajusta las probabilidades para que 0,8 signifique de verdad ~80 %; bajo 0,40 el lote queda «incierto».' },
    ],
  },
}

export const TECNICA_CAPA: Record<string, Tecnica> = {
  color_verdadero: { tipo: 'mixta', pdi: ['Compuesto por mediana', 'Estiramiento por percentiles'], ia: [CLOUD_SCORE] },
  falso_color: { tipo: 'pdi', pdi: ['Composición de bandas 8-4-3', 'Estiramiento por percentiles'], ia: [] },
  ndvi_media: { tipo: 'pdi', pdi: ['Aritmética entre bandas (NDVI)', 'Media temporal'], ia: [] },
  ndvi_amp: { tipo: 'pdi', pdi: ['NDVI', 'Amplitud temporal (máximo − mínimo)'], ia: [] },
  ndmi_media: { tipo: 'pdi', pdi: ['Aritmética entre bandas (NDMI)', 'Media temporal'], ia: [] },
  vh_media: { tipo: 'pdi', pdi: ['Radar en decibelios', 'Mediana temporal'], ia: [] },
  capa1: { tipo: 'pdi', pdi: ['Umbral de Otsu', 'Morfología', 'Reglas de forma'], ia: [] },
  perdida_hansen: { tipo: 'ia', pdi: [], ia: [{ nombre: 'Hansen Global Forest Change', clase: 'Aprendizaje automático externo (árboles de decisión sobre Landsat)', porQue: 'Contexto: dónde y cuándo se perdió bosque.' }] },
  pendiente: { tipo: 'pdi', pdi: ['Gradiente del modelo de elevación'], ia: [] },
  dw_arboles: { tipo: 'ia', pdi: [], ia: [{ nombre: 'Dynamic World', clase: 'Red neuronal externa (Google y WRI)', porQue: 'Control independiente del bosque.' }] },
  worldcover: { tipo: 'ia', pdi: [], ia: [{ nombre: 'ESA WorldCover', clase: 'Aprendizaje automático externo (ESA)', porQue: 'Control independiente de cobertura.' }] },
  ocultamiento: { tipo: 'pdi', pdi: ['Transformada de distancia', 'Componentes conexas'], ia: [] },
  calor: { tipo: 'reglas', pdi: ['Densidad con filtro gaussiano sobre los candidatos del índice heurístico'], ia: [], nota: 'Del índice heurístico del Ciclo 0 (sin habilidad).' },
  indice: { tipo: 'reglas', pdi: ['Reglas ponderadas por lote'], ia: [], nota: 'Línea de base sin aprendizaje; sin habilidad.' },
  clusters: { tipo: 'ia', pdi: [], ia: [{ nombre: 'K-medias sobre AlphaEarth', clase: 'Aprendizaje no supervisado', porQue: 'Agrupa píxeles parecidos sin etiquetas.' }] },
  embedding_pca: { tipo: 'ia', pdi: ['PCA a 3 componentes para verlo en color'], ia: [{ nombre: 'AlphaEarth Foundations', clase: 'Red neuronal fundacional externa', porQue: 'Representación aprendida de 64 dimensiones por píxel.' }] },
  calor_modelo: { tipo: 'ia', pdi: ['Densidad con filtro gaussiano'], ia: [{ nombre: 'Clasificador del Ciclo 1', clase: 'Aprendizaje automático', porQue: 'Densidad de los lotes que el modelo clasifica como textura fina.' }] },
  prob_coca: { tipo: 'ia', pdi: [], ia: [{ nombre: 'Clasificador calibrado', clase: 'Aprendizaje automático + escalado de temperatura', porQue: 'Probabilidad de textura fina por lote (no es probabilidad de coca).' }] },
  capa2: { tipo: 'ia', pdi: [], ia: [{ nombre: 'Clasificador del Ciclo 1', clase: 'Aprendizaje automático', porQue: 'Clase visual de cada lote; «incierto» si la confianza es menor que 0,40.' }] },
  incertidumbre: { tipo: 'ia', pdi: ['Entropía de las probabilidades'], ia: [{ nombre: 'Clasificador calibrado', clase: 'Aprendizaje automático', porQue: 'Dónde el modelo duda entre clases.' }] },
}

export const TECNICA_VECTOR: Record<string, Tecnica> = {
  objetos: { tipo: 'pdi', pdi: ['Cuenca + grafo de regiones', 'Douglas-Peucker'], ia: [] },
  candidatos: { tipo: 'reglas', pdi: ['Índice heurístico ≥ 0,75'], ia: [], nota: 'Línea de base sin habilidad.' },
  candidatos_modelo: { tipo: 'ia', pdi: [], ia: [{ nombre: 'Clasificador del Ciclo 1', clase: 'Aprendizaje automático', porQue: 'Lotes clasificados como textura fina.' }] },
  nucleos: { tipo: 'pdi', pdi: ['Grafo de vecindad', 'Componentes conexas', 'Envolvente convexa'], ia: [] },
  celdas_500m: { tipo: 'pdi', pdi: ['Agregación en una malla de 500 m'], ia: [] },
  predios: { tipo: 'pdi', pdi: ['Intersección espacial con el catastro IGAC'], ia: [] },
  predios_rango: { tipo: 'pdi', pdi: ['Intersección espacial con el catastro IGAC'], ia: [] },
}

export const NOMBRE_TIPO: Record<TipoTecnica, string> = {
  pdi: 'PDI clásico',
  ia: 'Inteligencia artificial',
  mixta: 'PDI + IA',
  reglas: 'Reglas fijas',
}
