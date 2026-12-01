# Guía de etiquetado — PDI-COCA

Leer completa antes de empezar (5 min). La calidad de las métricas depende de que los tres
anotadores decidan con el mismo criterio.

## Acceso
- Enlace: **https://helmut-chs--pdi-coca.us-east.modal.run/?pestana=etiquetado**
- Escribe tu nombre (siempre el mismo) y la **clave de acceso del equipo** (la comparte Helmut).
- Funciona en cualquier navegador; no hay que instalar nada. Las etiquetas se guardan al instante en la nube.

## Qué se ve
- **Izquierda:** Sentinel-2 2024 a 10 m (falso color: la vegetación activa es roja; `V` cambia a color verdadero).
- **Derecha:** imagen de muy alta resolución (Esri). **Su fecha es desconocida y puede ser de otro año.**
- **Contorno amarillo:** el objeto a etiquetar. Contornos tenues: sus vecinos.
- La lectura es **ciega al modelo**: no se muestra ningún índice ni predicción. No busques el objeto en otras pestañas.

## Atajos
| Tecla | Acción |
|---|---|
| `1` | Ordenado y uniforme |
| `2` | Abierto liso |
| `3` | Copas grandes mezcladas |
| `4` | Textura fina y apretada (patrón compatible con coca) |
| `5` | Incierto |
| `6` | No es lote (error de segmentación) |
| `B` | Marcar certeza **baja** antes de elegir la clase |
| `S` | Saltar (no se etiqueta) |
| `Z` / Retroceso | Deshacer la última etiqueta |
| `V` | Falso color ↔ color verdadero |

## Qué se clasifica: lo que SE VE, no la especie
Desde una foto satelital nadie puede reconocer con seguridad si una mata es plátano, yuca o coca. **No
tienes que saberlo.** Solo describe la **textura y la forma** de lo que hay dentro del contorno amarillo:
¿es **liso**, **ordenado**, de **copas grandes** o de **grano fino**? La interpretación agronómica (entre
paréntesis) la hace el análisis después.

| Tecla | Lo que ves | Interpretación probable |
|---|---|---|
| **2 · Abierto liso** | Superficie **lisa, sin grano**, de un tono casi parejo, como pintada con brocha ancha. Puede tener árboles sueltos con su sombra, caminos de ganado o cercas (líneas finas rectas). | Potrero, rastrojo bajo |
| **1 · Ordenado y uniforme** | Patrón **regular repetido**: puntos en cuadrícula o hileras parejas, borde recto, lote grande. Parece «dibujado con regla». | Palma, cultivo comercial |
| **3 · Copas grandes mezcladas** | **Manchas redondas de distintos tamaños**, cada una con su **sombra** al lado, desordenadas. A menudo junto a una casa o al borde del bosque. | Plátano, frutales, cacao, rastrojo alto |
| **4 · Textura fina y apretada** | Verde **claro**, textura **fina como lija o granulada**, sin copas individuales ni sombras sueltas; a veces **rayitas paralelas muy juntas** o tierra entre hileras. Lote pequeño de borde irregular, metido en el bosque o en ladera, a veces con troncos o tierra de una tala reciente. | **Patrón compatible con coca** (también yuca o maíz: por eso es «compatible») |
| **5 · Incierto** | No se distingue nada: borroso, nubes, sombra fuerte, o la foto de la derecha no coincide con la de 2024 de la izquierda. | — |
| **6 · No es lote** | El contorno encierra bosque cerrado, agua, vía, casas o suelo desnudo extenso. | Error del recorte |

## Cómo mirar
1. **Acércate al máximo** en el mapa de la derecha (rueda del ratón). Liso, grano fino y copas solo se distinguen de cerca.
2. **Compara con el vecino.** El potrero de al lado casi siempre es liso: si el lote se ve **más claro y más granulado**, es pista de textura fina (4).
3. **Busca sombras.** Copas grandes (3) = sombras redondas individuales. Textura fina (4) = sin sombras sueltas.
4. **Mira el borde.** Recto y largo → ordenado (1). Irregular y metido en el bosque → favorece textura fina (4).
5. **Confirma con la izquierda (Sentinel-2 2024, falso color).** Rojo intenso = vegetación activa; rojo apagado o gris = poco verde o suelo. Si a la izquierda hay claro y a la derecha bosque, la foto es de otro año → `5`.

## Reglas de decisión
1. **Mayoría de área:** si el polígono mezcla dos clases, elige la que ocupa más de la mitad. Si ninguna domina, `5`.
2. **Desacuerdo de fechas:** si alta resolución y Sentinel-2 cuentan historias distintas, manda Sentinel-2 (es 2024). Si no puedes decidir, `5`.
3. **Duda razonable → certeza baja (`B`)**, no `incierto`. Usa `5` solo cuando de verdad no hay elemento para decidir.
4. **Nunca** consultes la etiqueta de un compañero. El 20 % de los objetos los leen dos personas para medir el acuerdo (κ); si se copian, la medida no vale.
5. Unos **10–15 s por objeto**. Si tardas más de 30 s, decide con certeza baja o salta.
6. Trabaja en **bloques de 45 minutos** con pausa: después de eso la calidad cae.

## Cómo se reparte el trabajo (cola «doble»)
- **Cada lote lo leen dos personas distintas, de forma independiente**, y un **núcleo común** de ~40 lotes por zona lo leen las tres. Así se reparte el esfuerzo y a la vez se mide el
  **acuerdo entre personas** (κ de Cohen) en todas las zonas, no solo en unos pocos lotes.
- **Las zonas nuevas van primero** (Nariño, Cauca y dos controles). Cualquier tramo inicial de la cola es una muestra equilibrada, así que **se puede parar en cualquier momento**.
- El panel muestra **«Tu avance»** (tus lecturas) y el **avance del equipo** (lecturas hechas / necesarias). Ver un número grande en «Equipo» no significa que tú lo hayas hecho.
- **Usa SIEMPRE el mismo nombre y que sea distinto al de los demás.** Si dos personas usan el mismo nombre, sus lecturas se mezclan y se pierde la independencia.
- **No comentes tus decisiones con nadie hasta terminar:** un acuerdo copiado no mide nada. Y no cambies de criterio a mitad: si dudas, pulsa **B** (certeza baja).
- **No uses la pestaña Patrones mientras etiquetas**: muestra referencias y contaminaría tu lectura a ciegas.

## Meta (cambió el 30-nov)
Ya no hace falta etiquetar los 550. El análisis automático de textura propone la clase de cada lote y **tu
etiquetado a ciegas sirve para medir qué tan bien acierta**: con **100–150 lotes** (≈ 30–40 min) alcanza para
medir su exactitud con intervalo de confianza. La cola ya viene ordenada para que cualquier tramo inicial sea
una muestra equilibrada, así que puedes parar cuando quieras. Más etiquetas = intervalos más estrechos.
Los lotes «raros» (que el sistema no logra ubicar en ningún grupo) se revisan aparte, en la pestaña
**Patrones**, viendo las referencias; esa revisión no cuenta para la medida a ciegas.

Referencia original (si se quisiera etiquetar todo): 550 objetos (110 con doble lectura) ≈ 660 lecturas,
**~1 hora cada una** con tres personas.
El panel derecho muestra el avance del equipo, tu ritmo y el acuerdo κ (objetivo ≥ 0,6; si queda por
debajo, se revisa la leyenda antes de entrenar).

## Después
Helmut corre `coca entrenar --fuente modal`: entrena, valida y publica el Ciclo 1 en la misma app
(pestañas Modelos y Resumen).
