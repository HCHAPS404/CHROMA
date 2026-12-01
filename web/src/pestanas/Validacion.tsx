import clsx from 'clsx'
import { CheckCircle2, Equal, Info, Minus, ShieldCheck, XCircle } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { BarrasAgrupadas, type GrupoBarras, type SerieBarras } from '../componentes/BarrasAgrupadas'
import { BarrasH, COLOR_CLASE, COLOR_FAMILIA, GraficoXY, LeyendaSimple, Marco, MatrizConfusion, NOMBRE_CLASE, type FilaBarra } from '../componentes/graficos'
import { EsqueletoLista, EstadoError, EstadoVacio, TituloSeccion } from '../componentes/ui'
import { nombreCiclo, nombreCicloCorto } from '../lib/ciclos'
import { etiquetaClave, fecha, numero } from '../lib/formato'
import {
  ETIQUETA_CATEGORIA,
  NOMBRE_MODELO,
  analizarMatriz,
  categoriaVeredicto,
  fijo,
  lecturaAcuerdo,
  lecturaCurva,
  lecturaErrores,
  lecturaExterna,
  lecturaExternoCrime,
  lecturaRegion,
  lecturaTextura,
  mayuscula,
  nivelKappa,
  nombrePersona,
  nombreVentana,
  resumenAlternativas,
  useValidacion,
  type AnalisisMatriz,
  type CategoriaVeredicto,
} from '../lib/validacion'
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
const n2 = (v: number | null | undefined, d = 2) => (v == null ? '—' : fijo(v, d))
/** Porcentaje con decimales fijos, para que las columnas queden alineadas. */
const pct = (v: number | null | undefined, d = 1) => (v == null || !Number.isFinite(v) ? '—' : `${fijo(v * 100, d)} %`)
const nombreClase = (c: string) => NOMBRE_CLASE[c] ?? c
const COLOR_MODELO: Record<string, string> = { rf: COLOR_FAMILIA.espectral ?? '#0072B2', xgb: COLOR_FAMILIA.forma ?? '#E69F00', ens: COLOR_FAMILIA.fenologia ?? '#009E73' }
const COLORES_RESPALDO = ['#CC79A7', '#56B4E9', '#94A3B8']

/** Diferencia en puntos porcentuales respecto de la referencia trivial, escrita con palabras. */
function frenteATrivial(valor: number | null | undefined, trivial: number | null | undefined): string {
  if (valor == null || trivial == null) return '—'
  const pts = (valor - trivial) * 100
  if (Math.abs(pts) < 0.05) return 'igual'
  return `${pts > 0 ? '+' : '−'}${fijo(Math.abs(pts), 1)} puntos`
}

// ============================================================================ piezas comunes
/** Franja discreta con la conclusión de un bloque. Las frases se calculan de los datos del panel (lib/validacion). */
function Lectura({ frases, titulo = 'Lectura' }: { frases: string[]; titulo?: string }) {
  if (frases.length === 0) return null
  return (
    <aside className="flex flex-col gap-1 rounded-md border-l-2 border-acento bg-superficie-2 px-3 py-2 sm:flex-row sm:gap-3">
      <span className="shrink-0 pt-0.5 text-[11px] font-semibold tracking-wider text-texto-3 uppercase sm:w-16">{titulo}</span>
      <p className="text-[12.5px] leading-relaxed text-texto">{frases.join(' ')}</p>
    </aside>
  )
}

/** Título numerado de sección: da jerarquía sobre los subtítulos internos. */
function TituloBloque({ n, children }: { n: number; children: ReactNode }) {
  return (
    <span className="flex items-baseline gap-2 text-base leading-snug tracking-tight">
      <span className="text-texto-3 tabular" aria-hidden>
        {n}
      </span>
      <span>{children}</span>
    </span>
  )
}

function Sub({ children, nota }: { children: ReactNode; nota?: ReactNode }) {
  return (
    <div className="mb-1.5">
      <h4 className="text-[13px] font-semibold text-texto">{children}</h4>
      {nota && <p className="mt-0.5 text-[11px] leading-relaxed text-texto-3">{nota}</p>}
    </div>
  )
}

const TH = 'py-1.5 font-medium'
const TH_NUM = 'py-1.5 pl-3 text-right font-medium'
const TD_NUM = 'py-1.5 pl-3 text-right tabular'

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
        <h1 className="text-xl font-semibold tracking-tight">Validación{p.ciclo ? ` · ${nombreCicloCorto(p.ciclo)}` : ''}</h1>
        <Limites limites={p.limites ?? []} />
      </header>

      <SeccionEtiquetas p={p} />
      {p.prueba_externa ? <SeccionExterna pe={p.prueba_externa} kappaPersonas={p.etiquetas?.kappa} /> : <Ausente id="val-externa" titulo="Prueba externa del modelo congelado" />}
      {p.region_fuera ? <SeccionRegion rf={p.region_fuera} /> : <Ausente id="val-region" titulo="Región fuera" />}
      {p.binaria ? <SeccionTextura b={p.binaria} /> : <Ausente id="val-textura" titulo="Textura fina frente al resto" />}
      <SeccionAlternativas alternativas={p.alternativas ?? []} />
      {p.externo && <SeccionExternoCrime e={p.externo} />}

      <footer className="pb-2 text-[11px] text-texto-3">
        Panel generado el {fecha(p.generado)}
        {p.ciclo ? ` · ${nombreCiclo(p.ciclo)}` : ''}. Todas las cifras proceden del archivo del panel; las frases de «Lectura», la brecha de generalización y las métricas por clase se
        derivan de esas mismas cifras en pantalla.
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
  const nivel = e.kappa != null ? nivelKappa(e.kappa) : null
  return (
    <section id="val-etiquetas" className="space-y-3">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Dato titulo="Lecturas" valor={numero(e.lecturas, 0)} nota={e.arbitrajes ? `${numero(e.arbitrajes, 0)} arbitrajes` : 'sin arbitrajes'} />
        <Dato titulo="Lotes etiquetados" valor={numero(e.lotes, 0)} />
        <Dato
          titulo="κ entre personas"
          valor={n2(e.kappa, 2)}
          nota={nivel ? `acuerdo ${nivel.nombre} (${nivel.rango})` : 'faltan pares de doble lectura'}
          tono={bajo ? 'aviso' : undefined}
        />
        <Dato titulo="Acuerdo observado" valor={pct(e.acuerdo, 1)} nota={e.pares != null ? `${numero(e.pares, 0)} pares de lecturas` : undefined} />
      </div>
      <Marco
        titulo={<TituloBloque n={1}>Etiquetas y acuerdo entre personas</TituloBloque>}
        subtitulo="κ de Cohen (0 = azar, 1 = acuerdo perfecto) y n de lotes leídos por ambas personas de cada pareja."
        pie={e.por_anotador ? `Lecturas por persona: ${Object.entries(e.por_anotador).map(([a, v]) => `${nombrePersona(a)} ${numero(v, 0)}`).join(' · ')}.` : undefined}
      >
        <div className="space-y-3">
        {parejas.length === 0 ? (
          <p className="text-xs text-texto-3">No hay lotes leídos por dos personas.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-xs">
              <thead>
                <tr className="border-b border-borde text-left text-[11px] text-texto-3">
                  <th className={TH}>Pareja</th>
                  <th className={TH_NUM}>n de lotes</th>
                  <th className={TH_NUM}>κ</th>
                  <th className={TH_NUM}>Acuerdo</th>
                </tr>
              </thead>
              <tbody>
                {parejas.map((r) => (
                  <tr key={`${r.a}|${r.b}`} className="border-b border-borde/60 text-texto-2">
                    <td className="py-1.5 font-medium text-texto">
                      {nombrePersona(r.a)} · {nombrePersona(r.b)}
                    </td>
                    <td className={TD_NUM}>{numero(r.n, 0)}</td>
                    <td className={TD_NUM}>{n2(r.kappa, 2)}</td>
                    <td className={TD_NUM}>{pct(r.acuerdo, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Lectura frases={lecturaAcuerdo(e)} />
        </div>
      </Marco>
    </section>
  )
}

// ============================================================================ (3) prueba externa
function SeccionExterna({ pe, kappaPersonas }: { pe: PruebaExterna; kappaPersonas?: number | null }) {
  const g = pe.global
  const entrenadas = pe.modelo?.ventanas_entrenamiento ?? []
  const probadas = pe.ventanas ?? []
  const clases = pe.clases ?? pe.modelo?.clases ?? []
  const orden = probadas.length ? probadas : Object.keys(pe.por_ventana ?? {})
  const porVentana = pe.por_ventana ?? {}
  const ic = g?.ic95?.f1_macro
  const c = pe.control
  const analisis = pe.matriz && clases.length > 0 ? analizarMatriz(clases, pe.matriz) : null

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
      titulo={<TituloBloque n={2}>Prueba externa del modelo congelado</TituloBloque>}
      subtitulo={
        <>
          El modelo ({pe.modelo?.nombre ?? 'congelado'}) se ajustó solo con las {numero(entrenadas.length, 0)} ventanas originales y se midió en las{' '}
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
          <AjusteFrentePrueba pe={pe} />

          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Dato titulo="F1 macro (prueba)" valor={n2(g.f1_macro, 3)} nota={ic ? `IC 95 %: ${n2(ic[0], 2)} a ${n2(ic[1], 2)}` : 'sin intervalo'} />
            <Dato
              titulo="Exactitud (prueba)"
              valor={pct(g.exactitud, 1)}
              nota={g.trivial != null ? `trivial ${pct(g.trivial, 1)}: ${frenteATrivial(g.exactitud, g.trivial)}` : undefined}
              tono={g.exactitud != null && g.trivial != null && g.exactitud <= g.trivial ? 'aviso' : undefined}
            />
            <Dato titulo="κ frente a la referencia" valor={n2(g.kappa, 2)} nota={kappaPersonas != null ? `κ entre personas: ${n2(kappaPersonas, 2)}` : undefined} />
            <Dato titulo="Lotes de la prueba" valor={numero(g.n, 0)} nota={`${numero(probadas.length, 0)} ventanas nuevas`} />
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <div>
              <Sub>Global: F1 macro y exactitud frente a la trivial</Sub>
              <BarrasH
                filas={filasGlobal}
                referencia={g.trivial != null ? { valor: g.trivial, etiqueta: `trivial ${fijo(g.trivial, 2)}` } : undefined}
                formato={(v) => fijo(v, 3)}
                anchoEtiqueta={190}
              />
            </div>
            <div>
              <Sub>Por ventana nueva: exactitud frente a la trivial</Sub>
              <BarrasH filas={filasVentana} formato={(v) => fijo(v, 3)} anchoEtiqueta={190} />
            </div>
          </div>

          <TablaVentanas orden={orden} porVentana={porVentana} />

          <div className="grid gap-5 xl:grid-cols-5">
            <div className="xl:col-span-3">
              <Sub nota="Filas: clase de referencia (personas). Columnas: clase que predijo el modelo. La última columna suma cada fila.">Matriz de confusión del modelo congelado</Sub>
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

          {analisis && <AnalisisErrores a={analisis} />}

          <Lectura frases={lecturaExterna(pe, kappaPersonas)} />
        </div>
      )}
    </Marco>
  )
}

/** Esquema «ajuste frente a prueba»: qué ventanas sirvieron para ajustar el modelo y cuáles solo para medirlo. */
function AjusteFrentePrueba({ pe }: { pe: PruebaExterna }) {
  const m = pe.modelo
  const g = pe.global
  const ajuste = m?.ventanas_entrenamiento ?? []
  const porVentana = pe.por_ventana ?? {}
  const prueba = pe.ventanas?.length ? pe.ventanas : Object.keys(porVentana)
  const f1Ajuste = m?.cv_bloques_f1_macro ?? null
  const f1Prueba = g?.f1_macro ?? null
  const brecha = f1Ajuste != null && f1Prueba != null ? f1Ajuste - f1Prueba : null
  const ic = g?.ic95?.f1_macro
  const repetidas = ajuste.filter((v) => prueba.includes(v))

  let lectura = ''
  if (brecha != null && f1Ajuste != null && f1Prueba != null) {
    const pts = fijo(Math.abs(brecha) * 100, 1)
    if (Math.abs(brecha) < 0.0005) lectura = 'El F1 macro de la prueba iguala el del ajuste.'
    else if (brecha > 0) {
      const conserva = f1Ajuste > 0 ? `: la prueba conserva el ${numero((f1Prueba / f1Ajuste) * 100, 0)} % del valor de ajuste` : ''
      lectura = `El F1 macro baja ${pts} puntos al pasar de las ventanas de ajuste a las de prueba${conserva}.`
    } else lectura = `El F1 macro de la prueba supera en ${pts} puntos al del ajuste.`
    if (ic) {
      const [lo, hi] = ic
      const posicion = f1Ajuste > hi ? 'queda por encima del' : f1Ajuste < lo ? 'queda por debajo del' : 'cae dentro del'
      lectura += ` El valor de ajuste ${posicion} intervalo de confianza del 95 % de la prueba (${n2(lo, 2)} a ${n2(hi, 2)}).`
    }
  }

  return (
    <div aria-label="Datos de ajuste frente a datos de prueba">
      <Sub nota="Los datos de ajuste sirvieron para entrenar y elegir el modelo; los de prueba solo para medirlo, después de congelarlo.">Ajuste frente a prueba</Sub>
      <div className="grid gap-3 md:grid-cols-2">
        {/* ------------------------------------------------ ajuste */}
        <div className="flex flex-col rounded-lg border border-borde bg-superficie-2 p-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[11px] font-semibold tracking-wider text-texto-2 uppercase">Ajuste</span>
            <span className="text-[11px] text-texto-3 tabular">
              {numero(ajuste.length, 0)} {ajuste.length === 1 ? 'ventana' : 'ventanas'}
            </span>
          </div>
          {ajuste.length === 0 ? (
            <p className="mt-2 text-xs text-texto-3">El panel no declara las ventanas de ajuste.</p>
          ) : (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {ajuste.map((v) => (
                <li key={v} className="rounded-md border border-borde bg-superficie px-2 py-1 text-xs font-medium text-texto">
                  {nombreVentana(v)}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-texto-2 tabular">
            {m?.n_lotes != null ? `${numero(m.n_lotes, 0)} lotes en total` : 'n de lotes no declarado'}
            {m?.n_etiquetas != null ? ` · ${numero(m.n_etiquetas, 0)} lecturas` : ''}
          </p>
          <div className="mt-auto pt-3">
            <div className="text-[11px] text-texto-3">F1 macro por validación cruzada por bloques</div>
            <div className="text-2xl font-semibold text-texto tabular">{n2(f1Ajuste, 3)}</div>
            <div className="text-[11px] leading-relaxed text-texto-3">Estimado dentro de las propias ventanas de ajuste.</div>
          </div>
        </div>

        {/* ------------------------------------------------ prueba */}
        <div className="flex flex-col rounded-lg border border-acento/40 bg-acento-suave p-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[11px] font-semibold tracking-wider text-acento uppercase">Prueba</span>
            <span className="text-[11px] text-texto-3 tabular">
              {numero(prueba.length, 0)} {prueba.length === 1 ? 'ventana' : 'ventanas'}
            </span>
          </div>
          {prueba.length === 0 ? (
            <p className="mt-2 text-xs text-texto-3">El panel no declara las ventanas de prueba.</p>
          ) : (
            <table className="mt-1.5 w-full text-xs">
              <thead>
                <tr className="text-left text-[11px] text-texto-3">
                  <th className="py-1 font-medium">Ventana</th>
                  <th className="py-1 pl-3 text-right font-medium">n de lotes</th>
                  <th className="py-1 pl-3 text-right font-medium">F1 macro</th>
                </tr>
              </thead>
              <tbody>
                {prueba.map((v) => {
                  const mv = porVentana[v]
                  return (
                    <tr key={v} className="border-t border-borde/60 text-texto-2">
                      <td className="py-1 font-medium text-texto">{nombreVentana(v)}</td>
                      <td className="py-1 pl-3 text-right tabular">{mv ? numero(mv.n, 0) : '—'}</td>
                      <td className="py-1 pl-3 text-right tabular">{n2(mv?.f1_macro, 3)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
          {g && <p className="mt-2 text-xs text-texto-2 tabular">{numero(g.n, 0)} lotes en total</p>}
          <div className="mt-auto pt-3">
            <div className="text-[11px] text-texto-3">F1 macro de la prueba (todas las ventanas juntas)</div>
            <div className="text-2xl font-semibold text-texto tabular">{n2(f1Prueba, 3)}</div>
            <div className="text-[11px] leading-relaxed text-texto-3">{ic ? `IC 95 %: ${n2(ic[0], 2)} a ${n2(ic[1], 2)}.` : 'Sin intervalo de confianza.'}</div>
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-lg border border-borde-fuerte bg-superficie px-3 py-2.5">
        <div>
          <div className="text-[11px] font-semibold tracking-wider text-texto-2 uppercase">Brecha de generalización</div>
          <div className="flex items-baseline gap-2">
            <span className={clsx('text-2xl font-semibold tabular', brecha != null && brecha > 0.05 ? 'text-aviso' : 'text-texto')}>{brecha == null ? '—' : fijo(brecha, 3)}</span>
            {brecha != null && (
              <span className="text-xs whitespace-nowrap text-texto-3 tabular">
                = {n2(f1Ajuste, 3)} − {n2(f1Prueba, 3)}
              </span>
            )}
          </div>
        </div>
        <p className="min-w-0 flex-1 basis-72 text-[12.5px] leading-relaxed text-texto">
          {brecha == null ? 'El panel no trae las dos cifras necesarias para calcularla.' : lectura}
          {repetidas.length > 0 ? (
            <span className="text-aviso"> Atención: {repetidas.map(nombreVentana).join(', ')} figura en ambos grupos.</span>
          ) : ajuste.length > 0 && prueba.length > 0 ? (
            ' Ninguna ventana figura en ambos grupos.'
          ) : null}
        </p>
      </div>
    </div>
  )
}

/** Análisis de errores derivado de la matriz de confusión: confusiones más frecuentes y métricas por clase. */
function AnalisisErrores({ a }: { a: AnalisisMatriz }) {
  return (
    <div className="space-y-3">
      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <Sub nota="Las celdas fuera de la diagonal con más lotes.">Confusiones más frecuentes</Sub>
          {a.confusiones.length === 0 ? (
            <p className="text-xs text-texto-3">La matriz no tiene lotes fuera de la diagonal.</p>
          ) : (
            <ol className="space-y-1.5">
              {a.confusiones.map((c, i) => (
                <li key={`${c.referencia}|${c.predicha}`} className="flex items-start gap-2 rounded-md border border-borde bg-superficie-2 px-2.5 py-2 text-xs">
                  <span className="w-4 shrink-0 text-texto-3 tabular">{i + 1}.</span>
                  <span className="min-w-0 flex-1 leading-relaxed text-texto-2">
                    Leído <Clase c={c.referencia} />, predicho <Clase c={c.predicha} />
                  </span>
                  <span className="shrink-0 text-right text-texto tabular">
                    <span className="font-semibold">{numero(c.n, 0)} lotes</span>
                    <span className="block text-[11px] text-texto-3">{pct(c.fraccionFila, 0)} de la fila</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
        <div>
          <Sub nota="Calculadas de la misma matriz.">Exhaustividad y precisión por clase</Sub>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-xs">
              <thead>
                <tr className="border-b border-borde text-left text-[11px] text-texto-3">
                  <th className={TH}>Clase</th>
                  <th className={TH_NUM}>n</th>
                  <th className={TH_NUM}>Exhaustividad</th>
                  <th className={TH_NUM}>Precisión</th>
                  <th className={TH_NUM}>F1</th>
                </tr>
              </thead>
              <tbody>
                {a.porClase.map((m) => (
                  <tr key={m.clase} className="border-b border-borde/60 text-texto-2">
                    <td className="py-1.5">
                      <Clase c={m.clase} sinComillas />
                    </td>
                    <td className={TD_NUM}>{numero(m.n, 0)}</td>
                    <td className={TD_NUM}>{pct(m.exhaustividad, 0)}</td>
                    <td className={TD_NUM}>{pct(m.precision, 0)}</td>
                    <td className={TD_NUM}>{n2(m.f1, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-texto-3">
            Exhaustividad: de los lotes leídos como la clase, fracción que el modelo predijo igual. Precisión: de los lotes predichos como la clase, fracción que las personas leyeron igual.
          </p>
        </div>
      </div>
      <Lectura frases={lecturaErrores(a, nombreClase)} />
    </div>
  )
}

function Clase({ c, sinComillas }: { c: string; sinComillas?: boolean }) {
  return (
    <span className="font-medium text-texto">
      <span className="mr-1 inline-block size-2 rounded-sm" style={{ background: COLOR_CLASE[c] ?? '#999' }} aria-hidden />
      {sinComillas ? nombreClase(c) : `«${nombreClase(c)}»`}
    </span>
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
            <th className={TH}>Ventana de prueba</th>
            <th className={TH_NUM}>n</th>
            <th className={TH_NUM}>F1 macro</th>
            <th className={TH_NUM}>Exactitud</th>
            <th className={TH_NUM}>Trivial</th>
            <th className={TH_NUM}>Frente a la trivial</th>
          </tr>
        </thead>
        <tbody>
          {filas.map(({ id, m }) => (
            <tr key={id} className="border-b border-borde/60 text-texto-2">
              <td className="py-1.5 font-medium text-texto">{nombreVentana(id)}</td>
              <td className={TD_NUM}>{numero(m.n, 0)}</td>
              <td className={TD_NUM}>{n2(m.f1_macro, 3)}</td>
              <td className={TD_NUM}>{pct(m.exactitud, 1)}</td>
              <td className={TD_NUM}>{pct(m.trivial, 1)}</td>
              <td className={clsx(TD_NUM, m.exactitud != null && m.trivial != null && m.exactitud <= m.trivial && 'text-aviso')}>{frenteATrivial(m.exactitud, m.trivial)}</td>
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
      <h4 className="text-[13px] font-semibold text-texto">Controles: lotes marcados con textura fina</h4>
      <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-md bg-superficie p-2">
          <dt className="text-[11px] text-texto-3">Lotes de control</dt>
          <dd className="text-sm font-semibold tabular">{numero(c.n, 0)}</dd>
        </div>
        <div className="rounded-md bg-superficie p-2">
          <dt className="text-[11px] text-texto-3">Marcados por personas</dt>
          <dd className="text-sm font-semibold tabular">{c.humano_fina == null ? '—' : numero(c.humano_fina, 0)}</dd>
        </div>
        <div className="rounded-md bg-superficie p-2">
          <dt className="text-[11px] text-texto-3">Marcados por el modelo</dt>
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
      <h4 className="text-[13px] font-semibold text-texto">Precisión entre los lotes más seguros del modelo</h4>
      <table className="mt-1 w-full text-xs">
        <thead>
          <tr className="border-b border-borde text-left text-[11px] text-texto-3">
            <th className={TH}>Primeros k</th>
            <th className={TH_NUM}>Precisión</th>
            <th className={TH_NUM}>Base</th>
            <th className={TH_NUM}>Mejora</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.k} className="border-b border-borde/60 text-texto-2">
              <td className="py-1.5 font-medium text-texto tabular">{numero(f.k, 0)}</td>
              <td className="py-1.5 text-right tabular">{pct(f.precision, 0)}</td>
              <td className="py-1.5 text-right tabular">{pct(f.base, 0)}</td>
              <td className="py-1.5 text-right tabular">{f.mejora == null ? '—' : `${fijo(f.mejora, 2)}×`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-[11px] text-texto-3">Base: proporción de textura fina en toda la prueba. La mejora es cuántas veces la supera la precisión.</p>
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
      titulo={<TituloBloque n={3}>Región fuera: entrenar sin una región y probar en ella</TituloBloque>}
      subtitulo="Para cada región se ajusta con las demás y se prueba en la que quedó fuera: los mismos datos y las mismas particiones para todos los modelos. Mide cuánto se pierde al cambiar de paisaje."
      pie="La línea discontinua negra es la exactitud trivial de cada región (clase más frecuente). Se dibuja solo en la exactitud: el F1 macro no tiene una referencia equivalente."
    >
      <div className="space-y-4">
        <div className="grid gap-5 lg:grid-cols-2">
          <div>
            <Sub>F1 macro por región</Sub>
            <BarrasAgrupadas series={series} grupos={grupos('f1_macro', false)} tituloY="F1 macro" />
          </div>
          <div>
            <Sub>Exactitud por región frente a la trivial</Sub>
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
                <th className={TH}>Modelo</th>
                <th className={TH_NUM}>F1 macro medio</th>
                <th className={TH_NUM}>F1 macro agrupado</th>
                <th className={TH_NUM}>Exactitud agrupada</th>
                <th className={TH_NUM}>κ agrupado</th>
                <th className={TH_NUM}>n</th>
              </tr>
            </thead>
            <tbody>
              {modelos.map(([id, m]) => (
                <tr key={id} className="border-b border-borde/60 text-texto-2">
                  <td className="py-1.5 font-medium text-texto">{NOMBRE_MODELO[id] ?? id}</td>
                  <td className={TD_NUM}>{n2(m.f1_macro_medio, 3)}</td>
                  <td className={TD_NUM}>{n2(m.agrupado?.f1_macro, 3)}</td>
                  <td className={TD_NUM}>{pct(m.agrupado?.exactitud, 1)}</td>
                  <td className={TD_NUM}>{n2(m.agrupado?.kappa, 2)}</td>
                  <td className={TD_NUM}>{m.agrupado?.n == null ? '—' : numero(m.agrupado.n, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1.5 text-[11px] leading-relaxed text-texto-3">«Medio»: promedio del F1 macro de cada región. «Agrupado»: métrica calculada juntando las predicciones de todas las regiones.</p>
        </div>
        <Lectura frases={lecturaRegion(rf)} />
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

const NOMBRE_AUC = Object.fromEntries(SERIES_AUC.map((s) => [s.id, s.nombre]))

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
      titulo={<TituloBloque n={4}>Textura fina frente al resto</TituloBloque>}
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
          <Sub>AUC por región fuera y por modelo</Sub>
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
          <div className="mt-3">
            <Lectura frases={lecturaTextura(b, NOMBRE_AUC)} />
          </div>
        </div>

        <div className="grid gap-5 xl:grid-cols-2">
          <div>
            <Sub>Curva de aprendizaje (XGBoost con todos los rasgos)</Sub>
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
                <div className="mt-2">
                  <Lectura frases={lecturaCurva(curva)} />
                </div>
              </>
            )}
          </div>

          <div>
            <Sub>Rasgos estables entre regiones</Sub>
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
const ESTILO_CATEGORIA: Record<CategoriaVeredicto, { clase: string; icono: ReactNode }> = {
  mejora: { clase: 'border-acento/40 bg-acento-suave text-acento', icono: <CheckCircle2 className="size-3.5 shrink-0" aria-hidden /> },
  equivalente: { clase: 'border-acento/30 bg-superficie-2 text-acento', icono: <Equal className="size-3.5 shrink-0" aria-hidden /> },
  sin_efecto: { clase: 'border-borde-fuerte bg-superficie-3 text-texto-2', icono: <Minus className="size-3.5 shrink-0" aria-hidden /> },
  descartada: { clase: 'border-aviso/40 bg-aviso-suave text-aviso', icono: <XCircle className="size-3.5 shrink-0" aria-hidden /> },
  referencia: { clase: 'border-borde bg-superficie-2 text-texto-2', icono: <Minus className="size-3.5 shrink-0" aria-hidden /> },
  otro: { clase: 'border-borde bg-superficie-2 text-texto-2', icono: <Minus className="size-3.5 shrink-0" aria-hidden /> },
}

/** Etiqueta fija por categoría y, debajo, el veredicto literal del panel cuando añade algo. */
function Veredicto({ texto }: { texto: string }) {
  const categoria = categoriaVeredicto(texto)
  const e = ESTILO_CATEGORIA[categoria]
  const etiqueta = ETIQUETA_CATEGORIA[categoria]
  const literal = texto.trim()
  const repetido = literal.toLowerCase() === etiqueta.toLowerCase() || (categoria === 'referencia' && literal.toLowerCase() === 'base')
  return (
    <div>
      <span className={clsx('inline-flex h-6 items-center gap-1 rounded-md border px-1.5 text-[11px] font-semibold whitespace-nowrap', e.clase)}>
        {e.icono}
        {etiqueta}
      </span>
      {!repetido && literal && <div className="mt-1 text-[11px] leading-snug text-texto-2">{mayuscula(literal)}</div>}
    </div>
  )
}

function SeccionAlternativas({ alternativas }: { alternativas: Alternativa[] }) {
  const [familia, setFamilia] = useState<string>('todas')
  const familias = [...new Set(alternativas.map((a) => a.familia))]
  const grupos = familias.filter((f) => familia === 'todas' || f === familia).map((f) => ({ familia: f, filas: alternativas.filter((a) => a.familia === f) }))
  const visibles = grupos.reduce((s, g) => s + g.filas.length, 0)
  return (
    <Marco
      id="val-alternativas"
      titulo={<TituloBloque n={5}>Alternativas probadas</TituloBloque>}
      subtitulo="Lo que se intentó además del modelo base, con los mismos datos, su resultado y el veredicto. Descartar una idea con datos también es un resultado."
      accion={
        familias.length > 1 ? (
          <div className="flex max-w-[55%] flex-wrap justify-end gap-1" role="radiogroup" aria-label="Filtrar por familia">
            {['todas', ...familias].map((f) => (
              <button
                key={f}
                type="button"
                role="radio"
                aria-checked={familia === f}
                onClick={() => setFamilia(f)}
                className={clsx('h-7 rounded-md px-2.5 text-xs font-medium transition-colors', familia === f ? 'bg-acento-suave text-acento' : 'text-texto-2 hover:bg-superficie-3')}
              >
                {f === 'todas' ? 'Todas' : mayuscula(f)}
              </button>
            ))}
          </div>
        ) : undefined
      }
    >
      {alternativas.length === 0 ? (
        <p className="text-xs text-texto-3">Este panel no registra alternativas probadas.</p>
      ) : (
        <div className="space-y-3">
          <Lectura titulo="Resumen" frases={[resumenAlternativas(alternativas)]} />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] table-fixed text-xs">
              <colgroup>
                <col className="w-[40%]" />
                <col className="w-[34%]" />
                <col className="w-[26%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-borde text-left text-[11px] text-texto-3">
                  <th className="py-2 pr-3 font-medium">Alternativa</th>
                  <th className="px-2 py-2 font-medium">Resultado</th>
                  <th className="py-2 pl-2 font-medium">Veredicto</th>
                </tr>
              </thead>
              {grupos.map((g) => (
                <tbody key={g.familia}>
                  <tr className="border-b border-borde bg-superficie-2">
                    <th colSpan={3} scope="rowgroup" className="px-2 py-1.5 text-left text-[11px] font-semibold tracking-wider text-texto-2 uppercase">
                      {g.familia}
                      <span className="ml-2 font-normal tracking-normal text-texto-3 normal-case tabular">
                        {numero(g.filas.length, 0)} {g.filas.length === 1 ? 'alternativa' : 'alternativas'}
                      </span>
                    </th>
                  </tr>
                  {g.filas.map((a) => (
                    <tr key={a.id} className="border-b border-borde/60 align-top">
                      <td className="py-2 pr-3 pl-2">
                        <div className="font-medium text-texto">{a.nombre}</div>
                        {a.detalle && <div className="mt-0.5 text-[11px] leading-relaxed text-texto-3">{a.detalle}</div>}
                      </td>
                      <td className="px-2 py-2 leading-relaxed text-texto-2 tabular">{a.resultado}</td>
                      <td className="py-2 pl-2">
                        <Veredicto texto={a.veredicto} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
          <p className="text-[11px] text-texto-3">
            Se muestran {numero(visibles, 0)} de {numero(alternativas.length, 0)} alternativas. La etiqueta agrupa el veredicto del panel en categorías fijas; debajo queda el veredicto literal.
          </p>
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
      titulo={<TituloBloque n={6}>{`Detalle de ${nombre} (detector externo)`}</TituloBloque>}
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
              <Sub>Probabilidad media asignada por ventana</Sub>
              <BarrasH filas={filas} formato={(v) => fijo(v, 2)} anchoEtiqueta={150} />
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
                    <th className={TH}>Ventana</th>
                    <th className={TH}>Rol</th>
                    <th className={TH_NUM}>n</th>
                    <th className={TH_NUM}>P. media</th>
                    <th className={TH_NUM} title="frac_pcca">Fracción PCCA</th>
                  </tr>
                </thead>
                <tbody>
                  {ventanas.map(([id, v]) => (
                    <tr key={id} className="border-b border-borde/60 text-texto-2">
                      <td className="py-1.5 font-medium text-texto">{nombreVentana(id)}</td>
                      <td className="py-1.5">{v.rol === 'control' ? 'control' : v.rol === 'coca' ? 'con coca en el censo' : (v.rol ?? '—')}</td>
                      <td className={TD_NUM}>{v.n == null ? '—' : numero(v.n, 0)}</td>
                      <td className={TD_NUM}>{n2(v.p_media, 2)}</td>
                      <td className={TD_NUM}>{pct(v.frac_pcca, 1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <Lectura frases={lecturaExternoCrime(e)} />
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
          <dt className="font-medium text-texto">Ajuste y prueba</dt>
          <dd>Las ventanas de ajuste sirvieron para entrenar y elegir el modelo. Las de prueba solo se usaron para medirlo.</dd>
        </div>
        <div>
          <dt className="font-medium text-texto">Brecha de generalización</dt>
          <dd>F1 macro estimado en el ajuste (validación cruzada por bloques) menos F1 macro medido en la prueba.</dd>
        </div>
        <div>
          <dt className="font-medium text-texto">Lectura</dt>
          <dd>Frase que resume cada bloque. Se genera a partir de las cifras del panel, no es texto fijo.</dd>
        </div>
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
