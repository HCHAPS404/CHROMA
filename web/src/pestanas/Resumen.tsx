import { useQueries } from '@tanstack/react-query'
import clsx from 'clsx'
import { AlertTriangle, ArrowRight, BrainCircuit, Clock, FlaskConical, Layers3, ShieldCheck, Workflow } from 'lucide-react'
import type { ReactNode } from 'react'
import { COLOR_CLASE, pct } from '../componentes/graficos'
import { Boton, Chip, Esqueleto, EstadoError, EstadoVacio, TituloSeccion } from '../componentes/ui'
import { useTienda } from '../estado/tienda'
import { esSintetico, nombreCiclo, useResultado } from '../lib/ciclos'
import { useCorrida } from '../lib/corrida'
import { baseDeRuta, urlArchivo } from '../lib/datos'
import { duracion, numero, valor } from '../lib/formato'
import type { AreaVentana, EntradaIndice, Manifiesto, ResultadoModelos } from '../tipos/manifiesto.gen'

async function leerManifiesto(ruta: string): Promise<Manifiesto> {
  const res = await fetch(`/data/${ruta.replace(/^\/+/, '')}`, { cache: 'no-cache' })
  if (!res.ok) throw new Error(`Error ${res.status} al leer ${ruta}`)
  return (await res.json()) as Manifiesto
}

function useManifiestosCiclo(corridas: EntradaIndice[]) {
  return useQueries({
    queries: corridas.map((c) => ({
      queryKey: ['manifiesto', c.ruta],
      queryFn: () => leerManifiesto(c.ruta),
      staleTime: 30_000,
    })),
  })
}

// ============================================================================ visor principal
export function VisorResumen() {
  const { infoCiclo, rutaResultado, indice } = useCorrida()
  const corridas = infoCiclo?.corridas ?? []
  const consultas = useManifiestosCiclo(corridas)
  const resultado = useResultado(rutaResultado)
  const r = resultado.data
  const sintetico = (infoCiclo?.sintetico ?? false) || (r?.sintetico ?? false)

  let cuerpo: ReactNode
  if (indice.isError) cuerpo = <EstadoError error={indice.error} alReintentar={() => void indice.refetch()} />
  else if (!infoCiclo) cuerpo = <Esqueleto className="h-64" />
  else {
    const manifiestos = consultas.map((q) => q.data).filter((m): m is Manifiesto => m != null)
    const etapas = manifiestos[0]?.etapas.length ?? 0
    const tiempo = manifiestos.reduce((s, m) => s + m.duracion_total_s, 0)
    const mejor = r?.modelos.find((m) => m.id === r.mejor_modelo)
    const enControl = manifiestos.filter((m) => m.ventana.rol === 'control').length
    cuerpo = (
      <div className="space-y-5">
        <header className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">Resumen · {nombreCiclo(infoCiclo.ciclo)}</h1>
            {sintetico && (
              <span className="inline-flex items-center gap-1 rounded-md bg-peligro-suave px-2 py-0.5 text-[11px] font-bold tracking-wide text-peligro uppercase">
                <FlaskConical className="size-3.5" /> Datos sintéticos
              </span>
            )}
          </div>
          <p className="max-w-3xl text-sm leading-relaxed text-texto-2">
            Patrones del paisaje agropecuario compatibles con cultivos de coca en imágenes Sentinel-2 y Sentinel-1 de {manifiestos[0]?.ventana.anio ?? '—'}.
            Cada ventana pasa por {etapas} etapas de procesamiento digital de imágenes y modelos; el resultado es un mapa de candidatos a revisión, no
            una identificación.
          </p>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <Kpi icono={<Layers3 className="size-4" />} titulo="Ventanas" valor={numero(corridas.length, 0)} nota={`${corridas.length - enControl} con coca · ${enControl} de control`} />
            <Kpi icono={<Workflow className="size-4" />} titulo="Etapas por ventana" valor={numero(etapas, 0)} nota="PDI clásico + modelos" />
            <Kpi icono={<Clock className="size-4" />} titulo="Cómputo total" valor={duracion(tiempo)} nota="suma de las ventanas" />
            <Kpi
              icono={<BrainCircuit className="size-4" />}
              titulo="F1 «coca» del mejor modelo"
              valor={mejor?.metricas.f1_coca != null ? numero(mejor.metricas.f1_coca, 3) : '—'}
              nota={
                mejor
                  ? `${mejor.nombre}${mejor.ic95?.f1_coca ? ` · IC 95 % ${numero(mejor.ic95.f1_coca[0] ?? 0, 2)}–${numero(mejor.ic95.f1_coca[1] ?? 0, 2)}` : ''}`
                  : 'sin etiquetas en este ciclo'
              }
              tono={sintetico && mejor ? 'peligro' : undefined}
            />
          </div>
        </header>

        <section aria-label="Ventanas">
          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
            {corridas.map((c, i) => {
              const q = consultas[i]
              return (
                <TarjetaVentana
                  key={c.ruta}
                  entrada={c}
                  manifiesto={q?.data}
                  error={q?.error ?? null}
                  cargando={q?.isPending ?? true}
                  area={r?.areas.find((a) => a.ventana === c.ventana)}
                  sintetico={sintetico}
                />
              )
            })}
          </div>
        </section>

        {r && <ConclusionModelos r={r} />}

        <section className="rounded-xl border border-aviso/40 bg-aviso-suave p-4">
          <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <AlertTriangle className="size-4 text-aviso" /> Alcance de los resultados
          </h2>
          <ul className="space-y-1 text-xs leading-relaxed text-texto">
            {[...new Set(manifiestos.flatMap((m) => m.advertencias ?? []))].map((a) => (
              <li key={a} className={clsx(/sint[eé]tic/i.test(a) && 'font-semibold text-peligro')}>
                · {a}
              </li>
            ))}
          </ul>
        </section>
      </div>
    )
  }

  return (
    <div className="absolute inset-0 overflow-y-auto bg-fondo" data-pestana="resumen">
      <div className="mx-auto max-w-[1400px] px-6 py-5">{cuerpo}</div>
    </div>
  )
}

function Kpi({ icono, titulo, valor: v, nota, tono }: { icono: ReactNode; titulo: string; valor: ReactNode; nota?: string; tono?: 'peligro' }) {
  return (
    <div className="rounded-xl border border-borde bg-superficie p-3.5">
      <div className="flex items-center gap-1.5 text-[11px] text-texto-3">
        <span className="text-acento">{icono}</span>
        {titulo}
      </div>
      <div className={clsx('mt-1 text-2xl font-semibold tabular', tono === 'peligro' && 'text-peligro')}>{v}</div>
      {nota && <div className="truncate text-[11px] text-texto-3" title={nota}>{nota}</div>}
    </div>
  )
}

function TarjetaVentana({ entrada, manifiesto: m, error, cargando, area, sintetico }: {
  entrada: EntradaIndice
  manifiesto: Manifiesto | undefined
  error: Error | null
  cargando: boolean
  area: AreaVentana | undefined
  sintetico: boolean
}) {
  const ir = () => {
    const t = useTienda.getState()
    t.elegirCorrida(entrada.ruta)
    t.irA('zonas')
  }
  if (cargando) return <Esqueleto className="h-[420px] rounded-xl" />
  if (error || !m) {
    return (
      <div className="rounded-xl border border-borde bg-superficie">
        <EstadoError error={error ?? new Error('Manifiesto no disponible')} />
      </div>
    )
  }
  const base = baseDeRuta(entrada.ruta)
  const fondo = m.capas.find((c) => c.id === 'color_verdadero')
  const calor = m.capas.find((c) => c.id === 'calor_modelo') ?? m.capas.find((c) => c.id === 'calor')
  const cifras = m.cifras.filter((c) => c.id !== 'duracion' && c.id !== 'escenas').slice(0, 6)
  const control = m.ventana.rol === 'control'
  return (
    <article className="flex flex-col overflow-hidden rounded-xl border border-borde bg-superficie">
      <button type="button" onClick={ir} className="group relative block aspect-square w-full overflow-hidden bg-superficie-3" aria-label={`Abrir ${m.ventana.titulo} en Zonas de interés`}>
        {fondo && <img src={urlArchivo(base, fondo.archivo)} alt="" className="absolute inset-0 size-full object-cover" loading="lazy" />}
        {calor && <img src={urlArchivo(base, calor.archivo)} alt="" className="absolute inset-0 size-full object-cover" loading="lazy" />}
        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/70 to-transparent p-3 text-white">
          <span className="text-[11px] opacity-90">{calor ? calor.titulo : 'Sin mapa de calor'}</span>
          <span className="flex items-center gap-1 text-xs font-medium opacity-0 transition-opacity group-hover:opacity-100">
            Ver en el mapa <ArrowRight className="size-3.5" />
          </span>
        </div>
        <span
          className={clsx(
            'absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold',
            control ? 'bg-sky-900/80 text-sky-100' : 'bg-black/60 text-white',
          )}
        >
          {control ? <ShieldCheck className="size-3" /> : <span className="size-2 rounded-full" style={{ background: COLOR_CLASE.coca }} />}
          {control ? 'Control · sin coca' : 'Con coca en el censo'}
        </span>
      </button>
      <div className="flex flex-1 flex-col gap-3 p-3.5">
        <div>
          <h3 className="text-sm leading-snug font-semibold">{m.ventana.titulo}</h3>
          <p className="text-[11px] text-texto-3 tabular">
            {numero(m.ventana.km, 0)}×{numero(m.ventana.km, 0)} km · {numero(m.ventana.lat, 3)}, {numero(m.ventana.lon, 3)} · {m.etapas.length} etapas · {duracion(m.duracion_total_s)}
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
          {cifras.map((c) => (
            <div key={c.id} className="min-w-0">
              <dt className="truncate text-[10.5px] text-texto-3" title={c.titulo}>{c.titulo}</dt>
              <dd className="truncate text-sm font-semibold tabular" title={c.nota ?? undefined}>
                {valor(c.valor, 1)}
                {c.unidad && <span className="ml-0.5 text-[11px] font-normal text-texto-3">{c.unidad}</span>}
              </dd>
            </div>
          ))}
        </dl>
        {area && (
          <div className={clsx('rounded-lg border p-2.5', sintetico ? 'border-peligro/40 bg-peligro-suave' : 'border-borde bg-superficie-2')}>
            <div className="text-[10.5px] text-texto-3">Área «coca» estimada (referencia, IC 95 %)</div>
            <div className="text-base font-semibold tabular">
              {numero(area.ha, 1)} ha{' '}
              <span className="text-xs font-normal text-texto-2">
                [{numero(area.ic95[0] ?? 0, 1)} – {numero(area.ic95[1] ?? 0, 1)}]
              </span>
            </div>
            <div className="text-[10.5px] text-texto-3">mapa sin corregir: {numero(area.ha_mapa, 1)} ha · n = {area.n}</div>
          </div>
        )}
        <Boton tamano="sm" className="mt-auto w-full" onClick={ir}>
          Abrir en Zonas de interés <ArrowRight className="size-3.5" />
        </Boton>
      </div>
    </article>
  )
}

function ConclusionModelos({ r }: { r: ResultadoModelos }) {
  const mejor = r.modelos.find((m) => m.id === r.mejor_modelo)
  const ir = () => useTienda.getState().irA('modelos')
  return (
    <section className={clsx('rounded-xl border p-4', r.sintetico ? 'border-peligro/40 bg-peligro-suave' : 'border-borde bg-superficie')}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <BrainCircuit className="size-4 text-acento" /> Modelos e hipótesis
          {r.sintetico && <Chip className="!bg-peligro-suave !text-peligro">sintético: no reportar</Chip>}
        </h2>
        <Boton tamano="sm" variante="fantasma" onClick={ir}>
          Ver detalle <ArrowRight className="size-3.5" />
        </Boton>
      </div>
      <div className="grid gap-3 lg:grid-cols-4">
        <div className="rounded-lg bg-superficie-2 p-3 text-xs">
          <div className="text-[10.5px] text-texto-3">Mejor modelo</div>
          <div className="text-sm font-semibold">{mejor?.nombre ?? r.mejor_modelo}</div>
          <div className="mt-1 text-texto-2 tabular">
            F1 macro {mejor ? numero(mejor.metricas.f1_macro, 3) : '—'} · κ {mejor ? numero(mejor.metricas.kappa, 3) : '—'}
          </div>
          <div className="text-texto-2 tabular">
            {numero(r.n_objetos, 0)} objetos · κ anotadores {r.kappa_anotadores == null ? '—' : numero(r.kappa_anotadores, 2)}
          </div>
          {typeof r.control.tasa_falsas_alarmas === 'number' && (
            <div className="text-texto-2 tabular">Falsas alarmas en control: {pct(r.control.tasa_falsas_alarmas)}</div>
          )}
        </div>
        {r.hipotesis.map((h) => (
          <div key={h.id} className="rounded-lg bg-superficie-2 p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">{h.id}</span>
              <span
                className={clsx(
                  'rounded px-1.5 py-0.5 text-[10.5px] font-semibold',
                  h.resultado === 'se_sostiene' && 'bg-acento-suave text-acento',
                  h.resultado === 'no_se_sostiene' && 'bg-peligro-suave text-peligro',
                  h.resultado === 'no_concluyente' && 'bg-aviso-suave text-aviso',
                )}
              >
                {h.resultado === 'se_sostiene' ? 'Se sostiene' : h.resultado === 'no_se_sostiene' ? 'No se sostiene' : 'No concluyente'}
              </span>
            </div>
            <p className="mt-1 leading-relaxed text-texto-2">{h.enunciado}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

// ============================================================================ panel lateral
export function PanelResumen() {
  const { infoCiclo, ciclos, manifiesto } = useCorrida()
  const m = manifiesto.data
  if (!infoCiclo) return null
  return (
    <div className="pb-4">
      <TituloSeccion>Ciclos disponibles</TituloSeccion>
      <ul className="space-y-1 px-2">
        {ciclos.map((c) => {
          const activo = c.ciclo === infoCiclo.ciclo
          return (
            <li key={c.ciclo}>
              <button
                type="button"
                onClick={() => {
                  const destino = c.corridas.find((x) => x.ventana === m?.ventana.nombre) ?? c.corridas[0]
                  if (destino) useTienda.getState().elegirCorrida(destino.ruta)
                }}
                className={clsx(
                  'flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm',
                  activo ? 'bg-acento-suave text-acento' : 'text-texto-2 hover:bg-superficie-3 hover:text-texto',
                )}
                aria-current={activo}
              >
                <span className="truncate">{nombreCiclo(c.ciclo)}</span>
                <span className="flex items-center gap-1.5">
                  {esSintetico(c.ciclo) && <Chip className="!bg-peligro-suave !text-peligro">sintético</Chip>}
                  <span className="text-[11px] text-texto-3 tabular">{c.corridas.length} vent.</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {m && (
        <>
          <TituloSeccion>Fuentes</TituloSeccion>
          <ul className="space-y-1 px-4 text-[11.5px] leading-relaxed text-texto-2">
            {(m.fuentes ?? []).map((f) => (
              <li key={f}>· {f}</li>
            ))}
          </ul>
        </>
      )}
      {!m && <EstadoVacio titulo="Cargando corrida…" />}
    </div>
  )
}
