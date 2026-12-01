import clsx from 'clsx'
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { numero } from '../lib/formato'

/** Colores fijos de las clases de la capa 2 (los mismos del pipeline y del etiquetado). */
export const COLOR_CLASE: Record<string, string> = {
  bloque: '#E69F00',
  pasto: '#F0E442',
  mixto: '#009E73',
  coca: '#D55E00',
  incierto: '#999999',
  no_lote: '#56B4E9',
}

export const NOMBRE_CLASE: Record<string, string> = {
  bloque: 'Ordenado y uniforme',
  pasto: 'Abierto liso',
  mixto: 'Copas grandes mezcladas',
  coca: 'Compatible con coca (textura fina)',
  incierto: 'Incierto',
  no_lote: 'No es lote',
}

/** Colores por familia de rasgos (Okabe-Ito + gris; seguros para daltonismo). */
export const COLOR_FAMILIA: Record<string, string> = {
  espectral: '#0072B2',
  fenologia: '#009E73',
  radar: '#CC79A7',
  forma: '#E69F00',
  textura: '#D55E00',
  contexto: '#56B4E9',
  embedding: '#9F7AEA',
  todas: '#94A3B8',
  otra: '#999999',
}

export const NOMBRE_FAMILIA: Record<string, string> = {
  espectral: 'Espectral',
  fenologia: 'Fenología',
  radar: 'Radar',
  forma: 'Forma y borde',
  textura: 'Textura',
  contexto: 'Contexto',
  embedding: 'Embedding',
  todas: 'Todas',
  otra: 'Otra',
}

export function pct(v: number | null | undefined, d = 1): string {
  return v == null || !Number.isFinite(v) ? '—' : `${numero(v * 100, d)} %`
}

/** Ancho real del contenedor (px): los gráficos dibujan 1 unidad = 1 píxel y el texto no se escala. */
export function useAncho(predeterminado: number): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null)
  const [ancho, setAncho] = useState(predeterminado)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const medir = () => {
      // Con `zoom` de CSS (modo presentación) el rectángulo viene en píxeles de pantalla: se devuelve a los del elemento.
      const escala = (el as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || 1
      const w = Math.round(el.getBoundingClientRect().width / escala)
      if (w > 0) setAncho(w)
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, ancho]
}

/** Marcas «bonitas» para un eje. */
export function marcas(min: number, max: number, n = 5): number[] {
  if (!(max > min)) return [min]
  const paso0 = (max - min) / n
  const pot = 10 ** Math.floor(Math.log10(paso0))
  const r = paso0 / pot
  const paso = (r >= 5 ? 10 : r >= 2 ? 5 : r >= 1 ? 2 : 1) * pot
  const out: number[] = []
  for (let v = Math.ceil(min / paso) * paso; v <= max + paso * 1e-9; v += paso) out.push(+v.toFixed(10))
  return out
}

/** Tarjeta de gráfico con título, subtítulo y pie opcional. */
export function Marco({ titulo, subtitulo, pie, accion, children, className, id }: {
  titulo: ReactNode
  subtitulo?: ReactNode
  pie?: ReactNode
  accion?: ReactNode
  children: ReactNode
  className?: string
  id?: string
}) {
  return (
    <section id={id} className={clsx('flex min-w-0 flex-col rounded-xl border border-borde bg-superficie p-4', className)}>
      <header className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-texto">{titulo}</h3>
          {subtitulo && <p className="mt-0.5 text-xs leading-relaxed text-texto-2">{subtitulo}</p>}
        </div>
        {accion}
      </header>
      <div className="min-w-0 flex-1">{children}</div>
      {pie && <footer className="mt-3 text-[11px] leading-relaxed text-texto-3">{pie}</footer>}
    </section>
  )
}

export function LeyendaSimple({ items }: { items: { color: string; etiqueta: string; trazo?: 'linea' | 'discontinua' | 'caja' }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-texto-2">
      {items.map((it) => (
        <li key={it.etiqueta} className="flex items-center gap-1.5">
          {it.trazo === 'linea' || it.trazo === 'discontinua' ? (
            <svg width="16" height="8" aria-hidden>
              <line x1="0" y1="4" x2="16" y2="4" stroke={it.color} strokeWidth="2" strokeDasharray={it.trazo === 'discontinua' ? '3 2' : undefined} />
            </svg>
          ) : (
            <span className="size-2.5 rounded-sm" style={{ background: it.color }} aria-hidden />
          )}
          {it.etiqueta}
        </li>
      ))}
    </ul>
  )
}

// --------------------------------------------------------------------------- barras horizontales
export interface FilaBarra {
  id: string
  etiqueta: string
  valor: number | null
  lo?: number | null
  hi?: number | null
  color?: string
  destacado?: boolean
  nota?: string
}

export function BarrasH({ filas, dominio = [0, 1], referencia, formato = (v) => numero(v, 3), anchoEtiqueta = 150, etiquetaEje }: {
  filas: FilaBarra[]
  dominio?: [number, number]
  referencia?: { valor: number; etiqueta: string }
  formato?: (v: number) => string
  anchoEtiqueta?: number
  etiquetaEje?: string
}) {
  const idT = useId()
  const [sobre, setSobre] = useState<string | null>(null)
  const [ref, medido] = useAncho(560)
  const ANCHO = Math.max(320, medido)
  const ALTO_FILA = 24
  const M = { izq: anchoEtiqueta, der: 56, sup: 8, inf: 26 }
  const alto = M.sup + M.inf + filas.length * ALTO_FILA
  const [d0, d1] = dominio
  const x = (v: number) => M.izq + ((Math.min(Math.max(v, d0), d1) - d0) / (d1 - d0 || 1)) * (ANCHO - M.izq - M.der)
  const ticks = marcas(d0, d1, 5)

  return (
    <div ref={ref} className="w-full">
    <svg viewBox={`0 0 ${ANCHO} ${alto}`} width={ANCHO} height={alto} className="block max-w-full" role="img" aria-labelledby={idT} onMouseLeave={() => setSobre(null)}>
      <title id={idT}>Gráfico de barras: {filas.map((f) => `${f.etiqueta} ${f.valor == null ? 'sin dato' : formato(f.valor)}`).join('; ')}</title>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1={M.sup} y2={alto - M.inf} className="stroke-borde" strokeWidth={1} />
          <text x={x(t)} y={alto - M.inf + 13} textAnchor="middle" className="fill-texto-3 text-[10px] tabular">{numero(t, 2)}</text>
        </g>
      ))}
      {etiquetaEje && (
        <text x={(M.izq + ANCHO - M.der) / 2} y={alto - 2} textAnchor="middle" className="fill-texto-3 text-[10px]">{etiquetaEje}</text>
      )}
      {filas.map((f, i) => {
        const y = M.sup + i * ALTO_FILA
        const activo = sobre === f.id
        const color = f.color ?? 'var(--acento)'
        return (
          <g key={f.id} onMouseEnter={() => setSobre(f.id)}>
            <rect x={0} y={y} width={ANCHO} height={ALTO_FILA} fill={activo ? 'var(--superficie-3)' : 'transparent'} opacity={0.5} />
            <text x={M.izq - 8} y={y + ALTO_FILA / 2 + 3.5} textAnchor="end" className={clsx('text-[11px]', f.destacado ? 'fill-texto font-semibold' : 'fill-texto-2')}>
              {f.etiqueta.length > 26 ? `${f.etiqueta.slice(0, 25)}…` : f.etiqueta}
            </text>
            {f.valor != null && (
              <>
                <rect x={x(d0)} y={y + 5} width={Math.max(1, x(f.valor) - x(d0))} height={ALTO_FILA - 10} rx={2.5} fill={color} opacity={f.destacado || activo ? 1 : 0.78} />
                {f.lo != null && f.hi != null && (
                  <g className="stroke-texto" strokeWidth={1.3}>
                    <line x1={x(f.lo)} x2={x(f.hi)} y1={y + ALTO_FILA / 2} y2={y + ALTO_FILA / 2} />
                    <line x1={x(f.lo)} x2={x(f.lo)} y1={y + 7} y2={y + ALTO_FILA - 7} />
                    <line x1={x(f.hi)} x2={x(f.hi)} y1={y + 7} y2={y + ALTO_FILA - 7} />
                  </g>
                )}
                <text x={ANCHO - M.der + 6} y={y + ALTO_FILA / 2 + 3.5} className={clsx('text-[11px] tabular', f.destacado ? 'fill-texto font-semibold' : 'fill-texto-2')}>
                  {formato(f.valor)}
                </text>
              </>
            )}
            {f.valor == null && (
              <text x={x(d0) + 4} y={y + ALTO_FILA / 2 + 3.5} className="fill-texto-3 text-[11px]">sin dato</text>
            )}
            <title>
              {`${f.etiqueta}: ${f.valor == null ? 'sin dato' : formato(f.valor)}${f.lo != null && f.hi != null ? ` (IC 95 % ${formato(f.lo)} – ${formato(f.hi)})` : ''}${f.nota ? ` · ${f.nota}` : ''}`}
            </title>
          </g>
        )
      })}
      {referencia && (
        <g>
          <line x1={x(referencia.valor)} x2={x(referencia.valor)} y1={M.sup - 4} y2={alto - M.inf} className="stroke-texto" strokeWidth={1.3} strokeDasharray="4 3" />
          <text x={x(referencia.valor) + 4} y={M.sup + 4} className="fill-texto text-[10px] font-medium">{referencia.etiqueta}</text>
        </g>
      )}
    </svg>
    </div>
  )
}

// --------------------------------------------------------------------------- gráfico XY
export interface SerieXY {
  id: string
  nombre: string
  color: string
  puntos: { x: number; y: number; n?: number }[]
  banda?: { x: number; lo: number; hi: number }[]
  discontinua?: boolean
  conPuntos?: boolean
}

export function GraficoXY({ series, dominioX, dominioY = [0, 1], tituloX, tituloY, diagonal, lineaV, formatoX = (v) => numero(v, 2), formatoY = (v) => numero(v, 2) }: {
  series: SerieXY[]
  dominioX: [number, number]
  dominioY?: [number, number]
  tituloX: string
  tituloY: string
  diagonal?: boolean
  lineaV?: { x: number; etiqueta: string }
  formatoX?: (v: number) => string
  formatoY?: (v: number) => string
}) {
  const idT = useId()
  const [sobre, setSobre] = useState<{ s: string; i: number } | null>(null)
  const [ref, medido] = useAncho(520)
  const ANCHO = Math.max(300, medido)
  const ALTO = Math.round(Math.min(320, Math.max(220, ANCHO * 0.55)))
  const M = { izq: 46, der: 14, sup: 12, inf: 40 }
  const [x0, x1] = dominioX
  const [y0, y1] = dominioY
  const px = (v: number) => M.izq + ((v - x0) / (x1 - x0 || 1)) * (ANCHO - M.izq - M.der)
  const py = (v: number) => ALTO - M.inf - ((v - y0) / (y1 - y0 || 1)) * (ALTO - M.sup - M.inf)
  const tx = marcas(x0, x1, 5)
  const ty = marcas(y0, y1, 5)
  const punto = sobre ? series.find((s) => s.id === sobre.s)?.puntos[sobre.i] : undefined
  const serieSobre = sobre ? series.find((s) => s.id === sobre.s) : undefined

  return (
    <div ref={ref} className="w-full">
    <svg viewBox={`0 0 ${ANCHO} ${ALTO}`} width={ANCHO} height={ALTO} className="block max-w-full" role="img" aria-labelledby={idT} onMouseLeave={() => setSobre(null)}>
      <title id={idT}>{`${tituloY} frente a ${tituloX}: ${series.map((s) => s.nombre).join(', ')}`}</title>
      {ty.map((t) => (
        <g key={`y${t}`}>
          <line x1={M.izq} x2={ANCHO - M.der} y1={py(t)} y2={py(t)} className="stroke-borde" />
          <text x={M.izq - 6} y={py(t) + 3.5} textAnchor="end" className="fill-texto-3 text-[10px] tabular">{formatoY(t)}</text>
        </g>
      ))}
      {tx.map((t) => (
        <text key={`x${t}`} x={px(t)} y={ALTO - M.inf + 14} textAnchor="middle" className="fill-texto-3 text-[10px] tabular">{formatoX(t)}</text>
      ))}
      <line x1={M.izq} x2={ANCHO - M.der} y1={ALTO - M.inf} y2={ALTO - M.inf} className="stroke-borde-fuerte" />
      <line x1={M.izq} x2={M.izq} y1={M.sup} y2={ALTO - M.inf} className="stroke-borde-fuerte" />
      <text x={(M.izq + ANCHO - M.der) / 2} y={ALTO - 6} textAnchor="middle" className="fill-texto-2 text-[11px]">{tituloX}</text>
      <text transform={`translate(12 ${(M.sup + ALTO - M.inf) / 2}) rotate(-90)`} textAnchor="middle" className="fill-texto-2 text-[11px]">{tituloY}</text>
      {diagonal && (
        <line x1={px(Math.max(x0, y0))} y1={py(Math.max(x0, y0))} x2={px(Math.min(x1, y1))} y2={py(Math.min(x1, y1))} className="stroke-texto-3" strokeDasharray="4 3" />
      )}
      {lineaV && (
        <g>
          <line x1={px(lineaV.x)} x2={px(lineaV.x)} y1={M.sup} y2={ALTO - M.inf} className="stroke-acento" strokeWidth={1.4} strokeDasharray="4 3" />
          <text x={px(lineaV.x) + 4} y={M.sup + 10} className="fill-acento text-[10px] font-medium">{lineaV.etiqueta}</text>
        </g>
      )}
      {series.map((s) => (
        <g key={s.id}>
          {s.banda && s.banda.length > 1 && (
            <path
              d={`M ${s.banda.map((b) => `${px(b.x)} ${py(b.hi)}`).join(' L ')} L ${[...s.banda].reverse().map((b) => `${px(b.x)} ${py(b.lo)}`).join(' L ')} Z`}
              fill={s.color}
              opacity={0.18}
            />
          )}
          {s.puntos.length > 1 && (
            <polyline
              points={s.puntos.map((p) => `${px(p.x)},${py(p.y)}`).join(' ')}
              fill="none"
              stroke={s.color}
              strokeWidth={2}
              strokeDasharray={s.discontinua ? '5 3' : undefined}
              strokeLinejoin="round"
            />
          )}
          {(s.conPuntos ?? true) &&
            s.puntos.map((p, i) => (
              <circle
                key={i}
                cx={px(p.x)}
                cy={py(p.y)}
                r={sobre?.s === s.id && sobre.i === i ? 5 : 3.2}
                fill={s.color}
                className="stroke-superficie"
                strokeWidth={1.2}
                onMouseEnter={() => setSobre({ s: s.id, i })}
              >
                <title>{`${s.nombre}: ${tituloX} ${formatoX(p.x)} · ${tituloY} ${formatoY(p.y)}${p.n != null ? ` · n = ${p.n}` : ''}`}</title>
              </circle>
            ))}
        </g>
      ))}
      {punto && serieSobre && (
        <g pointerEvents="none">
          <rect
            x={Math.min(px(punto.x) + 8, ANCHO - 170)}
            y={Math.max(py(punto.y) - 34, M.sup)}
            width={162}
            height={28}
            rx={5}
            className="fill-superficie-3 stroke-borde-fuerte"
          />
          <text x={Math.min(px(punto.x) + 16, ANCHO - 162)} y={Math.max(py(punto.y) - 34, M.sup) + 12} className="fill-texto text-[10px] font-medium">
            {serieSobre.nombre}
          </text>
          <text x={Math.min(px(punto.x) + 16, ANCHO - 162)} y={Math.max(py(punto.y) - 34, M.sup) + 23} className="fill-texto-2 text-[10px] tabular">
            {`${formatoX(punto.x)} → ${formatoY(punto.y)}${punto.n != null ? ` (n = ${punto.n})` : ''}`}
          </text>
        </g>
      )}
    </svg>
    </div>
  )
}

// --------------------------------------------------------------------------- matriz de confusión
export function MatrizConfusion({ clases, valores }: { clases: string[]; valores: number[][] }) {
  const n = clases.length
  const sumasFila = valores.map((f) => f.reduce((a, b) => a + b, 0))
  const total = sumasFila.reduce((a, b) => a + b, 0)
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-1 text-xs" aria-label="Matriz de confusión: filas referencia, columnas predicción">
        <thead>
          <tr>
            <th className="w-32 text-left text-[10px] font-normal text-texto-3" scope="col">
              referencia ↓ · predicción →
            </th>
            {clases.map((c) => (
              <th key={c} scope="col" className="px-1 pb-1 text-center font-medium text-texto-2">
                <span className="inline-flex items-center gap-1">
                  <span className="size-2 rounded-sm" style={{ background: COLOR_CLASE[c] ?? '#999' }} aria-hidden />
                  {NOMBRE_CLASE[c] ?? c}
                </span>
              </th>
            ))}
            <th scope="col" className="px-1 text-right font-normal text-texto-3">n</th>
          </tr>
        </thead>
        <tbody>
          {valores.slice(0, n).map((fila, i) => {
            const s = sumasFila[i] ?? 0
            const ci = clases[i] ?? ''
            return (
              <tr key={ci}>
                <th scope="row" className="pr-2 text-left font-medium text-texto-2">
                  <span className="inline-flex items-center gap-1">
                    <span className="size-2 rounded-sm" style={{ background: COLOR_CLASE[ci] ?? '#999' }} aria-hidden />
                    {NOMBRE_CLASE[ci] ?? ci}
                  </span>
                </th>
                {fila.slice(0, n).map((v, j) => {
                  const p = s ? v / s : 0
                  const diag = i === j
                  return (
                    <td
                      key={j}
                      className="h-12 min-w-16 rounded-md text-center align-middle tabular"
                      style={{
                        background: diag
                          ? `color-mix(in srgb, var(--acento) ${Math.round(12 + p * 70)}%, transparent)`
                          : `color-mix(in srgb, var(--peligro) ${Math.round(p * 60)}%, transparent)`,
                      }}
                      title={`Referencia ${NOMBRE_CLASE[ci] ?? ci}, predicho ${NOMBRE_CLASE[clases[j] ?? ''] ?? clases[j]}: ${v} (${pct(p)} de la fila)`}
                    >
                      <div className={clsx('text-sm font-semibold', p > 0.45 ? 'text-texto' : 'text-texto-2')}>{numero(v, 0)}</div>
                      <div className="text-[10px] text-texto-3">{pct(p, 0)}</div>
                    </td>
                  )
                })}
                <td className="pl-1 text-right text-texto-3 tabular">{numero(s, 0)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="mt-1 text-[11px] text-texto-3">
        Total {numero(total, 0)} objetos. Diagonal en el color de acento (aciertos); fuera de la diagonal, en rojo, la intensidad es la fracción de la fila.
      </p>
    </div>
  )
}
