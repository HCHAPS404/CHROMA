import clsx from 'clsx'
import type { Feature, FeatureCollection, Geometry, Position } from 'geojson'
import { AlertTriangle, LandPlot, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Ficha } from '../componentes/Ficha'
import { Leyenda } from '../componentes/Leyenda'
import { EsqueletoLista, EstadoError, EstadoVacio, TituloSeccion } from '../componentes/ui'
import { useTienda, type ClaveCapa } from '../estado/tienda'
import { colorDeValor } from '../lib/color'
import { useCorrida } from '../lib/corrida'
import { urlArchivo, useGeojson } from '../lib/datos'
import { numero } from '../lib/formato'
import { refMapa } from '../lib/mapa'
import type { Manifiesto } from '../tipos/manifiesto.gen'

type Modo = 'senal' | 'rango'
const ID_CAPA: Record<Modo, string> = { senal: 'predios', rango: 'predios_rango' }
const SENALES = ['nucleo', 'varios_lotes', 'un_lote', 'sin_senal'] as const
const RANGOS = ['microfundio', 'minifundio', 'pequeña', 'mediana', 'grande'] as const

interface Props {
  codigo: string
  vereda: string
  area: number
  rango: string
  senal: string
  lotes: number
  haCand: number
  frac: number
  indice: number
  props: Record<string, unknown>
  geometria: Geometry
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0
}

function leer(fc: FeatureCollection): Props[] {
  return fc.features.map((f: Feature, indice) => {
    const p = (f.properties ?? {}) as Record<string, unknown>
    return {
      codigo: String(p.codigo ?? ''),
      vereda: String(p.vereda ?? ''),
      area: num(p.area_ha),
      rango: String(p.rango ?? ''),
      senal: String(p.senal ?? 'sin_senal'),
      lotes: num(p.lotes),
      haCand: num(p.ha_candidatas),
      frac: num(p.frac_candidata),
      // Con generateId, MapLibre numera los objetos por su posición en el GeoJSON
      indice,
      props: p,
      geometria: f.geometry,
    }
  })
}

function limites(g: Geometry): [number, number, number, number] | null {
  let b: [number, number, number, number] | null = null
  const visitar = (c: Position) => {
    const x = c[0] ?? 0
    const y = c[1] ?? 0
    b = b ? [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)] : [x, y, x, y]
  }
  const recorrer = (arr: unknown): void => {
    if (Array.isArray(arr) && typeof arr[0] === 'number') visitar(arr as Position)
    else if (Array.isArray(arr)) arr.forEach(recorrer)
  }
  if (g.type !== 'GeometryCollection') recorrer(g.coordinates)
  return b
}

export function PanelPredios({ manifiesto }: { manifiesto: Manifiesto }) {
  const corrida = useTienda((s) => s.corrida)
  const visiblesDe = useTienda((s) => s.visiblesDe)
  const seleccion = useTienda((s) => s.seleccion)
  const { base } = useCorrida()
  const [modo, setModo] = useState<Modo>('senal')
  const [busqueda, setBusqueda] = useState('')

  const capa = manifiesto.vectores.find((v) => v.id === ID_CAPA[modo]) ?? manifiesto.vectores.find((v) => v.grupo === 'predios')
  const cand = manifiesto.vectores.find((v) => v.id === 'candidatos_modelo') ?? manifiesto.vectores.find((v) => v.id === 'candidatos')
  const fondo = manifiesto.capas.find((c) => c.id === 'color_verdadero')
  const geo = useGeojson(capa ? urlArchivo(base, capa.archivo) : null)
  const predios = useMemo(() => (geo.data ? leer(geo.data) : []), [geo.data])

  // Capas de la pestaña: color verdadero, predios (por señal o por rango) y lotes candidatos encima
  useEffect(() => {
    if (!corrida || visiblesDe !== corrida) return
    const s = useTienda.getState()
    // Fuera: la otra coloración de predios y los ráster del patrón (el calor tapa los linderos)
    const quitar = new Set<string>(['v:predios', 'v:predios_rango', ...manifiesto.capas.filter((c) => c.grupo === 'patron').map((c) => `r:${c.id}`)])
    const resto = s.visibles.filter((k) => !quitar.has(k))
    // Relleno de predios más tenue para leer los lotes candidatos encima (si el usuario no lo cambió)
    for (const id of ['predios', 'predios_rango']) {
      if (s.opacidades[`v:${id}`] === undefined) s.fijarOpacidad(`v:${id}`, 0.55)
    }
    const poner: ClaveCapa[] = []
    if (fondo) poner.push(`r:${fondo.id}`)
    if (capa) poner.push(`v:${capa.id}`)
    if (cand) poner.push(`v:${cand.id}`)
    s.fijarVisibles([...new Set([...resto, ...poner])], corrida)
    if (s.seleccion && (s.seleccion.capa === 'predios' || s.seleccion.capa === 'predios_rango') && capa && s.seleccion.capa !== capa.id) {
      s.seleccionar({ ...s.seleccion, capa: capa.id })
    }
  }, [corrida, visiblesDe === corrida, capa?.id, cand?.id, fondo?.id, manifiesto])

  const cobertura = manifiesto.cifras.find((c) => c.id === 'cobertura_catastral')
  const cifraPredios = manifiesto.cifras.find((c) => c.id === 'predios')
  const pctCob = typeof cobertura?.valor === 'number' ? cobertura.valor : null
  const baja = pctCob != null && pctCob < 60

  const tabla = useMemo(() => {
    const t = new Map<string, Map<string, { n: number; ha: number }>>()
    for (const p of predios) {
      const fila = t.get(p.rango) ?? new Map<string, { n: number; ha: number }>()
      const c = fila.get(p.senal) ?? { n: 0, ha: 0 }
      c.n += 1
      c.ha += p.area
      fila.set(p.senal, c)
      t.set(p.rango, fila)
    }
    return t
  }, [predios])

  const conSenal = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return predios
      .filter((p) => (q ? p.codigo.toLowerCase().includes(q) || p.vereda.toLowerCase().includes(q) : p.senal !== 'sin_senal'))
      .sort((a, b) => b.haCand - a.haCand || b.area - a.area)
  }, [predios, busqueda])

  const leyendaSenal = manifiesto.vectores.find((v) => v.id === 'predios')?.leyenda
  const etiquetaSenal = (s: string) => (leyendaSenal?.entradas ?? []).find((e) => String(e.valor) === s)?.etiqueta ?? s

  const elegir = (p: Props) => {
    if (!capa) return
    useTienda.getState().seleccionar({ capa: capa.id, id: p.indice, propiedades: p.props })
    const b = limites(p.geometria)
    const m = refMapa.actual
    if (b && m) m.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 80, duration: 600, maxZoom: 16 })
  }

  if (!capa) {
    return (
      <div className="pb-4">
        <TarjetaCobertura pct={pctCob} nota={cobertura?.nota ?? null} n={null} baja />
        <EstadoVacio
          icono={<LandPlot className="size-7" strokeWidth={1.5} />}
          titulo="Sin predios catastrales en esta ventana"
          detalle="El catastro público del IGAC no tiene predios formados aquí. El análisis usa las unidades de la segmentación (objetos), que se ven en Zonas de interés."
        />
      </div>
    )
  }

  return (
    <div className="pb-6" data-pestana="predios">
      <TarjetaCobertura pct={pctCob} nota={cobertura?.nota ?? null} n={cifraPredios ? Number(cifraPredios.valor) : predios.length} baja={baja} notaN={cifraPredios?.nota ?? null} />

      <TituloSeccion>Color de los predios</TituloSeccion>
      <div className="px-4">
        <div className="flex rounded-md border border-borde p-0.5" role="group" aria-label="Colorear predios por">
          {(['senal', 'rango'] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={modo === m}
              onClick={() => setModo(m)}
              className={clsx('h-7 flex-1 rounded text-xs', modo === m ? 'bg-acento-suave font-medium text-acento' : 'text-texto-2 hover:text-texto')}
            >
              {m === 'senal' ? 'Señal de lotes candidatos' : 'Rango de tamaño'}
            </button>
          ))}
        </div>
        {capa.leyenda && (
          <div className="mt-2 rounded-md border border-borde bg-superficie-2 p-2.5">
            <Leyenda leyenda={capa.leyenda} />
          </div>
        )}
        {cand && <p className="mt-1.5 text-[11px] text-texto-3">Encima: {cand.titulo.toLowerCase()}.</p>}
      </div>

      <TituloSeccion>Rango de tamaño × señal</TituloSeccion>
      {geo.isError ? (
        <EstadoError error={geo.error} alReintentar={() => void geo.refetch()} />
      ) : geo.isPending ? (
        <EsqueletoLista filas={3} />
      ) : (
        <div className="px-4">
          <div className="overflow-hidden rounded-lg border border-borde">
            <table className="w-full text-[11px] tabular">
              <thead className="bg-superficie-2 text-texto-3">
                <tr>
                  <th className="px-2 py-1.5 text-left font-medium">Rango</th>
                  {SENALES.map((s) => (
                    <th key={s} className="px-1.5 py-1.5 text-right font-medium" title={etiquetaSenal(s)}>
                      <span className="inline-flex items-center gap-1">
                        <span className="size-2 rounded-sm" style={{ background: colorDeValor(leyendaSenal, s) }} aria-hidden />
                        {s === 'sin_senal' ? 'Sin' : s === 'un_lote' ? '1' : s === 'varios_lotes' ? '2+' : 'Núcl.'}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-borde">
                {RANGOS.filter((r) => tabla.has(r)).map((r) => (
                  <tr key={r}>
                    <td className="px-2 py-1.5 capitalize text-texto-2">{r}</td>
                    {SENALES.map((s) => {
                      const c = tabla.get(r)?.get(s)
                      return (
                        <td key={s} className={clsx('px-1.5 py-1.5 text-right', !c && 'text-texto-3')} title={c ? `${c.n} predios · ${numero(c.ha, 1)} ha` : undefined}>
                          {c ? (
                            <>
                              <span className="font-medium text-texto">{c.n}</span>
                              <span className="block text-[10px] text-texto-3">{numero(c.ha, 0)} ha</span>
                            </>
                          ) : (
                            '·'
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-1 text-[10.5px] text-texto-3">Conteo de predios y su área total. «Núcl.»: algún lote del predio pertenece a un núcleo.</p>
        </div>
      )}

      <TituloSeccion accion={<span className="text-[11px] text-texto-3 tabular">{conSenal.length}</span>}>
        {busqueda ? 'Resultados' : 'Predios con señal'}
      </TituloSeccion>
      <div className="px-4">
        <label className="relative block">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-texto-3" />
          <input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por código predial o vereda"
            className="h-8 w-full rounded-md border border-borde bg-superficie-2 pr-2 pl-7 text-xs text-texto placeholder:text-texto-3 focus:border-acento focus:outline-none"
            aria-label="Buscar predio por código predial o vereda"
          />
        </label>
        {conSenal.length === 0 ? (
          <p className="py-4 text-center text-xs text-texto-3">{busqueda ? 'Ningún predio coincide.' : 'Ningún predio tiene lotes candidatos.'}</p>
        ) : (
          <ul className="mt-2 max-h-[260px] space-y-1 overflow-y-auto pr-1">
            {conSenal.slice(0, 200).map((p) => {
              const activo = seleccion?.capa === capa.id && seleccion.id === p.indice
              return (
                <li key={`${p.codigo}-${p.indice}`}>
                  <button
                    type="button"
                    onClick={() => elegir(p)}
                    aria-pressed={activo}
                    className={clsx(
                      'flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left transition-colors',
                      activo ? 'border-acento/60 bg-acento-suave' : 'border-borde bg-superficie-2 hover:bg-superficie-3',
                    )}
                  >
                    <span className="size-2.5 shrink-0 rounded-sm" style={{ background: colorDeValor(leyendaSenal, p.senal) }} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-mono text-[10.5px] text-texto" title={p.codigo}>
                        …{p.codigo.slice(-14)}
                      </span>
                      <span className="block text-[10.5px] text-texto-3">
                        <span className="capitalize">{p.rango}</span> · {numero(p.area, 1)} ha
                      </span>
                    </span>
                    <span className="text-right text-[11px] tabular">
                      <span className="block font-semibold">{numero(p.haCand, 2)} ha</span>
                      <span className="block text-[10px] text-texto-3">{p.lotes} lote{p.lotes === 1 ? '' : 's'}</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <TituloSeccion>Ficha del predio</TituloSeccion>
      <Ficha manifiesto={manifiesto} />
      <p className="mx-4 mt-3 text-[10.5px] leading-relaxed text-texto-3">
        Fuente: Base Catastral Pública del IGAC (R_TERRENO, CC BY-SA 4.0). La señal indica lotes candidatos del ciclo dentro del predio:
        es un candidato a revisión, no una afirmación sobre el predio ni sus propietarios.
      </p>
    </div>
  )
}

function TarjetaCobertura({ pct, nota, n, baja, notaN }: { pct: number | null; nota: string | null; n: number | null; baja: boolean; notaN?: string | null }) {
  return (
    <div className={clsx('mx-4 mt-4 rounded-lg border p-3', baja ? 'border-aviso/40 bg-aviso-suave' : 'border-borde bg-superficie-2')}>
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <div className="text-[11px] text-texto-3">Cobertura catastral de la ventana</div>
          <div className="mt-0.5 flex items-baseline gap-1">
            <span className={clsx('text-2xl font-semibold tracking-tight tabular', baja && 'text-aviso')}>{pct != null ? numero(pct, 0) : '—'}</span>
            <span className="text-xs text-texto-3">%</span>
          </div>
        </div>
        {n != null && (
          <div className="text-right">
            <div className="text-[11px] text-texto-3">Predios</div>
            <div className="text-lg font-semibold tabular">{n}</div>
            {notaN && <div className="text-[10.5px] text-texto-3">{notaN}</div>}
          </div>
        )}
      </div>
      {pct != null && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-borde-fuerte" aria-hidden>
          <div className={clsx('h-full rounded-full', baja ? 'bg-aviso' : 'bg-acento')} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
        </div>
      )}
      {nota && <p className="mt-1.5 text-[11px] text-texto-2">{nota}</p>}
      {baja && (
        <p className="mt-1.5 flex items-start gap-1.5 text-[11px] leading-snug text-aviso" role="note">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          Catastro escaso: buena parte del área agropecuaria no cae en ningún predio formado. Ahí el análisis usa las unidades de la segmentación.
        </p>
      )}
    </div>
  )
}
