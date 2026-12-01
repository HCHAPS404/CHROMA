import clsx from 'clsx'
import { ArrowLeftRight, ChevronLeft, ChevronRight, Clock, ImageOff } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Comparador } from '../componentes/Comparador'
import { GuiaDetalle, GuiaPorQue } from '../componentes/GuiaEtapa'
import { Histograma } from '../componentes/Histograma'
import { Boton, BotonIcono, Chip, EstadoVacio, Tecla, TituloSeccion } from '../componentes/ui'
import { guiaDeEtapa } from '../datos/guiaEtapas'
import { useTienda } from '../estado/tienda'
import { ORDEN_GRUPO_ETAPA, TITULOS_GRUPO_ETAPA } from '../lib/corrida'
import { urlArchivo } from '../lib/datos'
import { duracion, etiquetaClave, valor } from '../lib/formato'
import type { Etapa, Manifiesto, Vista } from '../tipos/manifiesto.gen'

function etapasOrdenadas(m: Manifiesto) {
  return [...m.etapas].sort((a, b) => a.orden - b.orden)
}

function useEtapaActual(m: Manifiesto) {
  const id = useTienda((s) => s.etapa)
  const lista = useMemo(() => etapasOrdenadas(m), [m])
  const i = Math.max(0, lista.findIndex((e) => e.id === id))
  return { lista, i, etapa: lista[i] ?? null }
}

/* ---------------------------------------------------------------- Panel: lista de etapas */

export function PanelProceso({ manifiesto }: { manifiesto: Manifiesto }) {
  const { lista, etapa } = useEtapaActual(manifiesto)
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

  const total = lista.reduce((s, e) => s + (e.duracion_s ?? 0), 0)

  if (lista.length === 0) {
    return <EstadoVacio titulo="Esta corrida no registró etapas" />
  }

  return (
    <div className="pb-4">
      <div className="flex items-center justify-between gap-2 px-4 pt-4 text-xs text-texto-2">
        <span>
          <span className="font-semibold text-texto tabular">{lista.length}</span> etapas
        </span>
        <span className="flex items-center gap-1 tabular">
          <Clock className="size-3.5" /> {duracion(total)}
        </span>
      </div>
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
  const { lista, i, etapa } = useEtapaActual(manifiesto)
  const elegirEtapa = useTienda((s) => s.elegirEtapa)

  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => {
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
              Etapa {i + 1} de {lista.length}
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
          <span className="mr-1 hidden items-center gap-1 text-[11px] text-texto-3 xl:flex">
            <Tecla>←</Tecla>
            <Tecla>→</Tecla> navegar
          </span>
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
          <DetalleEtapa etapa={etapa} />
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

function VistasEtapa({ etapa, base }: { etapa: Etapa; base: string }) {
  const vistas = useMemo(() => etapa.vistas ?? [], [etapa.vistas])
  const [sel, setSel] = useState(() => seleccionInicial(vistas))
  const porId = useMemo(() => new Map(vistas.map((v) => [v.id, v])), [vistas])
  const izq = sel.izq ? porId.get(sel.izq) : undefined
  const der = sel.der ? porId.get(sel.der) : undefined
  const comparables = vistas.filter((v) => v.rol !== 'figura')

  if (vistas.length === 0 || !izq) {
    return (
      <div className="flex min-h-0 items-center justify-center rounded-lg border border-dashed border-borde">
        <EstadoVacio titulo="Esta etapa no tiene vistas" icono={<ImageOff className="size-7" strokeWidth={1.5} />} />
      </div>
    )
  }

  const esFigura = izq.rol === 'figura'
  const describir = (v: Vista | undefined) => v?.descripcion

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
        <div className="flex shrink-0 gap-2 overflow-x-auto pb-1" role="listbox" aria-label="Vistas de la etapa">
          {vistas.map((v) => {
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
                  className={clsx('size-full', v.rol === 'figura' ? 'object-contain p-0.5' : 'object-cover pixelado')}
                />
                <span className="absolute inset-x-0 bottom-0 truncate bg-black/65 px-1 py-0.5 text-[9.5px] text-white">{v.titulo}</span>
              </button>
            )
          })}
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

function DetalleEtapa({ etapa }: { etapa: Etapa }) {
  const parametros = Object.entries(etapa.parametros ?? {})
  const metricas = Object.entries(etapa.metricas ?? {})
  const histogramas = etapa.histogramas ?? []
  // Guía escrita a mano (por qué, parámetros, código). Si la etapa no está en la guía, no se muestra.
  const guia = guiaDeEtapa(etapa.id)
  return (
    <>
      <section>
        <h2 className="mb-1.5 text-[11px] font-semibold tracking-wider text-texto-3 uppercase">Descripción</h2>
        <p className="text-sm leading-relaxed text-texto-2">{etapa.descripcion}</p>
      </section>
      {guia && <GuiaPorQue guia={guia} />}
      {etapa.formula && (
        <section>
          <h2 className="mb-1.5 text-[11px] font-semibold tracking-wider text-texto-3 uppercase">Fórmula</h2>
          <pre className="overflow-x-auto rounded-md border border-borde bg-superficie-2 px-3 py-2 font-mono text-xs leading-relaxed whitespace-pre-wrap text-texto">
            {etapa.formula}
          </pre>
        </section>
      )}
      {metricas.length > 0 && (
        <section>
          <h2 className="mb-1.5 text-[11px] font-semibold tracking-wider text-texto-3 uppercase">Resultados</h2>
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
        </section>
      )}
      {parametros.length > 0 && (
        <section>
          <h2 className="mb-1.5 text-[11px] font-semibold tracking-wider text-texto-3 uppercase">Parámetros</h2>
          <table className="w-full overflow-hidden rounded-md border border-borde text-xs">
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
        </section>
      )}
      {guia && <GuiaDetalle guia={guia} />}
      {histogramas.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold tracking-wider text-texto-3 uppercase">Histogramas</h2>
          {histogramas.map((h, k) => (
            <Histograma key={`${h.etiqueta}-${k}`} datos={h} />
          ))}
        </section>
      )}
    </>
  )
}
