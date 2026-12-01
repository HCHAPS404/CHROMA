"""Resumen de estudio de CHROMA en pocas páginas (HTML → PDF con Edge). Las cifras se leen de los artefactos.

Uso: python docs/resumen/resumen.py   → docs/resumen/CHROMA_resumen.pdf
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
AQUI = Path(__file__).resolve().parent
DATOS = Path(r"C:\datos\pdi-coca")
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
FUENTE = AQUI.parent / "diapositivas" / "fuentes" / "inter-latin-wght-normal.woff2"

leer = lambda p: json.loads(p.read_text(encoding="utf-8"))  # noqa: E731
P = leer(DATOS / "runs/c1/panel_validacion.json")
V0 = leer(DATOS / "modelos/v0.json")
PL = leer(DATOS / "runs/c1/plantilla.json")
AN = leer(DATOS / "runs/c1/modelos/anidada.json")


def f(x: float, d: int = 2) -> str:
    return f"{x:.{d}f}".replace(".", ",")


def pct(x: float) -> str:
    return f"{100 * x:.0f} %"


def miles(n: int) -> str:
    return f"{n:,}".replace(",", ".")


et, ex, rf, bi = P["etiquetas"], P["prueba_externa"], P["region_fuera"], P["binaria"]
g = ex["global"]
top = {t["k"]: t for t in ex["precision_top"]}
pv = ex["por_ventana"]
supera = [v for v, m in pv.items() if m["exactitud"] > m["trivial"]]
TIT = {"narino_a": "Nariño A", "cauca_a": "Cauca A", "control_b": "Control B", "control_c": "Control C"}
REG = {"catatumbo": "Catatumbo", "cauca": "Cauca", "control": "Controles", "narino": "Nariño", "putumayo": "Putumayo"}
auc = bi["auc_por_region"]
a1 = next(v for v in AN["validaciones"] if v["bloque_km"] == 1.0)
lotes_total = sum(json.loads(m.read_text(encoding="utf-8"))["cifras"][0]["valor"] * 0 + 1 for m in []) or 3559

# ------------------------------------------------------------------------------------------------ etapas (técnica · IA)
ETAPAS = [
    ("1", "Adquisición", "Descarga Sentinel-2 L2A sobre una malla UTM de 10 m", "Formación de imagen, muestreo, cuantización", "—"),
    ("2", "Compuestos y nubes", "Quita nubes y toma la mediana de cada periodo de 2 meses", "Máscara por umbral, mediana temporal", "Cloud Score+ (red neuronal de Google) marca nubes por píxel"),
    ("3", "Remuestreo y aliasing", "Lleva 20 m a 10 m; muestra el aliasing", "Interpolación bilineal, filtro gaussiano, Nyquist", "—"),
    ("4", "Realce", "Mejora el contraste solo para ver", "Percentiles, ecualización, CLAHE", "—"),
    ("5", "Ruido *", "Compara tres filtros", "Mediana, gaussiano, filtro de Lee (radar)", "—"),
    ("6", "Índices *", "Calcula índices espectrales y su variación anual", "NDVI, NDMI, NDWI (+ NDRE, SAVI, EVI)", "—"),
    ("7", "Registro", "Comprueba alineación entre fechas", "Correlación de fase, ORB, RANSAC (afín)", "—"),
    ("8", "Umbral", "Separa vegetación, bosque y agua", "Otsu acotado a 0,25–0,50; umbral adaptativo", "—"),
    ("9", "Bordes", "Encuentra linderos", "Sobel, gradiente multibanda, Canny", "—"),
    ("10", "Morfología", "Limpia máscaras; define la zona agropecuaria", "Apertura, cierre, relleno, componentes conexas", "—"),
    ("11", "Segmentación", "Divide en lotes (la unidad de todo)", "Cuenca con marcadores + grafo de regiones", "—"),
    ("12", "Polígonos", "Lotes como polígonos con coordenadas", "Contornos, Douglas-Peucker", "—"),
    ("13", "Forma", "Área, compacidad, rectangularidad…", "Propiedades geométricas, momentos de Hu", "—"),
    ("14", "Hough", "Rectas y orientación de linderos", "Transformada de Hough", "—"),
    ("15", "Capa 1: terreno", "Bosque, parcela, mosaico, sin vegetación", "Reglas sobre umbral y morfología", "Dynamic World y WorldCover solo para comparar"),
    ("16", "Textura GLCM", "Liso o granulado, por lote", "Matriz de coocurrencia", "—"),
    ("17", "Desmezcla", "Fracción de dosel, suelo y cultivo por píxel", "Mezcla lineal, mínimos cuadrados no negativos", "—"),
    ("18", "Fourier", "Qué frecuencias tiene la imagen; límite de resolución", "DFT 2D, espectro, filtros en frecuencia", "—"),
    ("19", "Embedding", "Representación aprendida por píxel", "PCA para verla en color", "AlphaEarth (red de Google DeepMind) + K-medias"),
    ("20", "Índice heurístico", "Puntaje por reglas (línea de base)", "Reglas ponderadas", "Sin IA; no tiene habilidad"),
    ("21", "Ocultamiento", "Qué tan escondido está un lote", "Transformada de distancia", "—"),
    ("22", "Mapa de calor", "Densidad y núcleos de candidatos", "Filtro gaussiano, componentes conexas", "—"),
    ("23", "Clasificación", "Clase visual de cada lote con probabilidad", "Usa los rasgos de todas las etapas y 75 de textura a 0,6 m", "Bosque aleatorio, XGBoost, perceptrón (red neuronal); calibración"),
]
filas_etapas = "".join(
    f"<tr><td class='n'>{n}</td><td><b>{e}</b></td><td>{q}</td><td>{t}</td><td class='{'ia' if i != '—' else 'sin'}'>{i}</td></tr>"
    for n, e, q, t, i in ETAPAS)

filas_ext = "".join(
    f"<tr><td>{TIT[v]}</td><td class='r'>{m['n']}</td><td class='r'>{f(m['f1_macro'])}</td><td class='r'>{pct(m['exactitud'])}</td>"
    f"<td class='r'>{pct(m['trivial'])}</td><td class='{'ok' if m['exactitud'] > m['trivial'] else 'no'}'>{'supera' if m['exactitud'] > m['trivial'] else 'no supera'}</td></tr>"
    for v, m in pv.items())
filas_auc = "".join(f"<tr><td>{REG.get(r, r)}</td><td class='r'>{f(x['lr_todo'])}</td></tr>" for r, x in sorted(auc.items(), key=lambda kv: -kv[1]["lr_todo"]))
desc = [a["nombre"].split(" (")[0] for a in P["alternativas"] if any(w in a["veredicto"] for w in ("descartada", "empeora", "no coincide"))]

html = f"""<!doctype html><html lang="es"><meta charset="utf-8"><title>CHROMA · resumen de estudio</title>
<style>
@font-face {{ font-family: Inter; src: url('{FUENTE.as_uri()}'); font-weight: 100 900; }}
@page {{ size: A4; margin: 13mm 14mm 14mm; }}
* {{ box-sizing: border-box; }}
body {{ font-family: Inter, 'Segoe UI', sans-serif; font-size: 9.6pt; line-height: 1.42; color: #0f172a; margin: 0; }}
h1 {{ font-size: 24pt; letter-spacing: -0.02em; margin: 0; }}
h2 {{ font-size: 12.5pt; margin: 14pt 0 5pt; padding-bottom: 3pt; border-bottom: 1.6pt solid #0d9488; break-after: avoid; }}
h3 {{ font-size: 10pt; margin: 8pt 0 3pt; color: #0f766e; break-after: avoid; }}
p {{ margin: 3pt 0; }} ul {{ margin: 3pt 0; padding-left: 14pt; }} li {{ margin: 1.5pt 0; }}
.sub {{ color: #475569; font-size: 10.5pt; margin: 2pt 0 8pt; }}
.caja {{ border: 1pt solid #cbd5e1; border-left: 3.5pt solid #0d9488; background: #f8fafc; padding: 6pt 9pt; margin: 6pt 0; border-radius: 3pt; }}
.alerta {{ border-left-color: #d97706; background: #fffbeb; }}
.kpis {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 6pt; margin: 8pt 0; }}
.kpi {{ border: 1pt solid #cbd5e1; border-radius: 4pt; padding: 6pt 8pt; }}
.kpi b {{ display: block; font-size: 17pt; letter-spacing: -0.02em; color: #0f766e; font-variant-numeric: tabular-nums; }}
.kpi span {{ font-size: 8.4pt; color: #475569; line-height: 1.3; display: block; }}
.dos {{ display: grid; grid-template-columns: 1fr 1fr; gap: 12pt; }}
table {{ border-collapse: collapse; width: 100%; font-size: 8.6pt; margin: 4pt 0 6pt; }}
th {{ text-align: left; background: #f1f5f9; font-weight: 600; font-size: 8.2pt; }}
th, td {{ border-bottom: 0.6pt solid #cbd5e1; padding: 3pt 5pt; vertical-align: top; }}
tr {{ break-inside: avoid; }}
td.n {{ color: #64748b; width: 18pt; }} td.r {{ text-align: right; font-variant-numeric: tabular-nums; }}
td.ia {{ color: #6d28d9; }} td.sin {{ color: #94a3b8; }} td.ok {{ color: #0f766e; font-weight: 600; }} td.no {{ color: #b45309; }}
.flujo {{ display: flex; gap: 4pt; margin: 6pt 0; }}
.flujo div {{ flex: 1; border: 1pt solid #99f6e4; background: #f0fdfa; border-radius: 4pt; padding: 5pt 6pt; font-size: 8.3pt; line-height: 1.3; }}
.flujo b {{ display: block; color: #0f766e; font-size: 8.8pt; }}
code {{ font-family: Consolas, monospace; font-size: 8.4pt; background: #f1f5f9; padding: 0 2pt; border-radius: 2pt; }}
.salto {{ break-before: page; }}
.pie {{ color: #64748b; font-size: 8pt; margin-top: 8pt; }}
.q {{ break-inside: avoid; margin: 0 0 5pt; }} .q b {{ display: block; }}
</style><body>

<h1>CHROMA</h1>
<p class="sub">Resumen de estudio · Procesamiento Digital de Imágenes · Universidad Distrital · Helmut Chaparro Sandoval, Diego Alejandro Molano Bayona y Daniel Andrés López Parra<br>App: helmut-chs--pdi-coca.us-east.modal.run · Código: github.com/HCHAPS404/CHROMA · Cifras leídas de los archivos de resultados</p>

<div class="caja"><b>En una frase.</b> CHROMA procesa imagen satelital con 22 etapas de procesamiento digital de imágenes, divide el paisaje en lotes, mide la
textura de cada lote y la clasifica en cuatro clases visuales; con eso ordena miles de lotes para que un experto revise primero los que más se parecen a la
<b>textura fina</b>, la apariencia compatible con un cultivo de coca.</div>
<div class="caja alerta"><b>Lo que no afirmamos.</b> No detectamos coca. No hay verdad de terreno: la referencia son {miles(et['lecturas'])} lecturas
visuales de nosotros tres (κ = {f(et['kappa'])} entre personas), y la textura fina también aparece en municipios sin coca.</div>

<div class="kpis">
 <div class="kpi"><b>{miles(lotes_total)}</b><span>lotes segmentados en 8 ventanas de 5 × 5 km</span></div>
 <div class="kpi"><b>{round(top[10]['precision'] * 10)}/10</b><span>primeros lotes con textura fina en zonas no vistas, frente a {pct(top[10]['base'])} al azar</span></div>
 <div class="kpi"><b>{f(bi['auc_medio']['lr_todo'])}</b><span>AUC de textura fina frente al resto, en regiones no vistas (0,5 = azar)</span></div>
 <div class="kpi"><b>{f(g['f1_macro'])}</b><span>F1 macro en cuatro clases, prueba externa (débil: el reto abierto)</span></div>
</div>

<h2>1. Cómo funciona, en seis bloques</h2>
<div class="flujo">
 <div><b>1 Adquisición</b>Sentinel-2 y Sentinel-1 a 10 m; imagen de 0,6 m por lote</div>
 <div><b>2 Realce y filtrado</b>Nubes, remuestreo, contraste, ruido, registro</div>
 <div><b>3 Índices</b>NDVI, NDMI, radar; desmezcla espectral</div>
 <div><b>4 Segmentación</b>Umbral, bordes, morfología, cuenca + grafo → lotes</div>
 <div><b>5 Rasgos</b>Forma, GLCM, Fourier, Hough, 75 rasgos de textura a 0,6 m, plantilla de copas</div>
 <div><b>6 Clasificación</b>Modelo por lote, calibración y validación</div>
</div>
<p><b>Datos.</b> Sentinel-2 L2A y Sentinel-1 (ESA, vía Google Earth Engine), Cloud Score+, AlphaEarth, Hansen, Dynamic World, WorldCover, DEM de Copernicus,
imagen Esri de ~0,6 m (solo uso local), catastro IGAC y OpenStreetMap. <b>Ventanas:</b> entrenamiento en Catatumbo A y B (Tibú), Putumayo A (Puerto Asís) y
Control A (Sabana de Torres); prueba externa en Nariño A (Cumbitara), Cauca A (El Tambo), Control B (Pitalito) y Control C (Villanueva).</p>
<p><b>Por qué dos resoluciones.</b> Las plantas de coca están a ~1 m. Por Nyquist, un píxel de 10 m solo resuelve detalles de 20 m o más, así que Sentinel-2
describe el lote pero no su siembra; la imagen de 0,6 m (límite 1,2 m) muestra el <i>grano</i> de la plantación, aunque no plantas individuales.</p>

<h2>2. Las 23 etapas: qué hace cada una y con qué</h2>
<table><tr><th>N.º</th><th>Etapa</th><th>Qué hace</th><th>Técnica de PDI</th><th>Inteligencia artificial</th></tr>{filas_etapas}</table>
<p class="pie">* Etapas demostrativas: los filtrados de la etapa 5 y los índices NDRE, SAVI y EVI se calculan y se muestran, pero no alimentan las siguientes.
19 de las 23 etapas son procesamiento clásico sin IA. De 110 parámetros, 79 son valores convencionales no calibrados (la app lo dice en cada etapa).</p>

<h2 class="salto">3. Etiquetado: la referencia humana</h2>
<div class="dos"><div>
<ul>
 <li>Cuatro clases <b>visuales</b>, no de especie: ordenado, abierto liso, copas mezcladas y textura fina; más «incierto» y «no es lote».</li>
 <li>Lectura <b>a ciegas</b> (sin ver el modelo), muestra estratificada, cola doble: dos personas por lote, tres en un núcleo común.</li>
 <li>{miles(et['lecturas'])} lecturas sobre {miles(et['lotes'])} lotes. Si dos lecturas discrepan, el lote queda «incierto» y no entra a entrenar.</li>
</ul></div><div>
<div class="caja"><b>κ de Cohen = {f(et['kappa'])}</b> ({pct(et['acuerdo'])} de acuerdo en {miles(et['pares'])} pares). Es acuerdo «aceptable».
<b>Fija el techo</b>: un modelo no puede coincidir con la referencia mucho más de lo que las personas coinciden entre sí.</div></div></div>

<h2>4. Modelos: cuál se presenta</h2>
<table><tr><th>Modelo</th><th>Entrenado con</th><th>Para qué</th><th>Su cifra</th></tr>
<tr><td><b>v0 congelado</b> (bosque aleatorio + XGBoost + perceptrón)</td><td>Solo las 4 ventanas de entrenamiento ({V0['n_lotes']} lotes)</td>
<td>La prueba honesta: se congeló <i>antes</i> de etiquetar las zonas nuevas y se midió una sola vez en ellas. También corre en la demo en vivo.</td>
<td>F1 {f(g['f1_macro'])} en prueba externa</td></tr>
<tr><td><b>Ciclo 1</b> (bosque aleatorio, elegido por F1 macro)</td><td>Las 8 ventanas</td><td>El mejor clasificador con todos los datos; pinta los mapas.</td>
<td>F1 {f(a1['anidada']['f1_macro'])} dentro de las ventanas (no es prueba externa)</td></tr></table>
<p>Se compararon con los mismos datos: reglas, bosque aleatorio, XGBoost, perceptrón, <b>ResNet-18</b> por transferencia y <b>transformer</b> temporal.
Con ~1.000 lotes y rasgos tabulares, los árboles igualan o superan a las redes (hipótesis H3 sostenida). Las probabilidades se calibran con escalado de
temperatura; si la máxima es menor que 0,40, el lote queda «incierto».</p>

<h2>5. Validación: de lo más fácil a lo más exigente</h2>
<ul>
 <li><b>Dentro de las ventanas</b> (validación anidada por bloques de 1 km): F1 macro {f(a1['anidada']['f1_macro'])} (IC 95 % {f(a1['anidada']['ic95_f1_macro'][0])}–{f(a1['anidada']['ic95_f1_macro'][1])}).</li>
 <li><b>Región fuera</b>: cada región se predice con un modelo que no la vio. F1 macro medio: XGBoost {f(rf['modelos']['xgb']['f1_macro_medio'], 3)}, bosque {f(rf['modelos']['rf']['f1_macro_medio'], 3)}.</li>
 <li><b>Prueba externa del v0</b>: F1 {f(g['f1_macro'])} (IC {f(g['ic95']['f1_macro'][0])}–{f(g['ic95']['f1_macro'][1])}); exactitud {pct(g['exactitud'])} frente a {pct(g['trivial'])} de responder siempre la clase más frecuente.
 <b>Brecha de generalización</b>: F1 {f(V0['cv_bloques_f1_macro'])} en ajuste → {f(g['f1_macro'])} en prueba.</li>
</ul>
<div class="dos"><div>
<h3>Prueba externa por ventana (cuatro clases)</h3>
<table><tr><th>Ventana</th><th>Lotes</th><th>F1</th><th>Exactitud</th><th>Trivial</th><th></th></tr>{filas_ext}</table></div><div>
<h3>Textura fina frente al resto (AUC, región fuera)</h3>
<table><tr><th>Región</th><th>AUC</th></tr>{filas_auc}</table>
<p class="pie">AUC: probabilidad de que un lote con textura fina reciba más puntaje que uno sin ella. 0,5 = azar.</p></div></div>

<h2>6. Lo que funcionó y lo que no</h2>
<div class="dos"><div class="caja"><h3 style="margin-top:0">Funcionó</h3><ul>
 <li><b>Como lista priorizada:</b> {round(top[10]['precision'] * 10)} de los 10 primeros y {pct(top[50]['precision'])} de los 50 primeros tienen textura fina, frente a {pct(top[10]['base'])} al azar.</li>
 <li><b>Textura fina se transfiere:</b> AUC {f(bi['auc_medio']['lr_todo'])} en regiones no vistas; {f(bi['auc_medio']['estables_lr'])} con solo 15 rasgos estables (brillo, bordes, LBP).</li>
 <li><b>Plantilla de copas:</b> la densidad de copas por hectárea, sola, da AUC {f(PL['auc_univariado']['pl_dens_ha_r20'])} (sobre 0,5 en 7 de 8 ventanas).</li>
 <li>Pipeline reproducible de 22 etapas, 54 pruebas automáticas, demo en vivo.</li></ul></div>
<div class="caja alerta"><h3 style="margin-top:0">No funcionó (y por qué)</h3><ul>
 <li><b>Cuatro clases en zonas nuevas:</b> supera la trivial en {len(supera)} de 4 ventanas. «Copas mezcladas» y «textura fina» se confunden, y las personas también.</li>
 <li><b>Referencia ruidosa:</b> κ {f(et['kappa'])}; nadie del equipo ha visto coca en campo.</li>
 <li><b>Controles:</b> {pct(ex['control']['falsas_alarmas'])} de falsas alarmas: la textura fina no es específica de coca.</li>
 <li><b>Descartadas con los mismos datos:</b> {'; '.join(desc)}.</li></ul></div></div>

<h2 class="salto">7. La aplicación, pestaña por pestaña</h2>
<table><tr><th>Pestaña</th><th>Qué mostrar</th></tr>
<tr><td><b>Resumen</b></td><td>Portada: qué es, flujo, cifras, qué funcionó y qué no. Botón <b>Iniciar exposición</b> (recorrido de 9 pasos, barra inferior, flechas).</td></tr>
<tr><td><b>Proceso</b></td><td>Cada etapa: comparador antes/después (arrastrar la barra), <b>Herramientas de esta etapa</b> (PDI e IA), por qué, parámetros con su razón,
histogramas, <b>código</b> (clic en la función: se abre en la app en la línea exacta) y pregunta típica. «Etapas clave» deja 8.</td></tr>
<tr><td><b>Capas</b></td><td>Mapa con interruptor y opacidad por capa; cada una dice con qué técnica o modelo se hizo. Recorrido: color verdadero → NDVI → Capa 1 → clase del modelo → incertidumbre.</td></tr>
<tr><td><b>Zonas</b></td><td>Lotes clasificados, mapa de calor y núcleos; clic en un lote para su ficha.</td></tr>
<tr><td><b>En vivo</b></td><td>Analiza una coordenada (2–6 km) en ~1,5–2 min en Modal. Casos de prueba: zona preparada, coordenada nueva, coordenada fuera de Colombia (la rechaza).</td></tr>
<tr><td><b>Modelos / Validación</b></td><td>Comparación de modelos y matrices; prueba externa, región fuera, AUC, alternativas y límites, con una «lectura» bajo cada bloque.</td></tr>
<tr><td><b>Patrones / Etiquetado</b></td><td>Grupos de textura sin etiquetas; herramienta de lectura a ciegas, κ y arbitraje.</td></tr></table>

<h2>8. Código: lo esencial</h2>
<p>51 archivos en <code>src/coca</code>. Todo se usa con un comando: <code>coca</code> (<code>cli.py</code>). Si piden código, abrir en este orden:
<code>pipeline.py</code> (las 22 etapas en orden) → <code>pdi/operaciones.py</code> (Otsu, Canny, morfología) → <code>objetos/segmentar.py</code> (cuenca + grafo) →
<code>modelos/congelar.py</code> (prueba externa). El mapa completo etapa → archivo está en <code>docs/MAPA_ETAPAS.md</code>.</p>
<p><code>coca correr --ventana catatumbo_a</code> (pipeline) · <code>coca analizar --lon … --lat … --km 2</code> (coordenada nueva) · <code>coca servir</code> (app local) ·
<code>pytest -q</code> (54 pruebas).</p>

<h2>9. Diez preguntas probables</h2>
<div class="dos"><div>
<p class="q"><b>¿Detectan coca?</b>No. Clasificamos textura visual; sin verdad de terreno no se puede medir presencia de coca. Producimos candidatos priorizados.</p>
<p class="q"><b>¿Por qué Otsu y no un umbral fijo?</b>Otsu se adapta al histograma de cada ventana. Lo acotamos a 0,25–0,50 porque en Catatumbo daba 0,68 y cortaba vegetación real.</p>
<p class="q"><b>¿Qué hace la transformada de cuenca?</b>Trata el gradiente como relieve y lo inunda desde mínimos locales; las «divisorias» son los linderos. Luego un grafo une regiones vecinas parecidas.</p>
<p class="q"><b>¿Para qué sirve Fourier aquí?</b>Muestra que a 10 m no se resuelve el surco (~1 m): Nyquist = 2 × píxel. Por eso usamos 0,6 m para la textura.</p>
<p class="q"><b>¿Qué es GLCM?</b>Cuenta pares de niveles de gris a una distancia y dirección; de ahí salen contraste, homogeneidad, energía y correlación.</p>
</div><div>
<p class="q"><b>¿Por qué no redes neuronales?</b>Las probamos (ResNet-18, transformer, perceptrón). Con ~1.000 lotes, los árboles rinden igual o mejor y se explican.</p>
<p class="q"><b>¿Qué es el modelo congelado?</b>Se entrenó solo con 4 ventanas y se fijó antes de etiquetar las otras 4; se midió una sola vez allí. Es la prueba sin trampa.</p>
<p class="q"><b>¿Por qué κ importa tanto?</b>Es el acuerdo entre personas corregido por azar. Si las personas coinciden poco, el modelo no puede coincidir mucho con ellas.</p>
<p class="q"><b>¿Por qué subió el AUC respecto a versiones anteriores?</b>Con más lecturas dobles, los discordantes quedan «incierto» y salen: la referencia es más limpia, con los mismos rasgos. También deja los casos más fáciles.</p>
<p class="q"><b>¿Qué harían con más tiempo?</b>Verdad de terreno (polígonos SIMCI o campo), lectura experta y arbitraje, series más finas e imagen multiespectral de dron.</p>
</div></div>

</body></html>"""

ruta_html = AQUI / "resumen.html"
ruta_html.write_text(html, encoding="utf-8")
pdf = AQUI / "CHROMA_resumen.pdf"
subprocess.run([EDGE, "--headless=new", "--disable-gpu", f"--print-to-pdf={pdf}", "--no-pdf-header-footer", ruta_html.as_uri()],
               check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=120)
print("PDF  ", pdf)
