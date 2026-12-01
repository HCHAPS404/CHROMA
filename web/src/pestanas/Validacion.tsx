import clsx from 'clsx'
import { CheckCircle2, Info, Minus, ShieldCheck, XCircle } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { BarrasAgrupadas, type GrupoBarras, type SerieBarras } from '../componentes/BarrasAgrupadas'
import { BarrasH, COLOR_FAMILIA, GraficoXY, LeyendaSimple, Marco, MatrizConfusion, pct, type FilaBarra } from '../componentes/graficos'
import { EsqueletoLista, EstadoError, EstadoVacio, TituloSeccion } from '../componentes/ui'
import { nombreCiclo } from '../lib/ciclos'
import { etiquetaClave, fecha, numero } from '../lib/formato'
import { useValidacion } from '../lib/validacion'
import type { Alternativa, Binaria, Externo, MetricasRegion, PanelValidacion, PruebaExterna, RegionFuera } from '../tipos/validacion'
import { Dato } from './Modelos'

export const SECCIONES_VALIDACION = [
  { id: 'val-etiquetas', titulo: 'Etiquetas y acuerdo' },
  { id: 'val-externa', titulo: 'Prueba externa del modelo congelado' },
  { id: 'val-region', titulo: 'Región fuera' },
  { id: 'val-textura', titulo: 'Textura fina frente al resto' },
  { id: 'val-alternativas', titulo: 'Alternativas probadas' },
  { id: 'val-externo', titulo: 'Detector externo (AmazonCRIME)' },
] as const

// ============================================================================ utilidades
const n2 = (v: number | null | undefined, d = 2) => (v == null ? '—' : numero(v, d))
const NOMBRES_ACENTUADOS: Record<string, string> = { narino: 'Nariño' }

/** «narino_a» → «Nariño A»; «catatumbo» → «Catatumbo». */
function nombreVentana(id: string): string {
  const [base = id, ...resto] = id.split('_')
  const cabeza = NOMBRES_ACENTUADOS[base] ?? base.charAt(0).toUpperCase() + base.slice(1)
  const cola = resto.map((s) => (s.length === 1 ? s.toUpperCase() : s)).join(' ')
  return cola ? `${cabeza} ${cola}` : cabeza
}

const NOMBRE_MODELO: Record<string, string> = { rf: 'Bosque aleatorio', xgb: 'XGBoost', ens: 'Ensamble' }
const COLOR_MODELO: Record<string, string> = { rf: COLOR_FAMILIA.espectral ?? '#0072B2', xgb: COLOR_FAMILIA.forma ?? '#E69F00', ens: COLOR_FAMILIA.fenologia ?? '#009E73' }
const COLORES_RESPALDO = ['#CC79A7', '#56B4E9', '#94A3B8']

/** Diferencia en puntos porcentuales respecto de la referencia trivial, escrita con palabras. */
function frenteATrivial(valor: number | null | undefined, trivial: number | null | undefined): string {
  if (valor == null || trivial == null) return '—'
  const pts = (valor - trivial) * 100
  if (Math.abs(pts) < 0.05) return 'igual'
  return `${pts > 0 ? '+' : '−'}${numero(Math.abs(pts), 1)} puntos`
}

// ============================================================================ visor principal
export function VisorValidacion() {
  const { q, ruta, indiceListo } = useValidacion()

  let cuerpo: ReactNode
  if (!indiceListo || (ruta && q.isPending)) cuerpo = <EsqueletoLista filas={8} />
  else if (!ruta)
    cuerpo = (
      <EstadoVacio
        icono={<ShieldCheck className="size-8" strokeWidth={1.5} />}
        titulo="Todavía no hay panel de validación"
        detalle="Ningún ciclo declara un panel de validación en el índice de datos. Cuando se genere (panel_validacion.json) y se recargue el índice, aparecerá aquí."
      />
    )
  else if (q.isError) cuerpo = <EstadoError error={q.error} alReintentar={() => void q.refetch()} />
  else if (q.data) cuerpo = <ContenidoValidacion p={q.data} />

  return (
    <div className="absolute inset-0 overflow-y-auto bg-fondo" data-pestana="validacion">
      <div className="mx-auto max-w-[1280px] px-6 py-5">{cuerpo}</div>
    </div>
  )
}

function ContenidoValidacion({ p }: { p: PanelValidacion }) {
  return (
    <div className="space-y-5">
      <header className="space-y-3">
        <h1 className="text-xl font-semibold tracking-tight">Validación{p.ciclo ? ` · ${nombreCiclo(p.ciclo)}` : ''}</h1>
        <Limites limites={p.limites ?? []} />
      </header>

      <SeccionEtiquetas p={p} />
      {p.prueba_externa ? <SeccionExterna pe={p.prueba_externa} /> : <Ausente id="val-externa" titulo="Prueba externa del modelo congelado" />}
      {p.region_fuera ? <SeccionRegion rf={p.region_fuera} /> : <Ausente id="val-region" titulo="Región fuera" />}
      {p.binaria ? <SeccionTextura b={p.binaria} /> : <Ausente id="val-textura" titulo="Textura fina frente al resto" />}
      <SeccionAlternativas alternativas={p.alternativas ?? []} />
      {p.externo && <SeccionExternoCrime e={p.externo} />}

      <footer className="pb-2 text-[11px] text-texto-3">
        Panel generado el {fecha(p.generado)}
        {p.ciclo ? ` · ${nombreCiclo(p.ciclo)}` : ''}. Todas las cifras proceden del archivo del panel; la pantalla no calcula métricas nuevas.
      </footer>
    </div>
  )
}

function Ausente({ id, titulo }: { id: string; titulo: string }) {
  return (
    <Marco id={id} titulo={titulo}>
      <p className="text-xs text-texto-3">Este panel no trae datos para esta sección.</p>
    </Marco>
  )
}

// ============================================================================ (1) límites
function Limites({ limites }: { limites: string[] }) {
  return (
    <aside aria-label="Límites de lo que dice esta pantalla" className="rounded-lg border border-borde-fuerte bg-superficie-2 px-4 py-3">
      <h2 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-texto uppercase">
        <Info className="size-3.5 text-texto-2" aria-hidden /> Límites que hay que tener presentes
      </h2>
      {limites.length === 0 ? (
        <p className="mt-1.5 text-xs text-texto-2">El panel no declara límites.</p>
      ) : (
        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs leading-relaxed text-texto-2 marker:text-texto-3">
          {limites.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
    </aside>
  )
}

// ============================================================================ (2) etiquetas y acuerdo
function SeccionEtiquetas({ p }: { p: PanelValidacion }) {
  const e = p.etiquetas
  if (!e) return <Ausente id="val-etiquetas" titulo="Etiquetas y acuerdo" />
  const parejas = e.parejas ?? []
  const bajo = e.kappa != null && e.kappa < 0.6
  return (
    <section id="val-etiquetas" className="space-y-3">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Dato titulo="Lecturas" valor={numero(e.lecturas, 0)} nota={e.arbitrajes ? `${numero(e.arbitrajes, 0)} arbitrajes` : 'sin arbitrajes'} />
        <Dato titulo="Lotes etiquetados" valor={numero(e.lotes, 0)} />
        <Dato
          titulo="κ entre personas"
          valor={n2(e.kappa, 2)}
          nota={e.kappa == null ? 'faltan pares de doble lectura' : bajo ? 'menor que 0,6: acuerdo moderado' : 'acuerdo suficiente'}
          tono={bajo ? 'aviso' : undefined}
        />
        <Dato titulo="Acuerdo observado" valor={pct(e.acuerdo, 1)} nota={e.pares != null ? `${numero(e.pares, 0)} pares de lecturas` : undefined} />
      </div>
      <Marco
        titulo="Acuerdo entre cada pareja de personas"
        subtitulo="κ de Cohen (0 = azar, 1 = acuerdo perfecto) y n de lotes leídos por ambas personas."
        pie={e.por_anotador ? `Lecturas por persona: ${Object.entries(e.por_anotador).map(([a, v]) => `${a} ${numero(v, 0)}`).join(' · ')}.` : undefined}
      >
        {parejas.length === 0 ? (
          <p className="text-xs text-texto-3">No hay lotes leídos por dos personas.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-xs">
              <thead>
                <tr className="border-b border-borde text-left text-[11px] text-texto-3">
                  <th className="py-1.5 font-medium">Pareja</th>
                  <th className="py-1.5 text-right font-medium">n</th>
                  <th className="py-1.5 text-right font-medium">κ</th>
                  <th className="py-1.5 text-right font-medium">Acuerdo</th>
                </tr>
              </thead>
              <tbody>
                {parejas.map((r) => (
                  <tr key={`${r.a}|${r.b}`} className="border-b border-borde/60 text-texto-2">
                    <td className="py-1.5 font-medium text-texto">
                      {r.a} · {r.b}
                    </td>
                    <td className="py-1.5 text-right tabular">{numero(r.n, 0)}</td>
                    <td className="py-1.5 text-right tabular">{n2(r.kappa, 2)}</td>
                    <td className="py-1.5 text-right tabular">{pct(r.acuerdo, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Marco>
    </section>
  )
}

// ============================================================================ (3) prueba externa
function SeccionExterna({ pe }: { pe: PruebaExterna }) {
  const g = pe.global
  const entrenadas = pe.modelo?.ventanas_entrenamiento ?? []
  const probadas = pe.ventanas ?? []
  const clases = pe.clases ?? pe.modelo?.clases ?? []
  const orden = probadas.length ? probadas : Object.keys(pe.por_ventana ?? {})
  const porVentana = pe.por_ventana ?? {}
  const ic = g?.ic95?.f1_macro
  const c = pe.control

  const filasGlobal: FilaBarra[] = []
  if (g) {
    filasGlobal.push({ id: 'f1', etiqueta: 'F1 macro', valor: g.f1_macro ?? null, lo: ic?.[0] ?? null, hi: ic?.[1] ?? null, color: COLOR_FAMILIA.espectral, nota: 'con intervalo de confianza del 95 %' })
    filasGlobal.push({ id: 'oa', etiqueta: 'Exactitud', valor: g.exactitud ?? null, color: 'var(--acento)', destacado: true })
    filasGlobal.push({ id: 'tr', etiqueta: 'Trivial (clase más frecuente)', valor: g.trivial ?? null, color: 'var(--texto-3)' })
  }
  const filasVentana: FilaBarra[] = orden.flatMap((id) => {
    const m = porVentana[id]
    if (!m) return []
    return [
      { id: `${id}-oa`, etiqueta: `${nombreVentana(id)} · exactitud`, valor: m.exactitud ?? null, color: 'var(--acento)', nota: `n = ${m.n}` },
      { id: `${id}-tr`, etiqueta: `${nombreVentana(id)} · trivial`, valor: m.trivial ?? null, color: 'var(--texto-3)', nota: 'exactitud de predecir siempre la clase más frecuente' },
    ]
  })

  return (
    <Marco
      id="val-externa"
      titulo="Prueba externa del modelo congelado"
      subtitulo={
        <>
          El modelo ({pe.modelo?.nombre ?? 'congelado'}) se entrenó solo con las {numero(entrenadas.length, 0)} ventanas originales y se midió en las{' '}
          {numero(probadas.length, 0)} nuevas, que nunca vio.
          {g ? ` La referencia son ${numero(g.n, 0)} lotes etiquetados por personas.` : ''}
        </>
      }
      pie="«Trivial» es la exactitud que lograría un modelo que siempre responde la clase más frecuente de esa ventana: un resultado útil debe superarla. Las clases son texturas visuales, no coca confirmada."
    >
      {!g ? (
        <p className="text-xs text-texto-3">Sin métricas globales en este panel.</p>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Dato titulo="F1 macro" valor={n2(g.f1_macro, 3)} nota={ic ? `IC 95 %: ${n2(ic[0], 2)} a ${n2(ic[1], 2)}` : 'sin intervalo'} />
            <Dato
              titulo="Exactitud"
              valor={pct(g.exactitud, 1)}
              nota={g.trivial != null ? `trivial ${pct(g.trivial, 1)}: ${frenteATrivial(g.exactitud, g.trivial)}` : undefined}
              tono={g.exactitud != null && g.trivial != null && g.exactitud <= g.trivial ? 'aviso' : undefined}
            />
            <Dato titulo="κ frente a la referencia" valor={n2(g.kappa, 2)} />
            <Dato titulo="Lotes de la prueba" valor={numero(g.n, 0)} nota={`${numero(probadas.length, 0)} ventanas nuevas`} />
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <div>
              <p className="mb-1 text-xs font-medium text-texto-2">Global: F1 macro y exactitud frente a la trivial</p>
              <BarrasH
                filas={filasGlobal}
                referencia={g.trivial != null ? { valor: g.trivial, etiqueta: `trivial ${numero(g.trivial, 2)}` } : undefined}
                formato={(v) => numero(v, 3)}
                anchoEtiqueta={190}
              />
            </div>
            <div>
              <p className="mb-1 text-xs font-medium text-texto-2">Por ventana nueva: exactitud frente a la trivial</p>
              <BarrasH filas={filasVentana} formato={(v) => numero(v, 3)} anchoEtiqueta={190} />
            </div>
          </div>

          <TablaVentanas orden={orden} porVentana={porVentana} />

          <div className="grid gap-5 xl:grid-cols-5">
            <div className="xl:col-span-3">
              <p className="mb-1 text-xs font-medium text-texto-2">Matriz de confusión del modelo congelado</p>
              <p className="mb-2 text-[11px] text-texto-3">Filas: clase de referencia (personas). Columnas: clase que predijo el modelo. La última columna suma cada fila.</p>
              {pe.matriz && pe.matriz.length > 0 && clases.length > 0 ? (
                <MatrizConfusion clases={clases} valores={pe.matriz} />
              ) : (
                <p className="text-xs text-texto-3">Sin matriz de confusión en este panel.</p>
              )}
            </div>
            <div className="space-y-4 xl:col-span-2">
              <ControlExterno c={c} />
              <PrecisionTop filas={pe.precision_top ?? []} />
            </div>
          </div>
        </div>
      )}
    </Marco>
  )
}

function TablaVentanas({ orden, porVentana }: { orden: string[]; porVentana: Record<string, MetricasRegion> }) {
  const filas = orden.flatMap((id) => {
    const m = porVentana[id]
    return m ? [{ id, m }] : []
  })
  if (filas.length === 0) return null
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-xs">
        <thead>
          <tr className="border-b border-borde text-left text-[11px] text-texto-3">
            <th className="py-1.5 font-medium">Ventana</th>
            <th className="py-1.5 text-right font-medium">n</th>
            <th className="py-1.5 text-right font-medium">F1 macro</th>
            <th className="py-1.5 text-right font-medium">Exactitud</th>
            <th className="py-1.5 text-right font-medium">Trivial</th>
            <th className="py-1.5 pl-3 font-medium">Frente a la trivial</th>
          </tr>
        </thead>
        <tbody>
          {filas.map(({ id, m }) => (
            <tr key={id} className="border-b border-borde/60 text-texto-2">
              <td className="py-1.5 font-medium text-texto">{nombreVentana(id)}</td>
              <td className="py-1.5 text-right tabular">{numero(m.n, 0)}</td>
              <td className="py-1.5 text-right tabular">{n2(m.f1_macro, 3)}</td>
              <td className="py-1.5 text-right tabular">{pct(m.exactitud, 1)}</td>
              <td className="py-1.5 text-right tabular">{pct(m.trivial, 1)}</td>
              <td className={clsx('py-1.5 pl-3', m.exactitud != null && m.trivial != null && m.exactitud <= m.trivial && 'text-aviso')}>{frenteATrivial(m.exactitud, m.trivial)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ControlExterno({ c }: { c: PruebaExterna['control'] }) {
  if (!c) return <p className="text-xs text-texto-3">Sin cuadro de controles en este panel.</p>
  return (
    <div className="rounded-lg border border-borde bg-superficie-2 p-3">
      <h4 className="text-xs font-medium text-texto-2">Controles: lotes marcados con textura fina</h4>
      <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-md bg-superficie p-2">
          <dt className="text-[10.5px] text-texto-3">Lotes de control</dt>
          <dd className="text-sm font-semibold tabular">{numero(c.n, 0)}</dd>
        </div>
        <div className="rounded-md bg-superficie p-2">
          <dt className="text-[10.5px] text-texto-3">Marcados por personas</dt>
          <dd className="text-sm font-semibold tabular">{c.humano_fina == null ? '—' : numero(c.humano_fina, 0)}</dd>
        </div>
        <div className="rounded-md bg-superficie p-2">
          <dt className="text-[10.5px] text-texto-3">Marcados por el modelo</dt>
          <dd className="text-sm font-semibold tabular">{c.modelo_fina == null ? '—' : numero(c.modelo_fina, 0)}</dd>
        </div>
      </dl>
      <div className="mt-3">
        <div className="text-[11px] text-texto-3">Falsas alarmas</div>
        <div className={clsx('text-2xl font-semibold tabular', c.falsas_alarmas != null && c.falsas_alarmas > 0.1 ? 'text-aviso' : 'text-texto')}>{pct(c.falsas_alarmas, 1)}</div>
        <p className="text-[11px] leading-relaxed text-texto-2">Los controles son ventanas sin coca en el censo: allí el modelo debería marcar poco.</p>
      </div>
    </div>
  )
}

function PrecisionTop({ filas }: { filas: NonNullable<PruebaExterna['precision_top']> }) {
  if (filas.length === 0) return null
  return (
    <div>
      <h4 className="text-xs font-medium text-texto-2">Precisión entre los lotes más seguros del modelo</h4>
      <table className="mt-1 w-full text-xs">
        <thead>
          <tr className="border-b border-borde text-left text-[11px] text-texto-3">
            <th className="py-1.5 font-medium">Primeros k</th>
            <th className="py-1.5 text-right font-medium">Precisión</th>
            <th className="py-1.5 text-right font-medium">Base</th>
            <th className="py-1.5 text-right font-medium">Mejora</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.k} className="border-b border-borde/60 text-texto-2">
              <td className="py-1.5 font-medium text-texto tabular">{numero(f.k, 0)}</td>
              <td className="py-1.5 text-right tabular">{pct(f.precision, 0)}</td>
              <td className="py-1.5 text-right tabular">{pct(f.base, 0)}</td>
              <td className="py-1.5 text-right tabular">{f.mejora == null ? '—' : `${numero(f.mejora, 2)}×`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-[10.5px] text-texto-3">Base: proporción de textura fina en toda la prueba. La mejora es cuántas veces la supera la precisión.</p>
    </div>
  )
}

// ============================================================================ (4) región fuera
function SeccionRegion({ rf }: { rf: RegionFuera }) {
  const modelos = Object.entries(rf.modelos ?? {})
  const regiones = rf.regiones ?? [...new Set(modelos.flatMap(([, m]) => Object.keys(m.por_region ?? {})))]
  if (modelos.length === 0 || regiones.length === 0) {
    return <Ausente id="val-region" titulo="Región fuera" />
  }
  const series: SerieBarras[] = modelos.map(([id], i) => ({ id, nombre: NOMBRE_MODELO[id] ?? id, color: COLOR_MODELO[id] ?? COLORES_RESPALDO[i % COLORES_RESPALDO.length] ?? '#999' }))
  const trivialDe = (r: string): number | null => {
    for (const [, m] of modelos) {
      const t = m.por_region?.[r]?.trivial
      if (t != null) return t
    }
    return null
  }
  const nDe = (r: string): number | null => {
    for (const [, m] of modelos) {
      const k = m.por_region?.[r]?.n
      if (k != null) return k
    }
    return null
  }
  const grupos = (clave: 'f1_macro' | 'exactitud', conMarca: boolean): GrupoBarras[] =>
    regiones.map((r) => {
      const k = nDe(r)
      return {
        id: r,
        etiqueta: nombreVentana(r),
        nota: k != null ? `n = ${numero(k, 0)}` : undefined,
        valores: modelos.map(([, m]) => m.por_region?.[r]?.[clave] ?? null),
        marca: conMarca ? trivialDe(r) : null,
      }
    })

  return (
    <Marco
      id="val-region"
      titulo="Región fuera: entrenar sin una región y probar en ella"
      subtitulo="Para cada región se entrena con las demás y se mide en la que quedó fuera. Mide cuánto se pierde al cambiar de paisaje."
      pie="La línea discontinua negra es la exactitud trivial de cada región (clase más frecuente). Se dibuja solo en la exactitud: el F1 macro no tiene una referencia equivalente."
    >
      <div className="space-y-4">
        <div className="grid gap-5 lg:grid-cols-2">
          <div>
            <p className="mb-1 text-xs font-medium text-texto-2">F1 macro por región</p>
            <BarrasAgrupadas series={series} grupos={grupos('f1_macro', false)} tituloY="F1 macro" />
          </div>
          <div>
            <p className="mb-1 text-xs font-medium text-texto-2">Exactitud por región frente a la trivial</p>
            <BarrasAgrupadas series={series} grupos={grupos('exactitud', true)} nombreMarca="trivial" tituloY="exactitud" />
          </div>
        </div>
        <LeyendaSimple
          items={[
            ...series.map((s) => ({ color: s.color, etiqueta: s.nombre, trazo: 'caja' as const })),
            { color: 'var(--texto)', etiqueta: 'Trivial (solo en exactitud)', trazo: 'discontinua' as const },
          ]}
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-xs">
            <thead>
              <tr className="border-b border-borde text-left text-[11px] text-texto-3">
                <th className="py-1.5 font-medium">Modelo</th>
                <th className="py-1.5 text-right font-medium">F1 macro medio</th>
                <th className="py-1.5 text-right font-medium">F1 macro agrupado</th>
                <th className="py-1.5 text-right font-medium">Exactitud agrupada</th>
                <th className="py-1.5 text-right font-medium">κ agrupado</th>
                <th className="py-1.5 text-right font-medium">n</th>
              </tr>
            </thead>
            <tbody>
              {modelos.map(([id, m]) => (
                <tr key={id} className="border-b border-borde/60 text-texto-2">
                  <td className="py-1.5 font-medium text-texto">{NOMBRE_MODELO[id] ?? id}</td>
                  <td className="py-1.5 text-right tabular">{n2(m.f1_macro_medio, 3)}</td>
                  <td className="py-1.5 text-right tabular">{n2(m.agrupado?.f1_macro, 3)}</td>
                  <td className="py-1.5 text-right tabular">{pct(m.agrupado?.exactitud, 1)}</td>
                  <td className="py-1.5 text-right tabular">{n2(m.agrupado?.kappa, 2)}</td>
                  <td className="py-1.5 text-right tabular">{m.agrupado?.n == null ? '—' : numero(m.agrupado.n, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Marco>
  )
}

// ============================================================================ (5) textura fina frente al resto
const SERIES_AUC: { id: 'estables_lr' | 'xgb_todo' | 'lr_todo'; nombre: string; color: string }[] = [
  { id: 'estables_lr', nombre: 'Rasgos estables + regresión logística', color: COLOR_FAMILIA.fenologia ?? '#009E73' },
  { id: 'xgb_todo', nombre: 'XGBoost con todos los rasgos', color: COLOR_FAMILIA.forma ?? '#E69F00' },
  { id: 'lr_todo', nombre: 'Regresión logística con todos los rasgos', color: COLOR_FAMILIA.espectral ?? '#0072B2' },
]

function SeccionTextura({ b }: { b: Binaria }) {
  const porRegion = b.auc_por_region ?? {}
  const regiones = Object.keys(porRegion)
  const grupos: GrupoBarras[] = regiones.map((r) => ({ id: r, etiqueta: nombreVentana(r), valores: SERIES_AUC.map((s) => porRegion[r]?.[s.id] ?? null) }))
  if (b.auc_medio) grupos.push({ id: 'media', etiqueta: 'Media', valores: SERIES_AUC.map((s) => b.auc_medio?.[s.id] ?? null) })
  const curva = (b.curva_aprendizaje ?? []).filter((c) => c.auc != null)
  const maxN = Math.max(10, ...curva.map((c) => c.n_lotes))
  const estables = Object.entries(b.rasgos_estables ?? {}).sort((a, c) => c[1] - a[1] || a[0].localeCompare(c[0]))
  const maxVeces = Math.max(1, ...estables.map(([, v]) => v))

  return (
    <Marco
      id="val-textura"
      titulo="Textura fina frente al resto"
      subtitulo="Problema de dos clases: el lote tiene textura fina o no. El AUC mide si el modelo ordena los lotes con textura fina por encima de los demás (0,5 = azar, 1 = perfecto)."
      pie="La textura fina es una apariencia visual leída por personas; no es coca confirmada."
    >
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Dato titulo="Lotes" valor={b.n_lotes == null ? '—' : numero(b.n_lotes, 0)} />
          <Dato titulo="Rasgos" valor={b.n_rasgos == null ? '—' : numero(b.n_rasgos, 0)} />
          <Dato titulo="Prevalencia de textura fina" valor={pct(b.prevalencia, 1)} nota="proporción de lotes con textura fina" />
          <Dato titulo="AUC medio (mejor)" valor={n2(Math.max(...SERIES_AUC.map((s) => b.auc_medio?.[s.id] ?? 0)), 2)} nota="promedio entre regiones" />
        </div>

        <div>
          <p className="mb-1 text-xs font-medium text-texto-2">AUC por región fuera y por modelo</p>
          {grupos.length === 0 ? (
            <p className="text-xs text-texto-3">Sin AUC por región en este panel.</p>
          ) : (
            <>
              <BarrasAgrupadas series={SERIES_AUC} grupos={grupos} referencia={{ valor: 0.5, etiqueta: 'azar 0,5' }} tituloY="AUC" />
              <div className="mt-2">
                <LeyendaSimple
                  items={[
                    ...SERIES_AUC.map((s) => ({ color: s.color, etiqueta: s.nombre, trazo: 'caja' as const })),
                    { color: 'var(--peligro)', etiqueta: 'Azar (0,5)', trazo: 'discontinua' as const },
                  ]}
                />
              </div>
            </>
          )}
        </div>

        <div className="grid gap-5 xl:grid-cols-2">
          <div>
            <p className="mb-1 text-xs font-medium text-texto-2">Curva de aprendizaje (XGBoost con todos los rasgos)</p>
            {curva.length === 0 ? (
              <p className="text-xs text-texto-3">Sin curva de aprendizaje en este panel.</p>
            ) : (
              <>
                <GraficoXY
                  series={[
                    { id: 'auc', nombre: 'AUC', color: 'var(--acento)', puntos: curva.map((c) => ({ x: c.n_lotes, y: c.auc ?? 0, n: c.n_lotes })) },
                    { id: 'azar', nombre: 'Azar', color: 'var(--peligro)', discontinua: true, conPuntos: false, puntos: [{ x: 0, y: 0.5 }, { x: maxN * 1.05, y: 0.5 }] },
                  ]}
                  dominioX={[0, maxN * 1.05]}
                  dominioY={[0.4, 0.9]}
                  tituloX="lotes de entrenamiento"
                  tituloY="AUC"
                  formatoX={(v) => numero(v, 0)}
                />
                <div className="mt-2">
                  <LeyendaSimple
                    items={[
                      { color: 'var(--acento)', etiqueta: 'AUC', trazo: 'linea' },
                      { color: 'var(--peligro)', etiqueta: 'Azar (0,5)', trazo: 'discontinua' },
                    ]}
                  />
                </div>
                <p className="mt-1 text-[11px] text-texto-3">El eje vertical empieza en 0,4 para que se vea la curva; el azar queda en 0,5.</p>
              </>
            )}
          </div>

          <div>
            <p className="mb-1 text-xs font-medium text-texto-2">Rasgos estables entre regiones</p>
            {estables.length === 0 ? (
              <p className="text-xs text-texto-3">Sin rasgos estables en este panel.</p>
            ) : (
              <>
                <ul className="space-y-1">
                  {estables.map(([rasgo, veces]) => (
                    <li key={rasgo} className="flex items-center gap-2 text-xs">
                      <span className="w-40 shrink-0 truncate text-texto-2" title={rasgo}>{etiquetaClave(rasgo)}</span>
                      <span className="h-3 flex-1 overflow-hidden rounded bg-superficie-3" aria-hidden>
                        <span className="block h-full rounded bg-acento" style={{ width: `${(veces / maxVeces) * 100}%` }} />
                      </span>
                      <span className="w-20 shrink-0 text-right text-texto tabular">{numero(veces, 0)} {veces === 1 ? 'vez' : 'veces'}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-1.5 text-[11px] text-texto-3">Veces que cada rasgo fue elegido por el procedimiento de selección: más veces, más estable.</p>
              </>
            )}
          </div>
        </div>
      </div>
    </Marco>
  )
}

// ============================================================================ (6) alternativas
type Tono = 'acento' | 'aviso' | 'neutro'

function tonoVeredicto(v: string): Tono {
  const t = v.toLowerCase()
  if (/descartad|empeora|no coincide|sin efecto/.test(t)) return 'aviso'
  if (/mejor|casi igual/.test(t)) return 'acento'
  return 'neutro'
}

const ESTILO_TONO: Record<Tono, { clase: string; icono: ReactNode }> = {
  acento: { clase: 'border-acento/40 bg-acento-suave text-acento', icono: <CheckCircle2 className="size-3.5 shrink-0" aria-hidden /> },
  aviso: { clase: 'border-aviso/40 bg-aviso-suave text-aviso', icono: <XCircle className="size-3.5 shrink-0" aria-hidden /> },
  neutro: { clase: 'border-borde bg-superficie-3 text-texto-2', icono: <Minus className="size-3.5 shrink-0" aria-hidden /> },
}

function Veredicto({ texto }: { texto: string }) {
  const e = ESTILO_TONO[tonoVeredicto(texto)]
  return (
    <span className={clsx('inline-flex items-start gap-1 rounded-md border px-1.5 py-0.5 text-[11px] leading-snug font-semibold', e.clase)}>
      <span className="mt-px">{e.icono}</span>
      {texto}
    </span>
  )
}

function SeccionAlternativas({ alternativas }: { alternativas: Alternativa[] }) {
  const [familia, setFamilia] = useState<string>('todas')
  const familias = [...new Set(alternativas.map((a) => a.familia))]
  const visibles = familia === 'todas' ? alternativas : alternativas.filter((a) => a.familia === familia)
  return (
    <Marco
      id="val-alternativas"
      titulo="Alternativas probadas"
      subtitulo="Lo que se intentó además del modelo base, con su resultado y el veredicto. Descartar una idea con datos también es un resultado."
      accion={
        familias.length > 1 ? (
          <div className="flex flex-wrap justify-end gap-1" role="radiogroup" aria-label="Filtrar por familia">
            {['todas', ...familias].map((f) => (
              <button
                key={f}
                type="button"
                role="radio"
                aria-checked={familia === f}
                onClick={() => setFamilia(f)}
                className={clsx('h-7 rounded-md px-2.5 text-xs font-medium transition-colors', familia === f ? 'bg-acento-suave text-acento' : 'text-texto-2 hover:bg-superficie-3')}
              >
                {f === 'todas' ? 'Todas' : f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>
        ) : undefined
      }
    >
      {alternativas.length === 0 ? (
        <p className="text-xs text-texto-3">Este panel no registra alternativas probadas.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-xs">
            <thead>
              <tr className="border-b border-borde text-left text-[11px] text-texto-3">
                <th className="py-2 pr-3 font-medium">Alternativa</th>
                <th className="px-2 py-2 font-medium">Familia</th>
                <th className="px-2 py-2 font-medium">Resultado</th>
                <th className="px-2 py-2 font-medium">Veredicto</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((a) => (
                <tr key={a.id} className="border-b border-borde/60 align-top">
                  <td className="py-2 pr-3">
                    <div className="font-medium text-texto">{a.nombre}</div>
                    {a.detalle && <div className="mt-0.5 max-w-md text-[10.5px] leading-relaxed text-texto-3">{a.detalle}</div>}
                  </td>
                  <td className="px-2 py-2 text-texto-2">{a.familia}</td>
                  <td className="px-2 py-2 text-texto-2">{a.resultado}</td>
                  <td className="px-2 py-2"><Veredicto texto={a.veredicto} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1.5 text-[10.5px] text-texto-3">{numero(visibles.length, 0)} de {numero(alternativas.length, 0)} alternativas.</p>
        </div>
      )}
    </Marco>
  )
}

// ============================================================================ (7) AmazonCRIME
function SeccionExternoCrime({ e }: { e: Externo }) {
  const ventanas = Object.entries(e.por_ventana ?? {})
  const nombre = e.nombre ?? 'Detector externo'
  const filas: FilaBarra[] = ventanas.map(([id, v]) => ({
    id,
    etiqueta: v.rol === 'control' ? `${nombreVentana(id)} · control` : nombreVentana(id),
    valor: v.p_media ?? null,
    color: v.rol === 'control' ? 'var(--texto-3)' : COLOR_FAMILIA.radar,
    nota: v.n != null ? `n = ${v.n}` : undefined,
  }))
  return (
    <Marco
      id="val-externo"
      titulo={`Detalle de ${nombre}`}
      subtitulo={`Detector externo de «cultivos ilícitos» aplicado a nuestras ventanas. Sus resultados en sus propios datos no son comparables con nuestra prueba: la clase que detecta no es textura fina ni coca demostrada.`}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
          <Dato titulo="Exactitud en sus datos (validación cruzada)" valor={pct(e.exactitud_cv, 1)} />
          <Dato titulo="F1 macro en sus datos" valor={n2(e.f1_macro_cv, 3)} />
          <Dato titulo="AUC frente a nuestras etiquetas" valor={n2(e.auc_agrupado, 2)} nota="0,5 = azar" tono={e.auc_agrupado != null && e.auc_agrupado < 0.6 ? 'aviso' : undefined} />
        </div>
        {ventanas.length > 0 && (
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <p className="mb-1 text-xs font-medium text-texto-2">Probabilidad media asignada por ventana</p>
              <BarrasH filas={filas} formato={(v) => numero(v, 2)} anchoEtiqueta={150} />
              <div className="mt-2">
                <LeyendaSimple
                  items={[
                    { color: COLOR_FAMILIA.radar ?? '#CC79A7', etiqueta: 'Con coca en el censo', trazo: 'caja' },
                    { color: 'var(--texto-3)', etiqueta: 'Control', trazo: 'caja' },
                  ]}
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-xs">
                <thead>
                  <tr className="border-b border-borde text-left text-[11px] text-texto-3">
                    <th className="py-1.5 font-medium">Ventana</th>
                    <th className="py-1.5 font-medium">Rol</th>
                    <th className="py-1.5 text-right font-medium">n</th>
                    <th className="py-1.5 text-right font-medium">P. media</th>
                    <th className="py-1.5 text-right font-medium" title="frac_pcca">Fracción PCCA</th>
                  </tr>
                </thead>
                <tbody>
                  {ventanas.map(([id, v]) => (
                    <tr key={id} className="border-b border-borde/60 text-texto-2">
                      <td className="py-1.5 font-medium text-texto">{nombreVentana(id)}</td>
                      <td className="py-1.5">{v.rol === 'control' ? 'control' : v.rol === 'coca' ? 'con coca en el censo' : (v.rol ?? '—')}</td>
                      <td className="py-1.5 text-right tabular">{v.n == null ? '—' : numero(v.n, 0)}</td>
                      <td className="py-1.5 text-right tabular">{n2(v.p_media, 2)}</td>
                      <td className="py-1.5 text-right tabular">{pct(v.frac_pcca, 1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Marco>
  )
}

// ============================================================================ panel lateral
export function PanelValidacion() {
  const { q, ruta } = useValidacion()
  return (
    <div className="pb-4">
      {!ruta ? (
        <EstadoVacio titulo="Sin panel de validación" detalle="El índice de datos no declara ningún panel todavía." />
      ) : (
        <>
          {q.data && (
            <>
              <TituloSeccion>Panel</TituloSeccion>
              <p className="px-4 text-[11.5px] leading-relaxed text-texto-2">
                {q.data.ciclo ? `${nombreCiclo(q.data.ciclo)} · ` : ''}generado el {fecha(q.data.generado)}
              </p>
            </>
          )}
          <TituloSeccion>Secciones</TituloSeccion>
          <nav className="px-2" aria-label="Secciones de Validación">
            <ul>
              {SECCIONES_VALIDACION.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => document.getElementById(s.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                    className="w-full rounded-md px-2 py-1.5 text-left text-sm text-texto-2 hover:bg-superficie-3 hover:text-texto"
                  >
                    {s.titulo}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        </>
      )}
      <TituloSeccion>Cómo leer esta pestaña</TituloSeccion>
      <dl className="space-y-2 px-4 text-[11.5px] leading-relaxed text-texto-2">
        <div>
          <dt className="font-medium text-texto">Trivial</dt>
          <dd>Exactitud de responder siempre la clase más frecuente. Un modelo útil debe superarla.</dd>
        </div>
        <div>
          <dt className="font-medium text-texto">Modelo congelado</dt>
          <dd>Se entrenó una sola vez con las ventanas originales y no se ajustó con las nuevas.</dd>
        </div>
        <div>
          <dt className="font-medium text-texto">AUC</dt>
          <dd>Probabilidad de que un lote con textura fina reciba más puntaje que uno sin ella. 0,5 equivale al azar.</dd>
        </div>
        <div>
          <dt className="font-medium text-texto">Textura fina</dt>
          <dd>Apariencia visual compatible con cultivos de coca. No es una detección ni una confirmación de terreno.</dd>
        </div>
      </dl>
    </div>
  )
}
