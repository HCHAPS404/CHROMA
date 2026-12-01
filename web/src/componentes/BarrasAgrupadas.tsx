import { useId, useState } from 'react'
import { numero } from '../lib/formato'
import { marcas, useAncho } from './graficos'

export interface SerieBarras {
  id: string
  nombre: string
  color: string
}

export interface GrupoBarras {
  id: string
  etiqueta: string
  /** Un valor por serie, en el mismo orden que `series`. */
  valores: (number | null)[]
  /** Marca de referencia propia del grupo (p. ej. la exactitud trivial de la región). */
  marca?: number | null
  nota?: string
}

/** Barras verticales agrupadas con referencias opcionales: una línea global y una marca por grupo. */
export function BarrasAgrupadas({ series, grupos, dominio = [0, 1], referencia, nombreMarca, tituloY, formato = (v) => numero(v, 2) }: {
  series: SerieBarras[]
  grupos: GrupoBarras[]
  dominio?: [number, number]
  referencia?: { valor: number; etiqueta: string }
  nombreMarca?: string
  tituloY: string
  formato?: (v: number) => string
}) {
  const idT = useId()
  const [sobre, setSobre] = useState<string | null>(null)
  const [ref, medido] = useAncho(560)
  const ANCHO = Math.max(320, medido)
  const ALTO = 268
  const M = { izq: 44, der: referencia ? 58 : 12, sup: 18, inf: 46 }
  const [d0, d1] = dominio
  const py = (v: number) => ALTO - M.inf - ((Math.min(Math.max(v, d0), d1) - d0) / (d1 - d0 || 1)) * (ALTO - M.sup - M.inf)
  const anchoGrupo = (ANCHO - M.izq - M.der) / Math.max(1, grupos.length)
  const anchoBarra = Math.max(6, Math.min(30, (anchoGrupo * 0.78) / Math.max(1, series.length)))
  const anchoBloque = anchoBarra * series.length
  // El valor sobre cada barra crece con el ancho disponible (legible proyectado) sin llegar a solaparse con el vecino.
  const tamanoValor = anchoBarra >= 26 ? 10.5 : anchoBarra >= 21 ? 9.5 : 8
  const ticks = marcas(d0, d1, 5)
  const resumen = grupos
    .map((g) => `${g.etiqueta}: ${series.map((s, i) => `${s.nombre} ${g.valores[i] == null ? 'sin dato' : formato(g.valores[i] as number)}`).join(', ')}${g.marca != null && nombreMarca ? `, ${nombreMarca} ${formato(g.marca)}` : ''}`)
    .join('; ')

  return (
    <div ref={ref} className="w-full">
      <svg viewBox={`0 0 ${ANCHO} ${ALTO}`} width={ANCHO} height={ALTO} className="block max-w-full" role="img" aria-labelledby={idT} onMouseLeave={() => setSobre(null)}>
        <title id={idT}>{`${tituloY} por grupo. ${resumen}`}</title>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.izq} x2={ANCHO - M.der} y1={py(t)} y2={py(t)} className="stroke-borde" />
            <text x={M.izq - 6} y={py(t) + 3.5} textAnchor="end" className="fill-texto-3 text-[11px] tabular">{numero(t, 2)}</text>
          </g>
        ))}
        <line x1={M.izq} x2={ANCHO - M.der} y1={py(d0)} y2={py(d0)} className="stroke-borde-fuerte" />
        <text transform={`translate(11 ${(M.sup + ALTO - M.inf) / 2}) rotate(-90)`} textAnchor="middle" className="fill-texto-2 text-[11px]">{tituloY}</text>
        {grupos.map((g, gi) => {
          const x0 = M.izq + gi * anchoGrupo + (anchoGrupo - anchoBloque) / 2
          const activo = sobre === g.id
          return (
            <g key={g.id} onMouseEnter={() => setSobre(g.id)}>
              <rect x={M.izq + gi * anchoGrupo} y={M.sup} width={anchoGrupo} height={ALTO - M.inf - M.sup} fill={activo ? 'var(--superficie-3)' : 'transparent'} opacity={0.45} />
              {series.map((s, si) => {
                const v = g.valores[si]
                if (v == null) return null
                const x = x0 + si * anchoBarra
                const yTop = py(v)
                return (
                  <g key={s.id}>
                    <rect x={x + 1} y={yTop} width={Math.max(2, anchoBarra - 2)} height={Math.max(1, py(d0) - yTop)} rx={2} fill={s.color} opacity={activo ? 1 : 0.85}>
                      <title>{`${g.etiqueta} · ${s.nombre}: ${formato(v)}`}</title>
                    </rect>
                    <text x={x + anchoBarra / 2} y={yTop - 3} textAnchor="middle" className="fill-texto-2 tabular" style={{ fontSize: tamanoValor }}>{formato(v)}</text>
                  </g>
                )
              })}
              {g.marca != null && (
                <g>
                  <line x1={x0 - 4} x2={x0 + anchoBloque + 4} y1={py(g.marca)} y2={py(g.marca)} className="stroke-texto" strokeWidth={2} strokeDasharray="4 2" />
                  <title>{`${g.etiqueta} · ${nombreMarca ?? 'referencia'}: ${formato(g.marca)}`}</title>
                </g>
              )}
              <text x={M.izq + gi * anchoGrupo + anchoGrupo / 2} y={ALTO - M.inf + 14} textAnchor="middle" className={activo ? 'fill-texto text-xs font-medium' : 'fill-texto-2 text-xs'}>
                {g.etiqueta}
              </text>
              {g.nota && <text x={M.izq + gi * anchoGrupo + anchoGrupo / 2} y={ALTO - M.inf + 27} textAnchor="middle" className="fill-texto-3 text-[10px] tabular">{g.nota}</text>}
            </g>
          )
        })}
        {referencia && (
          <g>
            <line x1={M.izq} x2={ANCHO - M.der + 4} y1={py(referencia.valor)} y2={py(referencia.valor)} className="stroke-peligro" strokeWidth={1.5} strokeDasharray="6 3" />
            <text x={ANCHO - M.der + 8} y={py(referencia.valor) + 3.5} className="fill-peligro text-[11px] font-medium">{referencia.etiqueta}</text>
          </g>
        )}
      </svg>
    </div>
  )
}
