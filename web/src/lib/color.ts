import type { ExpressionSpecification } from 'maplibre-gl'
import type { Leyenda } from '../tipos/manifiesto.gen'

const GRIS = '#8a94a6'

/** Gradiente CSS de una leyenda continua (de mínimo a máximo). */
export function gradienteCss(leyenda: Leyenda, direccion = 'to right'): string {
  const colores = leyenda.colores ?? []
  if (colores.length === 0) return GRIS
  if (colores.length === 1) return colores[0] ?? GRIS
  return `linear-gradient(${direccion}, ${colores.join(', ')})`
}

/**
 * Expresión MapLibre que colorea un campo según la leyenda.
 * Continua: interpolación lineal con paradas equiespaciadas entre mínimo y máximo.
 * Categórica: correspondencia exacta valor → color (comparado como texto).
 */
export function expresionColor(leyenda: Leyenda | null | undefined, campo: string | null | undefined):
  | ExpressionSpecification
  | string {
  if (!leyenda || !campo) return GRIS
  if (leyenda.tipo === 'categorica') {
    const entradas = leyenda.entradas ?? []
    if (entradas.length === 0) return GRIS
    const pares: string[] = []
    for (const e of entradas) pares.push(String(e.valor), e.color)
    return ['match', ['to-string', ['get', campo]], ...pares, GRIS] as ExpressionSpecification
  }
  const colores = leyenda.colores ?? []
  const min = leyenda.minimo ?? 0
  const max = leyenda.maximo ?? 1
  if (colores.length === 0) return GRIS
  if (colores.length === 1 || max <= min) return colores[0] ?? GRIS
  const paradas: (number | string)[] = []
  colores.forEach((c, i) => {
    paradas.push(min + ((max - min) * i) / (colores.length - 1), c)
  })
  return [
    'case',
    ['==', ['typeof', ['get', campo]], 'number'],
    ['interpolate', ['linear'], ['get', campo], ...paradas],
    GRIS,
  ] as ExpressionSpecification
}

/** Color de un valor puntual según la leyenda (para la ficha y las tarjetas). */
export function colorDeValor(leyenda: Leyenda | null | undefined, valor: unknown): string {
  if (!leyenda) return GRIS
  if (leyenda.tipo === 'categorica') {
    return (leyenda.entradas ?? []).find((e) => String(e.valor) === String(valor))?.color ?? GRIS
  }
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return GRIS
  const colores = leyenda.colores ?? []
  if (colores.length === 0) return GRIS
  const min = leyenda.minimo ?? 0
  const max = leyenda.maximo ?? 1
  const t = max > min ? Math.min(1, Math.max(0, (valor - min) / (max - min))) : 0
  return interpolarHex(colores, t)
}

function interpolarHex(colores: string[], t: number): string {
  if (colores.length === 1) return colores[0] ?? GRIS
  const pos = t * (colores.length - 1)
  const i = Math.min(colores.length - 2, Math.floor(pos))
  const f = pos - i
  const a = hexARgb(colores[i] ?? GRIS)
  const b = hexARgb(colores[i + 1] ?? GRIS)
  if (!a || !b) return colores[i] ?? GRIS
  const m = a.map((v, k) => Math.round(v + ((b[k] ?? v) - v) * f))
  return `rgb(${m[0]}, ${m[1]}, ${m[2]})`
}

function hexARgb(hex: string): [number, number, number] | null {
  const h = hex.trim().replace('#', '')
  const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6)
  if (!/^[0-9a-fA-F]{6}$/.test(n)) return null
  return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16)]
}
