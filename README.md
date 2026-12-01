# CHROMA

**Análisis de patrones de textura y cobertura compatibles con cultivos de coca en imágenes satelitales y aéreas, con procesamiento digital de imágenes, aprendizaje automático y una aplicación de revisión humana.**

Proyecto final · *Procesamiento Digital de Imágenes* · Universidad Distrital Francisco José de Caldas · Bogotá · 2026
Helmut Chaparro Sandoval · Diego Alejandro Molano Bayona · Daniel Andrés López Parra

[![Python](https://img.shields.io/badge/Python-3.12-3776AB)](#instalación-y-uso)
[![TypeScript](https://img.shields.io/badge/TypeScript-React%2019-3178C6)](#la-aplicación-web)
[![Pruebas](https://img.shields.io/badge/pruebas-53%20pasan-2EA44F)](#calidad-y-verificación)
[![Estado](https://img.shields.io/badge/estado-entrega%20final-2EA44F)](#resultados)

> ### Alcance: qué afirma y qué no afirma este proyecto
> - A 10 m (Sentinel-2) **el sensor no identifica la planta**; en la imagen aérea de ~0,6 m se ve la **textura y la forma** del lote, no la especie.
> - Las clases que el sistema predice son **texturas visuales** definidas por fotointerpretación del equipo. La clase «textura fina y apretada» es un
>   **patrón compatible con coca, candidato a revisión**; también puede ser yuca, maíz o rastrojo. **No es una identificación ni una acusación.**
> - En las ventanas de control (municipios presuntamente sin coca en el censo) **también aparece esa textura**: la clase **no es específica de coca**. Las áreas que la
>   aplicación muestra para ella **no son hectáreas de coca**.
> - La referencia son **lecturas visuales de tres personas** (κ ≈ 0,37 entre ellas), **sin verdad de campo**. Ver [Limitaciones](#limitaciones).
>
> **Aplicación:** https://helmut-chs--pdi-coca.us-east.modal.run · **Artículo, diapositivas y guía de estudio:** `docs/` (los PDF se generan con los scripts de cada carpeta).

---

## Contenido
1. [Qué hace](#qué-hace) · 2. [Arquitectura](#arquitectura) · 3. [Datos y fuentes](#datos-y-fuentes) · 4. [Pipeline de procesamiento](#pipeline-de-procesamiento-22-etapas)
5. [Patrones de textura](#patrones-de-textura-en-alta-resolución) · 6. [Modelos y evaluación](#modelos-y-evaluación) · 7. [Etiquetado colaborativo](#etiquetado-colaborativo)
8. [La aplicación web](#la-aplicación-web) · 9. [Resultados](#resultados) · 10. [Instalación y uso](#instalación-y-uso)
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

- **Muestra estratificada** de 1.488 lotes en 8 ventanas (capa 1 × banda del índice), con peso de muestreo por objeto.
- **Cola doble:** cada lote necesita dos lecturas de personas distintas (tres en un núcleo común de 40 lotes por ventana nueva); las zonas nuevas se sirven primero. Los lotes con lecturas discordantes quedan «incierto» y se excluyen del entrenamiento; un modo **arbitraje** permite fijar una clase conjunta.
- **Lectura ciega al modelo**: no se muestra ningún índice ni predicción. Mapa doble sincronizado: Sentinel-2 2024 (falso color) y Esri.
- **Clases visuales**, no de especie: ordenado y uniforme · abierto liso · copas grandes mezcladas · textura fina y apretada · incierto · no es lote.
- **Guía visual integrada** (tecla G) con ejemplos reales fuera de la muestra y regla de escala.
- Acceso protegido con clave; las etiquetas se guardan al instante en un almacén persistente de Modal, con copia local. **κ de Cohen por parejas de anotadores** en vivo (y agrupado).
- Modo **revisión** (referencias a la vista) separado del modo **ciego**: las revisiones no entran en el κ ni en la exactitud.

## La aplicación web

React 19 · TypeScript estricto · Tailwind 4 · MapLibre. Once pestañas, modo exposición (recorrido guiado de 9 pasos), modo presentación, tema claro/oscuro, enlaces profundos, paleta de comandos (Ctrl+K), estados de carga/vacío/error en todo dato remoto.

| Pestaña | Contenido |
|---|---|
| **Resumen** | Portada: qué es, flujo en seis bloques, estudio en cifras, qué funcionó y qué no, límites |
| **Proceso** | Las 22 etapas con cortina antes/después, fórmulas, histogramas y, por etapa, por qué existe, parámetros con su razón, código y pregunta típica |
| **Capas** | Mapa con todas las capas, leyendas y opacidad |
| **Zonas** | Calor, polígonos candidatos, núcleos y ficha por lote |
| **Predios** | Catastro por señal o rango de tamaño; cobertura catastral explícita |
| **Modelos** | Comparación con IC95, matrices, calibración, ablación, hipótesis, áreas |
| **Patrones** | Grupos, prototipos, pruebas de representación, revisión de raros y validación |
| **Etiquetado** | Herramienta de anotación a ciegas con guía visual y progreso del equipo |
| **Movimiento** | Reproducción 2018–2025, pérdida de bosque, cambio del embedding y serie del censo |
| **En vivo** | Análisis completo de una coordenada (≥ 2 km) en un contenedor de Modal, con avance por pasos; cuatro zonas de demostración preparadas |
| **Validación** | Acuerdo entre personas, prueba externa del modelo congelado, región fuera, «textura fina» frente al resto, alternativas y límites |

## Resultados

> Cifras del reentrenamiento final (2026-12-01): **2.908 lecturas a ciegas** de 3 personas sobre 1.488 lotes. Las regenera `scripts/actualizar_readme.py` desde los artefactos; la pestaña **Validación** de la aplicación muestra las mismas cifras.

**Lo que funcionó**

- **Como lista priorizada.** En la prueba externa (4 ventanas que el modelo congelado nunca vio), entre los 10 lotes con mayor puntaje de «textura fina» hay 9 con esa lectura humana (90,0 %), frente a una base de 31,2 %; entre los 50 primeros, 58,0 % (1,9 veces la base).
- **«Textura fina» frente al resto, con región fuera** (943 lotes): AUC medio 0,81 con regresión logística, 0,78 con XGBoost y 0,77 con solo 15 rasgos estables entre regiones; el mínimo por región es 0,71 (Catatumbo). La señal que se transfiere es el grano de la textura.
- **Correspondencia con plantilla de copas**: la densidad de copas por hectárea, por sí sola, da AUC medio 0,74 (sobre 0,5 en 7 de 8 ventanas; bajo 0,5 en Control C).
- **Dentro de las ventanas de ajuste** (validación anidada por bloques de 1 km, 943 lotes): F1 macro 0,66 (IC 95 % 0,62–0,70), exactitud 0,74 frente a 0,50 de la clase más frecuente.

**Lo que no**

- **Cuatro clases en ventanas nuevas.** El modelo congelado v0 (entrenado con Catatumbo A, Catatumbo B, Putumayo A, Control A) logra F1 macro 0,43 (IC 0,38–0,48) y exactitud 0,58 frente a 0,56 de la trivial; supera la trivial solo en 2 de 4 ventanas (Control C, Nariño A). Brecha de generalización: F1 0,56 en ajuste → 0,43 en prueba.
- **Acuerdo entre personas**: κ = 0,37 (55,4 % de acuerdo en 1584 pares). La referencia es la lectura visual del equipo, sin verdad de terreno.
- **Alternativas descartadas** con los mismos datos: Fenología (35 rasgos de la serie temporal); Embeddings ResNet-50 (ImageNet) de la imagen de 0,6 m; Normalización de rasgos por ventana; AmazonCRIME (detector externo de «cultivos ilícitos»).

**Prueba externa por ventana** (modelo congelado v0; ninguna de estas ventanas se usó para entrenar):

| Ventana | Lotes | F1 macro | Exactitud | Clase más frecuente |
|---|---|---|---|---|
| Cauca A | 175 | 0,42 | 0,54 | 0,57 |
| Control B | 200 | 0,32 | 0,74 | 0,77 |
| Control C | 106 | 0,37 | 0,42 | 0,36 |
| Nariño A | 180 | 0,35 | 0,56 | 0,48 |

**Región fuera** (cada región se predice con un modelo que no vio ninguna de sus ventanas; 943 lotes):

| Región | Lotes | F1 macro (XGBoost) | Exactitud | Clase más frecuente | AUC textura fina (logística) |
|---|---|---|---|---|---|
| Catatumbo | 154 | 0,42 | 0,70 | 0,68 | 0,71 |
| Cauca | 175 | 0,54 | 0,72 | 0,57 | 0,84 |
| Controles (4) | 372 | 0,42 | 0,62 | 0,58 | 0,79 |
| Nariño | 180 | 0,40 | 0,71 | 0,48 | 0,84 |
| Putumayo | 62 | 0,31 | 0,79 | 0,76 | 0,85 |

F1 macro medio por región: bosque aleatorio 0,380 · XGBoost 0,417 · ensamble 0,402.

**Comparación de modelos dentro de las ventanas** (validación cruzada por bloques de 1 km; el mejor se elige por F1 macro):

| Modelo | F1 macro | Exactitud | κ |
|---|---|---|---|
| Reglas (índice heurístico) | 0,22 | 0,51 | 0,04 |
| Bosque aleatorio (elegido) | 0,67 | 0,73 | 0,57 |
| XGBoost | 0,66 | 0,74 | 0,57 |
| Perceptrón multicapa | 0,63 | 0,72 | 0,53 |
| ResNet-18 por transferencia | 0,47 | 0,53 | 0,27 |
| Transformer temporal | 0,41 | 0,44 | 0,21 |
| Ensamble (RF + XGBoost + MLP) | 0,67 | 0,74 | 0,57 |

El índice heurístico del ciclo 0 no tiene habilidad (exactitud 0,51 frente a 0,50, p = 0,49). La textura fina es más frecuente en las ventanas con coca en el censo que en los controles (270/571 frente a 64/372; razón de momios 4,3), pero también aparece en los controles: **no es una clase específica de coca**.

Todas las alternativas probadas, con su resultado y veredicto, están en la pestaña **Validación** y en `runs/c1/panel_validacion.json`.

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

- **53 pruebas** automáticas: control cruzado scikit-image ↔ OpenCV, malla UTM, fusión de regiones, estimador de áreas, calibración, κ de Cohen, rasgos de textura (hileras frente a ruido), plantilla de copas, fenología, región fuera, métricas ponderadas, cola doble, arbitraje y demostración en vivo.
- **Prueba de humo en navegador** (Edge sin interfaz, protocolo DevTools): recorre cada pestaña y falla ante **cualquier error de consola**; 69 casos (incluidos el modo exposición y la demostración en vivo).
- Los tipos de la interfaz se **generan** desde el esquema del backend; sin `any`.
- El servidor se prueba con las librerías pesadas bloqueadas, como en la imagen de Modal.
- Los recortes de Esri y las corridas con etiquetas sintéticas **nunca** se versionan ni se publican (el comando de publicación los rechaza).

## Limitaciones

- **Referencia humana ruidosa.** Tres personas, κ ≈ 0,37 entre ellas; nadie del equipo ha visto coca en campo. Los lotes discordantes se excluyen, lo que deja en la evaluación los casos más fáciles de leer.
- **Referencia por fotointerpretación**, sin verdad de campo. «Textura fina» no equivale a coca (aparece en el control).
- **Muestra pequeña**: los intervalos son anchos y el ganador entre modelos puede cambiar con unas decenas de etiquetas.
- **Transferencia parcial entre regiones**: la tarea binaria se transfiere (AUC ≈ 0,8 con región fuera), las cuatro clases no superan de forma consistente a la clase más frecuente en ventanas nuevas.
- **Controles presuntos**: falta confirmar 0 ha de coca en el censo para Sabana de Torres, Pitalito y Villanueva.
- **Parámetros sin calibrar**: la mayoría son valores convencionales (lo dice la guía por etapa); el filtro de Lee y los índices NDRE, SAVI y EVI se calculan y se muestran, pero no alimentan las etapas siguientes.
- **Imagen de Esri** de fecha variable (puede no coincidir con 2024); no hay imagen más allá del nivel 18.
- **Catastro desigual**: 100 % en Catatumbo A, 28 % en Catatumbo B, 11 % en Putumayo A. **OpenStreetMap** casi vacío en las zonas cocaleras.
- **2018** tiene pocas escenas Sentinel-2 L2A y se marca como poco confiable.
- El **índice heurístico del ciclo 0** no tiene habilidad frente al criterio humano; se conserva solo como línea de base.

## Uso responsable y licencias

La salida es un **candidato a revisión**, no una acusación contra personas ni predios. Se publican polígonos y agregados como producto de investigación; no se cruzan con datos de propietarios.
Las imágenes de Esri se usan para interpretar y no se redistribuyen. **Atribuciones:** Copernicus Sentinel (ESA) · AlphaEarth Foundations (Google y Google DeepMind, CC-BY 4.0) · Hansen/UMD/Google/USGS/NASA · Dynamic World · ESA WorldCover · Catastro IGAC (CC BY-SA 4.0:
los derivados del catastro heredan la licencia) · OpenStreetMap (ODbL) · Imagen © Esri, Maxar, Earthstar Geographics.

Referencias principales: Olofsson et al. (2014), *Remote Sensing of Environment* 148 · Roberts et al. (2017), *Ecography* 40 · He et al. (2016), ResNet · Vaswani et al. (2017), Transformer · Chen y Guestrin (2016), XGBoost · Breiman (2001), Random Forests · González y Woods, *Digital Image Processing* 4.ª ed.
