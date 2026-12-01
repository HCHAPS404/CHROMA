# Guion de la sustentación · CHROMA · 20 minutos

<!-- GUION.md se genera con construir.py a partir de GUION.plantilla.md: editar la plantilla, no GUION.md. -->

> **Propuesta editable.** El reparto de turnos es una sugerencia equilibrada (≈ 5 min de exposición cada uno más
> preguntas por tema). Las cifras salen de los archivos del proyecto: si se reentrena, basta volver a correr
> `construir.py` y este guion se actualiza solo.

**Material:** `CHROMA_diapositivas.pdf` (16 diapositivas; `CHROMA_diapositivas.pptx` es la misma versión para PowerPoint) · aplicación en
https://helmut-chs--pdi-coca.us-east.modal.run · botón **Exposición** (9 pasos, barra inferior con «Qué decir»).
**Regla de oro:** nunca decir «detecta coca». Decir «textura fina, compatible con coca, sin verdad de terreno».

## Antes de entrar (16:20)

- Abrir el PDF a pantalla completa en un equipo y la aplicación en otra pestaña, ya en **Exposición**, paso 1.
- En **En vivo**, dejar visible una zona preparada; comprobar que «Volver a calcular ahora» responde.
- Tener a mano la carpeta `C:\datos\pdi-coca\capturas\` (respaldo sin internet) y este guion impreso.
- Cronómetro visible para quien no está hablando: avisa con la mano en los minutos 9, 12 y 19.

## Minuto a minuto

| Min | Quién | En pantalla | Bloque |
|---|---|---|---|
| 0:00–2:00 | Helmut | Diapositivas 1–2 | Problema y alcance |
| 2:00–4:30 | Diego | Diapositivas 3–4 → app, Exposición paso 3 | Área, flujo, adquisición |
| 4:30–7:00 | Daniel | App, pasos 4 y 5 → diapositiva 8 | Segmentación, Fourier, plantilla |
| 7:00–9:00 | Helmut | App, pasos 6 y 7 | Mapa de resultados y En vivo |
| 9:00–10:30 | Diego | Diapositivas 9–10 | Referencia humana y protocolo |
| 10:30–12:00 | Daniel | Diapositivas 11–13 (o paso 8 de la app) | Lo que funcionó, lo que no, alternativas |
| 12:00–19:00 | Los tres | App (En vivo / Validación) o diapositivas | Preguntas y prueba del profesor |
| 19:00–20:00 | Helmut | Diapositivas 15–16 (o paso 9) | Límites y cierre |

### 0:00–2:00 · Helmut · Diapositivas 1 y 2

- «Somos Helmut Chaparro, Diego Molano y Daniel López. CHROMA describe la textura de los lotes agropecuarios en
  imagen satelital para decidir qué revisar primero.»
- «Qué hacemos: dividimos la imagen en lotes y clasificamos la textura de cada uno en cuatro clases visuales:
  ordenado, abierto liso, copas mezcladas y textura fina.»
- «Qué no afirmamos: que un lote con textura fina tenga coca. Esa textura también aparece en los municipios de control,
  y no hay verdad de terreno: la referencia son lecturas visuales de nosotros tres.»
- *Transición:* «Diego muestra dónde trabajamos y cómo está armado el flujo.»

### 2:00–4:30 · Diego · Diapositivas 3 y 4, luego la app (Exposición, paso 3)

- (Diap. 3) «Trabajamos {{n_ventanas}} ventanas de {{km}} × {{km}} km. Con {{n_entr}} ajustamos el modelo; las otras
  {{n_prueba}}, en Nariño, Cauca, Huila y Casanare, solo sirvieron para probarlo. Los controles son municipios sin coca
  en el censo.»
- (Diap. 4) «Son {{n_etapas}} etapas en seis bloques. La idea clave: desde la segmentación todo se mide por lote, no
  por píxel. Cada etapa guarda imagen, parámetros y métricas, y mover la ventana no toca el código.»
- (App, paso 3, Adquisición) «A la izquierda, la escena del {{fecha_escena}}, {{nubes_escena}} nubosa. Cloud Score+
  descarta cada píxel con puntaje menor que {{umbral_cs}} y la mediana de lo que queda, un filtro de orden en el eje
  del tiempo, da una imagen despejada. Cada ventana usó entre {{escenas_min}} y {{escenas_max}} escenas.»
- *Transición:* «Con la imagen limpia, Daniel la parte en lotes.» (pulsar **Siguiente**)

### 4:30–7:00 · Daniel · App, pasos 4 y 5; diapositiva 8

- (Paso 4, Segmentación) «Transformada de cuenca con marcadores sobre el gradiente multibanda. En Catatumbo A salen
  {{seg_cuencas}} cuencas; un grafo de adyacencia une las vecinas cuya distancia entre vectores medios es menor que
  {{seg_umbral}}, y quedan {{seg_objetos}} lotes. En las ocho ventanas son {{lotes_total}}.»
- (Paso 5, Fourier) «El espectro muestra el límite del sensor: con píxel de {{res_s2}} m, Nyquist da un periodo mínimo
  de {{periodo_min}} m. El surco mide cerca de {{periodo_surco}} m: no está en la imagen. Con la imagen de Esri, de
  {{pixel_hr}} m, el límite es {{periodo_hr}} m; tampoco se ven plantas, pero sí el grano de la textura.»
- (Diap. 8) «Por eso medimos grano. Una plantilla de sombrero mexicano, correlacionada dentro del lote, cuenta copas.
  Las copas por hectárea, solas y sin modelo, separan la textura fina con AUC {{auc_pl}}.»
- *Transición:* «Helmut muestra qué sale al final.»

### 7:00–9:00 · Helmut · App, pasos 6 y 7

- (Paso 6, Zonas) «Cada lote lleva la clase que predice el modelo; el mapa de calor resume dónde se concentra la
  textura fina. Un clic en un lote muestra sus rasgos y su probabilidad.» (hacer un clic)
- (Paso 7, En vivo) «Este es el mismo flujo sobre una zona de {{demo_km}} km con el modelo congelado {{v0_nombre}}:
  las {{n_etapas}} etapas, la imagen de {{pixel_hr}} m de cada lote, su textura y la clasificación. Estas zonas ya
  están calculadas; si el profesor quiere, en preguntas analizamos otra coordenada.»
- **No lanzar aquí un cálculo nuevo** (tarda hasta {{demo_max}} s): se reserva para el bloque de preguntas.
- *Transición:* «¿Qué tan bien funciona? Primero, contra qué lo medimos. Diego.»

### 9:00–10:30 · Diego · Diapositivas 9 y 10

- (Diap. 9) «La referencia: {{lecturas}} lecturas a ciegas de {{lotes_etiq}} lotes. En {{pares}} pares, dos personas
  leyeron el mismo lote y coincidieron con κ = {{kappa}}; la meta de la propuesta era {{objetivo_kappa}}. Ese acuerdo
  es el techo: un modelo no puede coincidir con la referencia más que nosotros entre nosotros.»
- (Diap. 10) «El protocolo: el modelo {{v0_nombre}} se entrenó con {{v0_lotes}} lotes de cuatro ventanas, se congeló
  con una huella de las etiquetas, y solo después se midió en {{pe_n}} lotes de cuatro ventanas de otras regiones
  ({{pe_n_etiq}} lecturas). En cada tabla aparece la respuesta trivial, la clase más frecuente.»
- Si preguntan por la validación interna: «Dentro de las ventanas de ajuste, la validación anidada por bloques de
  1 km da F1 macro {{anid_f1}} (la exactitud trivial allí es {{anid_trivial}}); eso no es prueba externa.»
- *Transición:* «Daniel, los resultados.»

### 10:30–12:00 · Daniel · Diapositivas 11, 12 y 13

- (Diap. 11) «Lo que funcionó: como lista ordenada. En la prueba externa, de los 10 lotes con mayor puntaje,
  {{p10_n}} tienen textura fina, frente a {{base_pct}} al azar; con 50 lotes, {{p50}}. Y la tarea binaria, textura
  fina contra el resto, se transfiere: AUC medio {{auc_medio}} con la región fuera, entre {{auc_min}} y {{auc_max}}.»
- (Diap. 12) «Lo que no: en cuatro clases el F1 macro baja de {{cv_f1}} en ajuste a {{pe_f1}} en prueba, y la
  exactitud queda bajo la trivial en {{n_bajo_trivial}} de {{n_prueba}} ventanas. La frontera copas–textura fina
  concentra {{err_frontera}} de {{err_total}} errores.»
- (Diap. 13) «Probamos {{n_alt}} alternativas: modelo lineal, rasgos estables, plantilla, fenología, SWIR, ResNet-50,
  normalización y un detector externo. Ninguna movió las cuatro clases más allá del ruido: el límite está en la
  referencia, no en el modelo.»
- *Transición:* «Quedamos atentos a sus preguntas.»

### 12:00–19:00 · Preguntas y prueba (los tres)

Reparto por tema (quien no responde, opera la app):
**Daniel:** formación de imagen, filtrado, frecuencia, plantilla. **Diego:** segmentación, morfología, etiquetado y
validación. **Helmut:** modelos, aplicación, ética y alcance.

### 19:00–20:00 · Helmut · Diapositivas 15 y 16

- «Límites: sin verdad de terreno, referencia con κ {{kappa}}, falsas alarmas del {{fa_control}} en los controles.
  Lo que sigue es mejorar la referencia antes que el modelo y probar más regiones.»
- «El valor de CHROMA, en una frase: ordenar miles de lotes para que un experto revise primero los que más se parecen
  a la textura fina. La aplicación y el código están en los enlaces. Gracias.»

## Si el profesor pide una prueba

1. Ir a **En vivo**. Opción rápida: abrir una zona preparada (inmediato). Opción completa: **«Volver a calcular
   ahora»** en una zona preparada, u **«Otra coordenada»**: longitud y latitud en grados decimales, lado ≥ 2 km,
   dentro de Colombia continental. Proponer al profesor que dicte la coordenada.
2. El cálculo tarda en torno a minuto y medio a dos minutos (la zona preparada más lenta, {{demo_max}} s). Mientras
   corre, narrar el avance por etapas:
   - *Pipeline*: compuestos sin nubes, índices, umbral de Otsu, bordes, cuenca + grafo → lotes.
   - *Imagen de {{pixel_hr}} m por lote* (Esri).
   - *Textura por lote*: Fourier, GLCM, LBP, Gabor, copas con la plantilla.
   - *Clasificación* con {{v0_nombre}} congelado; «incierto» si la probabilidad máxima es menor que {{v0_umbral}}.
3. Al terminar: **Ver resultado** → Zonas. Decir siempre: «es textura, no coca confirmada; en una zona nueva el
   modelo no está validado en cuatro clases, lo útil es el orden de los lotes».
4. Si falla (Earth Engine, nubes, coordenada fuera): no insistir más de una vez. Abrir una zona preparada y explicar
   el error que mostró la app (la validación de coordenadas y la compuerta de nubes son parte del diseño).

## Si falla internet

- Seguir con `CHROMA_diapositivas.pdf` (local, no necesita red): las diapositivas 5–8 sustituyen los pasos 3–5 de la
  app, y la 14 sustituye la pestaña En vivo.
- Capturas de respaldo en `C:\datos\pdi-coca\capturas\`: `expo-segmentacion.png`, `expo-fourier.png`,
  `expo-zonas.png`, `vivo.png`, `vivo-listo.png`, `validacion-externa.png`, `resumen-balance.png`.
- Si hay tiempo y red local: `coca servir --puerto 8000` sirve la app en http://127.0.0.1:8000 (la prueba en vivo
  necesita Earth Engine, es decir, internet).

## Diez preguntas difíciles (y dos extra)

1. **¿Su sistema detecta coca?** — No. Clasifica texturas visuales. «Textura fina» es compatible con coca y con otros
   cultivos, aparece en los controles (falsas alarmas del {{fa_control}}) y no hay verdad de terreno. El producto es
   una lista de lotes para revisión experta.
2. **Si en cuatro clases apenas supera a la trivial, ¿para qué sirve?** — Para ordenar. Entre los 10 primeros lotes,
   {{p10}} tienen textura fina frente a {{base}} de base; con 100, {{p100}}. Ordenar es más fácil que clasificar: el
   error se concentra en los lotes de puntaje intermedio.
3. **Con κ = {{kappa}}, ¿no está invalidada la referencia?** — Es el límite más importante y lo publicamos. Fija el
   techo: el modelo frente a la referencia da κ {{pe_kappa}}, del orden del acuerdo entre personas. Faltaron
   calibración entre lectores, arbitraje ({{arbitrajes}} arbitrajes) y un experto.
4. **¿Por qué no se ven las plantas?** — Por Nyquist: f<sub>máx</sub> = 1/(2Δx). Con {{res_s2}} m el periodo mínimo es
   {{periodo_min}} m, y el surco es de ≈ {{periodo_surco}} m. Incluso con {{pixel_hr}} m el límite es {{periodo_hr}} m:
   medimos el grano de la textura, no plantas.
5. **¿Cómo evitan evaluar con datos que el modelo ya vio?** — Bloques espaciales de 1 km en la validación cruzada,
   región fuera, y un modelo congelado ({{v0_nombre}}, huella {{v0_huella}}) probado en {{n_prueba}} ventanas de
   regiones que no vio.
6. **¿Por qué no una red profunda?** — Se probaron ResNet-18 por transferencia, un transformer temporal y embeddings
   ResNet-50 ({{alt_emb_resnet}}). Con unos cientos de etiquetas, los descriptores clásicos rinden más.
7. **¿Por qué la serie temporal no ayudó, si la propuesta lo esperaba (H1)?** — {{alt_fenologia}}. La coca se cosecha
   cada 40 a 70 días y los compuestos son bimestrales: el muestreo temporal no resuelve ese ciclo; es Nyquist en el
   tiempo.
8. **¿Validaron la segmentación?** — No contra linderos reales; es un límite declarado. La clase «no es lote» del
   etiquetado registra los errores. Parámetros: marcadores separados {{seg_sep}} px, fusión con umbral
   {{seg_umbral}}, objetos de menos de {{seg_min}} px absorbidos.
9. **¿Cómo funciona la cuenca y por qué el grafo?** — El gradiente se trata como relieve; se inunda desde los
   marcadores y las divisorias son los linderos. La cuenca sobresegmenta ({{seg_cuencas}} regiones en Catatumbo A);
   el grafo de adyacencia une vecinas parecidas y deja {{seg_objetos}} lotes.
10. **AmazonCRIME tiene 0,81; ¿por qué ustedes no?** — {{alt_amazoncrime}}. Mide otra cosa: recortes de 2,5 km con
    «cultivos ilícitos», reflectancia L1C; nuestra etiqueta es la textura de un lote de una hectárea.

11. **(Extra) ¿Por qué el AUC de «textura fina» es más alto que en la guía o en versiones anteriores?** — Por
    un cambio: la referencia es más limpia (con más lecturas dobles, los lotes con lecturas discordantes quedan
    «incierto» y se excluyen: ahora son {{bin_lotes}} lotes). Los rasgos son los mismos que en la corrida anterior.
    Ojo: excluir los discordantes deja los casos más fáciles de leer. AUC medio con la región fuera: {{auc_medio}}.
12. **(Extra) ¿Y la validación interna?** — Anidada por bloques de 1 km, dentro de las ventanas de ajuste: F1 macro
    {{anid_f1}} (exactitud trivial {{anid_trivial}}). Es optimista respecto a la prueba externa ({{pe_f1}}): la
    diferencia es justamente lo que se pierde al cambiar de región (H2).

Banco completo (30 preguntas; sus cifras son de una corrida anterior, usar las de este guion): `docs/guia/cap7_12.tex`, sección «Banco de preguntas».

## Propuesta aprobada frente a entregado

Fuente: `C:\Users\jesui\OneDrive\Escritorio\CHROME\Propuesta_PDI_2026_v3 (2).pdf` (leída), `PLAN.md` §0 y `ESTADO.md`.

| Tema | Propuesta v3 | Entregado |
|---|---|---|
| Ventanas | 6 de 5 × 5 km en 3 regiones (Catatumbo, Putumayo, Nariño) | {{n_ventanas}}: {{n_coca}} en {{n_regiones_coca}} regiones con coca y {{n_controles}} controles; {{n_prueba}} solo para prueba |
| Compuestos | 6 bimestrales, escenas con nubosidad < 30 % | Máscara por píxel (Cloud Score+ ≥ {{umbral_cs}}) y mediana; trimestral si la cobertura no alcanza (cambio en PLAN.md) |
| Referencia | 1.800 objetos, 20 % doble lectura, κ ≥ 0,6 | {{lecturas}} lecturas de {{lotes_etiq}} lotes, {{pares}} pares; κ {{kappa}} |
| Clases | Bloque, mixto denso, mosaico compatible, incierto | Cuatro texturas visuales + incierto (leyenda redefinida por textura, ESTADO.md) |
| Métodos | Reglas, RF, XGBoost, MLP, ResNet-18 | Los cinco, más transformer temporal, ensamble (congelado) y modelo lineal |
| Experimentos | E1–E5, región fuera, curva de aprendizaje | Región fuera, curva de aprendizaje, validación anidada y prueba externa con modelo congelado |
| H1 serie + radar | Mejoran la clase compatible | No se sostuvo (fenología empeora) |
| H2 cambio de región | Cae y se mide | Se sostuvo: F1 {{cv_f1}} → {{pe_f1}} |
| H3 árboles vs red | Igualan o superan | Se sostuvo |
| Control | MATLAB o dos librerías de Python | Contraste scikit-image ↔ OpenCV en las pruebas automáticas |
| Entregable | Script + informe | Aplicación web (modo exposición, En vivo), informe, guía de estudio |
| Uso responsable | No publicar polígonos individuales | Se publican polígonos de lote como «candidatos a revisión» (cambio declarado en PLAN.md) |
| Áreas con intervalo | Estimador de Olofsson | Implementado en el ciclo 1 según ESTADO.md; no se presenta (sin verificar en esta revisión) |
