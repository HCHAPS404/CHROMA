# ESTADO del proyecto — leer primero al retomar

Última actualización: martes 1-dic-2026, ~12:00 (día de la sustentación, 16:35). Cifras de resultados: `README.md` §Resultados
(generado por `scripts/actualizar_readme.py`) y pestaña **Validación** de la app. Plan original: `PLAN.md`.

## Entregables
| Qué | Dónde |
|---|---|
| Aplicación (Modal) | https://helmut-chs--pdi-coca.us-east.modal.run — portada, modo exposición (botón «Iniciar exposición» o `?expo=1`), En vivo, Validación |
| Artículo IEEE (7 págs.) | `docs/articulo/` → `compilar.ps1` (cifras.py + graficas.py + pdflatex) → `CHROMA_IEEE.pdf` |
| Diapositivas (17) y guion de 20 min | `docs/diapositivas/` → `construir.py` → `CHROMA_diapositivas.pdf`, `GUION.md` |
| Guía de estudio (43 págs.) | `docs/guia/` (XeLaTeX) → `GUIA_CHROMA.pdf`; mapa etapa → código en `docs/MAPA_ETAPAS.md` |
| Copias de los PDF | `C:\datos\pdi-coca\entrega\` (los PDF no se versionan: llevan imagen de Esri y fotos de terceros) |

## Repositorio y datos
- https://github.com/HCHAPS404/CHROMA, rama `main`. Nunca se versionan: `.env` (clave `COCA_CLAVE`), datos (`C:\datos\pdi-coca`), PDF con imagen de terceros.
- Datos: `C:\datos\pdi-coca\{runs,cache,alta_res,etiquetas,modelos,entrega,ejemplos}`. Etiquetas finales: `etiquetas\final_0101.jsonl` (2.908 lecturas; también `ultimo.jsonl`).
- Modal: app `pdi-coca` **DETENIDA el 1-dic-2026 tras la sustentación; volúmenes y Dicts BORRADOS el 2-dic** (copia local en `C:\datos\pdi-coca`, etiquetas en `etiquetas\respaldo_modal_final.jsonl`). Para volver a publicar hay que recrearlos con `coca publicar` y subir de nuevo las etiquetas. Lo que sigue es como estaba: volúmenes `pdi-coca-runs` (corridas y `/modelos/v0.joblib`) y `pdi-coca-alta` (recortes Esri); Dicts `pdi-coca-etiquetas` (expira a los 7 días sin uso: respaldar) y `pdi-coca-vivo` (estado del análisis en vivo). Secretos: `COCA_CLAVE` y la credencial de Earth Engine del equipo (`EE_CREDENCIALES`, leída de `~/.config/earthengine/credentials` solo al desplegar).

## Estado del estudio
- 8 ventanas de 5×5 km: entrenamiento Catatumbo A/B, Putumayo A, Control A (Sabana de Torres); prueba externa Nariño A (Cumbitara), Cauca A (El Tambo), Control B (Pitalito), Control C (Villanueva). 3.559 lotes segmentados, 22 etapas por ventana.
- Etiquetado a ciegas con cola doble (2 lecturas por lote, 3 en el núcleo común); 2.908 lecturas de 3 personas sobre 1.488 lotes; κ ≈ 0,37. Sin arbitraje.
- Modelo congelado **v0** (ensamble RF + XGBoost + MLP; solo las 4 ventanas originales) → prueba externa en las 4 nuevas. Ciclo 1 reentrenado con las 8 ventanas.
- Consultas: 4 zonas de demostración de 2 km dentro de las ventanas de entrenamiento (`adhoc`, `adhoc_v0`).

## Comandos (raíz del repo)
```powershell
$P = "C:\datos\pdi-coca\.venv\Scripts\python.exe"        # usar este python (uv run falla si coca.exe está en uso)
& $P -m coca.cli correr --ventana catatumbo_a            # pipeline de una ventana
& $P -m coca.cli etiquetas-bajar --salida <ruta.jsonl>   # respaldo de etiquetas de Modal
& $P -m coca.cli entrenar --fuente <jsonl> --ventanas <8 ventanas> --destino c1
& $P -m coca.cli congelar --nombre v0 --fuente <jsonl>   # entrena solo con las ventanas originales
& $P -m coca.cli prueba-externa --nombre v0 --fuente <jsonl>
& $P -m coca.cli loro --fuente <jsonl>                   # región fuera
& $P -m coca.cli validar-anidada --fuente <jsonl> --ventanas <8 ventanas>
& $P -m coca.cli panel-validacion --fuente <jsonl>       # runs/c1/panel_validacion.json (lo lee la app)
& $P -m coca.cli analizar --lon -72.85 --lat 8.75 --km 2 --nombre "x"   # análisis de una coordenada (≥ 2 km)
& $P -m coca.cli publicar --ciclos c0,c1,adhoc,adhoc_v0  # sube a Modal y redespliega
& $P -m coca.cli servir                                  # app local http://127.0.0.1:8000 (En vivo en modo local)
& $P -m pytest -q                                        # 53 pruebas
node web/scripts/humo.mjs http://127.0.0.1:8000 C:\datos\pdi-coca\capturas   # 69 casos en navegador
```
Cadena completa de reentrenamiento del 1-dic: `C:\datos\pdi-coca\cadena_final.sh` (≈ 15 min).

## Decisiones (no deshacer sin motivo)
1. Earth Engine = motor de ventanas (computePixels sobre malla UTM exacta). Umbral de vegetación: Otsu acotado a [0,25; 0,50].
2. Segmentación `SEP_MARCADORES=6`, `UMBRAL_FUSION=0.12`. **No cambiar sin regenerar muestras**: las etiquetas se refieren a `objeto_id`.
3. Clases visuales (no de especie): `bloque` ordenado, `pasto` abierto liso, `mixto` copas mezcladas, `coca` = textura fina (compatible, no confirmada), incierto, no es lote.
4. Consenso por mayoría; empates → «incierto» y fuera del entrenamiento de 4 clases; un arbitraje manda sobre las lecturas.
5. Mejor modelo por F1 macro; umbral de «incierto» p máx < 0,40; temperatura sobre fuera de pliegue.
6. La familia de fenología (`fenologia_t`) queda fuera del modelo por defecto (probada con región fuera: no ayuda).
7. Publicación solo con `coca publicar` (nunca sintéticos).

## Trampas conocidas
- Git Bash convierte `/ruta` en `C:/Program Files/Git/ruta` en `modal volume …`: usar `MSYS_NO_PATHCONV=1` o PowerShell.
- `modal deploy` en consola cp1252 falla al imprimir «✓»: exportar `PYTHONIOENCODING=utf-8 PYTHONUTF8=1`.
- En el contenedor de Modal, Overpass (OSM) frena las IP de centros de datos: `COCA_RED_RAPIDA=1` acota la red y omite el catastro.
- `analizar` exige lado ≥ 2 km (varias etapas recortan 160 px).
- El panel de alternativas tiene filas históricas (fenología, SWIR, ResNet-50, normalización) medidas con referencias anteriores; las demás se leen de los archivos vigentes.

## Pendiente
- Confirmar 0 ha de coca en el censo para los tres controles y las hectáreas de Cumbitara.
- Arbitraje de los lotes discordantes (herramienta lista en la pestaña Etiquetado).
- Verdad de terreno (SIMCI o campo); series temporales más finas; imagen multiespectral de dron.
