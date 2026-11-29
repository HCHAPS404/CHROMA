const cache = new Map<number, Intl.NumberFormat>()

function nf(decimales: number): Intl.NumberFormat {
  let f = cache.get(decimales)
  if (!f) {
    f = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: decimales })
    cache.set(decimales, f)
  }
  return f
}

export function numero(v: number, decimales = 2): string {
  if (!Number.isFinite(v)) return '—'
  return nf(decimales).format(v)
}

/** Formatea un valor arbitrario de parámetros/métricas/campos. */
export function valor(v: unknown, decimales = 3): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'number') return numero(v, Math.abs(v) >= 1000 ? 0 : decimales)
  if (typeof v === 'boolean') return v ? 'sí' : 'no'
  return String(v)
}

export function duracion(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s)) return '—'
  if (s < 1) return `${Math.round(s * 1000)} ms`
  if (s < 60) return `${numero(s, 1)} s`
  const m = Math.floor(s / 60)
  return `${m} min ${Math.round(s - m * 60)} s`
}

export function fecha(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })
}

/** «ndvi_media» → «ndvi media»; conserva siglas. */
// Sufijos de unidad en las claves del pipeline (orden: del más largo al más corto)
const UNIDADES: [string, string][] = [
  ['_ciclos_m', 'ciclos/m'],
  ['_ha_km2', 'ha/km²'],
  ['_deg', '°'],
  ['_px', 'px'],
  ['_ha', 'ha'],
  ['_db', 'dB'],
  ['_bits', 'bits'],
  ['_s', 's'],
  ['_m', 'm'],
]

// Palabras que las claves escriben sin tilde
const TILDES: Record<string, string> = {
  area: 'área', fraccion: 'fracción', orientacion: 'orientación', periodo: 'periodo', perimetro: 'perímetro',
  cuantizacion: 'cuantización', resolucion: 'resolución', reduccion: 'reducción', concentracion: 'concentración',
  vertices: 'vértices', minimo: 'mínimo', maximo: 'máximo', minima: 'mínima', maxima: 'máxima', min: 'mín.',
  max: 'máx.', indice: 'índice', vegetacion: 'vegetación', compacidad: 'compacidad', interpolacion: 'interpolación',
  orbita: 'órbita', agrupacion: 'agrupación', fusion: 'fusión', separacion: 'separación', estructurada: 'estructurada',
  precision: 'precisión', exhaustividad: 'exhaustividad', elevacion: 'elevación', pendiente: 'pendiente',
  dimensiones: 'dimensiones', semilla: 'semilla', silueta: 'silueta', coseno: 'coseno', inercia: 'inercia',
  sensibilidad: 'sensibilidad', perdida: 'pérdida', nubosa: 'nubosa', poligonos: 'polígonos', anio: 'año',
  rmse: 'RMSE', ndvi: 'NDVI', ndmi: 'NDMI', ndwi: 'NDWI', vh: 'VH', vv: 'VV', dw: 'Dynamic World', pca: 'PCA',
  rag: 'RAG', s1: 'S1', otsu: 'Otsu', nyquist: 'Nyquist', worldcover: 'WorldCover', clahe: 'CLAHE', lee: 'Lee',
  rapido: 'rápido', numero: 'número', tamano: 'tamaño', categoria: 'categoría', mediana: 'mediana',
}

/** Convierte una clave del pipeline (p. ej. «orientacion_dominante_deg») en etiqueta legible
 *  («Orientación dominante (°)»). Las claves ya legibles (con espacios) se devuelven tal cual. */
export function etiquetaClave(k: string): string {
  if (k.includes(' ')) return k
  let base = k
  let unidad = ''
  for (const [suf, u] of UNIDADES) {
    if (base.endsWith(suf) && base.length > suf.length) {
      base = base.slice(0, -suf.length)
      unidad = u
      break
    }
  }
  const palabras = base.split('_').filter(Boolean).map((p) => TILDES[p.toLowerCase()] ?? p)
  const t = palabras.join(' ')
  const cap = t.charAt(0).toUpperCase() + t.slice(1)
  return unidad ? `${cap} (${unidad})` : cap
}
