# CHROMA

**Detección de patrones compatibles con cultivos de coca en imágenes satelitales**
Proyecto final de Procesamiento Digital de Imágenes · Universidad Distrital Francisco José de Caldas · 2026
Helmut Chaparro Sandoval · Diego Alejandro Molano Bayona · Daniel Andrés López Parra

CHROMA procesa ventanas de Sentinel-2 y Sentinel-1 (más embeddings AlphaEarth, Hansen, Dynamic World,
WorldCover, catastro IGAC y OpenStreetMap) con una cadena de 22 etapas de procesamiento digital de
imágenes, segmenta el paisaje en lotes, los clasifica con seis modelos (reglas, bosque aleatorio,
XGBoost, MLP, ResNet-18 por transferencia y un transformer temporal) con probabilidades calibradas, y
publica mapas de calor, polígonos, núcleos, predios, una línea de tiempo 2018–2025 y áreas con intervalo
de confianza en una aplicación web.

> **Alcance.** A 10 m el sensor no identifica la planta. «Compatible con coca» significa **candidato a
> revisión** con probabilidad e incertidumbre explícitas; no es una identificación ni una acusación.
> La referencia es fotointerpretación del equipo, con acuerdo entre anotadores medido (κ).

## Estructura

| Carpeta | Contenido |
|---|---|
| `src/coca/` | Pipeline Python: `ingesta/` (Earth Engine, catastro, OSM), `pdi/` (filtros, umbrales, bordes, morfología, Fourier, GLCM, desmezcla, Hough, registro), `objetos/`, `modelos/`, `salidas/`, `etiquetado/`, `remoto/` (Modal), `informe.py` |
| `web/` | Aplicación React + TypeScript + MapLibre: Proceso, Capas, Zonas, Etiquetado, Modelos, Resumen, Movimiento satelital, Predios |
| `config/` | Ventanas, regiones, presupuestos por ciclo, puntos del censo |
| `tests/` | Pruebas, incluido el control cruzado scikit-image ↔ OpenCV |
| `informe/` | Informe técnico generado desde los artefactos (LaTeX/XeLaTeX) |
| `PLAN.md` · `ESTADO.md` · `GUIA_ETIQUETADO.md` | Plan, estado actual y guía para anotadores |

## Uso rápido

```powershell
uv sync                                   # Python 3.12 (los datos van fuera del repo: variable COCA_DATA)
uv run coca correr --ventana catatumbo_a  # pipeline de una ventana (requiere proyecto de Earth Engine)
uv run coca entrenar --fuente modal       # clasificadores con las etiquetas del equipo
uv run coca temporal                      # línea de tiempo 2018–2025
uv run coca informe --ciclo c1            # informe técnico en PDF
uv run coca servir                        # app en http://127.0.0.1:8000 (tras `pnpm build` en web/)
```

Detalle de comandos, decisiones de diseño y resultados en [`ESTADO.md`](ESTADO.md).

## Datos y licencias

Copernicus Sentinel-1/2 (ESA) · AlphaEarth Foundations Satellite Embedding (Google y Google DeepMind, CC-BY 4.0) ·
Hansen/UMD Global Forest Change · Dynamic World · ESA WorldCover · Copernicus DEM · Catastro IGAC (CC BY-SA 4.0) ·
OpenStreetMap (ODbL). Los productos derivados del catastro heredan CC BY-SA 4.0.
