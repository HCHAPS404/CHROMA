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
| `1` | Bloque homogéneo |
| `2` | Pasto o rastrojo |
| `3` | Cultivo mixto denso |
| `4` | Compatible con coca |
| `5` | Incierto |
| `6` | No es lote (error de segmentación) |
| `B` | Marcar certeza **baja** antes de elegir la clase |
| `S` | Saltar (no se etiqueta) |
| `Z` / Retroceso | Deshacer la última etiqueta |
| `V` | Falso color ↔ color verdadero |

## Criterios por clase
Decide sobre la **imagen de muy alta resolución**; usa Sentinel-2 para confirmar que en 2024 seguía igual.

| Clase | Se ve así en alta resolución | No confundir con |
|---|---|---|
| **1 · Bloque homogéneo** | Lote grande y uniforme, borde recto. Palma: retícula regular de copas en estrella. Cacao/frutal en hileras regulares. Pasto mejorado en franjas parejas. | Pasto natural (más irregular, árboles dispersos) |
| **2 · Pasto o rastrojo** | Superficie lisa, verde claro o amarillento, senderos de ganado, árboles sueltos, cercas. Rastrojo: matorral bajo irregular, sin patrón de siembra. | Coca joven (tiene textura granulada y surcos) |
| **3 · Cultivo mixto denso** | Copas de distinto tamaño mezcladas: plátano (hojas grandes en estrella), yuca, frutales; suele estar junto a una casa. Textura gruesa. | Bosque secundario (dosel continuo, sin patrón) |
| **4 · Compatible con coca** | Lote pequeño (casi siempre < 3 ha) de arbustos bajos **verde claro con textura fina y granulada**, a veces en **surcos apretados** (líneas paralelas finas). Frecuente: claro reciente con troncos o suelo visible, encajado en el bosque o en ladera, lejos de vivienda. | Cultivo mixto (copas grandes), pasto (liso), rastrojo (sin surcos) |
| **5 · Incierto** | No se puede decidir: imagen borrosa, nubes, imagen base claramente de otro año (p. ej. bosque en alta resolución pero claro en Sentinel-2), cultivo bajo dosel. | — |
| **6 · No es lote** | El polígono no es uso agropecuario: bosque cerrado, río, vía, casas, suelo desnudo extenso. | — |

## Reglas de decisión
1. **Mayoría de área:** si el polígono mezcla dos clases, elige la que ocupa más de la mitad. Si ninguna domina, `5`.
2. **Desacuerdo de fechas:** si alta resolución y Sentinel-2 cuentan historias distintas, manda Sentinel-2 (es 2024). Si no puedes decidir, `5`.
3. **Duda razonable → certeza baja (`B`)**, no `incierto`. Usa `5` solo cuando de verdad no hay elemento para decidir.
4. **Nunca** consultes la etiqueta de un compañero. El 20 % de los objetos los leen dos personas para medir el acuerdo (κ); si se copian, la medida no vale.
5. Unos **10–15 s por objeto**. Si tardas más de 30 s, decide con certeza baja o salta.
6. Trabaja en **bloques de 45 minutos** con pausa: después de eso la calidad cae.

## Meta
550 objetos en 4 ventanas (110 con doble lectura) ≈ 660 lecturas. Con tres personas, **~1 hora cada una**.
El panel derecho muestra el avance del equipo, tu ritmo y el acuerdo κ (objetivo ≥ 0,6; si queda por
debajo, se revisa la leyenda antes de entrenar).

## Después
Helmut corre `coca entrenar --fuente modal`: entrena, valida y publica el Ciclo 1 en la misma app
(pestañas Modelos y Resumen).
