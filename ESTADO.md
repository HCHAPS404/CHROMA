# ESTADO del proyecto — leer primero al retomar

Última actualización: domingo 29-nov-2026, ~19:00. Plan completo en `PLAN.md` (§10 ciclos, §14 auditoría).
Guía para el equipo: `GUIA_ETIQUETADO.md`.

## Repositorio
- **CHROMA** (nombre del proyecto): https://github.com/HCHAPS404/CHROMA (público), rama `main`.
- Identidad git local: `hchaps404 <helmut.chs@gmail.com>`. Etiqueta `ciclo-0` = estado del 29-nov (noche).
- Nunca se versionan: `.env` (clave), datos (`C:\datos\pdi-coca`), corridas e informes sintéticos.

## Resumen
- **Ciclo 0 completo** en 4 ventanas (Catatumbo A y B, Putumayo A, Control Sabana de Torres), **22 etapas PDI**
  (incluye registro ORB/RANSAC, Hough, GLCM, desmezcla y ocultamiento).
- **Herramienta de etiquetado publicada** en Modal y probada: https://helmut-chs--pdi-coca.us-east.modal.run/?pestana=etiquetado
  (clave de acceso del equipo en `.env` → `COCA_CLAVE`; base real vacía, lista para el lunes).
- **Ciclo 1 implementado con 6 modelos** (reglas, bosque aleatorio, XGBoost, MLP, **ResNet-18 por transferencia**,
  **transformer temporal**), E1–E5, control, calibración, áreas con IC e hipótesis H1–H3; probado de punta a punta con
  etiquetas SINTÉTICAS (`c1_sintetico`, nunca se publica; 4 min). Falta: etiquetas reales → `entrenar --fuente modal`.
- **Ciclo 2 adelantado:** líneas de tiempo 2018–2025 (3 regiones de 50 km + 4 ventanas) en `runs/temporal/`;
  catastro IGAC cruzado con candidatos (capa Predios); índice de propensión a ocultamiento (OSM + componentes conexas).
- Interfaz: Proceso, Capas, Zonas, Etiquetado, Modelos, Resumen listas; Movimiento satelital y Predios en construcción
  (agente de interfaz) al escribir esto.
- PyTorch CPU instalado en el venv (`torch 2.15+cpu`, `torchvision`); los pesos de ResNet-18 ImageNet ya están en caché.

## Comandos (desde la raíz del repo, PowerShell)
```powershell
$P = "C:\datos\pdi-coca\.venv\Scripts\python.exe"        # usar este python (uv run falla si coca.exe está en uso)
& $P -m coca.cli correr --ventana catatumbo_a          # pipeline de una ventana (~20 s con caché)
& $P -m coca.cli muestra                               # regenerar muestras (¡invalida etiquetas existentes!)
& $P -m coca.cli entrenar --fuente modal               # Ciclo 1 con etiquetas reales → runs/c1
& $P -m coca.cli entrenar --fuente sinteticas          # prueba de mecánica → runs/c1_sintetico
& $P -m coca.cli etiquetas-bajar                       # copia de seguridad de las etiquetas de Modal (.jsonl)
& $P -m coca.cli alta-res                              # recortes Esri de cada lote (local; ~4 min)
& $P -m coca.cli patrones --k 6                        # grupos de textura (rasgos en caché; sin --k corre las pruebas)
& $P -m coca.cli patrones-validar --fuente modal       # exactitud vs etiquetas a ciegas; fija clase por grupo
& $P -m coca.cli temporal                              # líneas de tiempo 2018–2025 (~12 min; caché)
& $P -m coca.cli predios --ciclo c1                    # catastro × candidatos (también corre solo tras correr/entrenar)
& $P -m coca.cli publicar --ciclos c0,c1               # sube a Modal y redespliega (rechaza sintéticos)
& $P -m coca.cli servir --puerto 8000                  # app local en http://127.0.0.1:8000
& $P -m pytest -q                                      # 19 pruebas
& $P -m coca.cli esquema; cd web; pnpm tipos; pnpm build   # tras cambiar manifiesto.py
node web/scripts/humo.mjs http://127.0.0.1:8000 C:\datos\pdi-coca\capturas   # prueba de humo
```

## Dónde está cada cosa
| Qué | Dónde |
|---|---|
| Pipeline | `src/coca/pipeline.py` (21 etapas), `pdi/` (operaciones, fourier, textura GLCM, desmezcla, hough, registro), `objetos/`, `salidas/` |
| Etiquetado | `src/coca/etiquetado/` (clases, muestra estratificada, almacén SQLite/Modal Dict, rutas API) |
| Ciclo 1 | `src/coca/modelos/` (datos, clasificar = E1–E5 + control + hipótesis, evaluar = métricas/calibración/áreas, aplicar) |
| Nube | `src/coca/remoto/modal_app.py` (app `pdi-coca`, volumen `pdi-coca-runs`, dict `pdi-coca-etiquetas`) |
| Contrato app | `src/coca/manifiesto.py` → `web/src/tipos/manifiesto.gen.ts` (generado) |
| Artefactos | `C:\datos\pdi-coca\runs\{c0,c1_sintetico}\<ventana>\` (+ `muestra.json` en c0, `rasters.npz`, `objetos.parquet`) |
| Config | `config/ventanas.yaml` (4 ventanas), `config/presupuestos.yaml` |

## Resultados del Ciclo 0
| Ventana | Objetos | Candidatos (índice ≥ 0,75) | % | Compuestos |
|---|---|---|---|---|
| Catatumbo A (Tibú) | 458 | 153 · 230 ha | 33 % | bimestral |
| Catatumbo B (Tibú) | 512 | 63 · 80 ha | 12 % | bimestral |
| Putumayo A (Puerto Asís) | 214 | 42 · 57 ha | 20 % | **trimestral** (compuerta por nubes) |
| Control (Sabana de Torres) | 405 | 18 · 26 ha | **4 %** | bimestral |
Registro ORB+RANSAC: rotación 4° estimada 4,002°, error medio 0,03 px. Desplazamiento entre periodos ≤ 0,14 px.

## Decisiones (no deshacer sin motivo)
1. Earth Engine = motor de ventanas (computePixels sobre malla UTM exacta). Hansen `2025_v1_13`. Bilineal 20→10 m.
2. RAG propio (`fusion_rag`); segmentación `SEP_MARCADORES=6`, `UMBRAL_FUSION=0.12`. **No cambiar sin regenerar muestras**: las etiquetas se refieren a `objeto_id`. El pipeline avisa si la segmentación cambió.
3. Índice heurístico con fracciones dentro del lote (las distancias no discriminan en el frente de deforestación); umbral 0,75 sin calibrar.
4. Leyenda de etiquetado **visual** (29-nov): las clases se definen por textura y forma, no por especie, porque la
   especie no es reconocible en la imagen base. Teclas: 1 ordenado y uniforme (`bloque`), 2 abierto liso (`pasto`),
   3 copas grandes mezcladas (`mixto`), 4 textura fina y apretada = patrón compatible con coca (`coca`),
   5 incierto, 6 no es lote. Los identificadores internos no cambiaron.
5. Muestra: 6 estratos (capa 1 × banda del índice), 150 obj/ventana con coca y 100 en control, 20 % doble lectura, orden intercalado, lectura ciega.
6. Ciclo 1: mejor modelo por F1 «coca» en validación por bloques de 1 km; temperatura sobre fuera-de-pliegue; incierto si p máx < 0,50; áreas por estimador estratificado (principio de Olofsson).
7. Publicación: solo `coca publicar` (redespliega siempre; nunca sintéticos).

## Patrones de textura en alta resolución (nuevo, 30-nov) — clasificador autónomo + humano solo en lo raro
Idea: medir la textura de cada lote en imagen Esri (~0,6 m/px), descubrir grupos de patrones, dar sus prototipos
y señalar los lotes raros; el humano valida una muestra y revisa solo lo raro. Etiquetar 550 deja de ser necesario:
bastan ~100–150 a ciegas para medir el error.
- `coca alta-res` descarga 1.589 recortes de 640 px a `C:\datos\pdi-coca\alta_res\` (164 MB, **nunca al repo**; teselas en caché).
- `src/coca/pdi/textura_hr.py`: 75 rasgos en 7 familias (color y contraste con el vecino, variación local, GLCM,
  LBP, Fourier con **periodicidad**, copas/sombras con DoG, Gabor). `modelos/patrones.py`: descubrimiento.
- `coca patrones [--k N]`: prueba 3 representaciones × k = 4…12 (silueta + estabilidad por remuestreo), agrupa, describe
  cada grupo en palabras, elige 8 prototipos diversos y marca raros. `coca patrones-validar` mide la exactitud contra las
  etiquetas humanas a ciegas (validación cruzada por bloques de 1 km, referencia RF) y fija la clase de cada grupo por mayoría.
- Etiquetas con `modo`: «ciego» (validación) o «revision» (con referencias a la vista; no entran a κ ni a la exactitud).
- API: `/api/crops/{ventana}/{id}.jpg?contorno=1&tam=&k=` (exige la clave) y `/api/patrones/raros`.
- **Resultado (c0, 1.586 lotes):** manual k = 6 (silueta 0,17, estabilidad 0,92); los rasgos manuales superan a la ResNet-18
  (silueta 0,09). Rasgos que más separan: bordes internos, copas/ha, variación local. 276 raros.
  Grupo 6 = palma/cuadrícula (limpio); G2 = potrero liso; G5 = vegetación densa/foto vieja; G4 = grano muy fino
  (candidato a «textura fina», por validar). Silueta baja: las texturas son un continuo, no islas.
- Nube: recortes en el volumen privado `pdi-coca-alta` (`/crops`), solo se sirven con la clave.

## Etiquetado a ciegas en curso (30-nov, 04:00 UTC)
- Helmut empezó: 19 etiquetas reales (mediana 15 s, sin lecturas < 3 s; 9 «copas», 4 «liso», 2 «textura fina», 2 «ordenado»,
  2 «no es lote»). Copia: `C:\datos\pdi-coca\etiquetas\respaldo_*.json`. Meta: 100–150, luego `coca patrones-validar`.
- Esri solo tiene imagen hasta el nivel 18 (≈0,6 m/px): del 19 en adelante es una tesela gris. Los mapas usan `maxzoom: 18`.
- Guía visual dentro del etiquetado (tecla G) con 19 ejemplos fuera de la muestra (`runs/c0/guia_visual.json`, de
  `scripts/guia_visual.py`); los de «textura fina» son orientativos (criterio visual, sin confirmar).
- Láminas locales (no versionar): `C:\datos\pdi-coca\ejemplos\COMO_VER_PATRONES.png` y `LAMINA_REFERENCIA.png`.

## Ciclo 1 con etiquetas REALES + validación anidada (30-nov; 581 etiquetas de 3 anotadores → 530 lotes → 452 en 4 clases visuales; PRELIMINAR)
Publicado como `c1`. `coca entrenar --fuente modal` · `coca validar-anidada` → `runs/c1/modelos/anidada.json` · `coca informe --ciclo c1` (`informe/c1/` NO se versiona).
Clases = TEXTURAS visuales; «coca» = «textura fina», NO coca confirmada.
- **Estimación honesta dentro de las zonas (anidada):** F1 macro 0,53 (1 km) y 0,58 (2,5 km); exactitud 0,57/0,59;
  κ 0,34/0,38; trivial 0,398 (p ≈ 10⁻¹³). El sesgo de selección cambió de signo (+0,037 / −0,008): diferencias de 0,03–0,04 son ruido.
  E1 (con sesgo): RF 0,570 · ens 0,561 · XGB 0,543 · MLP 0,468 · ResNet 0,379 · transformer 0,357 · índice c0 0,204.
- **Acuerdo entre personas (primera medida útil):** κ agrupado 0,45 con 55 pares; Diego–Helmut κ 0,42 (IC 0,22–0,60; 46 lotes; 59 % de acuerdo). Discrepan en ordenado↔copas y copas↔liso.
  En esos 46 lotes la «textura fina» la usaron 2 veces cada uno y nunca coincidieron: SIN medida de acuerdo sobre la clase que importa. κ humano–humano (6 clases, n = 46) y modelo–humano (4 clases) no son comparables directamente.
- **Demostrable:** supera a lo trivial; el índice de c0 no (0,381 vs 0,398, p = 0,79); 70 % de la señal es PDI (sin embedding 0,58; solo textura HR 0,55;
  solo espectral 0,34; circularidad parcial: las clases se definieron mirando esa imagen); textura fina 158/364 (43 %) con coca vs 15/88 (17 %) en el control (OR 3,7, Fisher p = 10⁻⁶).
- **NO demostrable / empeoró:** transferencia a región no vista **por debajo de lo trivial** (Catatumbo 0,426 vs 0,461, p = 0,88; Putumayo 0,594 vs 0,575, p = 0,39);
  **falsas alarmas en el control fuera de muestra 42 %** (47 predichos vs 15 humanos de 88; con 282 etiquetas era 17 %); detección de coca; diferencias entre modelos; H1.
- **Curva de aprendizaje** 0,47 (72) → 0,57 (362): se aplana (los últimos 70 lotes ≈ +0,01). Más etiquetas EN LAS MISMAS ZONAS ya rinden poco; lo que falta es otro tipo de dato (otras zonas, otros anotadores).
- **Clasificación de los 1.589 lotes** (umbral 0,40; 95 % con clase). Textura fina: Catatumbo A 241/458 (53 %), Catatumbo B 181/512 (35 %), Putumayo A 58/214 (27 %), Control 25/405 (6 %). Modelo final entrenado con todas las etiquetas (incluye lotes de estas ventanas).
- **Encuadre recomendado:** «descriptores clásicos de textura (Fourier, GLCM, Gabor, copas) en imagen de muy alta resolución reproducen una clasificación visual humana de lotes muy por encima de lo trivial, y reglas simples no;
  el desempeño es del orden del acuerdo entre dos personas, no transfiere a una zona nueva, y la clase no es específica de coca». No vender detección.
- **Lo que más aportaría ahora:** etiquetas en una zona NUEVA (ver si transfiere con ~100 locales), relecturas cruzadas de ≥ 50 lotes que incluyan textura fina, y que las 3 personas relean los mismos lotes.

## Cola independiente por anotador (30-nov)
- Antes: cada lote lo leía una sola persona (dos en los 110 de «doble lectura») y el panel mostraba el progreso del EQUIPO como si fuera de cada quien
  (una persona nueva veía «409/550» sin haber etiquetado nada). Ahora `COCA_COLA=independiente` (por defecto): cada anotador recibe TODA la muestra que no
  ha leído, en el mismo orden de prioridad, sin reservas; `COCA_COLA=unica` restablece el reparto de trabajo.
- `/api/etiquetado/progreso` añade `por_anotador_ventana`, `parejas` (κ por pareja y n) y `cola`; κ agrupado sobre todas las parejas. El panel muestra «Tu avance» y «Equipo».
- `coca entrenar` usa solo lecturas a ciegas (las revisiones asistidas no cuentan) y el κ por parejas.
- **A decidir:** `consenso` toma mayoría por lote; con dos lecturas que discrepan queda «incierto» y sale del entrenamiento de 4 clases. Con varios anotadores
  conviene probar entrenar con ambas lecturas (etiquetas blandas) o exigir ≥ 2 de 3. Hoy solo Helmut (409) y Daniel (5) han etiquetado; Diego y la nueva persona, 0.
- Cada persona debe usar un nombre propio y fijo: dos personas con el mismo nombre se funden en un solo registro.

## Trampas conocidas
- **Git Bash convierte `/ruta` en `C:/Program Files/Git/ruta`** en los argumentos de `modal volume put/get/ls`. Usar PowerShell,
  o `export MSYS_NO_PATHCONV=1` antes. `coca publicar` no tiene el problema (llama a modal desde Python).
- `uv run`/`uv sync` fallan si `coca.exe` está en uso (servidor corriendo): usar `C:\datos\pdi-coca\.venv\Scripts\python.exe -m coca.cli …`.
- Cambiar la segmentación invalida las etiquetas (se refieren a `objeto_id`): el pipeline avisa.

## Hallazgos del Ciclo 2 (datos reales)
- Pérdida de bosque región Catatumbo (50 km): 9.797 ha (2018) → pico 12.051 ha (2021) → 3.262 ha (2025).
- 2018 poco confiable (10 escenas S2 L2A en la región): marcado `confiable=false`.
- Cobertura catastral: Catatumbo A 100 % (43 predios grandes), Control 99 %, Catatumbo B 28 %, Putumayo A 11 %.
- OSM casi vacío en zonas cocaleras (5 vías en Catatumbo A, 0 en Putumayo A): por eso el ocultamiento usa sobre todo
  la distancia al paisaje abierto principal (derivada de la imagen).
- Objetos con propensión a ocultamiento alta: Catatumbo A 95, Putumayo A 85, Catatumbo B 21, **Control 7**.

## Pendiente (en orden)
1. ~~Pestañas Movimiento/Predios~~ — listas y publicadas (8 pestañas, 23/23 casos de humo).
2. **Lunes temprano: etiquetado del equipo** (≈1 h por persona). Vigilar κ ≥ 0,6 en el panel.
3. `entrenar --fuente modal` → revisar resultados → `publicar --ciclos c0,c1`.
4. Informe: `coca informe --ciclo c1` (generador listo; c0 = 11 p.). Revisar figuras de fondo oscuro para impresión.
   Ensayo de la demo; modo sin conexión.
5. Confirmar que Sabana de Torres tiene 0 ha en la tabla municipal SIMCI 2024; completar `config/censo.yaml`.
6. Congelación A: lunes 30-nov 22:00 → commit + etiqueta `congelacion-a` y push a CHROMA.
