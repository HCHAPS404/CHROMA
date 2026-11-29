/* Tipos de la línea de tiempo (movimiento satelital), escritos a mano a partir de
 * `src/coca/manifiesto.py` (LineaTiempo, Fotograma, PuntoCenso): el JSON Schema exportado por
 * `coca esquema` todavía no los incluye. Mantener sincronizado con el modelo de Python. */

export interface Fotograma {
  anio: number
  /** PNG del compuesto anual (mismo estiramiento en todos los años), relativo a linea.json */
  color: string
  /** PNG RGBA: pérdida de bosque de ese año (Hansen) */
  perdida?: string | null
  /** PNG RGBA: cambio del embedding frente al año anterior */
  cambio?: string | null
  ha_perdida: number
  ndvi_medio?: number | null
  cambio_medio?: number | null
  escenas?: number
  /** Fracción de píxeles con dato válido en el compuesto */
  cobertura?: number
  /** False si hay pocas escenas o cobertura < 90 % */
  confiable?: boolean
}

export interface PuntoCenso {
  anio: number
  ha: number
  fuente: string
}

export interface LineaTiempo {
  id: string
  titulo: string
  escala: 'ventana' | 'region'
  resolucion_m: number
  esquinas_wgs84: number[][]
  bbox_wgs84: number[]
  anios: number[]
  fotogramas: Fotograma[]
  ha_bosque_2000: number
  municipio_censo?: string | null
  censo?: PuntoCenso[]
  /** Ventanas de trabajo contenidas (para dibujar sus recuadros) */
  ventanas?: string[]
  nota?: string | null
}
