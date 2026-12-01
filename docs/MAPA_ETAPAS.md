# Mapa de etapas de CHROMA

> Generado desde `web/src/datos/guiaEtapas.ts` con `node web/scripts/mapa-etapas.mjs`. No editar a mano:
> el mismo contenido se muestra en la pestaña **Proceso** de la aplicación.

Cubre 23 etapas: las 22 de `src/coca/pipeline.py` (Ciclo 0) y la de clasificación que añade `src/coca/modelos/aplicar.py` (Ciclo 1). Las rutas de la columna «Archivo:función» son relativas a `src/coca/`.

**Honestidad sobre los parámetros.** De 110 parámetros documentados, 79 tienen como razón «valor convencional; no se calibró»: ni el código ni los documentos del repositorio explican su valor. No se afirma ninguna validación que no esté en el repositorio.

| N.º | Etapa | Tema del curso | Qué hace | Archivo:función | Parámetros clave |
|---|---|---|---|---|---|
| 1 | **Adquisición: Sentinel-2 crudo** (`adquisicion`) | Formación y adquisición de la imagen: muestreo espacial, cuantización y ruido | Descarga una escena Sentinel-2 L2A sin procesar y su Cloud Score+ sobre la malla UTM de 10 m. | `ingesta/gee.py:FuenteGEE.crudo_s2`<br>`ingesta/gee.py:FuenteGEE._pixeles`<br>`pdi/visual.py:rgb` | Producto: COPERNICUS/S2_SR_HARMONIZED (nivel L2A)<br>Tamaño de píxel de la malla: 10 m (config.py, resolucion_m)<br>Bandas: B2, B3, B4, B8 (10 m) y B5, B6, B7, B8A, B11, B12 (20 m) |
| 2 | **Máscara de nubes y compuestos temporales** (`compuestos`) | Filtros no lineales: mediana (aplicada en el eje del tiempo) | Descarta los píxeles nubosos de cada escena y toma la mediana temporal por periodo y por año. | `ingesta/gee.py:FuenteGEE._coleccion_s2`<br>`ingesta/gee.py:FuenteGEE.cobertura_s2`<br>`ingesta/gee.py:FuenteGEE.compuestos_s2` | Umbral de Cloud Score+ (cs_cdf): 0,60 (presupuestos.yaml, cs_umbral)<br>Cobertura mínima por periodo: 0,70 (presupuestos.yaml, cobertura_minima)<br>Agrupación temporal: bimestral (6 periodos); se degrada a trimestral o semestral |
| 3 | **Remuestreo y aliasing** (`muestreo`) | Muestreo, teorema de Nyquist y aliasing | Lleva las bandas de 20 m a 10 m y demuestra el aliasing al submuestrear el NDVI con y sin prefiltro. | `ingesta/gee.py:FuenteGEE._coleccion_s2 (resample bilineal)`<br>`pdi/operaciones.py:rellenar_nan` | Factor de submuestreo: 4 (de 10 m a 40 m)<br>σ del prefiltro gaussiano: 0,5 × factor = 2 px<br>Interpolación de 20 m a 10 m: bilineal |
| 4 | **Realce de contraste (solo visualización)** (`realce`) | Operaciones de punto y procesamiento del histograma | Compara estiramiento por percentiles, ecualización del histograma y CLAHE para mostrar la imagen. | `pdi/visual.py:percentiles`<br>`pdi/visual.py:estirar`<br>`pdi/visual.py:lineal_sin_estirar` | Percentiles del estiramiento: 2 y 98<br>Límite de recorte de CLAHE: 0,01<br>Espacio de color: CIE Lab, canal L |
| 5 | **Reducción de ruido: mediana, gaussiano y Lee** (`ruido`) | Filtrado espacial: convolución, filtros lineales, no lineales y adaptativos | Muestra tres filtros espaciales: mediana y gaussiano sobre el NDVI, y Lee sobre el radar. | `pdi/operaciones.py:mediana`<br>`pdi/operaciones.py:gaussiano`<br>`pdi/operaciones.py:lee` | Ventana de la mediana: 3 × 3<br>σ del gaussiano: 1 px<br>Ventana del filtro de Lee: 7 × 7 |
| 6 | **Índices espectrales y fenología** (`indices`) | Procesamiento de píxeles: aritmética entre bandas | Calcula seis índices por periodo y sus estadísticas anuales por píxel; pasa el radar a decibelios. | `pdi/indices.py:indices`<br>`pdi/indices.py:estadisticas_temporales`<br>`pdi/indices.py:a_db` | Periodos: 6 (bimestral) en Catatumbo A<br>Constantes de SAVI: L = 0,5 y factor 1,5<br>Constantes de EVI: 2,5 · 6 · 7,5 · 1; resultado recortado a [−1, 1] |
| 7 | **Registro: correlación de fase, ORB y RANSAC** (`registro`) | Correlación y dominio de la frecuencia; puntos de interés, correspondencias y RANSAC | Comprueba la alineación entre periodos y mide el error del registro por puntos de interés con una transformación conocida. | `pdi/registro.py:fase`<br>`pdi/registro.py:demo_orb_ransac`<br>`pdi/registro.py:tablero` | Residuo máximo de RANSAC: 1,5 px (2 000 intentos)<br>Puntos de interés ORB: 600 por imagen (umbral FAST 0,05)<br>Muestra mínima de RANSAC: 3 correspondencias |
| 8 | **Umbralización: Otsu y umbral adaptativo** (`umbral`) | Segmentación por umbral: global (Otsu) y adaptativo | Obtiene las máscaras de vegetación, bosque candidato y agua a partir de NDVI, NDMI y NDWI. | `pdi/operaciones.py:otsu`<br>`pdi/operaciones.py:umbral_adaptativo`<br>`pdi/operaciones.py:mediana` | Umbral de NDVI (vegetación): Otsu acotado a [0,25; 0,50] (0,50 en Catatumbo A)<br>Umbral de NDMI (bosque): Otsu sobre la vegetación (0,201 en Catatumbo A)<br>Condición de NDVI mínimo anual: mayor que el umbral de vegetación |
| 9 | **Bordes: Sobel, gradiente multibanda y Canny** (`bordes`) | Detección de bordes: gradiente (Sobel) y Canny | Calcula el gradiente (Sobel) del NDVI y de cinco capas, y los bordes finos de Canny. | `pdi/operaciones.py:sobel`<br>`pdi/operaciones.py:gradiente_multibanda`<br>`pdi/operaciones.py:canny` | Cuantiles de histéresis de Canny: 0,75 (bajo) y 0,92 (alto)<br>σ de Canny: 1,0 px<br>Capas del gradiente multibanda: NDVI medio, amplitud del NDVI, NDMI medio, B11 y VH medio; máximo por píxel |
| 10 | **Morfología matemática** (`morfologia`) | Morfología matemática: erosión, dilatación, apertura, cierre y relleno de huecos | Limpia las máscaras con apertura y cierre, define la zona agropecuaria y halla los claros encerrados por bosque. | `pdi/operaciones.py:limpiar`<br>`pdi/operaciones.py:claros_encerrados` | Elemento estructurante del bosque: disco de radio 2 px (20 m)<br>Parche mínimo de bosque: 100 px = 1 ha<br>Objeto agropecuario mínimo: 25 px = 0,25 ha (presupuestos.yaml, min_objeto_px) |
| 11 | **Segmentación en objetos (cuenca + grafo de regiones)** (`segmentacion`) | Segmentación por regiones: transformada de cuenca y fusión de regiones | Divide la zona agropecuaria en lotes con la transformada de cuenca y fusiona regiones vecinas parecidas. | `objetos/segmentar.py:segmentar`<br>`objetos/segmentar.py:fusion_rag` | Separación entre marcadores: 6 px (60 m)<br>Umbral de fusión del grafo: 0,12<br>Objeto mínimo: 25 px = 0,25 ha (presupuestos.yaml, min_objeto_px) |
| 12 | **Contornos y poligonización** (`poligonos`) | Extracción y representación de contornos | Convierte cada objeto en un polígono georreferenciado y simplifica su contorno. | `objetos/poligonizar.py:poligonos`<br>`objetos/poligonizar.py:escribir_geojson` | Tolerancia de Douglas-Peucker: 5 m<br>Conectividad de la vectorización: 4 |
| 13 | **Propiedades geométricas y momentos invariantes** (`forma`) | Descriptores de forma: propiedades geométricas y momentos invariantes | Mide por lote área, perímetro, compacidad, rectangularidad, excentricidad, solidez y momentos de Hu. | `objetos/rasgos.py:forma` | Rectángulo mínimo rotado: lados de cv2.minAreaRect + 1 px<br>Escala de los momentos de Hu: −signo(h) · log₁₀\|h\| |
| 14 | **Transformada de Hough: rectas y orientación de linderos** (`hough`) | Transformada de Hough | Extrae segmentos rectos de los bordes y mide, por lote, qué tan concentradas están las orientaciones de su contorno. | `pdi/hough.py:rectas_ventana`<br>`pdi/hough.py:orientacion_objetos` | Umbral de votos (ventana): 12<br>Largo mínimo del segmento: 12 px (120 m)<br>Hueco máximo dentro de un segmento: 2 px |
| 15 | **Capa 1: terreno (4 clases) y control externo** (`capa1`) | Integración: umbral, morfología y descriptores de objeto | Combina máscaras y forma en cuatro clases de terreno y compara el bosque con dos productos externos. | `objetos/rasgos.py:forma`<br>`ingesta/gee.py:FuenteGEE.contexto` | Área mínima de parcela estructurada: 0,5 ha<br>Rectangularidad mínima de parcela estructurada: 0,65<br>Productos de control: Dynamic World (árboles) y ESA WorldCover 2021 (código 10) |
| 16 | **Textura: matriz de coocurrencia (GLCM)** (`textura`) | Descriptores de textura (complemento del temario) | Calcula por lote contraste, homogeneidad, energía y correlación de la matriz de coocurrencia del NDVI. | `pdi/textura.py:cuantizar`<br>`pdi/textura.py:glcm_objetos` | Niveles de gris: 32<br>Distancia: 1 px<br>Direcciones: 0°, 45°, 90° y 135°, promediadas |
| 17 | **Desmezcla espectral lineal (dosel, suelo, cultivo)** (`desmezcla`) | Procesamiento multibanda: modelo lineal de mezcla (complemento del temario) | Estima en cada píxel agropecuario las fracciones de dosel, suelo y cultivo, y marca los píxeles de mezcla. | `pdi/desmezcla.py:miembros_puros`<br>`pdi/desmezcla.py:_extremos`<br>`pdi/desmezcla.py:desmezclar` | Miembros puros: dosel, suelo y cultivo<br>Píxeles por miembro puro: 15 (se toma su mediana)<br>Umbral de píxel puro: 0,60 (por debajo, el píxel es mezcla) |
| 18 | **Transformada de Fourier 2D y límite de resolución** (`fourier`) | Dominio de la frecuencia: transformada de Fourier 2D y filtrado en frecuencia | Calcula el espectro del NDVI, su perfil radial y angular, y filtra en frecuencia (paso bajo y paso alto). | `pdi/fourier.py:espectro`<br>`pdi/fourier.py:frecuencias`<br>`pdi/fourier.py:perfil_radial` | Frecuencia de Nyquist: 0,05 ciclos/m (periodo mínimo de 20 m)<br>Corte D₀ del filtro gaussiano: 0,08 del radio (≈ 10 px en un recorte de 256)<br>Tamaño del recorte: 256 × 256 px (2,56 km) |
| 19 | **Embedding AlphaEarth y agrupamiento no supervisado** (`embedding`) | Redes neuronales y transferencia: representación aprendida y agrupamiento | Descarga el vector de 64 dimensiones por píxel, lo proyecta a color con PCA y lo agrupa con K-medias. | `ingesta/gee.py:FuenteGEE.embedding`<br>`modelos/nosupervisado.py:pca_rgb`<br>`modelos/nosupervisado.py:kmedias` | Número de grupos k: 12 (presupuesto S) o 16 (presupuesto M), presupuestos.yaml<br>Componentes de PCA: 3<br>Muestra para ajustar PCA y K-medias: 60 000 píxeles |
| 20 | **Índice heurístico de patrón compatible (sin calibrar)** (`indice`) | Integración: descriptores de objeto combinados por reglas | Puntúa cada lote en [0, 1] con cuatro reglas ponderadas y un filtro de vegetación. | `modelos/heuristico.py:componentes`<br>`modelos/heuristico.py:indice`<br>`objetos/rasgos.py:contexto` | Pesos: bosque 0,30 · tamaño 0,25 · apertura 0,25 · irregularidad 0,20<br>Umbral de candidato: 0,75<br>Componente de tamaño: 1 entre 0,25 y 2 ha; baja linealmente hasta 0 en 6 ha |
| 21 | **Índice de propensión a ocultamiento** (`ocultamiento`) | Componentes conexas y transformada de distancia; integración | Puntúa cada lote según qué tan adentro del bosque, lejos de vías y recién abierto está. | `modelos/heuristico.py:ocultamiento`<br>`ingesta/osm.py:lineas`<br>`ingesta/gee.py:FuenteGEE.contexto` | Pesos: adentro 0,30 · bosque 0,20 · tamaño 0,15 · apertura 0,15 · acceso 0,10 · pendiente 0,10<br>Peso del acceso (OpenStreetMap): 0,10<br>Combinación: media geométrica ponderada |
| 22 | **Mapa de calor, núcleos y agregación** (`calor`) | Filtrado gaussiano (densidad), componentes conexas e integración de la salida | Suaviza los candidatos en un mapa de densidad, los agrupa en núcleos por cercanía y los suma en celdas de 500 m. | `salidas/calor.py:densidad`<br>`salidas/calor.py:celdas`<br>`objetos/grafo.py:nucleos` | σ del núcleo gaussiano: 15 px = 150 m<br>Distancia de conexión del grafo: 100 m<br>Criterio de núcleo: más de 5 lotes o al menos 5 ha |
| 23 | **Clasificación calibrada (capa 2)** (`clasificacion`) | Clasificación: perceptrón multicapa, transferencia, entrenamiento y validación | Aplica a cada lote el mejor clasificador entrenado, calibra sus probabilidades y marca los inciertos. | `modelos/aplicar.py:aplicar`<br>`modelos/clasificar.py:experimentos`<br>`modelos/clasificar.py:fuera_de_pliegue` | Modelo: el de mayor F1 macro en la validación (bosque aleatorio en la corrida c1)<br>Umbral de «incierto»: 0,40<br>Temperatura T: ajustada en cada entrenamiento (0,717 en la corrida c1) |

## Detalle por etapa

### 1. Adquisición: Sentinel-2 crudo (`adquisicion`)

**Tema del curso:** Formación y adquisición de la imagen: muestreo espacial, cuantización y ruido

**Por qué existe.** Es el dato de partida: muestra qué mide el sensor (bandas, tamaño de píxel, nubes) antes de cualquier procesamiento. Sin verla no se puede justificar ninguna etapa posterior, porque no se sabría qué ruido hay que quitar ni qué detalle cabe en un píxel.

**Cómo funciona.** Se pide a Google Earth Engine (computePixels) la escena con menor porcentaje de nubes entre el 1 de enero y el 1 de marzo del año, sobre una malla explícita (origen, tamaño de píxel y sistema de referencia UTM), de modo que todas las fuentes llegan alineadas píxel a píxel. El número digital se divide por 10 000 para obtener reflectancia de superficie (0–1) y se descarga la banda cs_cdf de Cloud Score+ de esa misma escena. Esta escena solo se muestra: el análisis usa los compuestos de la etapa siguiente.

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| Producto | COPERNICUS/S2_SR_HARMONIZED (nivel L2A) | Los índices se calculan sobre reflectancia de superficie (0–1), no sobre números digitales. |
| Tamaño de píxel de la malla | 10 m (config.py, resolucion_m) | Es la resolución nativa de B2, B3, B4 y B8; las bandas de 20 m se interpolan a esta malla. |
| Bandas | B2, B3, B4, B8 (10 m) y B5, B6, B7, B8A, B11, B12 (20 m) | valor convencional; no se calibró |
| Escena cruda | la menos nubosa entre el 1 de enero y el 1 de marzo | valor convencional; no se calibró |

**Código**

- [`src/coca/pipeline.py:112`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pipeline.py#L112) · `ejecutar · bloque «adquisicion»`
- [`src/coca/ingesta/gee.py:150`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/ingesta/gee.py#L150) · `FuenteGEE.crudo_s2`
- [`src/coca/ingesta/gee.py:73`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/ingesta/gee.py#L73) · `FuenteGEE._pixeles`
- [`src/coca/pdi/visual.py:54`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/visual.py#L54) · `rgb`

**Pregunta típica.** ¿Qué resolución espacial y radiométrica tiene la imagen y qué implica para el proyecto?

**Respuesta.** Cada píxel mide 10 m × 10 m (0,01 ha) y el sensor cuantiza con 12 bits. Una ventana de 5 × 5 km son 500 × 500 píxeles, y un lote de 0,25 ha son apenas 25 píxeles. Por eso el proyecto describe lotes (forma, fenología, contexto) y no plantas: la planta no cabe en el muestreo.

### 2. Máscara de nubes y compuestos temporales (`compuestos`)

**Tema del curso:** Filtros no lineales: mediana (aplicada en el eje del tiempo)

**Por qué existe.** En el Catatumbo casi ninguna escena está libre de nubes. Sin esta etapa las nubes y sus sombras entrarían a los índices como si fueran cambios de cobertura.

**Cómo funciona.** Cada escena se enmascara píxel a píxel con Cloud Score+ (se conserva el píxel si cs_cdf ≥ umbral) y, con las observaciones que quedan, se toma la mediana por periodo y por banda: un filtro no lineal (estadístico de orden) aplicado en el eje del tiempo. Una compuerta prueba la agrupación bimestral, luego la trimestral y luego la semestral, y se queda con la más fina cuyo periodo peor cubierto alcanza la cobertura mínima. Además de la serie por periodos se calcula el compuesto anual (mediana de todo el año).

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| Umbral de Cloud Score+ (cs_cdf) | 0,60 (presupuestos.yaml, cs_umbral) | valor convencional; no se calibró |
| Cobertura mínima por periodo | 0,70 (presupuestos.yaml, cobertura_minima) | valor convencional; no se calibró |
| Agrupación temporal | bimestral (6 periodos); se degrada a trimestral o semestral | Se usa la agrupación más fina que alcanza la cobertura mínima en todos los periodos; en Catatumbo A la bimestral cubre como mínimo el 99,4 %. |
| Estadístico del compuesto | mediana temporal | Elimina nubes y sombras residuales sin promediar los valores atípicos. |

**Código**

- [`src/coca/pipeline.py:152`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pipeline.py#L152) · `ejecutar · bloque «compuestos»`
- [`src/coca/ingesta/gee.py:93`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/ingesta/gee.py#L93) · `FuenteGEE._coleccion_s2`
- [`src/coca/ingesta/gee.py:109`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/ingesta/gee.py#L109) · `FuenteGEE.cobertura_s2`
- [`src/coca/ingesta/gee.py:135`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/ingesta/gee.py#L135) · `FuenteGEE.compuestos_s2`
- [`src/coca/ingesta/gee.py:43`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/ingesta/gee.py#L43) · `periodos`

**Pregunta típica.** ¿Por qué la mediana y no la media para armar el compuesto?

**Respuesta.** La media arrastra los extremos: una nube brillante o una sombra oscura que escape a la máscara sesga el promedio. La mediana es un estadístico de orden: mientras más de la mitad de las observaciones sean válidas, el valor atípico no cambia el resultado. Es el mismo principio del filtro de mediana espacial, aplicado en el tiempo.

### 3. Remuestreo y aliasing (`muestreo`)

**Tema del curso:** Muestreo, teorema de Nyquist y aliasing

**Por qué existe.** Explica dos cosas que el resto del pipeline da por hechas: cómo llegan las bandas de 20 m a la malla de 10 m y por qué no se puede reducir la resolución tomando píxeles salteados. Es demostrativa: su salida no alimenta ninguna etapa posterior.

**Cómo funciona.** Las bandas de 20 m se remuestrean a 10 m por interpolación bilineal en Earth Engine. Para la demostración, un recorte de 160 × 160 px del NDVI anual se submuestrea ×4 de dos formas: decimación directa (un píxel de cada cuatro) y decimación tras un filtro gaussiano paso bajo. Las dos se comparan, con la raíz del error cuadrático medio, contra el promedio por bloques de 4 × 4. Sin prefiltro, las frecuencias por encima del nuevo límite de Nyquist (0,0125 ciclos/m a 40 m) se pliegan sobre las bajas.

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| Factor de submuestreo | 4 (de 10 m a 40 m) | valor convencional; no se calibró |
| σ del prefiltro gaussiano | 0,5 × factor = 2 px | valor convencional; no se calibró |
| Interpolación de 20 m a 10 m | bilineal | valor convencional; no se calibró |

**Código**

- [`src/coca/pipeline.py:182`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pipeline.py#L182) · `ejecutar · bloque «muestreo»`
- [`src/coca/ingesta/gee.py:93`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/ingesta/gee.py#L93) · `FuenteGEE._coleccion_s2 (resample bilineal)`
- [`src/coca/pdi/operaciones.py:14`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/operaciones.py#L14) · `rellenar_nan`

**Pregunta típica.** ¿Qué es el aliasing y cómo se evita?

**Respuesta.** Es el plegamiento de las frecuencias superiores a la de Nyquist, 1/(2Δx), sobre frecuencias bajas cuando se muestrea sin filtrar: aparecen patrones que no existen en la escena. Se evita con un filtro paso bajo antes de submuestrear; aquí, un gaussiano de σ = 2 px antes de tomar un píxel de cada cuatro.

### 4. Realce de contraste (solo visualización) (`realce`)

**Tema del curso:** Operaciones de punto y procesamiento del histograma

**Por qué existe.** La reflectancia ocupa una fracción pequeña del rango 0–1 y, mostrada tal cual, la imagen se ve casi negra. Sin realce no hay imagen base legible; y si se calcularan índices sobre la imagen realzada se perdería el valor físico.

**Cómo funciona.** Tres transformaciones de intensidad: estiramiento lineal entre los percentiles 2 y 98 (con los mismos límites para las tres bandas, para conservar el color), ecualización global del histograma y CLAHE (ecualización adaptativa por bloques con recorte del histograma). La ecualización y CLAHE se aplican solo al canal L del espacio CIE Lab y después se vuelve a RGB. El resultado es únicamente visual: índices, umbrales y clasificadores usan la reflectancia sin realzar.

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| Percentiles del estiramiento | 2 y 98 | valor convencional; no se calibró |
| Límite de recorte de CLAHE | 0,01 | valor convencional; no se calibró |
| Espacio de color | CIE Lab, canal L | Se realza solo la luminancia para no alterar el matiz. |

**Código**

- [`src/coca/pipeline.py:208`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pipeline.py#L208) · `ejecutar · bloque «realce»`
- [`src/coca/pdi/visual.py:37`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/visual.py#L37) · `percentiles`
- [`src/coca/pdi/visual.py:45`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/visual.py#L45) · `estirar`
- [`src/coca/pdi/visual.py:65`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/visual.py#L65) · `lineal_sin_estirar`
- [`src/coca/pdi/operaciones.py:65`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/operaciones.py#L65) · `ecualizar`
- [`src/coca/pdi/operaciones.py:56`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/operaciones.py#L56) · `clahe_luminancia`

**Pregunta típica.** ¿El realce de contraste cambia los resultados del análisis?

**Respuesta.** No. El realce solo se usa para mostrar la imagen. Los índices, la umbralización y los clasificadores trabajan con la reflectancia original; por eso la etapa se titula «solo visualización».

### 5. Reducción de ruido: mediana, gaussiano y Lee (`ruido`)

**Tema del curso:** Filtrado espacial: convolución, filtros lineales, no lineales y adaptativos

**Por qué existe.** Cada fuente tiene un ruido distinto: valores aislados en el NDVI y moteado multiplicativo en el radar. Sin suavizar, Otsu y Canny responderían a píxeles sueltos y no a linderos.

**Cómo funciona.** Mediana 3 × 3: filtro no lineal de orden que elimina valores aislados y conserva los bordes. Gaussiano σ = 1 px: filtro lineal paso bajo por convolución. Lee 7 × 7: filtro adaptativo para el moteado del radar, x̂ = μ + k(x − μ), con k calculado a partir de la media y la varianza locales y del número de looks; se aplica sobre intensidad lineal, no en decibelios. En esta etapa los tres se muestran y se mide el moteado (coeficiente de variación local) antes y después. La mediana y el gaussiano se vuelven a aplicar en Umbralización y Bordes; el VH que usan las etapas siguientes es el promedio de las medianas por periodo, sin filtro de Lee.

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| Ventana de la mediana | 3 × 3 | valor convencional; no se calibró |
| σ del gaussiano | 1 px | valor convencional; no se calibró |
| Ventana del filtro de Lee | 7 × 7 | valor convencional; no se calibró |
| Número de looks (L) | 4,4 | El código no lo documenta; 4,4 es el número equivalente de looks que la ESA publica para Sentinel-1 IW GRD de alta resolución. No se calibró. |
| Órbita de Sentinel-1 | solo la más frecuente (descendente en Catatumbo A) | Una sola geometría de observación evita mezclar ángulos. |

**Código**

- [`src/coca/pipeline.py:240`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pipeline.py#L240) · `ejecutar · bloque «ruido»`
- [`src/coca/pdi/operaciones.py:24`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/operaciones.py#L24) · `mediana`
- [`src/coca/pdi/operaciones.py:28`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/operaciones.py#L28) · `gaussiano`
- [`src/coca/pdi/operaciones.py:32`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/operaciones.py#L32) · `lee`
- [`src/coca/pdi/operaciones.py:47`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/operaciones.py#L47) · `indice_moteado`
- [`src/coca/ingesta/gee.py:167`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/ingesta/gee.py#L167) · `FuenteGEE.compuestos_s1`

**Pregunta típica.** ¿Por qué el radar necesita el filtro de Lee y no un gaussiano?

**Respuesta.** El moteado del radar es ruido multiplicativo: su varianza crece con la señal. Un gaussiano promedia igual en todas partes y borra los bordes. El filtro de Lee estima la varianza local: donde la zona es homogénea devuelve la media y donde la varianza es alta (un borde) conserva el valor original.

### 6. Índices espectrales y fenología (`indices`)

**Tema del curso:** Procesamiento de píxeles: aritmética entre bandas

**Por qué existe.** Las bandas sueltas dependen de la iluminación; los cocientes normalizados aíslan propiedades físicas (verdor, humedad, agua) y su variación en el año describe la fenología. Sin ellos no hay con qué separar bosque, cultivo, suelo y agua.

**Cómo funciona.** Aritmética entre bandas píxel a píxel: diferencias normalizadas (a − b)/(a + b) para NDVI, NDWI, NDMI y NDRE, más SAVI y EVI. Se calculan en cada periodo y se resumen por píxel con media, desviación, mínimo, máximo y amplitud (máximo − mínimo). El radar se pasa de intensidad lineal a decibelios (10·log₁₀). Dentro de pipeline.py solo NDVI, NDMI, NDWI, VH y VH − VV alimentan etapas posteriores; NDRE, SAVI y EVI se calculan pero no se usan después.

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| Periodos | 6 (bimestral) en Catatumbo A | Lo decide la compuerta de cobertura de la etapa de compuestos. |
| Constantes de SAVI | L = 0,5 y factor 1,5 | valor convencional; no se calibró |
| Constantes de EVI | 2,5 · 6 · 7,5 · 1; resultado recortado a [−1, 1] | valor convencional; no se calibró |
| Mínimo de píxeles por cobertura en el perfil fenológico | 50 px | valor convencional; no se calibró |

**Código**

- [`src/coca/pipeline.py:263`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pipeline.py#L263) · `ejecutar · bloque «indices»`
- [`src/coca/pdi/indices.py:31`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/indices.py#L31) · `indices`
- [`src/coca/pdi/indices.py:48`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/indices.py#L48) · `estadisticas_temporales`
- [`src/coca/pdi/indices.py:62`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/indices.py#L62) · `a_db`
- [`src/coca/ingesta/gee.py:200`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/ingesta/gee.py#L200) · `FuenteGEE.contexto`

**Pregunta típica.** ¿Por qué el NDVI es una diferencia normalizada y no una simple resta?

**Respuesta.** La vegetación refleja mucho en el infrarrojo cercano (B8) y absorbe en el rojo (B4). Dividir la diferencia por la suma cancela en buena parte los cambios de iluminación y deja el índice acotado entre −1 y 1, comparable entre fechas. La amplitud anual (máximo − mínimo) es el rasgo de fenología que se usa después.

### 7. Registro: correlación de fase, ORB y RANSAC (`registro`)

**Tema del curso:** Correlación y dominio de la frecuencia; puntos de interés, correspondencias y RANSAC

**Por qué existe.** Todo el análisis temporal supone que el mismo píxel es el mismo lugar en todos los periodos. Esta etapa lo comprueba y mide, con una deformación conocida, cuánto se equivoca el registro por puntos de interés. Es una verificación: no corrige los datos.

**Cómo funciona.** (1) Correlación de fase: el espectro cruzado normalizado de dos imágenes tiene su pico en el desplazamiento entre ellas; se estima con precisión de 1/20 de píxel entre el NDVI del primer periodo y el de cada uno de los demás. (2) Se rota 4° y se traslada una copia de la banda NIR anual; ORB (detector FAST orientado y descriptor BRIEF rotado) extrae hasta 600 puntos por imagen, los descriptores binarios se emparejan con verificación cruzada y RANSAC ajusta una transformación afín descartando las correspondencias con residuo mayor a 1,5 px. El error se mide sobre una rejilla de puntos contra la transformación real.

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| Residuo máximo de RANSAC | 1,5 px (2 000 intentos) | valor convencional; no se calibró |
| Puntos de interés ORB | 600 por imagen (umbral FAST 0,05) | valor convencional; no se calibró |
| Muestra mínima de RANSAC | 3 correspondencias | Una transformación afín tiene 6 parámetros: tres pares de puntos la determinan. |
| Emparejamiento de descriptores | verificación cruzada, razón máxima 0,85 | valor convencional; no se calibró |
| Transformación de prueba | rotación 4° y traslación (14,3; −9,1) px | valor convencional; no se calibró |
| Sobremuestreo de la correlación de fase | 20 (precisión de 1/20 px) | valor convencional; no se calibró |

**Código**

- [`src/coca/pipeline.py:317`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pipeline.py#L317) · `ejecutar · bloque «registro»`
- [`src/coca/pdi/registro.py:21`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/registro.py#L21) · `fase`
- [`src/coca/pdi/registro.py:26`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/registro.py#L26) · `demo_orb_ransac`
- [`src/coca/pdi/registro.py:61`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/registro.py#L61) · `tablero`

**Pregunta típica.** ¿Para qué sirve RANSAC si los descriptores ya están emparejados?

**Respuesta.** El emparejamiento por descriptor deja correspondencias falsas, y un ajuste por mínimos cuadrados con todas quedaría sesgado. RANSAC toma muchas veces el mínimo de pares (3 para una afín), ajusta el modelo, cuenta cuántas correspondencias quedan a menos de 1,5 px (inliers) y se queda con el modelo de mayor consenso. El modelo que se ajusta es afín, no una homografía.

### 8. Umbralización: Otsu y umbral adaptativo (`umbral`)

**Tema del curso:** Segmentación por umbral: global (Otsu) y adaptativo

**Por qué existe.** Convierte índices continuos en máscaras (vegetación, bosque candidato, agua). Sin ella no existe la máscara agropecuaria dentro de la cual se segmentan los lotes.

**Cómo funciona.** Otsu recorre el histograma y elige el umbral que maximiza la varianza entre clases. Se aplica al NDVI medio filtrado con mediana 3 × 3 y el resultado se acota al intervalo [0,25; 0,50]: en Catatumbo A Otsu da 0,684 y el umbral realmente usado es el tope, 0,50. Un segundo Otsu, calculado solo sobre los píxeles de vegetación, separa por NDMI el dosel húmedo; el bosque candidato exige además que el NDVI mínimo del año supere el umbral de vegetación. El agua es NDWI medio > 0,2. El umbral adaptativo (media gaussiana local en bloques de 51 × 51 px) se muestra como comparación y no se usa en las etapas siguientes.

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| Umbral de NDVI (vegetación) | Otsu acotado a [0,25; 0,50] (0,50 en Catatumbo A) | valor convencional; no se calibró |
| Umbral de NDMI (bosque) | Otsu sobre la vegetación (0,201 en Catatumbo A) | Es automático: lo fija el histograma de cada ventana, no un valor puesto a mano. |
| Condición de NDVI mínimo anual | mayor que el umbral de vegetación | El bosque no se cosecha: su verdor no cae en ningún periodo. |
| Umbral de NDWI (agua) | 0,2 | valor convencional; no se calibró |
| Mediana previa | 3 × 3 | valor convencional; no se calibró |
| Bloque del umbral adaptativo | 51 × 51 px, media gaussiana, desplazamiento 0 | valor convencional; no se calibró |

**Código**

- [`src/coca/pipeline.py:364`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pipeline.py#L364) · `ejecutar · bloque «umbral»`
- [`src/coca/pdi/operaciones.py:74`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/operaciones.py#L74) · `otsu`
- [`src/coca/pdi/operaciones.py:79`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/operaciones.py#L79) · `umbral_adaptativo`
- [`src/coca/pdi/operaciones.py:24`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/operaciones.py#L24) · `mediana`

**Pregunta típica.** ¿Qué criterio usa Otsu y cuándo falla?

**Respuesta.** Maximiza la varianza entre las dos clases del histograma, σ²(t) = ω₀·ω₁·(μ₀ − μ₁)². Funciona bien cuando el histograma es bimodal. En Catatumbo A Otsu da 0,684 sobre el NDVI, pero el código acota el umbral a [0,25; 0,50], así que el valor realmente usado es 0,50 y no el de Otsu. Ese acotamiento no está calibrado.

### 9. Bordes: Sobel, gradiente multibanda y Canny (`bordes`)

**Tema del curso:** Detección de bordes: gradiente (Sobel) y Canny

**Por qué existe.** Los linderos entre lotes son cambios bruscos de intensidad. Sin un mapa de bordes la segmentación no tendría dónde poner la división entre dos lotes vecinos.

**Cómo funciona.** Sobel: convolución con dos máscaras 3 × 3 que aproximan las derivadas horizontal y vertical; se obtiene la magnitud √(Gx² + Gy²) y la dirección atan2(Gy, Gx). Gradiente multibanda: cada capa se normaliza a [0, 1] por percentiles 2–98, se calcula Sobel en cada una y se toma el máximo por píxel. Canny: suavizado gaussiano, gradiente, supresión de no máximos y umbralización por histéresis con dos umbrales, fijados aquí como cuantiles de la magnitud del gradiente. Canny recibe el NDVI ya suavizado con σ = 1 y vuelve a suavizar internamente con σ = 1.

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| Cuantiles de histéresis de Canny | 0,75 (bajo) y 0,92 (alto) | valor convencional; no se calibró |
| σ de Canny | 1,0 px | valor convencional; no se calibró |
| Capas del gradiente multibanda | NDVI medio, amplitud del NDVI, NDMI medio, B11 y VH medio; máximo por píxel | Un lindero puede verse en una banda y no en otra. |
| Gaussiano previo a Sobel y Canny | σ = 1 px | valor convencional; no se calibró |
| Normalización de cada capa | percentiles 2–98 | valor convencional; no se calibró |

**Código**

- [`src/coca/pipeline.py:396`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pipeline.py#L396) · `ejecutar · bloque «bordes»`
- [`src/coca/pdi/operaciones.py:84`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/operaciones.py#L84) · `sobel`
- [`src/coca/pdi/operaciones.py:91`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/operaciones.py#L91) · `gradiente_multibanda`
- [`src/coca/pdi/operaciones.py:102`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/operaciones.py#L102) · `canny`
- [`src/coca/pdi/operaciones.py:28`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/operaciones.py#L28) · `gaussiano`

**Pregunta típica.** ¿Para qué sirven los dos umbrales de Canny?

**Respuesta.** Son la histéresis: los píxeles con gradiente por encima del umbral alto son bordes seguros; los que quedan entre los dos umbrales solo se aceptan si están conectados a un borde seguro. Así se conservan los tramos débiles de un lindero sin aceptar ruido aislado. Aquí los umbrales son los cuantiles 0,75 y 0,92 de la magnitud del gradiente.

### 10. Morfología matemática (`morfologia`)

**Tema del curso:** Morfología matemática: erosión, dilatación, apertura, cierre y relleno de huecos

**Por qué existe.** Las máscaras que salen del umbral tienen píxeles sueltos, huecos y bordes dentados. Sin limpiarlas, cada píxel suelto sería un «lote» y los linderos cortados dejarían que la cuenca de un lote se derrame sobre el vecino.

**Cómo funciona.** Bosque: apertura (erosión seguida de dilatación) y cierre (dilatación seguida de erosión) con un disco de radio 2 px; después se eliminan las componentes de menos de 100 px y se rellenan los huecos de menos de 25 px. Agua y zona agropecuaria: apertura con un disco de radio 1 y descarte de componentes pequeñas. La máscara agropecuaria es vegetación − bosque − agua. Los bordes de Canny se cierran con un disco de radio 1 para unir cortes. Los claros encerrados son el relleno de huecos del bosque menos el bosque, filtrados por tamaño con etiquetado de componentes conexas.

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| Elemento estructurante del bosque | disco de radio 2 px (20 m) | valor convencional; no se calibró |
| Parche mínimo de bosque | 100 px = 1 ha | valor convencional; no se calibró |
| Objeto agropecuario mínimo | 25 px = 0,25 ha (presupuestos.yaml, min_objeto_px) | valor convencional; no se calibró |
| Disco de agua, zona agropecuaria y cierre de bordes | radio 1 px | valor convencional; no se calibró |
| Relleno de huecos del bosque | menores de 25 px | valor convencional; no se calibró |
| Mancha mínima de agua | 10 px | valor convencional; no se calibró |
| Tamaño de los claros encerrados | 10 a 600 px (0,1 a 6 ha) | valor convencional; no se calibró |

**Código**

- [`src/coca/pipeline.py:424`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pipeline.py#L424) · `ejecutar · bloque «morfologia»`
- [`src/coca/pdi/operaciones.py:109`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/operaciones.py#L109) · `limpiar`
- [`src/coca/pdi/operaciones.py:117`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/operaciones.py#L117) · `claros_encerrados`

**Pregunta típica.** ¿Qué diferencia hay entre apertura y cierre?

**Respuesta.** La apertura (erosión y luego dilatación) elimina lo que es más pequeño que el elemento estructurante: píxeles sueltos, salientes y puentes finos. El cierre (dilatación y luego erosión) hace lo contrario: rellena huecos y entradas más pequeños que el elemento. Aquí la apertura quita ruido de las máscaras y el cierre une los cortes de los bordes de Canny.

### 11. Segmentación en objetos (cuenca + grafo de regiones) (`segmentacion`)

**Tema del curso:** Segmentación por regiones: transformada de cuenca y fusión de regiones

**Por qué existe.** La unidad de análisis es el lote, no el píxel: forma, textura y contexto solo existen por objeto. Sin esta etapa no hay objetos que describir ni que clasificar.

**Cómo funciona.** Transformada de cuenca (watershed) con marcadores: el gradiente multibanda, suavizado con un gaussiano σ = 1, se trata como un relieve; los marcadores son sus mínimos locales separados al menos 6 px, y los bordes de Canny cerrados se elevan al máximo para que actúen como divisorias. Después un grafo de adyacencia de regiones (4-vecindad) une las regiones vecinas cuya distancia euclídea entre vectores medios (NDVI medio, amplitud, NDMI y B11, normalizados a [0, 1]) es menor que 0,12; cada componente conexa del grafo es un objeto. Los objetos de menos de 25 px se absorben en el vecino por expansión de etiquetas.

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| Separación entre marcadores | 6 px (60 m) | valor convencional; no se calibró |
| Umbral de fusión del grafo | 0,12 | valor convencional; no se calibró |
| Objeto mínimo | 25 px = 0,25 ha (presupuestos.yaml, min_objeto_px) | valor convencional; no se calibró |
| Suavizado del gradiente | gaussiano σ = 1 px | valor convencional; no se calibró |
| Distancia de absorción de objetos pequeños | 6 px | valor convencional; no se calibró |

**Código**

- [`src/coca/pipeline.py:452`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pipeline.py#L452) · `ejecutar · bloque «segmentacion»`
- [`src/coca/objetos/segmentar.py:20`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/objetos/segmentar.py#L20) · `segmentar`
- [`src/coca/objetos/segmentar.py:62`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/objetos/segmentar.py#L62) · `fusion_rag`

**Pregunta típica.** ¿Por qué una cuenca con marcadores y, después, una fusión?

**Respuesta.** La cuenca sin marcadores crea una región por cada mínimo local del gradiente y sobresegmenta. Los marcadores (mínimos separados 6 px) limitan el número de regiones, pero todavía parten lotes homogéneos; el grafo de adyacencia vuelve a unir los vecinos espectralmente parecidos. Los dos valores (6 px y 0,12) no se calibraron y están congelados porque las etiquetas se refieren al identificador de cada objeto.

### 12. Contornos y poligonización (`poligonos`)

**Tema del curso:** Extracción y representación de contornos

**Por qué existe.** Un ráster de etiquetas no se puede cruzar con predios ni mostrar como capa con ficha por lote. Sin polígonos georreferenciados no hay capa vectorial ni núcleos.

**Cómo funciona.** El ráster de etiquetas se vectoriza siguiendo el contorno de los píxeles (conectividad 4) con la transformación afín de la malla UTM; las partes de un mismo objeto se unen. El contorno resultante es una escalera, así que se simplifica con Douglas-Peucker: se elimina un vértice cuando su distancia a la cuerda es menor que la tolerancia, preservando la topología.

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| Tolerancia de Douglas-Peucker | 5 m | Es medio píxel: quita la escalera del contorno ráster sin deformar el lindero. |
| Conectividad de la vectorización | 4 | valor convencional; no se calibró |

**Código**

- [`src/coca/pipeline.py:481`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pipeline.py#L481) · `ejecutar · bloque «poligonos»`
- [`src/coca/objetos/poligonizar.py:18`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/objetos/poligonizar.py#L18) · `poligonos`
- [`src/coca/objetos/poligonizar.py:41`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/objetos/poligonizar.py#L41) · `escribir_geojson`

**Pregunta típica.** ¿Cómo funciona la simplificación de Douglas-Peucker?

**Respuesta.** Une los extremos de la línea con una cuerda y busca el vértice más alejado de ella. Si esa distancia supera la tolerancia ε, conserva el vértice y repite el proceso en los dos tramos; si no, elimina todos los vértices intermedios. Con ε = 5 m (medio píxel), en la corrida de Catatumbo A los vértices bajan de 27 268 a 20 334.

### 13. Propiedades geométricas y momentos invariantes (`forma`)

**Tema del curso:** Descriptores de forma: propiedades geométricas y momentos invariantes

**Por qué existe.** La forma del lote es evidencia: la parcela estructurada tiende a ser rectangular y el lote compatible con coca se describe como pequeño y de borde irregular. Sin descriptores de forma, la capa 1 y el índice heurístico no tendrían con qué distinguirlos.

**Cómo funciona.** Por objeto se calculan área, perímetro, compacidad 4πA/P² (1 = círculo), rectangularidad (área sobre el rectángulo mínimo rotado), excentricidad de la elipse equivalente, solidez (área sobre la envolvente convexa) y orientación. Los siete momentos de Hu son combinaciones de momentos centrales normalizados, invariantes a traslación, escala y rotación; se guardan en escala logarítmica con signo.

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| Rectángulo mínimo rotado | lados de cv2.minAreaRect + 1 px | valor convencional; no se calibró |
| Escala de los momentos de Hu | −signo(h) · log₁₀\|h\| | valor convencional; no se calibró |

**Código**

- [`src/coca/pipeline.py:517`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pipeline.py#L517) · `ejecutar · bloque «forma»`
- [`src/coca/objetos/rasgos.py:13`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/objetos/rasgos.py#L13) · `forma`

**Pregunta típica.** ¿Qué significa que los momentos de Hu sean invariantes?

**Respuesta.** Que no cambian si el objeto se traslada, se escala o se rota. Se construyen con momentos centrales (invariantes a traslación), normalizados por el área (invariantes a escala) y combinados de modo que la rotación se cancela. Sirven para comparar formas sin importar posición, tamaño ni orientación; se guardan en logaritmo porque sus magnitudes difieren en varios órdenes.

### 14. Transformada de Hough: rectas y orientación de linderos (`hough`)

**Tema del curso:** Transformada de Hough

**Por qué existe.** Complementa la rectangularidad con un descriptor basado en los bordes: mide si los linderos de un lote son rectos y están alineados. Sin ella ese rasgo de «estructura» no existiría para los clasificadores.

**Cómo funciona.** Cada píxel de borde vota por todas las rectas ρ = x·cos θ + y·sin θ que pasan por él; los máximos del acumulador (ρ, θ) son rectas. Sobre toda la ventana, el Hough probabilístico extrae segmentos de los bordes de Canny. Por objeto, el Hough estándar se aplica al contorno del propio objeto (no a Canny) con 90 ángulos: se suma el cuadrado de los votos por ángulo, se pliega a 90°, se suaviza con una media móvil de 5 ángulos y la concentración es el máximo del perfil dividido por su media.

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| Umbral de votos (ventana) | 12 | valor convencional; no se calibró |
| Largo mínimo del segmento | 12 px (120 m) | valor convencional; no se calibró |
| Hueco máximo dentro de un segmento | 2 px | valor convencional; no se calibró |
| Ángulos del acumulador | 90 (paso de 2°) | valor convencional; no se calibró |
| Plegado del perfil angular | a 90° | Los linderos perpendiculares cuentan como la misma retícula. |
| Energía por ángulo | suma de los votos al cuadrado | Premia las rectas largas sobre los votos dispersos. |
| Suavizado del perfil angular | media móvil de 5 ángulos | valor convencional; no se calibró |

**Código**

- [`src/coca/pipeline.py:538`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pipeline.py#L538) · `ejecutar · bloque «hough»`
- [`src/coca/pdi/hough.py:19`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/hough.py#L19) · `rectas_ventana`
- [`src/coca/pdi/hough.py:25`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/hough.py#L25) · `orientacion_objetos`

**Pregunta típica.** ¿Qué es el acumulador de Hough y cómo se interpreta?

**Respuesta.** Es una matriz indexada por (ρ, θ): cada celda cuenta cuántos píxeles de borde son compatibles con esa recta. Un pico es una recta con muchos píxeles alineados. Si el contorno de un lote concentra sus votos en pocos ángulos, sus lados son rectos y paralelos o perpendiculares (concentración alta); si los reparte, el borde es irregular.

### 15. Capa 1: terreno (4 clases) y control externo (`capa1`)

**Tema del curso:** Integración: umbral, morfología y descriptores de objeto

**Por qué existe.** Da el contexto del terreno antes de hablar de patrones: qué es bosque, qué es suelo o agua y qué lotes tienen geometría de parcela. Sin ella no se sabría sobre qué fondo está cada lote ni habría un contraste con productos independientes.

**Cómo funciona.** Integración por reglas: bosque y «sin vegetación o agua» salen de las máscaras morfológicas; cada objeto agropecuario es parcela estructurada si mide al menos 0,5 ha y su rectangularidad es ≥ 0,65, y mosaico no estructurado en otro caso. Como control externo, la máscara de bosque se compara con la clase árboles de Dynamic World (clase más probable del promedio anual) y de ESA WorldCover 2021 mediante precisión, exhaustividad y coeficiente de Dice. Esos productos no entran al cálculo: solo se comparan.

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| Área mínima de parcela estructurada | 0,5 ha | valor convencional; no se calibró |
| Rectangularidad mínima de parcela estructurada | 0,65 | valor convencional; no se calibró |
| Productos de control | Dynamic World (árboles) y ESA WorldCover 2021 (código 10) | Son un control externo, nunca datos de entrenamiento: tienen otra leyenda y otra fecha. |

**Código**

- [`src/coca/pipeline.py:564`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pipeline.py#L564) · `ejecutar · bloque «capa1»`
- [`src/coca/objetos/rasgos.py:13`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/objetos/rasgos.py#L13) · `forma`
- [`src/coca/ingesta/gee.py:200`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/ingesta/gee.py#L200) · `FuenteGEE.contexto`

**Pregunta típica.** ¿Dynamic World y WorldCover se usan para entrenar o para clasificar?

**Respuesta.** No. Son un control externo: se mide cuánto coincide el bosque obtenido por umbral y morfología con dos productos independientes, que tienen otra leyenda y otra fecha. La coincidencia se reporta con el coeficiente de Dice, 2|A∩B|/(|A| + |B|); no es una exactitud contra verdad de campo.

### 16. Textura: matriz de coocurrencia (GLCM) (`textura`)

**Tema del curso:** Descriptores de textura (complemento del temario)

**Por qué existe.** Dos lotes con el mismo NDVI medio pueden ser uno liso y otro moteado. Sin un descriptor de textura esa diferencia espacial no queda en ningún rasgo.

**Cómo funciona.** El NDVI medio se cuantiza a 32 niveles entre sus percentiles 2 y 98. Para cada objeto se construye la matriz de coocurrencia de niveles de gris: cuántas veces el nivel i aparece junto al nivel j a 1 píxel de distancia, en 0°, 45°, 90° y 135°, simétrica. Los píxeles de fuera del lote llevan el nivel reservado 0, cuya fila y columna se descartan. De la matriz salen contraste, homogeneidad, energía y correlación, promediadas sobre las cuatro direcciones.

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| Niveles de gris | 32 | valor convencional; no se calibró |
| Distancia | 1 px | valor convencional; no se calibró |
| Direcciones | 0°, 45°, 90° y 135°, promediadas | valor convencional; no se calibró |
| Nivel reservado para «fuera del objeto» | 0 (se descarta su fila y su columna) | Para medir solo el interior del lote. |
| Imagen de entrada | NDVI medio anual, cuantizado entre percentiles 2 y 98 | valor convencional; no se calibró |

**Código**

- [`src/coca/pipeline.py:603`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pipeline.py#L603) · `ejecutar · bloque «textura»`
- [`src/coca/pdi/textura.py:20`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/textura.py#L20) · `cuantizar`
- [`src/coca/pdi/textura.py:26`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/textura.py#L26) · `glcm_objetos`

**Pregunta típica.** ¿Qué es la GLCM y qué miden el contraste y la homogeneidad?

**Respuesta.** Es el histograma conjunto de pares de niveles de gris vecinos. Contraste = Σ(i − j)²·P(i, j): alto cuando los vecinos difieren mucho. Homogeneidad = ΣP(i, j)/(1 + |i − j|): alta cuando los vecinos son casi iguales. A diferencia del histograma simple, tiene en cuenta la disposición espacial. A 10 m describe la variación entre píxeles de 10 m, no la textura del cultivo.

### 17. Desmezcla espectral lineal (dosel, suelo, cultivo) (`desmezcla`)

**Tema del curso:** Procesamiento multibanda: modelo lineal de mezcla (complemento del temario)

**Por qué existe.** Un píxel de 10 m suele contener varias coberturas, y en los lotes pequeños eso es lo habitual. Sin esta etapa la mezcla se confundiría con una cobertura intermedia.

**Cómo funciona.** Modelo lineal de mezcla: el espectro de 10 bandas de cada píxel se escribe como x = M·f + ε, donde M contiene los espectros de tres miembros puros. Las fracciones f se obtienen por mínimos cuadrados no negativos (NNLS) con una fila adicional que empuja la suma a 1, y después se normalizan para que sumen exactamente 1. Los miembros puros se eligen sin etiquetas como la mediana de 15 píxeles extremos: bosque con mayor NDMI, suelo sin vegetación con menor NDVI y parcela estructurada de NDVI alto y menor amplitud. Solo se desmezcla la zona agropecuaria.

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| Miembros puros | dosel, suelo y cultivo | Se eligen automáticamente de la propia imagen, sin etiquetas. |
| Píxeles por miembro puro | 15 (se toma su mediana) | valor convencional; no se calibró |
| Umbral de píxel puro | 0,60 (por debajo, el píxel es mezcla) | valor convencional; no se calibró |
| Peso de la restricción de suma 1 | 1,0 | valor convencional; no se calibró |
| NDVI mínimo del miembro cultivo | percentil 75 de las parcelas estructuradas | valor convencional; no se calibró |

**Código**

- [`src/coca/pipeline.py:627`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pipeline.py#L627) · `ejecutar · bloque «desmezcla»`
- [`src/coca/pdi/desmezcla.py:31`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/desmezcla.py#L31) · `miembros_puros`
- [`src/coca/pdi/desmezcla.py:21`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/desmezcla.py#L21) · `_extremos`
- [`src/coca/pdi/desmezcla.py:42`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/desmezcla.py#L42) · `desmezclar`
- [`src/coca/objetos/rasgos.py:42`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/objetos/rasgos.py#L42) · `medias`

**Pregunta típica.** ¿Por qué mínimos cuadrados no negativos y no mínimos cuadrados ordinarios?

**Respuesta.** Porque las fracciones son proporciones de área y no pueden ser negativas. Los mínimos cuadrados ordinarios pueden dar fracciones negativas o mayores que 1 cuando el espectro del píxel no es una combinación exacta de los miembros puros. NNLS impone f ≥ 0, y la fila adicional impone de forma blanda que las fracciones sumen 1.

### 18. Transformada de Fourier 2D y límite de resolución (`fourier`)

**Tema del curso:** Dominio de la frecuencia: transformada de Fourier 2D y filtrado en frecuencia

**Por qué existe.** Demuestra con el propio espectro el límite del sensor: con píxel de 10 m no existe ninguna frecuencia por encima de 0,05 ciclos/m, y el surco de coca (~1 m) queda 20 veces más allá. Sin esta etapa no se podría justificar por qué el proyecto caracteriza forma, fenología y contexto en lugar de «ver la planta».

**Cómo funciona.** A un recorte de 256 × 256 px del NDVI medio se le resta la media, se multiplica por una ventana de Hann 2D (atenúa los bordes del recorte para reducir la fuga espectral) y se le calcula la FFT 2D centrada. De ahí salen el espectro de magnitud log(1 + |F|), el perfil radial de potencia (promedio de |F|² en 60 anillos) y la energía por orientación en 36 sectores de 5°, sin las frecuencias más bajas. El filtrado multiplica la FFT por una máscara gaussiana H = exp(−D²/2D₀²) (paso bajo) o 1 − H (paso alto) y aplica la transformada inversa.

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| Frecuencia de Nyquist | 0,05 ciclos/m (periodo mínimo de 20 m) | No se elige: se deduce del muestreo, 1/(2 × 10 m). |
| Corte D₀ del filtro gaussiano | 0,08 del radio (≈ 10 px en un recorte de 256) | valor convencional; no se calibró |
| Tamaño del recorte | 256 × 256 px (2,56 km) | valor convencional; no se calibró |
| Ventana | Hann | valor convencional; no se calibró |
| Resolución de los perfiles | 60 anillos y 36 sectores de 5° | valor convencional; no se calibró |

**Código**

- [`src/coca/pipeline.py:661`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pipeline.py#L661) · `ejecutar · bloque «fourier»`
- [`src/coca/pdi/fourier.py:13`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/fourier.py#L13) · `espectro`
- [`src/coca/pdi/fourier.py:23`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/fourier.py#L23) · `frecuencias`
- [`src/coca/pdi/fourier.py:27`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/fourier.py#L27) · `perfil_radial`
- [`src/coca/pdi/fourier.py:40`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/fourier.py#L40) · `energia_angular`
- [`src/coca/pdi/fourier.py:53`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pdi/fourier.py#L53) · `filtro_gaussiano_frecuencia`

**Pregunta típica.** ¿Por qué no se puede ver el surco de coca en Sentinel-2?

**Respuesta.** Por el teorema de muestreo: con un píxel de Δx = 10 m, la frecuencia máxima representable es 1/(2Δx) = 0,05 ciclos/m, es decir, un periodo mínimo de 20 m. El surco se repite cada ~1 m (1 ciclo/m), 20 veces por encima de Nyquist: esa información no está en la imagen y ningún procesamiento la recupera.

### 19. Embedding AlphaEarth y agrupamiento no supervisado (`embedding`)

**Tema del curso:** Redes neuronales y transferencia: representación aprendida y agrupamiento

**Por qué existe.** Aporta una representación aprendida que resume un año de observaciones por píxel y deja ver cómo se agrupa el paisaje sin ninguna etiqueta. Sin ella los clasificadores del Ciclo 1 solo tendrían rasgos diseñados a mano.

**Cómo funciona.** AlphaEarth Foundations entrega un vector de 64 dimensiones por píxel de 10 m; la red no se entrena aquí, solo se usa su salida (transferencia). El análisis de componentes principales, ajustado sobre una muestra de 60 000 píxeles, proyecta a 3 componentes que se muestran como RGB. K-medias (MiniBatchKMeans de scikit-learn, distancia euclídea, 5 inicializaciones) agrupa los píxeles en k grupos; se reporta el coeficiente de silueta con distancia coseno sobre 8 000 píxeles. La media del vector por objeto es un rasgo de los clasificadores.

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| Número de grupos k | 12 (presupuesto S) o 16 (presupuesto M), presupuestos.yaml | valor convencional; no se calibró |
| Componentes de PCA | 3 | Son los tres canales de la composición RGB con la que se muestra el embedding. |
| Muestra para ajustar PCA y K-medias | 60 000 píxeles | valor convencional; no se calibró |
| Semilla | 0 | valor convencional; no se calibró |
| Dimensiones del embedding | 64 | Las fija el producto GOOGLE/SATELLITE_EMBEDDING/V1/ANNUAL; no es un parámetro del proyecto. |

**Código**

- [`src/coca/pipeline.py:712`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pipeline.py#L712) · `ejecutar · bloque «embedding»`
- [`src/coca/ingesta/gee.py:267`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/ingesta/gee.py#L267) · `FuenteGEE.embedding`
- [`src/coca/modelos/nosupervisado.py:15`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/modelos/nosupervisado.py#L15) · `pca_rgb`
- [`src/coca/modelos/nosupervisado.py:30`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/modelos/nosupervisado.py#L30) · `kmedias`

**Pregunta típica.** ¿Cómo se eligió k en K-medias?

**Respuesta.** No se eligió con un criterio: k = 12 es el valor del presupuesto S en config/presupuestos.yaml (16 en el M) y no se calibró. El pipeline reporta la inercia y el coeficiente de silueta, pero no los usa para escoger k. El agrupamiento es exploratorio: los grupos no tienen nombre de clase.

### 20. Índice heurístico de patrón compatible (sin calibrar) (`indice`)

**Tema del curso:** Integración: descriptores de objeto combinados por reglas

**Por qué existe.** Es la línea de base sin etiquetas: ordena los lotes para revisión con reglas explícitas y auditables. Sin él no habría con qué comparar los clasificadores entrenados ni con qué estratificar la muestra de etiquetado.

**Cómo funciona.** Suma ponderada de cuatro componentes en [0, 1] por objeto (tamaño típico, irregularidad del borde, fracción del borde en contacto con bosque y fracción del lote con pérdida de bosque reciente según Hansen), multiplicada por un filtro de vegetación activa, que es una función trapezoidal del NDVI medio. El contacto con el bosque se obtiene dilatando la máscara de bosque con un elemento 3 × 3, y los promedios por lote con estadísticas zonales sobre el ráster de etiquetas. No es una probabilidad: es un puntaje que ordena. Un objeto es candidato si su índice es ≥ 0,75.

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| Pesos | bosque 0,30 · tamaño 0,25 · apertura 0,25 · irregularidad 0,20 | valor convencional; no se calibró |
| Umbral de candidato | 0,75 | Equivale aproximadamente a tres de cuatro criterios fuertes; no se calibró (la etapa reporta la sensibilidad entre 0,60 y 0,85). |
| Componente de tamaño | 1 entre 0,25 y 2 ha; baja linealmente hasta 0 en 6 ha | Rango típico según el comentario del código (lote medio del censo: 1,27 ha); no se calibró. |
| Contacto y apertura como fracciones del lote | contacto × 1,5 y pérdida reciente × 2, con tope en 1 | En la primera corrida las distancias al bosque y a la pérdida valían casi 1 en todos los lotes del Catatumbo y no discriminaban; los factores 1,5 y 2 no se calibraron. |
| Componente de irregularidad | 1 − (rectangularidad − 0,5)/0,4 | valor convencional; no se calibró |
| Filtro de vegetación (NDVI medio) | 0 en 0,30; 1 entre 0,50 y 0,85; 0 en 0,92 | valor convencional; no se calibró |
| Ventana de pérdida reciente (Hansen) | del año − 3 al año + 1 (2021–2025 para 2024) | valor convencional; no se calibró |

**Código**

- [`src/coca/pipeline.py:743`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pipeline.py#L743) · `ejecutar · bloque «indice»`
- [`src/coca/modelos/heuristico.py:36`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/modelos/heuristico.py#L36) · `componentes`
- [`src/coca/modelos/heuristico.py:79`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/modelos/heuristico.py#L79) · `indice`
- [`src/coca/objetos/rasgos.py:51`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/objetos/rasgos.py#L51) · `contexto`
- [`src/coca/objetos/rasgos.py:42`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/objetos/rasgos.py#L42) · `medias`

**Pregunta típica.** ¿El índice es una probabilidad de que haya coca?

**Respuesta.** No. Es un puntaje heurístico en [0, 1] construido con reglas y pesos escritos a mano, sin calibrar contra ninguna verdad de campo. Sirve para ordenar qué lotes revisar primero y como línea de base («reglas») frente a los clasificadores. El umbral 0,75 tampoco está calibrado; por eso la etapa muestra cuántos lotes cambian al moverlo.

### 21. Índice de propensión a ocultamiento (`ocultamiento`)

**Tema del curso:** Componentes conexas y transformada de distancia; integración

**Por qué existe.** Responde otra pregunta: no qué hay en el lote, sino dónde mirar primero. Sin esta capa la revisión no tendría un criterio para priorizar los lotes metidos en el bosque y lejos del acceso.

**Cómo funciona.** Se etiquetan las componentes conexas de la zona sin bosque; las de al menos 5 000 px forman el «paisaje abierto principal», y la transformada de distancia euclídea da qué tan lejos está cada lote de él. Lo mismo se hace con las vías y ríos de OpenStreetMap rasterizados. Seis componentes en [0, 1] se combinan por media geométrica ponderada, exp(Σ wₖ·log(cₖ + 0,05)), que exige que varios criterios se cumplan a la vez. La pendiente sale del gradiente del modelo de elevación Copernicus GLO-30.

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| Pesos | adentro 0,30 · bosque 0,20 · tamaño 0,15 · apertura 0,15 · acceso 0,10 · pendiente 0,10 | valor convencional; no se calibró |
| Peso del acceso (OpenStreetMap) | 0,10 | OpenStreetMap está muy incompleto en estas zonas rurales; por eso pesa poco. |
| Combinación | media geométrica ponderada | Exige que se cumplan varios criterios a la vez: un claro grande junto a la vía no es «oculto» aunque toque bosque. |
| Paisaje abierto principal | componentes sin bosque de al menos 5 000 px (50 ha) | valor convencional; no se calibró |
| Saturación de las distancias | 300 m (adentro) y 1 500 m (acceso) | valor convencional; no se calibró |
| Componente de pendiente | 0 en 0°; 1 entre 5° y 25°; 0,4 en 40° | valor convencional; no se calibró |
| Distancia a vías cuando no hay datos | 750 m (componente = 0,5) | Valor neutro: sin OpenStreetMap el componente ni suma ni resta. |

**Código**

- [`src/coca/pipeline.py:813`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pipeline.py#L813) · `ejecutar · bloque «ocultamiento»`
- [`src/coca/modelos/heuristico.py:60`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/modelos/heuristico.py#L60) · `ocultamiento`
- [`src/coca/ingesta/osm.py:22`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/ingesta/osm.py#L22) · `lineas`
- [`src/coca/ingesta/gee.py:200`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/ingesta/gee.py#L200) · `FuenteGEE.contexto`

**Pregunta típica.** ¿Por qué una media geométrica y no una suma ponderada?

**Respuesta.** Porque la suma deja que un criterio muy alto compense a otro nulo. La media geométrica es un producto de potencias: si un componente es cercano a cero, el resultado cae. Así un claro grande junto a una vía no sale como «oculto» aunque toque bosque. La constante 0,05 evita el logaritmo de cero.

### 22. Mapa de calor, núcleos y agregación (`calor`)

**Tema del curso:** Filtrado gaussiano (densidad), componentes conexas e integración de la salida

**Por qué existe.** Convierte la lista de lotes candidatos en una lectura territorial: dónde se concentran y si están aislados o forman núcleos. Sin ella el resultado sería un conjunto de polígonos sueltos, difícil de leer a la escala de la ventana.

**Cómo funciona.** Estimación de densidad por núcleo gaussiano: se rasteriza el índice de los objetos candidatos (0 en el resto), se convoluciona con un gaussiano de σ = 15 px y el resultado se divide por su máximo. Para los núcleos se construye un grafo: cada candidato es un nodo y hay arista entre dos polígonos a 100 m o menos; cada componente conexa es aislado (1 lote), agrupación (2 a 5) o núcleo (más de 5 lotes o al menos 5 ha). Además, los candidatos se intersecan con una rejilla de 500 m para dar hectáreas candidatas por celda.

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| σ del núcleo gaussiano | 15 px = 150 m | valor convencional; no se calibró |
| Distancia de conexión del grafo | 100 m | valor convencional; no se calibró |
| Criterio de núcleo | más de 5 lotes o al menos 5 ha | valor convencional; no se calibró |
| Umbral de candidato | 0,75 (el mismo del índice heurístico) | Equivale aproximadamente a tres de cuatro criterios fuertes; no se calibró. |
| Lado de la celda de agregación | 500 m | valor convencional; no se calibró |

**Código**

- [`src/coca/pipeline.py:871`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/pipeline.py#L871) · `ejecutar · bloque «calor»`
- [`src/coca/salidas/calor.py:13`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/salidas/calor.py#L13) · `densidad`
- [`src/coca/salidas/calor.py:26`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/salidas/calor.py#L26) · `celdas`
- [`src/coca/objetos/grafo.py:16`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/objetos/grafo.py#L16) · `nucleos`

**Pregunta típica.** ¿El mapa de calor es una probabilidad?

**Respuesta.** No. Es una densidad relativa: el índice de los lotes candidatos suavizado con un gaussiano de 150 m y dividido por su máximo, de modo que el valor 1 es el punto más denso de esa ventana y no es comparable entre ventanas. Cambia con σ y con el umbral de candidato, y ninguno de los dos está calibrado.

### 23. Clasificación calibrada (capa 2) (`clasificacion`)

**Tema del curso:** Clasificación: perceptrón multicapa, transferencia, entrenamiento y validación

**Por qué existe.** Sustituye las reglas escritas a mano por un clasificador entrenado con las etiquetas de fotointerpretación, y da a cada lote una probabilidad y una medida de incertidumbre. Sin ella el producto final sería solo el índice heurístico sin calibrar.

**Cómo funciona.** Se comparan varios modelos (bosque aleatorio, XGBoost, perceptrón multicapa, ResNet-18 por transferencia, transformer temporal y un ensamble) con validación cruzada de 5 pliegues agrupada por bloques espaciales de 1 km, de modo que los lotes de un mismo bloque no quedan a la vez en entrenamiento y en prueba. El de mayor F1 macro se entrena con todas las etiquetas y se aplica a cada objeto. Las probabilidades se calibran con escalado de temperatura, p = softmax(log p̂ / T), con T ajustada minimizando la log-verosimilitud negativa de las predicciones fuera de pliegue. Si la probabilidad máxima no alcanza el umbral, el objeto queda «incierto»; la entropía normalizada es el mapa de incertidumbre.

| Parámetro | Valor | Por qué este valor |
|---|---|---|
| Modelo | el de mayor F1 macro en la validación (bosque aleatorio en la corrida c1) | Se selecciona por F1 macro porque el F1 de una sola clase (≈ 60 ejemplos) es demasiado ruidoso y cambiaba el ganador. |
| Umbral de «incierto» | 0,40 | Con 4 clases la confianza mediana ronda 0,44: un umbral de 0,50 dejaba el 68 % de los lotes en «incierto» sin ganar exactitud. |
| Temperatura T | ajustada en cada entrenamiento (0,717 en la corrida c1) | Se ajusta sobre las predicciones fuera de pliegue; el README advierte que no es estable entre corridas (2,07 → 1,73 → 0,72 → 0,96 → 0,72). |
| Validación | 5 pliegues por bloques de 100 px (1 km) | valor convencional; no se calibró |
| Mapa de calor y núcleos del modelo | σ = 15 px, grafo a 100 m, núcleo ≥ 5 ha | valor convencional; no se calibró |

**Código**

- [`src/coca/modelos/aplicar.py:87`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/modelos/aplicar.py#L87) · `aplicar · bloque «clasificacion»`
- [`src/coca/modelos/aplicar.py:34`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/modelos/aplicar.py#L34) · `aplicar`
- [`src/coca/modelos/clasificar.py:180`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/modelos/clasificar.py#L180) · `experimentos`
- [`src/coca/modelos/clasificar.py:157`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/modelos/clasificar.py#L157) · `fuera_de_pliegue`
- [`src/coca/modelos/clasificar.py:117`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/modelos/clasificar.py#L117) · `Modelo.proba`
- [`src/coca/modelos/evaluar.py:62`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/modelos/evaluar.py#L62) · `temperatura`
- [`src/coca/modelos/evaluar.py:76`](https://github.com/HCHAPS404/CHROMA/blame/main/src/coca/modelos/evaluar.py#L76) · `aplicar_temperatura`

**Pregunta típica.** ¿Qué hace el escalado de temperatura? ¿Cambia la clase predicha?

**Respuesta.** Divide los logaritmos de las probabilidades por un escalar T antes del softmax: con T > 1 las probabilidades se aplanan y con T < 1 se afilan. Es una transformación monótona, así que no cambia cuál es la clase más probable; solo corrige qué tan creíble es el número. Sí cambia cuántos lotes quedan «inciertos», porque ese umbral se aplica a la probabilidad calibrada.

---

Repositorio: https://github.com/HCHAPS404/CHROMA
