import clsx from 'clsx'
import { ArrowLeftRight, ChevronLeft, ChevronRight, Clock, ImageOff } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Comparador } from '../componentes/Comparador'
import { GuiaDetalle, GuiaPorQue, SeccionDetalle } from '../componentes/GuiaEtapa'
import { IndicadorTecnica } from '../componentes/IndicadorTecnica'
import { TECNICA_ETAPA } from '../datos/tecnicas'
import { Histograma } from '../componentes/Histograma'
import { Boton, BotonIcono, Chip, EstadoVacio, Tecla, TituloSeccion } from '../componentes/ui'
import { guiaDeEtapa } from '../datos/guiaEtapas'
import { ETAPAS_CLAVE } from '../datos/recorrido'
import { useTienda } from '../estado/tienda'
import { ORDEN_GRUPO_ETAPA, TITULOS_GRUPO_ETAPA } from '../lib/corrida'
import { urlArchivo } from '../lib/datos'
import { duracion, etiquetaClave, valor } from '../lib/formato'
import { precargar } from '../lib/patrones'
import type { Etapa, Manifiesto, Vista } from '../tipos/manifiesto.gen'

function etapasOrdenadas(m: Manifiesto) {
  return [...m.etapas].sort((a, b) => a.orden - b.orden)
}

/** Etapas que se recorren: todas o solo las clave (más la elegida, si no es clave). Por defecto, las clave en modo
 *  exposición y todas fuera de él; el conmutador fija la preferencia. Un ciclo sin etapas clave las muestra todas. */
function useEtapaActual(m: Manifiesto) {
  const id = useTienda((s) => s.etapa)
  const preferencia = useTienda((s) => s.etapasClave)
  const expo = useTienda((s) => s.expo)
  const todas = useMemo(() => etapasOrdenadas(m), [m])
  const hayClave = todas.some((e) => ETAPAS_CLAVE.includes(e.id))
  const soloClave = (preferencia ?? expo) && hayClave
  const lista = useMemo(() => (soloClave ? todas.filter((e) => ETAPAS_CLAVE.includes(e.id) || e.id === id) : todas), [todas, soloClave, id])
  const i = Math.max(0, lista.findIndex((e) => e.id === id))
  return { todas, lista, i, etapa: lista[i] ?? null, soloClave, hayClave }
}

function ConmutadorEtapas({ soloClave, compacto }: { soloClave: boolean; compacto?: boolean }) {
  const opciones = [
    { clave: true, nombre: 'Etapas clave', ayuda: 'Solo las etapas que se muestran en la exposición' },
    { clave: false, nombre: 'Todas', ayuda: 'Todas las etapas del procesamiento' },
  ]
  return (
    <div className={clsx('flex items-center rounded-md border border-borde bg-superficie-2 p-0.5 text-xs', compacto ? 'h-7' : 'h-8')} role="group" aria-label="Etapas que se muestran">
      {opciones.map((o) => (
        <button
          key={o.nombre}
          type="button"
          title={o.ayuda}
          aria-pressed={soloClave === o.clave}
          onClick={() => useTienda.getState().fijarEtapasClave(o.clave)}
          className={clsx(
            'rounded px-2.5 whitespace-nowrap transition-colors',
            compacto ? 'h-6' : 'h-7 flex-1',
            soloClave === o.clave ? 'bg-acento-suave font-medium text-acento' : 'text-texto-2 hover:text-texto',
          )}
        >
          {o.nombre}
        </button>
      ))}
    </div>
  )
}

/* ---------------------------------------------------------------- Panel: lista de etapas */

export function PanelProceso({ manifiesto }: { manifiesto: Manifiesto }) {
  const { todas, lista, etapa, soloClave, hayClave } = useEtapaActual(manifiesto)
  const elegirEtapa = useTienda((s) => s.elegirEtapa)
  const activa = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    activa.current?.scrollIntoView({ block: 'nearest' })
  }, [etapa?.id])

  const grupos = useMemo(() => {
    const g = new Map<string, Etapa[]>()
    for (const e of lista) g.set(e.grupo, [...(g.get(e.grupo) ?? []), e])
    return [...g.entries()].sort((a, b) => ORDEN_GRUPO_ETAPA.indexOf(a[0]) - ORDEN_GRUPO_ETAPA.indexOf(b[0]))
  }, [lista])

  const total = todas.reduce((s, e) => s + (e.duracion_s ?? 0), 0)

  if (todas.length === 0) {
    return <EstadoVacio titulo="Esta corrida no registró etapas" />
  }

  return (
    <div className="pb-4">
      <div className="flex items-center justify-between gap-2 px-4 pt-4 text-xs text-texto-2">
        <span>
          <span className="font-semibold text-texto tabular">{lista.length}</span>
          {soloClave ? ` de ${todas.length} etapas` : ' etapas'}
        </span>
        <span className="flex items-center gap-1 tabular">
          <Clock className="size-3.5" /> {duracion(total)}
        </span>
      </div>
      {hayClave && (
        <div className="px-4 pt-3">
          <ConmutadorEtapas soloClave={soloClave} />
        </div>
      )}
      {grupos.map(([grupo, etapas]) => (
        <section key={grupo}>
          <TituloSeccion>{TITULOS_GRUPO_ETAPA[grupo] ?? grupo}</TituloSeccion>
          <ul className="space-y-0.5 px-2">
            {etapas.map((e) => {
              const sel = e.id === etapa?.id
              return (
                <li key={e.id}>
                  <button
                    ref={sel ? activa : undefined}
                    type="button"
                    onClick={() => elegirEtapa(e.id)}
                    aria-current={sel ? 'step' : undefined}
                    className={clsx(
                      'group flex w-full items-start gap-2.5 rounded-md px-2 py-2 text-left transition-colors',
                      sel ? 'bg-acento-suave' : 'hover:bg-superficie-3',
                    )}
                  >
                    <span
                      className={clsx(
                        'mt-px flex size-5 shrink-0 items-center justify-center rounded text-[10px] font-semibold tabular',
                        sel ? 'bg-acento text-acento-texto' : 'bg-superficie-3 text-texto-2 group-hover:bg-borde',
                      )}
                    >
                      {e.orden}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={clsx('block truncate text-[13px] font-medium', sel ? 'text-texto' : 'text-texto')}>
                        {e.titulo}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1">
                        {(e.semana ?? []).map((s) => (
                          <Chip key={s} tono={sel ? 'acento' : 'neutro'}>
                            S{s}
                          </Chip>
                        ))}
                        <span className="text-[11px] text-texto-3 tabular">{duracion(e.duracion_s)}</span>
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

/* ---------------------------------------------------------------- Visor principal */

export function VisorProceso({ manifiesto, base }: { manifiesto: Manifiesto; base: string }) {
  const { todas, lista, i, etapa, soloClave, hayClave } = useEtapaActual(manifiesto)
  const elegirEtapa = useTienda((s) => s.elegirEtapa)
  const expo = useTienda((s) => s.expo)

  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => {
      // En modo exposición las flechas cambian de paso del recorrido (las etapas, con los botones)
      if (useTienda.getState().expo) return
      const t = e.target as HTMLElement | null
      if (t && (t.closest('input, select, textarea, [role="slider"], [role="group"], [cmdk-root]') || t.isContentEditable)) return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        const sig = lista[Math.min(lista.length - 1, i + 1)]
        if (sig) elegirEtapa(sig.id)
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        const ant = lista[Math.max(0, i - 1)]
        if (ant) elegirEtapa(ant.id)
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', alTecla)
    return () => window.removeEventListener('keydown', alTecla)
  }, [lista, i, elegirEtapa])

  if (!etapa) {
    return (
      <div className="flex h-full items-center justify-center">
        <EstadoVacio titulo="Sin etapas para mostrar" />
      </div>
    )
  }

  return (
    <div className="absolute inset-0 flex flex-col gap-3 overflow-hidden bg-fondo p-4 animate-entrar" key={etapa.id}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-texto-3">
            <span className="tabular">
              {soloClave ? `Etapa clave ${i + 1} de ${lista.length} · n.º ${etapa.orden} de ${todas.length}` : `Etapa ${i + 1} de ${lista.length}`}
            </span>
            <span aria-hidden>·</span>
            <span>{TITULOS_GRUPO_ETAPA[etapa.grupo] ?? etapa.grupo}</span>
            <span aria-hidden>·</span>
            <span className="flex items-center gap-1 tabular">
              <Clock className="size-3" />
              {duracion(etapa.duracion_s)}
            </span>
          </div>
          <h1 className="mt-0.5 truncate text-lg font-semibold tracking-tight">{etapa.titulo}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-texto-2">
            {(etapa.semana ?? []).map((s) => (
              <Chip key={s} tono="acento">
                Semana {s}
              </Chip>
            ))}
            <span className="truncate">{etapa.tema_temario}</span>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {hayClave && <ConmutadorEtapas soloClave={soloClave} compacto />}
          {!expo && (
            <span className="mr-1 hidden items-center gap-1 text-[11px] text-texto-3 xl:flex">
              <Tecla>←</Tecla>
              <Tecla>→</Tecla> navegar
            </span>
          )}
          <Boton tamano="sm" onClick={() => lista[i - 1] && elegirEtapa(lista[i - 1]!.id)} disabled={i === 0}>
            <ChevronLeft className="size-4" /> Anterior
          </Boton>
          <Boton tamano="sm" onClick={() => lista[i + 1] && elegirEtapa(lista[i + 1]!.id)} disabled={i >= lista.length - 1}>
            Siguiente <ChevronRight className="size-4" />
          </Boton>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_400px]">
        <VistasEtapa etapa={etapa} base={base} />
        <aside className="min-h-0 space-y-4 overflow-y-auto pr-1 pb-2" aria-label="Detalle de la etapa">
          <DetalleEtapa etapa={etapa} expo={expo} />
        </aside>
      </div>
    </div>
  )
}

function seleccionInicial(vistas: Vista[]): { izq: string | null; der: string | null } {
  const noFig = vistas.filter((v) => v.rol !== 'figura')
  const entrada = noFig.find((v) => v.rol === 'entrada')
  const salida = noFig.find((v) => v.rol !== 'entrada')
  if (entrada && salida) return { izq: entrada.id, der: salida.id }
  if (noFig.length >= 2) return { izq: noFig[0]!.id, der: noFig[1]!.id }
  const una = noFig[0] ?? vistas[0]
  return { izq: una?.id ?? null, der: null }
}

/** Selección que muestra la vista `id`: sola si es una figura; si no, a la derecha de la entrada de la comparación principal. */
function seleccionCon(vistas: Vista[], id: string): { izq: string | null; der: string | null } {
  const v = vistas.find((x) => x.id === id)
  const principal = seleccionInicial(vistas)
  if (!v) return principal
  if (v.rol === 'figura' || principal.izq == null) return { izq: v.id, der: null }
  return principal.izq === v.id ? principal : { izq: principal.izq, der: v.id }
}

function VistasEtapa({ etapa, base }: { etapa: Etapa; base: string }) {
  const vistas = useMemo(() => etapa.vistas ?? [], [etapa.vistas])
  const principal = useMemo(() => seleccionInicial(vistas), [vistas])
  const pedida = useTienda((s) => s.vistaPedida)
  const [sel, setSel] = useState(() => {
    const p = useTienda.getState().vistaPedida
    return p?.etapa === etapa.id ? seleccionCon(vistas, p.vista) : seleccionInicial(vistas)
  })
  const [todasLasVistas, setTodasLasVistas] = useState(false)
  const porId = useMemo(() => new Map(vistas.map((v) => [v.id, v])), [vistas])
  const izq = sel.izq ? porId.get(sel.izq) : undefined
  const der = sel.der ? porId.get(sel.der) : undefined
  const comparables = vistas.filter((v) => v.rol !== 'figura')

  // Vista pedida por el recorrido de la exposición: se muestra y se consume
  useEffect(() => {
    if (pedida?.etapa !== etapa.id) return
    setSel(seleccionCon(vistas, pedida.vista))
    useTienda.getState().pedirVista(null)
  }, [pedida, etapa.id, vistas])

  // Solo se adelantan las dos imágenes de la comparación activa; las demás se piden al elegirlas
  const urlIzq = izq ? urlArchivo(base, izq.archivo) : null
  const urlDer = der && izq?.rol !== 'figura' ? urlArchivo(base, der.archivo) : null
  useEffect(() => {
    precargar([urlIzq, urlDer].filter((u): u is string => u != null))
  }, [urlIzq, urlDer])

  if (vistas.length === 0 || !izq) {
    return (
      <div className="flex min-h-0 items-center justify-center rounded-lg border border-dashed border-borde">
        <EstadoVacio titulo="Esta etapa no tiene vistas" icono={<ImageOff className="size-7" strokeWidth={1.5} />} />
      </div>
    )
  }

  const esFigura = izq.rol === 'figura'
  const describir = (v: Vista | undefined) => v?.descripcion
  // Miniaturas: las dos de la comparación principal (y las que estén en pantalla); el resto, al desplegar
  const idsPrincipales = new Set([principal.izq, principal.der].filter((x): x is string => x != null))
  const miniaturasBase = idsPrincipales.size
  const miniaturas = todasLasVistas ? vistas : vistas.filter((v) => idsPrincipales.has(v.id) || v.id === sel.izq || (!esFigura && v.id === sel.der))

  return (
    <div className="flex min-h-0 flex-col gap-2">
      {!esFigura && comparables.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <SelectorVista etiqueta="Izquierda" valor={sel.izq} opciones={comparables} alCambiar={(id) => setSel((s) => ({ ...s, izq: id }))} />
          <BotonIcono
            etiqueta="Intercambiar lados"
            onClick={() => setSel((s) => (s.der ? { izq: s.der, der: s.izq } : s))}
            disabled={!sel.der}
            className="size-7"
          >
            <ArrowLeftRight className="size-3.5" />
          </BotonIcono>
          <SelectorVista
            etiqueta="Derecha"
            valor={sel.der}
            opciones={comparables}
            permitirNinguna
            alCambiar={(id) => setSel((s) => ({ ...s, der: id }))}
          />
        </div>
      )}
      <div className="relative min-h-[240px] flex-1">
        <Comparador
          izquierda={{ url: urlArchivo(base, izq.archivo), titulo: izq.titulo }}
          derecha={!esFigura && der ? { url: urlArchivo(base, der.archivo), titulo: der.titulo } : null}
        />
      </div>
      {(describir(izq) || (!esFigura && describir(der))) && (
        <p className="text-xs leading-relaxed text-texto-2">
          {[describir(izq), !esFigura ? describir(der) : undefined].filter(Boolean).join(' · ')}
        </p>
      )}
      {vistas.length > 1 && (
        <div className="flex shrink-0 items-stretch gap-2 overflow-x-auto pb-1" role="listbox" aria-label="Vistas de la etapa">
          {miniaturas.map((v) => {
            const activa = v.id === sel.izq || (!esFigura && v.id === sel.der)
            return (
              <button
                key={v.id}
                type="button"
                role="option"
                aria-selected={activa}
                title={v.titulo}
                onClick={() => {
                  if (v.rol === 'figura') setSel({ izq: v.id, der: null })
                  else if (esFigura) setSel(seleccionInicial(vistas.filter((x) => x.id === v.id || x.rol !== 'figura')))
                  else if (v.id !== sel.izq) setSel((s) => ({ ...s, der: v.id }))
                }}
                className={clsx(
                  'group relative h-16 w-20 shrink-0 overflow-hidden rounded-md border bg-superficie-2 transition-colors',
                  activa ? 'border-acento ring-1 ring-acento' : 'border-borde hover:border-borde-fuerte',
                )}
              >
                <img
                  src={urlArchivo(base, v.archivo)}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className={clsx('size-full', v.rol === 'figura' ? 'object-contain p-0.5' : 'object-cover pixelado')}
                />
                <span className="absolute inset-x-0 bottom-0 truncate bg-black/65 px-1 py-0.5 text-[9.5px] text-white">{v.titulo}</span>
              </button>
            )
          })}
          {vistas.length > miniaturasBase && (
            <button
              type="button"
              aria-expanded={todasLasVistas}
              onClick={() => setTodasLasVistas((v) => !v)}
              className="flex h-16 shrink-0 items-center rounded-md border border-dashed border-borde-fuerte px-3 text-xs font-medium whitespace-nowrap text-texto-2 transition-colors hover:bg-superficie-2 hover:text-texto"
            >
              {todasLasVistas ? 'Ver solo las principales' : `Ver las ${vistas.length} vistas`}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function SelectorVista({
  etiqueta,
  valor: v,
  opciones,
  alCambiar,
  permitirNinguna,
}: {
  etiqueta: string
  valor: string | null
  opciones: Vista[]
  alCambiar: (id: string | null) => void
  permitirNinguna?: boolean
}) {
  return (
    <label className="flex min-w-0 items-center gap-1.5">
      <span className="text-texto-3">{etiqueta}</span>
      <select
        value={v ?? ''}
        onChange={(e) => alCambiar(e.target.value || null)}
        className="h-7 max-w-[15rem] min-w-0 cursor-pointer truncate rounded-md border border-borde bg-superficie-2 px-2 text-xs text-texto hover:bg-superficie-3"
      >
        {permitirNinguna && <option value="">— Ninguna (vista única) —</option>}
        {opciones.map((o) => (
          <option key={o.id} value={o.id}>
            {o.titulo}
          </option>
        ))}
      </select>
    </label>
  )
}

function DetalleEtapa({ etapa, expo }: { etapa: Etapa; expo: boolean }) {
  const parametros = Object.entries(etapa.parametros ?? {})
  const metricas = Object.entries(etapa.metricas ?? {})
  const histogramas = etapa.histogramas ?? []
  // Guía escrita a mano (por qué, parámetros, código). Si la etapa no está en la guía, no se muestra.
  const guia = guiaDeEtapa(etapa.id)
  const descripcion = (
    <SeccionDetalle titulo="Descripción">
      <p className="text-sm leading-relaxed text-texto-2">{etapa.descripcion}</p>
    </SeccionDetalle>
  )
  return (
    <>
      {/* En modo exposición va primero el porqué; parámetros, código e histogramas quedan plegados con el título a la vista */}
      {TECNICA_ETAPA[etapa.id] && <IndicadorTecnica tecnica={TECNICA_ETAPA[etapa.id]!} />}
      {!expo && descripcion}
      {guia && <GuiaPorQue guia={guia} />}
      {expo && descripcion}
      {etapa.formula && (
        <SeccionDetalle titulo="Fórmula">
          <pre className="overflow-x-auto rounded-md border border-borde bg-superficie-2 px-3 py-2 font-mono text-xs leading-relaxed whitespace-pre-wrap text-texto">
            {etapa.formula}
          </pre>
        </SeccionDetalle>
      )}
      {metricas.length > 0 && (
        <SeccionDetalle titulo="Resultados">
          <dl className="grid grid-cols-2 gap-2">
            {metricas.map(([k, v]) => (
              <div key={k} className="rounded-md border border-borde bg-superficie-2 px-2.5 py-2">
                <dt className="truncate text-[11px] text-texto-3" title={etiquetaClave(k)}>
                  {etiquetaClave(k)}
                </dt>
                <dd className="truncate text-sm font-semibold tabular" title={valor(v)}>
                  {valor(v)}
                </dd>
              </div>
            ))}
          </dl>
        </SeccionDetalle>
      )}
      {parametros.length > 0 && (
        <SeccionDetalle titulo="Parámetros" plegada={expo}>
          <table className="w-full overflow-hidden rounded-md border border-borde bg-superficie text-xs">
            <tbody>
              {parametros.map(([k, v]) => (
                <tr key={k} className="border-b border-borde last:border-0 odd:bg-superficie-2">
                  <th scope="row" className="px-2.5 py-1.5 text-left font-normal text-texto-2">
                    {etiquetaClave(k)}
                  </th>
                  <td className="px-2.5 py-1.5 text-right font-medium break-all tabular">{valor(v)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </SeccionDetalle>
      )}
      {guia && <GuiaDetalle guia={guia} plegada={expo} />}
      {histogramas.length > 0 && (
        <SeccionDetalle titulo="Histogramas" plegada={expo}>
          <div className="space-y-2">
            {histogramas.map((h, k) => (
              <Histograma key={`${h.etiqueta}-${k}`} datos={h} />
            ))}
          </div>
        </SeccionDetalle>
      )}
    </>
  )
}
