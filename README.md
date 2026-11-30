# CHROMA

**Análisis de patrones de textura y cobertura compatibles con cultivos de coca en imágenes satelitales y aéreas, con procesamiento digital de imágenes, aprendizaje automático y una aplicación de revisión humana.**

Proyecto final · *Procesamiento Digital de Imágenes* · Universidad Distrital Francisco José de Caldas · Bogotá · 2026
Helmut Chaparro Sandoval · Diego Alejandro Molano Bayona · Daniel Andrés López Parra

[![Python](https://img.shields.io/badge/Python-3.12-3776AB)](#instalación-y-uso)
[![TypeScript](https://img.shields.io/badge/TypeScript-React%2019-3178C6)](#la-aplicación-web)
[![Pruebas](https://img.shields.io/badge/pruebas-28%20pasan-2EA44F)](#calidad-y-verificación)
[![Estado](https://img.shields.io/badge/estado-resultados%20preliminares-E69F00)](#resultados-preliminares)

> ### Alcance: qué afirma y qué no afirma este proyecto
> - A 10 m (Sentinel-2) **el sensor no identifica la planta**; en la imagen aérea de ~0,6 m se ve la **textura y la forma** del lote, no la especie.
> - Las clases que el sistema predice son **texturas visuales** definidas por fotointerpretación del equipo. La clase «textura fina y apretada» es un
>   **patrón compatible con coca, candidato a revisión**; también puede ser yuca, maíz o rastrojo. **No es una identificación ni una acusación.**
> - En la ventana de control (municipio sin coca en el censo) **también aparece esa textura**: la clase **no es específica de coca**. Las áreas que la
>   aplicación muestra para ella **no son hectáreas de coca**.
> - Los resultados son **preliminares**: pocas etiquetas, un anotador casi exclusivo y sin verdad de campo. Ver [Limitaciones](#limitaciones).

---

## Contenido
1. [Qué hace](#qué-hace) · 2. [Arquitectura](#arquitectura) · 3. [Datos y fuentes](#datos-y-fuentes) · 4. [Pipeline de procesamiento](#pipeline-de-procesamiento-22-etapas)
5. [Patrones de textura](#patrones-de-textura-en-alta-resolución) · 6. [Modelos y evaluación](#modelos-y-evaluación) · 7. [Etiquetado colaborativo](#etiquetado-colaborativo)
8. [La aplicación web](#la-aplicación-web) · 9. [Resultados preliminares](#resultados-preliminares) · 10. [Instalación y uso](#instalación-y-uso)
11. [Estructura](#estructura-del-repositorio) · 12. [Calidad y verificación](#calidad-y-verificación) · 13. [Limitaciones](#limitaciones) · 14. [Uso responsable y licencias](#uso-responsable-y-licencias)

---

## Qué hace

CHROMA procesa **ventanas** de 5 × 5 km (coordenada, tamaño y año) y entrega, por ventana:

| Producto | Descripción |
|---|---|
| **Terreno** | Bosque · parcela estructurada · mosaico no estructurado · sin vegetación o agua |
| **Lotes** | Segmentación en objetos agropecuarios (cuenca + grafo de regiones) con polígonos georreferenciados y 75+ rasgos por lote |
| **Clasificación visual** | Cuatro texturas (ordenado, liso, copas mezcladas, textura fina), con probabilidad calibrada y clase *incierto* |
| **Mapa de calor y núcleos** | Densidad de lotes candidatos y su agrupación (aislado · agrupación · núcleo) mediante un grafo de vecindad |
| **Ocultamiento** | Índice de propensión a claros pequeños encerrados en bosque, lejos del paisaje abierto y de vías |
| **Predios** | Catastro IGAC cruzado con los lotes: rango de tamaño y señal por predio |
| **Movimiento satelital** | Serie 2018–2025 de compuestos, pérdida de bosque y cambio del embedding, por región (50 km) y por ventana |
| **Patrones raros** | Lotes que el análisis no ubica en ningún grupo: la cola donde interviene el humano |
| **Áreas con intervalo** | Estimador estratificado a la manera de Olofsson et al. (2014), con IC 95 % |

El sistema se diseñó en **ciclos incrementales**: cada ciclo entrega algo completo y verificable (ciclo 0: procesamiento sin etiquetas; ciclo 1: clasificadores con etiquetas
humanas; ciclo 2: línea de tiempo, predios, ocultamiento y patrones de textura).

## Arquitectura

```mermaid
flowchart LR
    subgraph Entrada
      V[Ventana<br/>lon · lat · km · año]
    end
    subgraph Ingesta
      GEE[Earth Engine<br/>Sentinel-2/1 · DEM · Hansen<br/>Dynamic World · AlphaEarth]
      ESRI[Esri World Imagery<br/>zoom 18 · ~0,6 m/px]
      CAT[Catastro IGAC]
      OSM[OpenStreetMap]
    end
    subgraph Núcleo["Núcleo (Python)"]
      PDI[22 etapas de PDI]
      SEG[Segmentación<br/>en lotes]
      TEX[75 rasgos de textura<br/>alta resolución]
      MOD[Modelos<br/>6 clasificadores + ensamble]
      PAT[Patrones<br/>grupos · prototipos · raros]
    end
    subgraph Humano
      ETI[Etiquetado a ciegas<br/>+ guía visual]
      REV[Revisión de raros<br/>con referencias]
    end
    subgraph Salidas
      ART[(Artefactos<br/>manifiestos · PNG · GeoJSON)]
      APP[Aplicación web<br/>React + MapLibre]
      INF[Informe LaTeX]
    end
    V --> GEE --> PDI --> SEG --> MOD
    V --> ESRI --> TEX --> PAT
    CAT --> ART
    OSM --> PDI
    SEG --> TEX
    TEX --> MOD
    PAT --> REV
    ETI --> MOD
    MOD --> ART
    PAT --> ART
    REV --> ETI
    ART --> APP
    ART --> INF
```

**Principios de diseño**
- **Una ventana = una unidad de trabajo.** Mover la ventana no toca código; todas las capas comparten una malla UTM exacta, alineada píxel a píxel.
- **Etapas con artefactos.** Cada etapa deja imagen, parámetros, métricas y tiempo; la aplicación solo *lee* artefactos, nunca calcula en vivo.
- **Contrato tipado.** Los modelos Pydantic de `src/coca/manifiesto.py` generan el JSON Schema del que se derivan los tipos TypeScript: un cambio incompatible falla al compilar.
- **Local y remoto con el mismo código.** Modal aloja la aplicación y el almacén de etiquetas; los datos pesados viven fuera del repositorio.
- **Honestidad por construcción.** Intervalos en todas las métricas, validación por bloques espaciales (nunca píxeles al azar), clase *incierto* y control en un municipio sin coca.

## Datos y fuentes

| Fuente | Resolución | Uso |
|---|---|---|
| Sentinel-2 L2A + Cloud Score+ (ESA, Google) | 10–20 m | Compuestos bimestrales sin nubes por píxel; índices y fenología |
| Sentinel-1 GRD (ESA) | 10 m | Radar VV/VH; filtro de Lee |
| AlphaEarth Satellite Embedding V1 (Google DeepMind, CC-BY 4.0) | 10 m, 64-d | Rasgos aprendidos por píxel; cambio entre años |
| Copernicus DEM · Hansen GFC v1.13 · Dynamic World · ESA WorldCover | 10–30 m | Pendiente, pérdida de bosque, controles externos |
| **Esri World Imagery** | **~0,6 m** (nivel 18; del 19 en adelante no hay imagen) | Textura de cada lote y fotointerpretación. **Solo uso local; no se redistribuye** |
| Catastro público IGAC (CC BY-SA 4.0) | Vector | Predios y rangos de tamaño |
| OpenStreetMap (ODbL) | Vector | Vías y ríos para el índice de ocultamiento |
| Censo SIMCI/UNODC 2024 | Municipal | Contexto y elección de ventanas |

Cuatro ventanas de 5 × 5 km: **Catatumbo A y B** (Tibú, Norte de Santander), **Putumayo A** (Puerto Asís) y un **control** en Sabana de Torres (Santander).

## Pipeline de procesamiento (22 etapas)

Cada etapa se corresponde con una semana del temario y se muestra en la pestaña **Proceso** con su antes/después, fórmula, parámetros y métricas.

| Grupo | Etapas (técnica) | Semanas |
|---|---|---|
| **Adquisición** | Sentinel-2 crudo · máscara de nubes y compuestos (mediana temporal por píxel) | 1–3, 6–7 |
| **Realce** | Remuestreo y aliasing · realce de contraste (percentiles, ecualización, CLAHE en Lab) · reducción de ruido (mediana, gaussiano, **filtro de Lee**) · **registro** (correlación de fase, ORB, RANSAC) | 3, 6–8, 10, 12–13 |
| **Índices** | NDVI, NDWI, NDMI, NDRE, SAVI, EVI y estadísticas fenológicas · **desmezcla espectral** (mínimos cuadrados no negativos) | 6 |
| **Segmentación** | Umbralización (**Otsu**, adaptativa) · bordes (**Sobel, Canny**, gradiente multibanda) · **morfología** (apertura, cierre, claros encerrados) | 4, 10–11 |
| **Objetos** | Cuenca + **grafo de adyacencia de regiones** · contornos y poligonización (Douglas-Peucker) · forma y **momentos de Hu** · **Hough** (rectas y orientación) · **GLCM** | 5, 11–12, 16 |
| **Frecuencia** | **Transformada de Fourier 2D** · espectro, perfil radial, límite de Nyquist (el surco de ~1 m no es resoluble a 10 m), filtrado en frecuencia | 9 |
| **Modelo y salida** | Embedding AlphaEarth + agrupamiento · índice heurístico (línea de base) · clasificación calibrada · propensión a ocultamiento · mapa de calor y núcleos | 14–16 |

Un **control cruzado** repite las operaciones clásicas con OpenCV y con scikit-image sobre el mismo recorte y exige coincidencia (sustituye al control en MATLAB de la propuesta).

## Patrones de textura en alta resolución

El procesamiento clásico rinde mejor donde la imagen resuelve la textura: a ~0,6 m se ven copas, hileras y grano. Esta parte busca **patrones discriminantes** y deja al humano solo lo dudoso.

1. **75 rasgos por lote**, medidos dentro del polígono y comparados con un anillo de 18 m (el «vecino»), en siete familias: *color* · *variación local y bordes* · *GLCM* (1, 3 y 6 px) · *LBP uniforme* · *Fourier* (energía por banda, **periodicidad**, planitud, concentración angular) · *copas y sombras* (DoG) · *Gabor*.
2. **Descubrimiento de grupos**: se prueban 3 representaciones (rasgos manuales, ResNet-18 preentrenada, ambas) × *k* = 4…12 con **silueta y estabilidad por remuestreo**; K-medias en la ganadora.
3. **Explicación en palabras**: cada grupo se describe con sus rasgos más separadores («más claro que lo que lo rodea; de superficie lisa…») y **8 prototipos** típicos y diversos.
4. **Lotes raros** (lejos de su grupo o entre dos grupos): cola de revisión humana **con las referencias a la vista**.
5. **Validación** contra las etiquetas humanas a ciegas, con validación cruzada por bloques de 1 km y un bosque aleatorio de referencia.

**Hallazgo:** los rasgos manuales separan mucho mejor que la ResNet-18 sin reentrenar (silueta 0,17 frente a 0,09), y los que más separan son bordes internos, copas por hectárea y variación local. La agrupación sin supervisión **por sí sola no reproduce el criterio humano**
(solo el grupo de palma, 6, es limpio); por eso la salida final es un clasificador supervisado.

## Modelos y evaluación

**Clasificadores** (capa 2, por lote; mismas particiones para todos): reglas (línea de base) · bosque aleatorio · XGBoost · perceptrón multicapa · **ResNet-18 por transferencia** (parche 32×32, cuerpo fijo, 8 vistas) · **transformer temporal** propio
(secuencia de compuestos con codificación por día del año) · **ensamble** RF + XGBoost + MLP. Probabilidades calibradas con **escalado de temperatura**; la clase *incierto* se asigna bajo un umbral de confianza.

**Experimentos**

| | Qué mide |
|---|---|
| E1 | Desempeño local: validación cruzada por **bloques espaciales de 1 km** |
| E2 | Generalización: entrenar sin una región y probar en ella |
| Control | Falsas alarmas en la ventana de un municipio sin coca |
| E3 | Curva de aprendizaje (fracción de etiquetas) |
| E4 | Ablación por familia de rasgos («sin» y «solo»), ocho familias |
| E5 | Desempeño por tamaño de lote |

Hipótesis (se verifican automáticamente y se reportan aunque resulten falsas): **H1** fenología y radar mejoran la clase de textura fina · **H2** el desempeño cae entre regiones · **H3** con rasgos por objeto los árboles igualan o superan a las redes · **H4** la textura en alta resolución aporta lo que Sentinel-2 no.

**Áreas**: estimador estratificado con la muestra a ciegas (peso de muestreo por estrato), con intervalo de confianza del 95 %.

## Etiquetado colaborativo

- **Muestra estratificada** de 550 lotes (capa 1 × banda del índice), con peso de muestreo por objeto.
- **Cola independiente:** cada anotador lee la muestra completa por su cuenta y con su propio registro, en el mismo orden; el panel separa «Tu avance» del progreso del «Equipo». Así hay lecturas independientes del mismo lote.
- **Lectura ciega al modelo**: no se muestra ningún índice ni predicción. Mapa doble sincronizado: Sentinel-2 2024 (falso color) y Esri.
- **Clases visuales**, no de especie: ordenado y uniforme · abierto liso · copas grandes mezcladas · textura fina y apretada · incierto · no es lote.
- **Guía visual integrada** (tecla G) con ejemplos reales fuera de la muestra y regla de escala.
- Acceso protegido con clave; las etiquetas se guardan al instante en un almacén persistente de Modal, con copia local. **κ de Cohen por parejas de anotadores** en vivo (y agrupado).
- Modo **revisión** (referencias a la vista) separado del modo **ciego**: las revisiones no entran en el κ ni en la exactitud.

## La aplicación web

React 19 · TypeScript estricto · Tailwind 4 · MapLibre. Nueve pestañas, tema claro/oscuro, enlaces profundos, paleta de comandos (Ctrl+K), estados de carga/vacío/error en todo dato remoto.

| Pestaña | Contenido |
|---|---|
| **Resumen** | Vista ejecutiva del ciclo: cifras por ventana, áreas con intervalo |
| **Proceso** | Las 22 etapas con cortina antes/después, fórmulas e histogramas |
| **Capas** | Mapa con todas las capas, leyendas y opacidad |
| **Zonas** | Calor, polígonos candidatos, núcleos y ficha por lote |
| **Predios** | Catastro por señal o rango de tamaño; cobertura catastral explícita |
| **Modelos** | Comparación con IC95, matrices, calibración, ablación, hipótesis, áreas |
| **Patrones** | Grupos, prototipos, pruebas de representación, revisión de raros y validación |
| **Etiquetado** | Herramienta de anotación a ciegas con guía visual y progreso del equipo |
| **Movimiento** | Reproducción 2018–2025, pérdida de bosque, cambio del embedding y serie del censo |

## Resultados preliminares

> Cifras de **30-nov-2026** con **414 etiquetas** (409 lotes etiquetados; 362 en las cuatro clases visuales). Se actualizan con cada reentrenamiento: la fuente de verdad es `ESTADO.md` y la pestaña **Modelos**.

**Clasificación de texturas visuales** (4 clases, validación cruzada por bloques espaciales de 1 km, intervalos de remuestreo):

| Modelo | F1 macro (IC 95 %) | Exactitud | κ |
|---|---|---|---|
| Índice heurístico del ciclo 0 (línea de base) | 0,19 (0,16–0,22) | 0,35 | −0,04 |
| Bosque aleatorio | 0,55 (0,49–0,60) | 0,57 | 0,38 |
| XGBoost | 0,54 (0,48–0,60) | 0,57 | 0,37 |
| **Ensamble RF + XGBoost + MLP** (elegido por F1 macro) | **0,57 (0,51–0,62)** | **0,60** | **0,41** |
| Perceptrón multicapa | 0,45 (0,39–0,50) | 0,51 | 0,28 |
| ResNet-18 por transferencia | 0,37 (0,31–0,41) | 0,40 | 0,16 |
| Transformer temporal | 0,34 (0,29–0,39) | 0,34 | 0,13 |

El azar con cuatro clases da 0,25 de exactitud; decir siempre «copas mezcladas» (la clase más frecuente) da ≈ 0,38. F1 de la clase de textura fina: 0,61 (precisión 0,58, exhaustividad 0,63).
Las confusiones principales (modelo elegido en la tabla anterior) son entre «textura fina» y «copas mezcladas» (34 lotes en cada sentido); «abierto liso» es la clase más débil (F1 0,41).

**Validación anidada (sin sesgo de selección de modelo).** La tabla anterior elige el mejor de varios modelos sobre los mismos pliegues, lo que infla un poco la cifra. En la
validación anidada la elección ocurre dentro de cada pliegue de entrenamiento y el modelo se evalúa en bloques que no participaron en ella (`coca validar-anidada`):

| Bloques espaciales | F1 macro (IC 95 %) | Exactitud | κ | Sesgo de selección |
|---|---|---|---|---|
| 1 km (91 bloques) | **0,55** (0,49–0,60) | 0,58 | 0,38 | +0,02 |
| 2,5 km (16 bloques, más conservadora) | **0,52** (0,46–0,57) | 0,53 | 0,30 | +0,02 |

Frente a la referencia trivial (siempre la clase más frecuente, 0,378) la diferencia es significativa (prueba binomial, p ≈ 10⁻¹⁴ con bloques de 1 km y 10⁻⁸ con 2,5 km). Ningún modelo gana de forma sistemática: en cada pliegue ganó uno distinto (XGBoost, RF, ensamble).
**La cifra honesta dentro de las zonas es F1 ≈ 0,52–0,55, exactitud 53–58 %, κ 0,30–0,38.**

**Qué se puede demostrar y qué no** (pruebas en `runs/c1/modelos/anidada.json` y en el informe):

| Se demuestra | Evidencia |
|---|---|
| El modelo reproduce las texturas visuales humanas mejor que lo trivial | Exactitud 53–58 % frente a 37,8 % (p ≲ 10⁻⁸) |
| El índice del ciclo 0 no tiene habilidad | Exactitud 34,5 % frente a 37,8 % (p = 0,91) |
| La señal viene del procesamiento de imágenes | El 69 % de la importancia son rasgos de PDI; sin el embedding F1 0,53; solo textura de alta resolución 0,53; solo rasgos espectrales 0,32 |
| La textura fina es más frecuente donde hay coca | 114/293 (39 %) frente a 13/69 (19 %) en el control; razón de momios 2,7; Fisher p = 0,002 |

| **No** se demuestra | Por qué |
|---|---|
| Detección de coca | No hay verdad de campo y la clase también aparece en el control |
| Transferencia a una región no vista | Exactitud 0,45 frente a 0,40 de lo trivial en Catatumbo (p = 0,09) y 0,53 frente a 0,52 en Putumayo (p = 0,46): no se distingue de lo trivial |
| Fiabilidad entre anotadores | κ con 5 pares; falta que otras personas relean |
| Diferencias entre modelos, o H1 y H4 | Efectos de 0,02–0,04 dentro del ruido |

**Evolución con el tamaño de la muestra** (mejor modelo, F1 macro): 0,49 con 196 lotes → 0,51 con 240 → **0,57 con 362**. La curva de aprendizaje sube de 0,47 (58 etiquetas) a 0,55 (290) y **todavía no se aplana**: más etiquetas ayudan.

**Lo que se sostiene** (se repitió en cuatro entrenamientos, con 229, 276, 282 y 414 etiquetas):
- Los **clasificadores de árboles y el ensamble** superan a las redes con este tamaño de muestra (H3).
- El **índice heurístico del ciclo 0 no tiene habilidad** frente al criterio humano; sus «candidatos» no son fiables.
- **La generalización entre regiones cae mucho** (H2): F1 macro 0,57 dentro de la región frente a 0,36 en Catatumbo y 0,30 en Putumayo cuando esa región no se vio (n = 210 y 83).
- La **agrupación sin supervisión** reprodujo poco el criterio humano (exactitud 41 %, κ 0,16, medida con 196 lotes); solo el grupo de palma es limpio.

**Lo que NO es estable** (cambió entre corridas): el orden entre RF, XGBoost y el MLP; la temperatura de calibración (2,07 → 1,73 → 0,72 → 0,96); y las hipótesis de efecto pequeño. H1 (fenología y radar) pasó de «no concluyente» a «no se sostiene» y a «se sostiene», con diferencias de ≈ 0,02 en el F1; H4 (la textura en alta resolución aporta) pasó de «se sostiene» a «no concluyente» y otra vez a «se sostiene» (sin textura 0,50; con 0,55; solo textura 0,53).
Se reportan con esa cautela: los efectos de 0,02–0,04 están dentro del ruido.

**Clasificación de los 1.589 lotes** (umbral de confianza 0,40; el 96 % recibe clase):

| Ventana | Lotes | Textura fina | Ordenado | Copas mezcladas | Liso | Incierto |
|---|---|---|---|---|---|---|
| Catatumbo A | 458 | **187 (41 %)** | 43 | 180 | 19 | 29 |
| Catatumbo B | 512 | **174 (34 %)** | 6 | 195 | 111 | 26 |
| Putumayo A | 214 | **58 (27 %)** | 12 | 136 | 7 | 1 |
| Control (Sabana de Torres) | 405 | **48 (12 %)** | 147 | 185 | 15 | 10 |

La proporción de lotes con textura fina en el control es unas **tres veces menor** que en Catatumbo A, pero **no es cercana a cero**: la clase no es específica de coca. Las etiquetas humanas coinciden: 13 de 75 lotes del control (17 %) se leyeron como textura fina, y la tasa de falsas alarmas del modelo en la muestra etiquetada del control es del 19 %.
El control se llena de «ordenado» (plantaciones de palma de aceite). Las áreas de referencia de la clase por ventana, con IC 95 % (Catatumbo A 424 ha [288–560]; control 160 ha [20–300]) **son áreas de textura fina, no hectáreas de coca**.

**Qué tan seguro es el modelo**: confianza ≥ 0,40 → decide el 90 % de los lotes y acierta ≈ 61 %; ≥ 0,60 → 39 % y ≈ 73 %; ≥ 0,70 → 22 % y ≈ 78 %.
**Acuerdo entre anotadores**: κ = 0,67 con **5 pares**: es un dato anecdótico, no una medida. Falta que otras personas relean lotes a ciegas.

## Instalación y uso

```powershell
# Requisitos: Python 3.12, uv, Node 24 + pnpm, proyecto de Google Earth Engine (cuenta no comercial)
uv sync                                         # datos y entorno fuera del repo: variable COCA_DATA
cd web; pnpm install; pnpm build; cd ..         # aplicación

uv run coca correr --ventana catatumbo_a        # 22 etapas sobre una ventana (~20 s con caché)
uv run coca alta-res                            # recortes Esri de cada lote (solo local)
uv run coca patrones --k 6                      # grupos de textura, prototipos y raros
uv run coca entrenar --fuente modal             # clasificadores con las etiquetas del equipo
uv run coca patrones-validar --fuente modal     # exactitud del clasificador de textura
uv run coca temporal                            # línea de tiempo 2018–2025
uv run coca predios --ciclo c1                  # catastro × candidatos
uv run coca informe --ciclo c1                  # informe técnico en PDF (XeLaTeX)
uv run coca servir                              # http://127.0.0.1:8000
uv run coca publicar --ciclos c0,c1             # sube a Modal y redespliega (nunca corridas sintéticas)
```

Configuración: `config/ventanas.yaml` (ventanas y rol coca/control), `config/regiones.yaml`, `config/presupuestos.yaml`, `config/censo.yaml`. Secretos en `.env` (no versionado; ver `.env.example`).

## Estructura del repositorio

```
src/coca/
  ingesta/      Earth Engine, Esri, catastro IGAC, OpenStreetMap
  pdi/          filtros, umbrales, bordes, morfología, Fourier, GLCM, desmezcla, Hough, registro, textura de alta resolución
  objetos/      segmentación (cuenca + RAG), rasgos, poligonización, grafo de núcleos
  modelos/      clasificadores, evaluación, patrones de textura, modelos profundos, aplicación a las ventanas
  salidas/      calor, línea de tiempo, predios
  etiquetado/   clases, muestra estratificada, almacén (SQLite / Modal), API de etiquetas y de recortes
  remoto/       despliegue en Modal
  pipeline.py   orquestador de las 22 etapas      informe.py   informe LaTeX      manifiesto.py   contrato de datos
web/            aplicación React (pestañas, estado, mapas, tipos generados)
config/ tests/ scripts/ informe/
PLAN.md  ESTADO.md  GUIA_ETIQUETADO.md
```
≈ 7.400 líneas de Python y ≈ 10.300 de TypeScript.

## Calidad y verificación

- **28 pruebas** automáticas: control cruzado scikit-image ↔ OpenCV, malla UTM, fusión de regiones, estimador de áreas, calibración, κ de Cohen, rasgos de textura (hileras frente a ruido) y modelos profundos.
- **Prueba de humo en navegador** (Edge sin interfaz, protocolo DevTools): recorre cada pestaña y falla ante **cualquier error de consola**; 33 casos a 1440×900 y a 1366×768.
- Los tipos de la interfaz se **generan** desde el esquema del backend; sin `any`.
- El servidor se prueba con las librerías pesadas bloqueadas, como en la imagen de Modal.
- Los recortes de Esri y las corridas con etiquetas sintéticas **nunca** se versionan ni se publican (el comando de publicación los rechaza).

## Limitaciones

- **Anotador casi único.** Casi todas las etiquetas son de una persona; el acuerdo entre anotadores (κ) se mide con muy pocos pares todavía. No sabemos cuánto discrepa el criterio consigo mismo, y ese es el techo real de cualquier modelo.
- **Referencia por fotointerpretación**, sin verdad de campo. «Textura fina» no equivale a coca (aparece en el control).
- **Muestra pequeña**: los intervalos son anchos y el ganador entre modelos puede cambiar con unas decenas de etiquetas.
- **Poca transferencia entre regiones**: cada zona necesita sus etiquetas.
- **Imagen de Esri** de fecha variable (puede no coincidir con 2024); no hay imagen más allá del nivel 18.
- **Catastro desigual**: 100 % en Catatumbo A, 28 % en Catatumbo B, 11 % en Putumayo A. **OpenStreetMap** casi vacío en las zonas cocaleras.
- **2018** tiene pocas escenas Sentinel-2 L2A y se marca como poco confiable.
- El **índice heurístico del ciclo 0** no tiene habilidad frente al criterio humano; se conserva solo como línea de base.

## Uso responsable y licencias

La salida es un **candidato a revisión**, no una acusación contra personas ni predios. Se publican polígonos y agregados como producto de investigación; no se cruzan con datos de propietarios.
Las imágenes de Esri se usan para interpretar y no se redistribuyen. **Atribuciones:** Copernicus Sentinel (ESA) · AlphaEarth Foundations (Google y Google DeepMind, CC-BY 4.0) · Hansen/UMD/Google/USGS/NASA · Dynamic World · ESA WorldCover · Catastro IGAC (CC BY-SA 4.0:
los derivados del catastro heredan la licencia) · OpenStreetMap (ODbL) · Imagen © Esri, Maxar, Earthstar Geographics.

Referencias principales: Olofsson et al. (2014), *Remote Sensing of Environment* 148 · Roberts et al. (2017), *Ecography* 40 · He et al. (2016), ResNet · Vaswani et al. (2017), Transformer · Chen y Guestrin (2016), XGBoost · Breiman (2001), Random Forests · González y Woods, *Digital Image Processing* 4.ª ed.
