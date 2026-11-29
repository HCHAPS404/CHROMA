import { useId, useMemo, useState } from 'react'
import { numero } from '../lib/formato'
import type { Histograma as THistograma } from '../tipos/manifiesto.gen'

const ANCHO = 320
const ALTO = 112
const M = { izq: 4, der: 4, sup: 18, inf: 18 }

/** Histograma en SVG: barras, eje con extremos y línea de umbral con etiqueta. */
export function Histograma({ datos }: { datos: THistograma }) {
  const idTitulo = useId()
  const [sobre, setSobre] = useState<number | null>(null)
  const { bordes, conteos } = datos
  const n = Math.min(conteos.length, Math.max(0, bordes.length - 1))

  const geo = useMemo(() => {
    if (n === 0) return null
    const x0 = bordes[0] ?? 0
    const x1 = bordes[n] ?? 1
    const rango = x1 - x0 || 1
    const maxC = Math.max(1, ...conteos.slice(0, n))
    const ancho = ANCHO - M.izq - M.der
    const alto = ALTO - M.sup - M.inf
    const ax = (v: number) => M.izq + ((v - x0) / rango) * ancho
    const barras = Array.from({ length: n }, (_, i) => {
      const a = ax(bordes[i] ?? x0)
      const b = ax(bordes[i + 1] ?? x1)
      const h = ((conteos[i] ?? 0) / maxC) * alto
      return { x: a, w: Math.max(0.5, b - a - 0.6), y: M.sup + alto - h, h }
    })
    return { x0, x1, ax, barras, total: conteos.slice(0, n).reduce((s, c) => s + c, 0) }
  }, [bordes, conteos, n])

  if (!geo) return null
  const u = datos.umbral
  const ux = u != null && u >= geo.x0 && u <= geo.x1 ? geo.ax(u) : null
  const iSobre = sobre != null ? sobre : null

  return (
    <figure className="rounded-lg border border-borde bg-superficie-2 p-3">
      <figcaption id={idTitulo} className="mb-1 flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium text-texto">{datos.etiqueta}</span>
        <span className="text-texto-3 tabular">
          {iSobre != null
            ? `[${numero(bordes[iSobre] ?? 0, 3)}, ${numero(bordes[iSobre + 1] ?? 0, 3)}) · ${numero(conteos[iSobre] ?? 0, 0)}`
            : `${numero(geo.total, 0)} píxeles`}
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${ANCHO} ${ALTO}`}
        className="block h-auto w-full"
        role="img"
        aria-labelledby={idTitulo}
        onMouseLeave={() => setSobre(null)}
      >
        {geo.barras.map((b, i) => (
          <rect
            key={i}
            x={b.x}
            y={b.y}
            width={b.w}
            height={b.h}
            rx={0.5}
            className={i === iSobre ? 'fill-texto' : 'fill-texto-3'}
            opacity={i === iSobre ? 0.9 : 0.55}
            onMouseEnter={() => setSobre(i)}
          />
        ))}
        {/* zonas de captura de puntero por bin (incluye bins vacíos) */}
        {geo.barras.map((b, i) => (
          <rect
            key={`h${i}`}
            x={b.x}
            y={M.sup}
            width={b.w + 0.6}
            height={ALTO - M.sup - M.inf}
            fill="transparent"
            onMouseEnter={() => setSobre(i)}
          />
        ))}
        <line x1={M.izq} x2={ANCHO - M.der} y1={ALTO - M.inf} y2={ALTO - M.inf} className="stroke-borde-fuerte" />
        <text x={M.izq} y={ALTO - 4} className="fill-texto-3 text-[9px] tabular">
          {numero(geo.x0, 3)}
        </text>
        <text x={ANCHO - M.der} y={ALTO - 4} textAnchor="end" className="fill-texto-3 text-[9px] tabular">
          {numero(geo.x1, 3)}
        </text>
        {ux != null && u != null && (
          <g>
            <line x1={ux} x2={ux} y1={M.sup - 4} y2={ALTO - M.inf} className="stroke-acento" strokeWidth={1.5} strokeDasharray="3 2" />
            <text
              x={Math.min(ANCHO - M.der, Math.max(M.izq, ux))}
              y={11}
              textAnchor={ux > ANCHO * 0.7 ? 'end' : ux < ANCHO * 0.3 ? 'start' : 'middle'}
              className="fill-acento text-[9.5px] font-medium tabular"
            >
              {(datos.umbral_etiqueta ?? 'Umbral') + ` = ${numero(u, 3)}`}
            </text>
          </g>
        )}
      </svg>
    </figure>
  )
}
