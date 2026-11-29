# Plan maestro — Detección de patrones compatibles con cultivos de coca en imágenes satelitales

**Proyecto final · Procesamiento Digital de Imágenes · U. Distrital**
Equipo: Helmut Chaparro · Diego Molano · Daniel López
Fecha del plan: domingo 29-nov-2026 · **Sustentación: martes 1-dic o viernes 4-dic, sin confirmar**

Estrategia de fecha: se construye hasta un **punto de congelación presentable el lunes 30 a las 22:00** (sirve para el martes). Si la sustentación resulta ser el viernes, se sigue con los ciclos de extensión sin rehacer nada.

Insumos: `CHROME/Propuesta_PDI_2026_v3 (2).pdf` (propuesta vigente) y `CHROME/Parcelación publicación (1).pdf` (temario). Todo se construye desde cero; no se reutiliza ningún intento anterior.

---

## 0. Lo que cambia respecto a la propuesta v3

La propuesta v3 es metodológicamente buena y se conserva como columna vertebral (dos capas, clase «incierto», validación por región, ablación, áreas con intervalo). Lo que este plan ajusta:

| Tema | Propuesta v3 | Este plan | Por qué |
|---|---|---|---|
| Tiempo | 16 semanas | **48–120 h, en ciclos** | La sustentación es esta semana |
| Etiquetas | 1.800 objetos fotointerpretados | 450–600 objetos + etiquetas débiles + recuperación por similitud | 1.800 no caben; se compensa con embeddings preentrenados que necesitan pocas etiquetas |
| Datos | Google Earth Engine | **Planetary Computer y archivos directos** como motor principal; Earth Engine como enriquecimiento | Probado hoy sin cuenta; la cuenta de GEE aún no tiene proyecto registrado (sección 14) |
| Control cruzado | MATLAB | **Solo Python:** scikit-image ↔ OpenCV sobre el mismo recorte | Sin dependencia de licencia |
| Publicación | Solo agregados | **Polígonos de lote publicados**, como producto de investigación | Decisión del equipo (sección 12) |
| Modelos | Reglas, RF, XGBoost, MLP, ResNet-18 | Los mismos cinco **+ embeddings de modelo fundacional + transformer temporal + grafo** | Pediste DL/transformers/grafos; además son lo que da resultados con pocas etiquetas |
| Cómputo | PC sin GPU | RTX 3050 local + **Modal** (ingesta paralela y GPU) | Velocidad |
| Entregable | Script + informe | **Aplicación web** con etapas, mapas de calor, polígonos, predios y línea de tiempo satelital | Lo que pediste |
| Salidas nuevas | — | Mapa de calor, poligonización con agrupación en núcleos, cruce con predios, índice de propensión a ocultamiento, pestaña temporal | Lo que pediste |

**Límite que no cambia y que hay que decir en la sustentación:** Sentinel-2 a 10 m no identifica la planta. No existe un conjunto abierto de polígonos de lote de coca (lo busqué hoy: no hay nada nuevo 2025–2026; la grilla de densidad de SIMCI no aparece como descarga abierta). El producto es **«patrón compatible con coca, candidato a revisión»**, con probabilidad calibrada e incertidumbre. Un sistema que afirme más que eso sin verdad de campo no se puede defender ante un jurado.

---

## 1. Qué produce el sistema

1. **Capa 1 — terreno:** bosque / parcela estructurada / mosaico no estructurado / sin vegetación o agua.
2. **Capa 2 — patrón:** bloque homogéneo / cultivo mixto denso / mosaico pequeño compatible con coca / incierto, con probabilidad calibrada por objeto y por píxel.
3. **Mapa de calor** de probabilidad «compatible», a 10 m y agregado en celdas de 1 km (comparable con la densidad que publica SIMCI).
4. **Polígonos de lote candidato**, con área, forma, probabilidad y evidencia (qué rasgos pesaron).
5. **Núcleos:** agrupación de lotes en *aislado / agrupación / núcleo denso* mediante un grafo de vecindad.
6. **Índice de propensión a ocultamiento:** claros pequeños encerrados en bosque, lejos de vías, con pérdida reciente de bosque. Es un mapa de *dónde mirar*, no de *qué hay*.
7. **Predios:** polígonos catastrales (IGAC) clasificados por rango de tamaño, con resumen por predio: sin señal / un lote / varios lotes / parte de un núcleo. Donde no hay catastro formado, se usan las unidades que entrega la segmentación.
8. **Línea de tiempo satelital 2017–2025:** compuestos anuales, pérdida de bosque, cambio en el embedding y serie municipal de hectáreas del censo.
9. **Trazabilidad de etapas:** cada paso del pipeline deja imagen, parámetros y tiempo, y la app los muestra.
10. **Evaluación:** matrices, F1 por clase, kappa, IoU, calibración, generalización entre regiones, ablación, áreas con intervalo (Olofsson).

---

## 2. Estrategia de etiquetas (el punto crítico)

Cuatro fuentes, de la más rápida a la más sólida. Se usan todas; ninguna sola basta.

| # | Fuente | Qué da | Costo | Riesgo |
|---|---|---|---|---|
| A | **Recuperación por similitud** sobre embeddings AlphaEarth: se marcan 10–20 lotes que el equipo interpreta con confianza en imagen de muy alta resolución, y se buscan píxeles con embedding parecido | Mapa de calor **hoy mismo**, sin entrenar | Minutos | Sesgo hacia los ejemplos elegidos |
| B | **Fotointerpretación** con herramienta propia de etiquetado dentro de la app (falso color S2 + base de muy alta resolución, teclas 1–4) | Referencia para entrenar y evaluar | ~10–15 s por objeto; 150–200 por ventana × 3 ventanas | Acuerdo entre anotadores; se mide kappa con 20 % de doble lectura |
| C | **Etiqueta débil por celda:** mapa de densidad del informe SIMCI georreferenciado (ORB/puntos de control + homografía + segmentación por color de la leyenda) | Prior de 1 km para muestreo, y verificación agregada | 1–2 h | Es una figura, no un dato: sirve para ordenar, no para medir exactitud |
| D | **Aprendizaje activo:** el modelo ordena objetos por entropía y el equipo etiqueta los más dudosos | Más rendimiento por etiqueta | Continuo | Ninguno relevante |

Negativos (lo que **no** es coca): objetos del mismo paisaje etiquetados en B, más capas de cultivos lícitos (palma, cacao, café, pasto) de las fuentes de la sección 3.

La muestra a etiquetar se genera en el Ciclo 1: estratificada por clase de la capa 1 y por tamaño, con peso de muestreo guardado por objeto (lo exige la estimación de áreas).

Además se escribe hoy a SIMCI/UNODC y a los autores de las tesis [5] y [6] pidiendo polígonos o grilla. No se cuenta con la respuesta.

---

## 3. Fuentes de datos

Estado: ✅ verificado hoy · 🔁 ya usado por ti en otro proyecto · ⚠️ falta verificar acceso antes de depender de ello.

**Dos vías de acceso, una interfaz.** `coca.ingesta` expone la misma función (`cubo(ventana, año)`) con dos motores:
- **Earth Engine — motor para ventanas en este equipo.** Probado con el proyecto `project-a8371d13-7bd3-4cd4-9e2`: conexión correcta; una ventana de 5 km baja en ~3 s. Responden Sentinel-2 (75 escenas en 2024), Sentinel-1 (59), Cloud Score+, Dynamic World, embeddings AlphaEarth 2017–2025, Hansen 2024, WorldCover, DEM y MapBiomas Colombia. Pendiente: los identificadores exactos de Forest Data Partnership (la carpeta no se deja listar).
- **Planetary Computer / COG directos — motor para Modal y respaldo.** Probado sin cuenta: Sentinel-2, Sentinel-1 RTC, DEM y embeddings. Se usa para la inferencia a escala municipal (en Modal no están las credenciales personales de GEE) y si GEE falla o agota cuota.

Los dos motores entregan el mismo cubo; una prueba compara ambos sobre la misma ventana para detectar diferencias de recorte o escala.

### 3.1 Imagen y derivados

| Fuente | Resolución | Acceso | Uso | Estado |
|---|---|---|---|---|
| Sentinel-2 L2A | 10–20 m, 5 días | GEE `COPERNICUS/S2_SR_HARMONIZED` · PC `sentinel-2-l2a` | Entrada óptica; compuestos bimestrales 2024 y anuales para la línea de tiempo | 🔁 |
| Máscara de nubes | 10 m | GEE `GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED` (mejor que SCL) · SCL como respaldo | Compuestos limpios en zona muy nubosa | ⚠️ |
| Sentinel-1 GRD | 10 m | GEE `COPERNICUS/S1_GRD` (ya calibrado y ortorrectificado) · PC `sentinel-1-rtc` | Radar VV/VH: estructura del dosel, funciona con nubes | ⚠️ |
| Copernicus DEM GLO-30 | 30 m | GEE `COPERNICUS/DEM/GLO30` · PC `cop-dem-glo-30` | Pendiente, elevación | 🔁 |
| Landsat C2 L2 | 30 m, desde 1984 | GEE `LANDSAT/*/C02/T1_L2` | Línea de tiempo larga (macro) | ⚠️ |
| **AlphaEarth Satellite Embedding V1** | 10 m, 64 dimensiones, anual 2017–2025 | GEE `GOOGLE/SATELLITE_EMBEDDING/V1/ANNUAL` · COG en Source Cooperative `tge-labs/aef` (sin cuenta); CC-BY 4.0 | Rasgos profundos sin entrenar; similitud; detección de cambio | ✅ (confirmar que 2025 está cargado) |
| TESSERA embeddings | 10 m, 128 dim., 2024 | `pip install geotessera` | Segundo embedding para comparar | ✅ existe; ⚠️ revisar cobertura con `geotessera coverage` |
| Hansen Global Forest Change | 30 m | GEE `UMD/hansen/global_forest_change_*` | Pérdida de bosque por año; distancia a deforestación reciente | ⚠️ confirmar versión vigente |
| ESA WorldCover 2021 | 10 m | GEE `ESA/WorldCover/v200` | Control externo de la capa 1 | ⚠️ |
| Dynamic World | 10 m, casi tiempo real | GEE `GOOGLE/DYNAMICWORLD/V1` | Control externo; probabilidad de cultivo/árboles/pasto por fecha | ⚠️ |
| Forest Data Partnership (cacao, café, palma, caucho) | 10 m | GEE, colección `forestdatapartnership` | **Confusores lícitos**: probabilidad de cada cultivo por píxel | ⚠️ confirmar identificadores |
| MapBiomas Colombia | 30 m, anual | GEE (activo público de MapBiomas) o GeoTIFF | Control externo; pastos/agricultura; serie histórica | ⚠️ |
| Base de muy alta resolución (Esri World Imagery, Google Earth Pro) | <1 m | Visualización | Fotointerpretación y recortes para Fourier. **No entra como rasgo ni se redistribuye** | ✅ |
| SEN2SR (ESA OpenSR) | 10 m → 2,5 m | `pip install sen2sr`, pesos en Hugging Face | Realce para visualización y afinado de linderos | ✅ existe; opcional |

### 3.2 Referencia y contexto

| Fuente | Acceso | Uso | Estado |
|---|---|---|---|
| Censo SIMCI 2024 (informe UNODC, publicado jun-2026) | PDF | Cifras, mapa de densidad (fuente C), claves de interpretación | ✅ |
| Serie municipal de hectáreas de coca (Observatorio de Drogas de Colombia) | Portal ODC | Elección de ventanas, gráfico temporal, correlación de rangos | ⚠️ no encontré un endpoint de descarga; puede requerir bajar tablas a mano |
| Grilla SIMCI de 1 km / polígonos de lote | Solicitud a UNODC | Ideal como referencia | ⚠️ no es abierta; un documento de SINCHI indica que UNODC autoriza el uso caso a caso |
| **Catastro IGAC (R_TERRENO)** | ArcGIS FeatureServer, CC BY-SA 4.0 | Predios y rangos de tamaño | 🔁 `LEAD-ASPIRE-CAFE/demo/seed/01_descargar_catastro.py` ya lo descarga paginado |
| Frontera agrícola (UPRA/SIPRA) · RUNAP, resguardos, Ley 2.ª | Descarga vector | Contexto y prior | ⚠️ |
| Vías y ríos (OpenStreetMap) | Geofabrik / Overpass | Distancia a acceso → índice de ocultamiento | ⚠️ |
| Límites municipales y veredales (DANE MGN) | Descarga | Agregación | ⚠️ |
| Sample Earth 2026 CO-GH (CIAT) | Source Cooperative | Negativos lícitos (café, cacao, arbóreos) | ⚠️ revisar leyenda |
| Mapa de cultivos arbóreos de Suramérica 2026 (arXiv 2602.17372) | Por confirmar | Confusores: palma, cacao, café | ⚠️ |
| Fields of The World (FTW) · Delineate Anything | Pesos abiertos (`ftw-tools`, TorchGeo) | Delimitación de linderos preentrenada | ✅ existen; ⚠️ rinden peor en lote pequeño irregular |
| Etiquetas de las tesis [5] y [6] | Solicitud | Referencia adicional | ⚠️ no garantizado |

**Regla:** nada marcado ⚠️ bloquea el Ciclo 0. Cada ⚠️ se resuelve en una tarea de 15 minutos con plan B escrito.

---

## 4. Arquitectura

```
                 ┌───────────────────────── Modal (nube) ─────────────────────────┐
                 │  ingesta paralela por tesela (CPU ×N)   entrenamiento GPU      │
                 │  inferencia a escala municipal          Volume: caché de datos │
                 └───────────────▲───────────────────────────────┬────────────────┘
                                 │ misma CLI, flag --remoto      │ artefactos
┌──────────┐   ┌─────────┐   ┌───┴─────┐   ┌──────────┐   ┌──────▼─────┐   ┌──────────────┐
│ Ventana  │──▶│ Ingesta │──▶│  PDI    │──▶│ Objetos  │──▶│  Modelos   │──▶│ Posproceso   │
│ lon,lat, │   │ STAC →  │   │ clásico │   │ y rasgos │   │ ML / DL /  │   │ calor, polí- │
│ km, año  │   │ cubo    │   │ (etapas)│   │ + grafo  │   │ grafo      │   │ gonos, pre-  │
└──────────┘   └─────────┘   └─────────┘   └──────────┘   └────────────┘   │ dios, áreas  │
                                                                           └──────┬───────┘
        runs/<ciclo>/<ventana>/<etapa>/{*.tif COG, *.parquet, vista.png, meta.json}│
                                                                                  ▼
                         FastAPI + TiTiler  ──▶  App web (React + MapLibre + deck.gl)
```

Principios de diseño:

- **Una ventana = una unidad de trabajo.** `coca run --lon -72.73 --lat 8.64 --km 5 --anio 2024`. Mover la ventana no toca código (así lo promete la propuesta).
- **Etapas puras y cacheadas.** Cada etapa lee artefactos, escribe artefactos y un `meta.json` (parámetros, hash de entradas, duración, vista previa). Si la entrada no cambió, no se recalcula. La app solo lee esos artefactos: mostrar «las etapas aplicadas» sale gratis.
- **Presupuesto por ciclo.** Un parámetro `--presupuesto S|M|L|XL` controla número de ventanas, tamaño, pasos temporales, modelo y épocas. Siempre hay un resultado completo de extremo a extremo; cada ciclo lo mejora.
- **Local y remoto con el mismo código.** Las funciones de etapa son Python normal; Modal solo las envuelve.
- **Formatos abiertos:** ráster en COG, cubos en Zarr, vectores en GeoParquet, catálogo en DuckDB, teselas en PMTiles.
- **Datos fuera de OneDrive.** El Escritorio está sincronizado; gigas de ráster y un `.venv` ahí degradan todo. Código en el repo; datos en `C:\datos\pdi-coca` (variable `COCA_DATA`).

### 4.1 Stack

| Capa | Elección | Nota |
|---|---|---|
| Lenguaje núcleo | **Python 3.12 + uv** | Ya instalado. Todo el ecosistema geoespacial y de DL está aquí |
| Datos | `earthengine-api`, `xee`, `pystac-client`, `planetary-computer`, `odc-stac`, `xarray`, `rioxarray`, `rasterio`, `dask`, `geopandas`, `shapely`, `duckdb` | |
| PDI clásico | `scikit-image`, `opencv-python`, `scipy.ndimage` | Dos implementaciones independientes: el control cruzado (antes MATLAB) compara ambas sobre un recorte de 512×512 y exige diferencia < 10⁻⁴ en NDVI medio y concordancia de máscaras |
| ML | `scikit-learn`, `xgboost`, `lightgbm` | |
| DL | `torch`, `torchgeo`, `timm`, `segmentation-models-pytorch`, `terratorch` (modelos fundacionales), `torch-geometric` (grafo, opcional) | |
| Orquestación | `typer` (CLI), `pydantic-settings` (config), manifiestos JSON por corrida | Sin Airflow ni MLflow: no hay tiempo que lo justifique |
| Nube | **Modal** (principal) · Azure for Students (alojar la demo, opcional) | `uv tool install modal`; el token ya está en `~/.modal.toml` |
| API | `fastapi` + `titiler` (teselas dinámicas de COG) | |
| Interfaz | **React 19 + Vite + TypeScript estricto**, Tailwind + shadcn/ui (Radix), MapLibre GL, deck.gl, TanStack Query, Zustand, Motion, Observable Plot | Detalle y criterios de calidad en la sección 8. pnpm y Node ya instalados |
| Publicación | Sitio estático + **PMTiles** (vectores) + **COG** (ráster) en almacenamiento de objetos | La versión pública no necesita servidor: el navegador lee teselas por rangos HTTP |
| Rust | **Opcional**: empaquetar la app como escritorio con Tauri; servidor de teselas `martin` | No acelera nada crítico; NumPy/OpenCV ya son C. Solo si sobra tiempo |
| Calidad | `ruff`, `pytest` con una ventana sintética pequeña, semillas fijas | |

Sobre Rust/C++: lo honesto es que aquí no aportan velocidad real — los cuellos de botella son descarga de datos y GPU, no bucles en Python. Se usan donde sí suman (Tauri para un `.exe` presentable), no por tenerlos.

### 4.2 Estructura del repositorio

```
PDI-COCA/
├── PLAN.md
├── pyproject.toml · uv.lock · .env.example
├── config/
│   ├── ventanas.yaml          # ventanas con nombre: catatumbo_a, putumayo_a, …
│   ├── presupuestos.yaml      # S / M / L / XL
│   └── clases.yaml            # leyenda capa 1 y capa 2
├── src/coca/
│   ├── cli.py
│   ├── ingesta/     stac.py · compuestos.py · radar.py · embeddings.py · contexto.py · catastro.py
│   ├── pdi/         realce.py · filtros.py · indices.py · umbral.py · bordes.py · morfologia.py
│   │                fourier.py · textura.py · hough.py · registro.py · desmezcla.py
│   ├── objetos/     segmentar.py · rasgos.py · grafo.py · poligonizar.py
│   ├── modelos/     reglas.py · arboles.py · mlp.py · resnet.py · transformer_temporal.py
│   │                unet.py · gnn.py · similitud.py · calibrar.py
│   ├── evaluar/     particion.py · metricas.py · areas_olofsson.py · ablacion.py · activo.py
│   ├── salidas/     calor.py · nucleos.py · ocultamiento.py · predios.py · linea_tiempo.py
│   ├── etapas.py    # registro de etapas, caché, meta.json
│   └── remoto/      modal_app.py
├── api/             main.py (FastAPI + TiTiler)
├── web/             app React
├── informe/         LaTeX + figuras generadas desde runs/
└── tests/
```

---

## 5. Pipeline, etapa por etapa, y su relación con el temario

Cada fila es una etapa visible en la app (pestaña «Proceso»), con imagen antes/después.

| # | Etapa | Técnica | Semana del temario |
|---|---|---|---|
| 1 | Adquisición | Bandas de Sentinel-2 (resolución espacial, espectral, radiométrica de 12 bits), radar; máscara de nubes SCL | 1–3: formación de imagen, sensores, resolución, ruido, rango dinámico |
| 2 | Compuestos | Mediana temporal por píxel (filtro no lineal en el eje del tiempo); 6 bimestres | 6–7 |
| 3 | Remuestreo 20 → 10 m | Interpolación bilineal; se muestra el aliasing al submuestrear sin filtro previo | 10: muestreo y aliasing |
| 4 | Realce para pantalla | Estiramiento por percentiles, gamma, CLAHE, falso color 8-4-3. **Solo visual**; los índices usan reflectancia intacta | 3, 6: color, operaciones de punto |
| 5 | Reducción de ruido | Mediana 3×3, gaussiano σ=1, bilateral; filtro de Lee para el moteado del radar | 7: convolución, filtros lineales y no lineales |
| 6 | Índices | NDVI, NDWI, NDMI, SAVI, EVI, NDRE; estadísticas temporales (media, amplitud, mínimo) | 6 |
| 7 | Registro | Correlación de fase (Fourier) para verificar alineación entre fechas y entre óptico y radar; ORB + RANSAC + homografía para alinear recortes de muy alta resolución y georreferenciar el mapa de densidad de SIMCI | 8, 12, 13 |
| 8 | Umbralización | Otsu y umbral adaptativo sobre NDVI medio; agua con NDWI | 4 |
| 9 | Bordes | Sobel (magnitud y dirección), Canny sobre NDVI suavizado, gradiente multibanda | 11 |
| 10 | Morfología | Apertura y cierre (disco r=2), eliminación de objetos < 0,25 ha, relleno de huecos, **top-hat y «huecos en el bosque»** para claros encerrados | 10 |
| 11 | Segmentación en objetos | Cuenca (*watershed*) con marcadores sobre el gradiente; alternativa SLIC + fusión por grafo de adyacencia; contraste con FTW preentrenado | 4, 16 |
| 12 | Contornos y polígonos | Seguimiento de contornos, simplificación Douglas-Peucker, vectorización georreferenciada | 11 |
| 13 | Forma | Área, perímetro, compacidad, rectangularidad, excentricidad, solidez, momentos de Hu | 5 |
| 14 | Orientación de linderos | Transformada de Hough; correlación con plantilla de borde recto 15×15 | 8, 12 |
| 15 | Textura | Matriz de coocurrencia (contraste, homogeneidad, energía, correlación); LBP | — (complemento) |
| 16 | Frecuencia | FFT 2D: en muy alta resolución se mide el periodo del surco (~1 m); en Sentinel-2 se demuestra que no es recuperable (Nyquist: 20 m). Filtrado paso bajo/alto en frecuencia | 9 |
| 17 | Desmezcla espectral | Mínimos cuadrados no negativos con tres miembros puros (dosel, suelo, cultivo) | — (complemento) |
| 18 | Clasificación clásica | Reglas → bosque aleatorio → XGBoost | — |
| 19 | Redes | Perceptrón y MLP; CNN (ResNet-18) | 14 |
| 20 | Transferencia | ResNet-18 preentrenada, aumento (giros, volteos); embeddings de modelo fundacional | 15 |
| 21 | Segmentación y detección profundas | U-Net; mapa de probabilidad por píxel; detección de lotes como instancias | 16 |
| 22 | Integración | Calor, núcleos, predios, áreas | 16 |

Las 16 semanas quedan cubiertas con un uso real, no decorativo. Eso es argumento directo de nota.

---

## 6. Modelos

Tres familias, de menor a mayor costo. Todas se evalúan en la misma partición.

### 6.1 Línea de base clásica (propuesta v3, métodos 1–5)
Reglas · bosque aleatorio (200 árboles) · XGBoost (profundidad 6, parada temprana) · MLP (32 unidades) · ResNet-18 por transferencia con parche por objeto (NDVI medio, amplitud NDVI, VH).

### 6.2 Embeddings de modelo fundacional — la apuesta de rendimiento
- **AlphaEarth (64-d):** el vector por píxel ya resume un año de óptico + radar + clima. Uso: (a) similitud coseno con lotes de referencia → mapa de calor inmediato; (b) media y dispersión del embedding por objeto como rasgos extra para RF/XGBoost; (c) sonda lineal y k-vecinos; (d) distancia entre años → mapa de cambio para la línea de tiempo.
- **Por qué:** con 300–600 etiquetas, un clasificador simple sobre un buen embedding suele igualar o superar a una red entrenada desde cero. Esto convierte H3 de la propuesta en una comparación de tres vías: rasgos hechos a mano / embedding / ambos.
- Segundo embedding (TESSERA) solo si la cobertura lo permite; sirve para decir que el resultado no depende de un proveedor.

### 6.3 Transformer temporal — entrenado por nosotros
- Entrada: por píxel u objeto, la secuencia de T pasos (6 bimestres, o 12–24 fechas si el presupuesto sube) × (10 bandas S2 + VV + VH).
- Arquitectura: codificador transformer pequeño (2–4 capas, 64–128 dimensiones, codificación posicional por día del año, token de clase). Decenas de miles de parámetros: entrena en minutos en la RTX 3050.
- Pregunta que responde: H1 — ¿la fenología completa separa mejor que seis estadísticas resumidas?
- Ciclo L/XL: afinar un modelo fundacional abierto (OlmoEarth Tiny/Base, o Prithvi/TerraMind vía TerraTorch) en Modal. En el único benchmark temporal que encontré (un preprint), TESSERA y OlmoEarth lideran; no hay un ganador claro entre modelos, la diferencia típica es 2–5 %. No vale gastar el tiempo eligiendo: se toma el que instale más rápido.

### 6.4 Segmentación por píxel
U-Net (codificador ResNet-34) sobre el cubo de rasgos, entrenada con los objetos etiquetados rasterizados más pseudoetiquetas de alta confianza del mejor clasificador por objeto. Produce el mapa continuo y linderos más finos.

### 6.5 Grafo
- **Grafo de adyacencia de regiones:** nodo = objeto; arista = vecindad o distancia < 100 m; peso = longitud de frontera compartida y similitud espectral.
- **Uso 1 — núcleos:** componentes conexas / DBSCAN sobre los lotes candidatos → *aislado* (1 lote), *agrupación* (2–5 lotes en 500 m), *núcleo* (>5 o densidad > umbral ha/km²). Responde a «si corresponde a una zona con múltiples zonas».
- **Uso 2 — contexto:** propagación de etiquetas (semi-supervisado, `sklearn`) como línea de base; GraphSAGE de 2 capas como versión profunda. Pregunta: ¿saber qué hay alrededor mejora la clase del objeto?
- **Uso 3 — fusión en la segmentación** (etapa 11).

### 6.6 Calibración e incertidumbre
Escalado de temperatura sobre validación; la clase «incierto» se asigna cuando la probabilidad máxima calibrada no supera el umbral. Se reporta la curva cobertura–exactitud y el error de calibración esperado. El mapa de incertidumbre (entropía) es una capa de la app.

### 6.7 Ocultamiento
No es un clasificador: es un índice compuesto, explícito y auditable.
`propensión = claro pequeño (0,25–3 ha) × encerrado en bosque (fracción de borde con bosque) × lejanía a vía/río navegable × pérdida de bosque en los últimos 3 años × pendiente moderada`.
Lo que el sensor **no** ve se declara: cultivo bajo dosel cerrado, intercalado y lotes < 0,25 ha pasan a «incierto», nunca a «ausente».

---

## 7. Evaluación

Se conserva el diseño de la propuesta, a escala reducida:

| Exp. | Qué mide | Mínimo viable (48 h) | Completo (viernes) |
|---|---|---|---|
| E1 | Desempeño local | Validación cruzada por **bloques espaciales** dentro de 1 ventana | 2 ventanas por región |
| E2 | Generalización entre regiones (H2) | Entrenar en Catatumbo, probar en Putumayo | Dejar una región fuera, 3 rotaciones |
| E3 | Curva de aprendizaje / aprendizaje activo | Simulada sobre etiquetas existentes, 5 semillas | Igual + una ronda real |
| E4 | Ablación por familia de rasgos (H1) | 7 familias: espectral, fenología, radar, forma, textura, contexto, **embedding** | Igual |
| E5 | Error por tamaño de lote | 4 rangos | Igual |
| E6 (nuevo) | Rasgos a mano vs. embedding vs. transformer vs. grafo | Tabla única | Igual |

Métricas: matriz de confusión, exactitud, F1 por clase y macro, kappa, IoU, Dice, ECE. Áreas corregidas por la matriz con intervalo del 95 % (Olofsson). Verificación gruesa: correlación de rangos entre área candidata por celda de 1 km y densidad SIMCI georreferenciada; por municipio contra la serie del censo.

**Regla anti-fuga:** nunca se parten píxeles al azar. La unidad de partición es el bloque espacial o la ventana.

---

## 8. La aplicación

### 8.1 Diseño

- **Disposición:** mapa a pantalla completa como lienzo; barra de navegación vertical delgada a la izquierda; panel contextual acoplable a la derecha; barra inferior para la línea de tiempo. Nada tapa el mapa sin poder cerrarse.
- **Sistema visual:** tema oscuro por defecto y claro conmutables, una sola familia tipográfica (Inter; cifras tabulares), escala de espaciado de 4 px, un color de acento. Componentes de shadcn/ui: accesibles por teclado y consistentes sin diseñarlos a mano.
- **Color con criterio:** rampas perceptualmente uniformes y aptas para daltonismo — secuencial para probabilidad, divergente para cambio, categórica fija para las clases (la misma en mapa, leyendas y gráficos). La incertidumbre se muestra con transparencia, no con otro color.
- **Interacción:** cortina deslizante antes/después, opacidad por capa, clic en polígono → ficha con serie temporal, búsqueda por municipio o coordenada, paleta de comandos (Ctrl+K), enlaces profundos (la URL guarda ventana, capas y ciclo: cualquier vista se puede compartir y volver a abrir igual), exportación de la vista a PNG y de la selección a GeoJSON/CSV.
- **Movimiento:** transiciones cortas (150–250 ms) al cambiar de pestaña y al volar entre ventanas; reproducción fluida de la línea de tiempo con precarga de los fotogramas siguientes.

### 8.2 Criterios de calidad («sin errores» como lista verificable)

- TypeScript estricto y tipos de la API **generados** desde el esquema OpenAPI de FastAPI: un cambio en el backend que rompa la interfaz falla al compilar, no en la demo.
- Todo dato remoto tiene sus cuatro estados diseñados: cargando (esqueleto), vacío, error con reintento, listo. Límite de errores por pestaña: una pestaña rota no tumba la app.
- La app solo lee artefactos ya calculados; ninguna interacción dispara cómputo pesado en vivo durante la sustentación.
- Prueba de humo con Playwright que abre cada pestaña, activa cada capa y falla si hay cualquier error en consola. Se corre antes de cada congelación.
- Rendimiento: vectores como teselas (no GeoJSON gigante), ráster como COG con pirámides; objetivo de 60 fps al desplazar en el portátil de la demo.
- **Modo sin conexión para la sustentación:** teselas base y artefactos empaquetados localmente. La demo no depende del wifi del salón.

### 8.3 Pestañas

1. **Resumen** — ventana activa, ciclo, cifras clave (ha candidatas ± intervalo, n.º de lotes, n.º de núcleos), advertencia de alcance.
2. **Proceso** — carrusel de las 22 etapas: antes/después con cortina deslizante, parámetros, histograma, tiempo de cómputo. Es la pestaña que defiende la materia.
3. **Capas** — mapa con interruptores: compuestos, índices, capa 1, capa 2, probabilidad, incertidumbre, controles externos (WorldCover, MapBiomas).
4. **Zonas de interés** — mapa de calor (10 m y hexágonos de 1 km), polígonos de lote con ficha (área, probabilidad, rasgos que pesaron, serie NDVI), núcleos coloreados por tipo, índice de ocultamiento.
5. **Predios** — catastro coloreado por rango de tamaño; al seleccionar: área, % con señal, n.º de lotes, categoría.
6. **Modelos** — tabla comparativa, matrices de confusión, calibración, ablación, curva de aprendizaje, generalización por región.
7. **Etiquetado** — cola ordenada por entropía; falso color + muy alta resolución lado a lado; teclas 1–4; contador por anotador; kappa en vivo. Es a la vez herramienta de trabajo y demostración de aprendizaje activo.
8. **Movimiento satelital** — deslizador 2017–2025 con reproducción: compuesto anual, pérdida de bosque acumulada, cambio de embedding, y a la derecha la serie municipal de hectáreas del censo. Vista macro por región.

Más un selector de **ciclo** (S/M/L/XL) que permite comparar cómo mejoró el resultado entre corridas: el propio proceso iterativo se vuelve parte de la presentación.

Rangos de tamaño de predio (clasificación IGAC): microfundio < 3 ha · minifundio 3–10 · pequeña 10–20 · mediana 20–200 · grande > 200.

---

## 9. Cómputo

| Tarea | Dónde | Estimado |
|---|---|---|
| Ventana 5×5 km: ingesta + PDI + objetos + árboles | Local (Ryzen 5, 12 hilos, 11 GB RAM) | 5–10 min, dominado por descarga |
| MLP, transformer temporal, ResNet-18 con cuerpo fijo | Local (RTX 3050, 6 GB) | Minutos |
| Ingesta de muchas ventanas o de un municipio entero | **Modal**, `map` sobre teselas, 20–50 contenedores CPU | Minutos en vez de horas |
| U-Net, afinado de modelo fundacional | **Modal**, GPU L4/A10G (L40S si hace falta) | 15–60 min por corrida |
| Inferencia a escala municipal (Tibú ≈ 2.700 km² ≈ 27 M píxeles) | Modal | < 30 min |
| Publicar la app y los datos | Azure Storage (sitio estático + PMTiles + COG), con los créditos de estudiante | Centavos al mes; sin servidor que mantener |

Costo esperado en Modal: del orden de **10–30 USD** en total (GPU de gama media ≈ 1 USD/h; verificar tarifas actuales). La RAM local de 11 GB es el límite real: los cubos se procesan por bloques con dask y nunca se carga una ventana > 10×10 km completa en memoria.

Azure: los créditos de estudiante se usan para la publicación. Modal hace todo el cómputo pesado.

---

## 10. Plan de acción por ciclos

Cada ciclo termina con la app funcionando de extremo a extremo y una **etiqueta de versión congelada** (`git tag ciclo-N` + copia de `runs/`). Si un ciclo no se completa, se presenta el anterior.

| Hito | Cuándo | Contiene | Sirve para |
|---|---|---|---|
| **Congelación A** | Lunes 30, 22:00 | Ciclos 0, 1 y 2 | Sustentar el martes |
| Extensión | Martes a jueves | Ciclo 3 y siguientes | Solo si la sustentación es el viernes |
| **Congelación B** | Jueves 3, 22:00 | Todo + informe final | Sustentar el viernes |

Después de cada congelación no se toca la versión presentable: el trabajo nuevo va en otra rama. Dentro del Ciclo 2 las tareas van ordenadas por valor, de modo que cortar a las 22:00 siempre deja algo coherente.

### Ciclo 0 — «algo que mostrar» · hoy domingo, ~4–5 h
Presupuesto S: 1 ventana (`catatumbo_a`, 5×5 km), 2024, sin etiquetas.

| Paso | Tarea | Min |
|---|---|---|
| 0.1 | Repo, `uv`, estructura, config de ventana, carpeta de datos fuera de OneDrive | 20 |
| 0.2 | Ingesta por Earth Engine: compuestos S2 con máscara por píxel (Cloud Score+) + S1 + DEM + Hansen. **Compuerta:** medir fracción válida por periodo y decidir bimestral/trimestral | 40 |
| 0.3 | Embedding AlphaEarth 2024 de la ventana, en caché | 10 |
| 0.4 | Cadena PDI, **10 etapas núcleo**: realce, filtros, índices, Otsu, Canny, morfología, segmentación, contornos, forma, Fourier | 60 |
| 0.5 | Objetos + rasgos + polígonos | 30 |
| 0.6 | Agrupamiento no supervisado del embedding + reglas → primer mapa de calor (sin intervención humana) | 30 |
| 0.7 | API + esqueleto de la app con el sistema de diseño: pestañas Proceso, Capas, Zonas de interés | 75 |

Las 12 etapas restantes (Hough, textura, registro, desmezcla, etc.) y las demás pestañas pasan al Ciclo 1. Prometer las 22 etapas y 4 pestañas pulidas en una noche era la estimación más débil del plan.

**Criterio de salida:** se abre la app, se ve Tibú, se recorren las etapas, hay mapa de calor y polígonos. Sin métricas todavía, y la app lo dice.

### Ciclo 1 — «con números» · lunes mañana y tarde
Presupuesto M: 3 ventanas con coca (Catatumbo ×2, Putumayo ×1) **+ 1 ventana de control** en un municipio con cero coca en el censo y paisaje similar.

- Herramienta de etiquetado servida desde Modal con enlace compartido; los tres integrantes etiquetan 150–200 objetos por ventana (≈ 1,5 h cada uno) con 20 % de doble lectura.
- Ingesta de las 4 ventanas en paralelo en Modal.
- Las 12 etapas PDI restantes y las pestañas Resumen, Predios y Modelos.
- Similitud por embedding con lotes de referencia elegidos dentro de celdas de alta densidad.
- **Tasa de falsas alarmas en la ventana de control**, junto a las demás métricas.
- RF, XGBoost, MLP sobre rasgos + embedding; calibración; clase «incierto».
- E1 (bloques espaciales), E4 (ablación), E5 (tamaño), E6 (tabla comparativa).
- Núcleos por grafo, índice de ocultamiento, catastro y pestaña Predios.
- Pestaña Modelos.

**Criterio de salida:** tabla de métricas real, mapa de calor calibrado, predios y núcleos. **Esto ya es presentable.**

### Ciclo 2 — «profundo» · lunes tarde y noche (Modal) → Congelación A
Presupuesto L. En orden de valor; se corta donde esté a las 22:00.

1. Pestaña Movimiento satelital (compuestos anuales 2017–2025 + Hansen + cambio de embedding).
2. Transformer temporal y ResNet-18 por transferencia → tabla E6.
3. E2: entrenar en Catatumbo → probar en Putumayo.
4. Inferencia sobre todo el municipio de Tibú → calor a 1 km → correlación con densidad SIMCI.
5. Áreas con intervalo (Olofsson). E3: curva de aprendizaje.
6. U-Net con pseudoetiquetas; propagación de etiquetas en grafo.
7. Prueba de humo, modo sin conexión, ensayo de la demo. **Congelar.**

**Criterio de salida:** comparación de modelos, generalización medida, línea de tiempo, app pulida y ensayada.

### Ciclo 3 — «alcance» · martes y miércoles, si hay tiempo
Presupuesto XL.

- Tercera región (Nariño) con etiquetas → E2 completo (dejar una región fuera, tres rotaciones).
- Zonas poco exploradas (p. ej. Guaviare, Cauca, sur de Bolívar) solo con inferencia + índice de ocultamiento.
- Afinado de modelo fundacional; GraphSAGE; segundo embedding; ronda real de aprendizaje activo.
- Publicación: sitio estático + PMTiles + COG, y conjunto de datos descargable (sección 12).

### Ciclo 4 — «acabado» · jueves → Congelación B
- Informe LaTeX con figuras generadas desde `runs/`. Superresolución SEN2SR para la vista. Empaquetado Tauri (opcional). Ensayo final.

### Reparto sugerido (3 personas)
- **A — datos y PDI:** ingesta, etapas 1–17, contraste cruzado entre librerías.
- **B — modelos y evaluación:** sección 6 y 7, Modal.
- **C — app e informe:** interfaz, etiquetado, línea de tiempo, redacción.
- Etiquetado: los tres, en bloque, el lunes temprano. Es el cuello de botella humano y no se puede delegar a una máquina.

---

## 11. Riesgos

| Riesgo | Probabilidad | Respuesta |
|---|---|---|
| Nubosidad impide compuestos bimestrales | Alta en Catatumbo y Pacífico | Compuestos trimestrales; más peso al radar y al embedding (que ya integra el año) |
| Pocas etiquetas → métricas con intervalos anchos | Alta | Reportar intervalos; apoyarse en embedding; fundir «bloque» y «mixto» si el kappa entre anotadores < 0,6 |
| El etiquetado propio se confunde con verdad | Media | Decir siempre «referencia por fotointerpretación»; reportar kappa entre anotadores |
| Earth Engine: cuenta nueva sin proyecto registrado, o cuotas | Media | Registrar el proyecto hoy (paso 0.1); respaldo completo por Planetary Computer |
| La demo falla en vivo (red, proyector) | Media | Modo sin conexión, versión congelada, video de respaldo de 2 min |
| Catastro sin formar en la zona | Alta en zonas cocaleras | Unidades de la segmentación como sustituto; declararlo |
| AlphaEarth 2025 ausente o tesela pesada | Baja | Usar 2024 (es el año del censo); leer por ventana con COG |
| Caída fuerte al cambiar de región | Alta | Es el resultado de H2, no un fallo: se reporta |
| RAM local (11 GB) | Media | Procesar por bloques; ventanas ≤ 10 km; lo grande va a Modal |
| Se va el tiempo en la interfaz | Media | La app lee artefactos; primero pipeline, luego pestañas. Pestañas 1–4 antes que 5–8 |

---

## 12. Publicación del producto de investigación

Se publican los polígonos de lote. Esto reemplaza la sección 6.3 de la propuesta v3, y el informe debe decirlo.

**Qué se publica**

| Producto | Formato | Contenido |
|---|---|---|
| Lotes candidatos | GeoParquet + PMTiles | Geometría, área, clase, **probabilidad calibrada**, incertidumbre, tipo de núcleo, versión del modelo, año |
| Mapas ráster | COG | Probabilidad, incertidumbre, capa 1, capa 2, índice de ocultamiento |
| Agregados | GeoParquet / CSV | Por celda de 1 km, vereda y municipio, con intervalo de confianza |
| Predios | GeoParquet + PMTiles | Rango de tamaño y resumen de señal por predio |
| Etiquetas de referencia | GeoParquet | Objetos fotointerpretados, anotador anonimizado, doble lectura |
| Código y pesos | Repositorio + release | Reproducible con un comando |
| App | Sitio estático | Las mismas pestañas, en solo lectura |

**Cómo se publica, para que sea citable y defendible**

- Cada polígono lleva su probabilidad y su incertidumbre; nunca una etiqueta binaria suelta. El nombre de la clase es «compatible con coca (candidato)» en datos, leyendas y texto.
- Ficha de datos (*datasheet*) y ficha de modelo: cómo se hizo, con qué referencia, desempeño por región y por tamaño de lote, qué no detecta.
- Versionado y DOI (Zenodo) para citarlo. Licencia de datos CC-BY 4.0 y de código MIT o Apache-2.0, compatibles con las fuentes: AlphaEarth (CC-BY 4.0), IGAC (CC BY-SA 4.0 — **los derivados del catastro heredan esa licencia**), Copernicus.
- Las imágenes de muy alta resolución usadas para interpretar no se redistribuyen (no lo permite su licencia); sí las etiquetas derivadas.

**Una decisión que queda a criterio del equipo:** la capa de predios enlaza una señal no verificada con un código predial, que es lo único del conjunto que apunta a un inmueble concreto. Por defecto el plan la publica junto con lo demás. Si prefieren, esa capa puede salir sin el código predial (solo geometría y rango de tamaño) sin perder nada del análisis.

---

## 13. Pendientes que dependen del equipo

1. ~~Registrar un proyecto de Earth Engine~~ — hecho y probado el 29-nov.
2. **Confirmar la fecha** en cuanto se sepa; el plan funciona con cualquiera de las dos.
3. **Bloque de etiquetado** del lunes en la mañana: los tres integrantes, ~1,5 h cada uno.
4. Correos a SIMCI/UNODC y a los autores de las tesis pidiendo datos de referencia.
5. **Autorización explícita antes de publicar** (sitio público, DOI): es irreversible y se hace solo tras la Congelación B.

---

## 14. Auditoría del plan (29-nov, con pruebas ejecutadas desde este equipo)

Ventana de prueba: 5×5 km al noroeste de Tibú (−72,85; 8,75).

### 14.1 Lo que se comprobó que funciona

| Supuesto | Prueba | Resultado |
|---|---|---|
| Hay imagen óptica suficiente | Consulta STAC Sentinel-2, 2024 | 72 escenas; 10–13 por bimestre |
| El radar se lee sin cuenta | Lectura parcial de un archivo Sentinel-1 RTC | 51 escenas en 2024; lectura correcta |
| Embeddings sin Earth Engine | Lectura real de la ventana desde el archivo remoto | 64 bandas × 500 × 500 en 49 s; 0 % enmascarado; vectores de norma 1,000 tras descuantizar; años 2017–2025 presentes |
| Modal operativo | Listado de volúmenes con el token | Perfil activo |
| Catastro IGAC accesible | Conteo en el servicio | Responde; ver falla F5 |
| GPU local | `nvidia-smi` | RTX 3050, 6 GB |

### 14.2 Fallas encontradas y su solución

| # | Falla | Evidencia | Solución incorporada |
|---|---|---|---|
| F1 | Earth Engine no conectaba | La API respondía «proyecto no registrado» porque faltaba indicar el proyecto | **Resuelta:** con `project-a8371d13-7bd3-4cd4-9e2` conecta y baja una ventana en ~3 s (frente a 49 s por archivo directo). GEE es el motor de ventanas; Planetary Computer queda para Modal y como respaldo |
| F2 | El filtro «escenas con nubosidad < 30 %» de la propuesta deja sin datos medio año | Escenas que lo cumplen por bimestre: 3, 2, 2, 4, **0, 0** | No filtrar por escena: enmascarar **por píxel** y usar las 10–13 escenas de cada periodo. Compuerta en el paso 0.2: si la fracción válida < 70 %, fundir en trimestres o semestres. Radar y embedding anual cubren los huecos |
| F3 | La línea de tiempo óptica 2017–2025 no es uniforme | 22 escenas en 2016, 26 en 2017, 73 en 2018 | Compuestos ópticos anuales **2018–2025**; el embedding sí cubre 2017–2025 |
| F4 | Los archivos del embedding vienen invertidos en vertical y cuantizados | La lectura estándar por coordenadas falla; filas crecen hacia el norte | Lector propio con desplazamientos de píxel, volteo y descuantización `((v/127,5)²)·signo(v)`; prueba unitaria que verifica norma ≈ 1 |
| F5 | El catastro es escaso en la zona | 47 predios en la ventana de 25 km² | La pestaña Predios muestra cobertura catastral explícita; donde no hay, usa las unidades de la segmentación y lo dice |
| F6 | **La más seria: validez de las etiquetas.** Nadie del equipo es intérprete certificado; el modelo podría aprender «claro pequeño junto al bosque» y llamarlo coca | Razonamiento, no medición | (a) **Ventanas de control** en municipios con cero coca en el censo y paisaje similar: la tasa de falsas alarmas ahí es una métrica principal. (b) Positivos solo dentro de celdas de alta densidad SIMCI. (c) La clase se define por morfología y así se nombra. Si el modelo dispara igual en la zona de control, se reporta como resultado |
| F7 | El etiquetado necesita a tres personas y la app vivía en un solo equipo | Diseño | La herramienta de etiquetado se sirve desde Modal con enlace compartido; las etiquetas se guardan allí con anotador y hora |
| F8 | La imagen de muy alta resolución puede ser de otro año, y no se puede empaquetar sin conexión | Licencias y fechas variables | Se registra la fecha de la imagen base en cada etiqueta; la referencia principal es el falso color 2024. El modo sin conexión usa de fondo los compuestos propios |
| F9 | Ciclo 0 sobreestimado | 22 etapas + 4 pestañas pulidas en ~5 h | Reducido a 10 etapas y 3 pestañas; el resto pasa al Ciclo 1 |
| F10 | El primer mapa de calor dependía de que alguien marcara lotes esta noche | Diseño | El Ciclo 0 usa agrupamiento no supervisado + reglas; la similitud con lotes de referencia entra en el Ciclo 1 |
| F11 | Con ~500 etiquetas, comparar 8 modelos invita a ver diferencias que son ruido | Estadística | Intervalos por remuestreo (*bootstrap*) en cada métrica; solo se afirma que un modelo gana si los intervalos no se solapan |
| F12 | La U-Net con pseudoetiquetas se evaluaría contra lo que la generó | Diseño | Se evalúa únicamente contra etiquetas humanas de bloques espaciales que nunca vio |
| F13 | El mapa de densidad SIMCI sale de una figura; a 1 km es falsa precisión | Resolución de la figura | Se agrega a 5 km y se usa solo para ordenar el muestreo y para correlación de rangos |
| F14 | La herramienta que genera PMTiles no corre en Windows | — | Se ejecuta en Docker (ya instalado) o en Modal |
| F15 | Publicar con DOI es irreversible y estaba dentro del flujo automático | Diseño | Sale del flujo: solo con autorización explícita del equipo |

### 14.3 Lo que sigue sin poder garantizarse

- **Que la señal sea separable.** Es posible que a 10 m «compatible con coca» no se distinga de rastrojo o pancoger mejor que el azar. El diseño lo mide (F6, E2, E5) y el proyecto es defendible con cualquier resultado, pero el número puede ser bajo.
- **Que el etiquetado se haga.** Sin el bloque humano del lunes no hay métricas; el resto es automático.
- **Respuesta de SIMCI o de los autores de las tesis.** No se cuenta con ella.
