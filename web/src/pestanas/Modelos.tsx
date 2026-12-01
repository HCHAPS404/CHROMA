import clsx from 'clsx'
import { AlertTriangle, ArrowRight, BrainCircuit, CheckCircle2, CircleHelp, FlaskConical, Trophy, XCircle } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import {
  BarrasH,
  COLOR_CLASE,
  COLOR_FAMILIA,
  GraficoXY,
  LeyendaSimple,
  Marco,
  MatrizConfusion,
  NOMBRE_CLASE,
  NOMBRE_FAMILIA,
  pct,
  type FilaBarra,
} from '../componentes/graficos'
import { Chip, EsqueletoLista, EstadoError, EstadoVacio, TituloSeccion } from '../componentes/ui'
import { cicloDeRuta, esEstudio, esSintetico, nombreCiclo, nombreCicloCorto, useResultado } from '../lib/ciclos'
import { useCorrida } from '../lib/corrida'
import { useTienda } from '../estado/tienda'
import { etiquetaClave, numero } from '../lib/formato'
import { nombreVentana } from '../lib/validacion'
import type { Hipotesis, ResultadoModelo, ResultadoModelos } from '../tipos/manifiesto.gen'

export const SECCIONES_MODELOS = [
  { id: 'mod-comparacion', titulo: 'Comparación de modelos' },
  { id: 'mod-matriz', titulo: 'Matriz de confusión' },
  { id: 'mod-hipotesis', titulo: 'Hipótesis' },
  { id: 'mod-generalizacion', titulo: 'Generalización y control' },
  { id: 'mod-ablacion', titulo: 'Ablación por familia' },
  { id: 'mod-aprendizaje', titulo: 'Curva de aprendizaje' },
  { id: 'mod-calibracion', titulo: 'Calibración e incierto' },
  { id: 'mod-tamano', titulo: 'Por tamaño de lote' },
  { id: 'mod-importancia', titulo: 'Importancia de rasgos' },
  { id: 'mod-areas', titulo: 'Áreas con intervalo' },
] as const

/** Resultado de modelos del ciclo activo. Si ese ciclo no entrena modelos (Ciclo 0, consultas), el del ciclo real más
 *  reciente que sí tenga; nunca uno sintético, salvo que sea el activo. `ruta` es null solo si no existe ninguno. */
export function useResultadoActivo() {
  const { rutaResultado, ciclo, indice } = useCorrida()
  const prestada =
    rutaResultado == null
      ? ((indice.data?.modelos ?? [])
          .filter((r) => esEstudio(cicloDeRuta(r)))
          .sort((a, b) => cicloDeRuta(b).localeCompare(cicloDeRuta(a), undefined, { numeric: true }))[0] ?? null)
      : null
  const ruta = rutaResultado ?? prestada
  const q = useResultado(ruta)
  return { q, ciclo, ruta, cicloPrestado: prestada ? cicloDeRuta(prestada) : null, indiceListo: indice.isSuccess }
}

// ============================================================================ visor principal
export function VisorModelos() {
  const { q, ciclo, ruta, cicloPrestado, indiceListo } = useResultadoActivo()

  let cuerpo: ReactNode
  if (!indiceListo || (ruta && q.isPending)) cuerpo = <EsqueletoLista filas={8} />
  else if (!ruta)
    cuerpo = (
      <EstadoVacio
        icono={<BrainCircuit className="size-8" strokeWidth={1.5} />}
        titulo="Todavía no hay resultados de modelos"
        detalle={
          <>
            Ningún ciclo del índice publica resultados de modelos. Los clasificadores, la calibración y las áreas con intervalo aparecen cuando se entrena un ciclo con
            lecturas de referencia (Ciclo 1 en adelante).
          </>
        }
      />
    )
  else if (q.isError) cuerpo = <EstadoError error={q.error} alReintentar={() => void q.refetch()} />
  else if (q.data)
    cuerpo = (
      <>
        {cicloPrestado && (
          <p className="mb-4 rounded-lg border border-borde bg-superficie px-3 py-2 text-xs text-texto-2" role="note">
            {ciclo ? nombreCiclo(ciclo) : 'El ciclo activo'} no entrena modelos: se muestran los de {nombreCicloCorto(cicloPrestado)}.
          </p>
        )}
        <ContenidoModelos r={q.data} />
      </>
    )

  return (
    <div className="absolute inset-0 overflow-y-auto bg-fondo" data-pestana="modelos">
      <div className="mx-auto max-w-[1280px] px-6 py-5">{cuerpo}</div>
    </div>
  )
}

function ContenidoModelos({ r }: { r: ResultadoModelos }) {
  const advertencias = r.advertencias ?? []
  const sintetico = r.sintetico || esSintetico(r.ciclo)
  const mejor = r.modelos.find((m) => m.id === r.mejor_modelo)
  const [elegido, setElegido] = useState<string>(r.mejor_modelo)
  const mMatriz = r.modelos.find((m) => m.id === elegido) ?? mejor ?? r.modelos[0]
  const tieneCoca = r.clases.includes('coca')
  const irA = useTienda((s) => s.irA)
  // Ventanas con objetos etiquetados que trae el resultado (las de las áreas con intervalo).
  const ventanas = [...new Set(r.areas.map((a) => a.ventana))]
  const pl = (n: number, uno: string, varios: string) => `${numero(n, 0)} ${n === 1 ? uno : varios}`

  return (
    <div className="space-y-5">
      {/* ------------------------------------------------------------ encabezado */}
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight">Modelos · {nombreCicloCorto(r.ciclo)}</h1>
          {sintetico && (
            <span className="inline-flex items-center gap-1 rounded-md bg-peligro-suave px-2 py-0.5 text-[11px] font-bold tracking-wide text-peligro uppercase">
              <FlaskConical className="size-3.5" /> Datos sintéticos
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="max-w-3xl text-[13px] leading-relaxed text-texto-2">
            Este ciclo se entrenó con {pl(r.n_etiquetas, 'lectura', 'lecturas')} de {pl(r.n_objetos, 'objeto', 'objetos')}
            {ventanas.length > 0 ? ` en ${pl(ventanas.length, 'ventana', 'ventanas')} (${ventanas.map(nombreVentana).join(', ')})` : ''}. Las métricas de esta pestaña se
            estiman dentro de esos mismos datos (validación cruzada por bloques y región fuera); la prueba con ventanas nuevas está en Validación.
          </p>
          <button
            type="button"
            onClick={() => irA('validacion')}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-acento/40 bg-acento-suave px-3 text-xs font-semibold text-acento transition-colors hover:brightness-110"
          >
            Ver la prueba externa y la región fuera en Validación
            <ArrowRight className="size-3.5" aria-hidden />
          </button>
        </div>
        {advertencias.length > 0 && (
          <ul className="space-y-1.5">
            {advertencias.map((a) => {
              const grave = /sint[eé]tic/i.test(a)
              return (
                <li
                  key={a}
                  className={clsx(
                    'flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed',
                    grave ? 'border-peligro/50 bg-peligro-suave font-medium text-peligro' : 'border-aviso/40 bg-aviso-suave text-texto',
                  )}
                >
                  <AlertTriangle className={clsx('mt-0.5 size-3.5 shrink-0', grave ? 'text-peligro' : 'text-aviso')} />
                  {a}
                </li>
              )
            })}
          </ul>
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <Dato titulo="Etiquetas (lecturas)" valor={numero(r.n_etiquetas, 0)} />
          <Dato titulo="Objetos etiquetados" valor={numero(r.n_objetos, 0)} />
          <Dato
            titulo="κ entre anotadores"
            valor={r.kappa_anotadores == null ? '—' : numero(r.kappa_anotadores, 2)}
            nota={r.kappa_anotadores == null ? 'faltan pares de doble lectura' : r.kappa_anotadores < 0.6 ? 'menor que 0,6: precisar la leyenda' : 'acuerdo suficiente'}
            tono={r.kappa_anotadores != null && r.kappa_anotadores < 0.6 ? 'aviso' : undefined}
          />
          <Dato titulo="Mejor modelo" valor={mejor?.nombre ?? r.mejor_modelo} nota={tieneCoca ? 'por F1 de «textura fina»' : 'por F1 macro'} />
          <Dato titulo="Temperatura T" valor={numero(r.temperatura, 3)} nota="escalado de temperatura" />
          <Dato titulo="Umbral «incierto»" valor={numero(r.umbral_incierto, 2)} nota="prob. máxima calibrada" />
        </div>
        <DistribucionClases porClase={r.por_clase} />
      </header>

      {/* ------------------------------------------------------------ comparación */}
      <Marco
        id="mod-comparacion"
        titulo="Comparación de modelos (E1: validación cruzada por bloques espaciales de 1 km)"
        subtitulo="Mismas particiones para todos. Barras de error: intervalo de confianza del 95 % por remuestreo (1.000 réplicas). El mejor modelo se resalta."
      >
        <TablaModelos r={r} />
        {tieneCoca && (
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div>
              <p className="mb-1 text-xs font-medium text-texto-2">F1 de «textura fina» (compatible con coca)</p>
              <BarrasH
                filas={r.modelos.map((m) => barraModelo(m, 'f1_coca', r.mejor_modelo))}
                formato={(v) => numero(v, 3)}
                anchoEtiqueta={170}
              />
            </div>
            <div>
              <p className="mb-1 text-xs font-medium text-texto-2">F1 macro (todas las clases)</p>
              <BarrasH
                filas={r.modelos.map((m) => barraModelo(m, 'f1_macro', r.mejor_modelo))}
                formato={(v) => numero(v, 3)}
                anchoEtiqueta={170}
              />
            </div>
          </div>
        )}
      </Marco>

      <div className="grid gap-5 xl:grid-cols-5">
        {/* ------------------------------------------------------------ matriz */}
        <Marco
          id="mod-matriz"
          className="xl:col-span-3"
          titulo="Matriz de confusión"
          subtitulo="Filas: clase de referencia (fotointerpretación). Columnas: clase predicha fuera de pliegue."
          accion={
            <label className="flex items-center gap-2 text-xs text-texto-2">
              Modelo
              <select
                value={mMatriz?.id ?? ''}
                onChange={(e) => setElegido(e.target.value)}
                className="h-7 rounded-md border border-borde bg-superficie-2 px-2 text-xs text-texto"
              >
                {r.modelos.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nombre}
                  </option>
                ))}
              </select>
            </label>
          }
        >
          {mMatriz && <MatrizConfusion clases={r.clases} valores={mMatriz.matriz} />}
        </Marco>

        {/* ------------------------------------------------------------ hipótesis */}
        <Marco id="mod-hipotesis" className="xl:col-span-2" titulo="Hipótesis de la propuesta" subtitulo="Veredicto calculado automáticamente a partir de los experimentos.">
          {r.hipotesis.length === 0 ? (
            <p className="text-xs text-texto-3">Sin datos suficientes para evaluar hipótesis.</p>
          ) : (
            <ul className="space-y-2.5">
              {r.hipotesis.map((h) => (
                <TarjetaHipotesis key={h.id} h={h} />
              ))}
            </ul>
          )}
        </Marco>
      </div>

      {/* ------------------------------------------------------------ generalización y control */}
      <div className="grid gap-5 xl:grid-cols-5">
        <Marco
          id="mod-generalizacion"
          className="xl:col-span-3"
          titulo="Generalización entre regiones (E2)"
          subtitulo="F1 macro dentro de la región (E1, validación por bloques) frente a entrenar sin una región y probar en ella."
          pie="Una caída fuerte no es un fracaso: mide cuánto se pierde al cambiar de paisaje (hipótesis H2)."
        >
          <Generalizacion r={r} />
        </Marco>
        <Marco className="xl:col-span-2" titulo="Ventana de control" subtitulo="Municipio sin coca en el censo y paisaje parecido.">
          <Control r={r} />
        </Marco>
      </div>

      {/* ------------------------------------------------------------ ablación */}
      <Marco
        id="mod-ablacion"
        titulo="Ablación por familia de rasgos (E4, bosque aleatorio)"
        subtitulo="«Sin X»: se entrena con todas las familias menos X (cuánto se pierde). «Solo X»: se entrena solo con X (cuánto aporta por sí sola). Línea discontinua: todas las familias."
      >
        <Ablacion r={r} />
      </Marco>

      <div className="grid gap-5 xl:grid-cols-2">
        {/* ------------------------------------------------------------ curva de aprendizaje */}
        <Marco
          id="mod-aprendizaje"
          titulo="Curva de aprendizaje (E3)"
          subtitulo="F1 macro fuera de pliegue según el número de objetos de entrenamiento; banda = mínimo y máximo de 3 semillas."
          pie="Si la curva sigue subiendo al final, más etiquetas todavía mejoran el modelo."
        >
          <GraficoXY
            series={[
              {
                id: 'curva',
                nombre: 'Bosque aleatorio',
                color: 'var(--acento)',
                puntos: r.curva_aprendizaje.map((p) => ({ x: p.x, y: p.y })),
                banda: r.curva_aprendizaje.map((p) => ({ x: p.x, lo: p.y_lo ?? p.y, hi: p.y_hi ?? p.y })),
              },
            ]}
            dominioX={[0, Math.max(10, ...r.curva_aprendizaje.map((p) => p.x)) * 1.05]}
            dominioY={[0, 1]}
            tituloX="objetos de entrenamiento"
            tituloY="F1 macro"
            formatoX={(v) => numero(v, 0)}
          />
        </Marco>

        {/* ------------------------------------------------------------ calibración */}
        <Marco
          id="mod-calibracion"
          titulo="Calibración del mejor modelo"
          subtitulo="Exactitud observada frente a confianza predicha, antes y después del escalado de temperatura. La diagonal es la calibración perfecta."
          pie={mejor?.metricas.ece != null ? `Error de calibración esperado (ECE) antes de calibrar: ${numero(mejor.metricas.ece, 3)}.` : undefined}
        >
          <GraficoXY
            series={[
              { id: 'antes', nombre: 'Antes (sin calibrar)', color: COLOR_FAMILIA.forma ?? '#E69F00', discontinua: true, puntos: r.calibracion_antes.map((p) => ({ x: p.confianza, y: p.exactitud, n: p.n })) },
              { id: 'despues', nombre: `Después (T = ${numero(r.temperatura, 2)})`, color: 'var(--acento)', puntos: r.calibracion_despues.map((p) => ({ x: p.confianza, y: p.exactitud, n: p.n })) },
            ]}
            dominioX={[0, 1]}
            dominioY={[0, 1]}
            tituloX="confianza predicha"
            tituloY="exactitud observada"
            diagonal
          />
          <div className="mt-2">
            <LeyendaSimple
              items={[
                { color: COLOR_FAMILIA.forma ?? '#E69F00', etiqueta: 'Antes', trazo: 'discontinua' },
                { color: 'var(--acento)', etiqueta: 'Después', trazo: 'linea' },
                { color: 'var(--texto-3)', etiqueta: 'Calibración perfecta', trazo: 'discontinua' },
              ]}
            />
          </div>
        </Marco>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Marco
          titulo="Cobertura frente a exactitud (clase «incierto»)"
          subtitulo="Al subir el umbral de probabilidad, el modelo decide sobre menos objetos (cobertura) pero acierta más en los que decide."
        >
          <GraficoXY
            series={[
              { id: 'cob', nombre: 'Cobertura', color: COLOR_FAMILIA.espectral ?? '#0072B2', puntos: r.cobertura.map((p) => ({ x: p.umbral, y: p.cobertura })) },
              { id: 'exa', nombre: 'Exactitud de lo decidido', color: 'var(--acento)', puntos: r.cobertura.map((p) => ({ x: p.umbral, y: p.exactitud })) },
            ]}
            dominioX={[0.3, 0.9]}
            dominioY={[0, 1]}
            tituloX="umbral de probabilidad máxima"
            tituloY="fracción"
            lineaV={{ x: r.umbral_incierto, etiqueta: `umbral usado ${numero(r.umbral_incierto, 2)}` }}
          />
          <div className="mt-2">
            <LeyendaSimple
              items={[
                { color: COLOR_FAMILIA.espectral ?? '#0072B2', etiqueta: 'Cobertura', trazo: 'linea' },
                { color: 'var(--acento)', etiqueta: 'Exactitud de lo decidido', trazo: 'linea' },
              ]}
            />
          </div>
        </Marco>

        {/* ------------------------------------------------------------ por tamaño */}
        <Marco
          id="mod-tamano"
          titulo="Desempeño por tamaño de lote (E5)"
          subtitulo="Límite de resolución del sensor: el 64 % de los lotes del censo mide menos de 1 ha."
        >
          <PorTamano r={r} />
        </Marco>
      </div>

      {/* ------------------------------------------------------------ importancia */}
      <Marco
        id="mod-importancia"
        titulo="Importancia de rasgos (bosque aleatorio, 20 principales)"
        subtitulo="Disminución media de impureza. Color por familia de rasgos."
      >
        <BarrasH
          filas={r.importancias.map((i) => ({
            id: i.rasgo,
            etiqueta: etiquetaClave(i.rasgo),
            valor: i.valor,
            color: COLOR_FAMILIA[i.familia] ?? COLOR_FAMILIA.otra,
            nota: `${i.rasgo} · ${NOMBRE_FAMILIA[i.familia] ?? i.familia}`,
          }))}
          dominio={[0, Math.max(0.01, ...r.importancias.map((i) => i.valor)) * 1.1]}
          formato={(v) => numero(v, 3)}
          anchoEtiqueta={170}
        />
        <div className="mt-2">
          <LeyendaSimple
            items={[...new Set(r.importancias.map((i) => i.familia))].map((f) => ({ color: COLOR_FAMILIA[f] ?? '#999', etiqueta: NOMBRE_FAMILIA[f] ?? f }))}
          />
        </div>
      </Marco>

      {/* ------------------------------------------------------------ áreas */}
      <Marco
        id="mod-areas"
        titulo="Área con «textura fina» (compatible con coca) con intervalo de confianza"
        subtitulo="Área de referencia estimada con el diseño muestral (estimador estratificado, principio de Olofsson et al., 2014) frente al área que el mapa clasifica sin corregir."
        pie="El área de referencia se calcula con las etiquetas y los pesos de muestreo de cada estrato, no contando píxeles del mapa. Solo cubre los objetos agropecuarios segmentados (no el cultivo bajo dosel)."
      >
        <Areas r={r} />
      </Marco>
    </div>
  )
}

// ============================================================================ piezas
export function Dato({ titulo, valor, nota, tono }: { titulo: string; valor: ReactNode; nota?: string; tono?: 'aviso' }) {
  return (
    <div className="rounded-lg border border-borde bg-superficie px-3 py-2.5">
      <div className="truncate text-[11px] text-texto-3">{titulo}</div>
      <div className={clsx('mt-0.5 truncate text-lg font-semibold tabular', tono === 'aviso' && 'text-aviso')} title={typeof valor === 'string' ? valor : undefined}>
        {valor}
      </div>
      {nota && <div className="truncate text-[10.5px] text-texto-3" title={nota}>{nota}</div>}
    </div>
  )
}

function DistribucionClases({ porClase }: { porClase: Record<string, number> }) {
  const orden = ['bloque', 'pasto', 'mixto', 'coca', 'incierto', 'no_lote']
  const entradas = Object.entries(porClase).sort((a, b) => orden.indexOf(a[0]) - orden.indexOf(b[0]))
  const total = entradas.reduce((s, [, v]) => s + v, 0)
  if (!total) return null
  return (
    <div className="rounded-lg border border-borde bg-superficie px-3 py-2.5">
      <div className="mb-1.5 flex items-baseline justify-between text-[11px] text-texto-3">
        <span>Distribución de la referencia por clase (consenso por objeto)</span>
        <span className="tabular">{numero(total, 0)} objetos</span>
      </div>
      <div className="flex h-3 overflow-hidden rounded-full" role="img" aria-label={entradas.map(([c, v]) => `${NOMBRE_CLASE[c] ?? c} ${v}`).join(', ')}>
        {entradas.map(([c, v]) => (
          <div key={c} style={{ width: `${(v / total) * 100}%`, background: COLOR_CLASE[c] ?? '#999' }} title={`${NOMBRE_CLASE[c] ?? c}: ${v}`} />
        ))}
      </div>
      <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-texto-2">
        {entradas.map(([c, v]) => (
          <li key={c} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: COLOR_CLASE[c] ?? '#999' }} aria-hidden />
            {NOMBRE_CLASE[c] ?? c} <span className="text-texto-3 tabular">{v} · {pct(v / total, 0)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function barraModelo(m: ResultadoModelo, clave: 'f1_coca' | 'f1_macro', mejor: string): FilaBarra {
  const v = clave === 'f1_coca' ? m.metricas.f1_coca ?? null : m.metricas.f1_macro
  const ic = m.ic95?.[clave]
  return {
    id: m.id,
    etiqueta: m.nombre,
    valor: v,
    lo: ic?.[0] ?? null,
    hi: ic?.[1] ?? null,
    destacado: m.id === mejor,
    color: m.id === mejor ? 'var(--acento)' : m.id === 'reglas' ? 'var(--texto-3)' : COLOR_FAMILIA.espectral,
  }
}

function TablaModelos({ r }: { r: ResultadoModelos }) {
  const cols: { id: string; titulo: string; valor: (m: ResultadoModelo) => number | null | undefined; ic?: string; mejorAlto?: boolean }[] = [
    { id: 'f1c', titulo: 'F1 textura fina', valor: (m) => m.metricas.f1_coca, ic: 'f1_coca', mejorAlto: true },
    { id: 'p', titulo: 'Precisión textura fina', valor: (m) => m.metricas.precision_coca, mejorAlto: true },
    { id: 'e', titulo: 'Exhaustividad textura fina', valor: (m) => m.metricas.exhaustividad_coca, mejorAlto: true },
    { id: 'iou', titulo: 'IoU textura fina', valor: (m) => m.metricas.iou_coca, mejorAlto: true },
    { id: 'f1m', titulo: 'F1 macro', valor: (m) => m.metricas.f1_macro, ic: 'f1_macro', mejorAlto: true },
    { id: 'oa', titulo: 'Exactitud', valor: (m) => m.metricas.exactitud, mejorAlto: true },
    { id: 'k', titulo: 'κ', valor: (m) => m.metricas.kappa, mejorAlto: true },
    { id: 'ece', titulo: 'ECE', valor: (m) => m.metricas.ece, mejorAlto: false },
  ]
  const mejores = Object.fromEntries(
    cols.map((c) => {
      const vals = r.modelos.map((m) => c.valor(m)).filter((v): v is number => v != null && Number.isFinite(v))
      return [c.id, vals.length ? (c.mejorAlto ? Math.max(...vals) : Math.min(...vals)) : null]
    }),
  )
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-xs">
        <thead>
          <tr className="border-b border-borde text-left text-[11px] text-texto-3">
            <th className="py-2 pr-3 font-medium">Modelo</th>
            {cols.map((c) => (
              <th key={c.id} className="px-2 py-2 text-right font-medium">{c.titulo}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {r.modelos.map((m) => {
            const esMejor = m.id === r.mejor_modelo
            return (
              <tr key={m.id} className={clsx('border-b border-borde/60', esMejor && 'bg-acento-suave')}>
                <td className="py-2 pr-3">
                  <div className="flex items-center gap-1.5 font-medium text-texto">
                    {esMejor && <Trophy className="size-3.5 text-acento" aria-label="Mejor modelo" />}
                    {m.nombre}
                  </div>
                  <div className="text-[10.5px] text-texto-3">{m.descripcion}</div>
                </td>
                {cols.map((c) => {
                  const v = c.valor(m)
                  const ic = c.ic ? m.ic95?.[c.ic] : undefined
                  const top = v != null && mejores[c.id] != null && Math.abs(v - (mejores[c.id] as number)) < 1e-9
                  return (
                    <td key={c.id} className="px-2 py-2 text-right align-top tabular">
                      <span className={clsx(top ? 'font-semibold text-texto' : 'text-texto-2')}>{v == null ? '—' : numero(v, 3)}</span>
                      {ic && ic.length === 2 && (
                        <div className="text-[10px] whitespace-nowrap text-texto-3">
                          [{numero(ic[0] ?? 0, 2)}; {numero(ic[1] ?? 0, 2)}]
                        </div>
                      )}
                    </td>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="mt-1.5 text-[11px] text-texto-3">
        En negrita, el mejor valor de cada columna (ECE: menor es mejor). Entre corchetes, IC 95 %. «Textura fina» es la clase visual compatible con coca; no es coca confirmada.
      </p>
    </div>
  )
}

const VEREDICTO: Record<Hipotesis['resultado'], { texto: string; icono: ReactNode; clase: string }> = {
  se_sostiene: { texto: 'Se sostiene', icono: <CheckCircle2 className="size-4" />, clase: 'border-acento/40 bg-acento-suave text-acento' },
  no_se_sostiene: { texto: 'No se sostiene', icono: <XCircle className="size-4" />, clase: 'border-peligro/40 bg-peligro-suave text-peligro' },
  no_concluyente: { texto: 'No concluyente', icono: <CircleHelp className="size-4" />, clase: 'border-aviso/40 bg-aviso-suave text-aviso' },
}

function TarjetaHipotesis({ h }: { h: Hipotesis }) {
  const v = VEREDICTO[h.resultado]
  return (
    <li className="rounded-lg border border-borde bg-superficie-2 p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs leading-relaxed text-texto">
          <span className="mr-1.5 font-semibold">{h.id}.</span>
          {h.enunciado}
        </p>
        <span className={clsx('inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold', v.clase)}>
          {v.icono}
          {v.texto}
        </span>
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-texto-2">{h.evidencia}</p>
    </li>
  )
}

function Generalizacion({ r }: { r: ResultadoModelos }) {
  const mejor = r.modelos.find((m) => m.id === r.mejor_modelo)
  if (r.generalizacion.length === 0) return <p className="text-xs text-texto-3">Hace falta al menos una región con objetos etiquetados para probar.</p>
  const filas: FilaBarra[] = []
  if (mejor) filas.push({ id: 'e1', etiqueta: 'E1 · dentro de la región', valor: mejor.metricas.f1_macro, lo: mejor.ic95?.f1_macro?.[0], hi: mejor.ic95?.f1_macro?.[1], color: 'var(--acento)', destacado: true })
  for (const g of r.generalizacion) {
    filas.push({
      id: `e2-${g.prueba}`,
      etiqueta: `E2 · prueba en ${g.prueba}`,
      valor: g.metricas.f1_macro,
      color: COLOR_FAMILIA.radar,
      nota: `${g.entrena}; n = ${g.n_prueba}; F1 de textura fina ${g.metricas.f1_coca == null ? '—' : numero(g.metricas.f1_coca, 3)}`,
    })
  }
  return (
    <div>
      <BarrasH filas={filas} formato={(v) => numero(v, 3)} anchoEtiqueta={190} etiquetaEje="F1 macro" />
      <table className="mt-3 w-full text-xs">
        <thead>
          <tr className="border-b border-borde text-left text-[11px] text-texto-3">
            <th className="py-1.5 font-medium">Entrena</th>
            <th className="py-1.5 font-medium">Prueba</th>
            <th className="py-1.5 text-right font-medium">n</th>
            <th className="py-1.5 text-right font-medium">F1 macro</th>
            <th className="py-1.5 text-right font-medium">F1 textura fina</th>
            <th className="py-1.5 text-right font-medium">κ</th>
          </tr>
        </thead>
        <tbody>
          {r.generalizacion.map((g) => (
            <tr key={g.prueba} className="border-b border-borde/60 text-texto-2">
              <td className="py-1.5">{g.entrena}</td>
              <td className="py-1.5 font-medium text-texto">{g.prueba}</td>
              <td className="py-1.5 text-right tabular">{g.n_prueba}</td>
              <td className="py-1.5 text-right tabular">{numero(g.metricas.f1_macro, 3)}</td>
              <td className="py-1.5 text-right tabular">{g.metricas.f1_coca == null ? '—' : numero(g.metricas.f1_coca, 3)}</td>
              <td className="py-1.5 text-right tabular">{numero(g.metricas.kappa, 3)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Control({ r }: { r: ResultadoModelos }) {
  const c = r.control
  const tasa = typeof c.tasa_falsas_alarmas === 'number' ? c.tasa_falsas_alarmas : null
  if (Object.keys(c).length === 0) return <p className="text-xs text-texto-3">No hay objetos etiquetados en la ventana de control.</p>
  const num = (k: string) => (typeof c[k] === 'number' ? numero(c[k] as number, 0) : '—')
  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-borde bg-superficie-2 p-3">
        <div className="text-[11px] text-texto-3">Tasa de falsas alarmas</div>
        <div className={clsx('text-3xl font-semibold tabular', tasa != null && tasa > 0.1 ? 'text-aviso' : 'text-texto')}>{pct(tasa)}</div>
        <div className="text-[11px] text-texto-2">objetos sin textura fina en la referencia que el modelo marca con «textura fina»</div>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-md bg-superficie-2 p-2">
          <dt className="text-[10.5px] text-texto-3">Etiquetados</dt>
          <dd className="text-sm font-semibold tabular">{num('objetos_control_etiquetados')}</dd>
        </div>
        <div className="rounded-md bg-superficie-2 p-2">
          <dt className="text-[10.5px] text-texto-3">Textura fina en referencia</dt>
          <dd className="text-sm font-semibold tabular">{num('referencia_coca_en_control')}</dd>
        </div>
        <div className="rounded-md bg-superficie-2 p-2">
          <dt className="text-[10.5px] text-texto-3">Predichos textura fina</dt>
          <dd className="text-sm font-semibold tabular">{num('predichos_coca')}</dd>
        </div>
      </dl>
      {typeof c.nota === 'string' && <p className="text-[11px] leading-relaxed text-texto-3">{c.nota}</p>}
    </div>
  )
}

function Ablacion({ r }: { r: ResultadoModelos }) {
  const [metrica, setMetrica] = useState<'f1_coca' | 'f1_macro'>(r.clases.includes('coca') ? 'f1_coca' : 'f1_macro')
  const todas = r.ablacion.find((a) => a.modo === 'todas')
  const ref = todas ? (metrica === 'f1_coca' ? todas.f1_coca : todas.f1_macro) : null
  const filas = (modo: 'sin' | 'solo'): FilaBarra[] =>
    r.ablacion
      .filter((a) => a.modo === modo)
      .map((a) => ({
        id: `${modo}-${a.familia}`,
        etiqueta: `${modo === 'sin' ? 'Sin' : 'Solo'} ${NOMBRE_FAMILIA[a.familia] ?? a.familia}`,
        valor: metrica === 'f1_coca' ? a.f1_coca ?? null : a.f1_macro,
        color: COLOR_FAMILIA[a.familia] ?? '#999',
      }))
  const max = Math.max(0.05, ...r.ablacion.map((a) => (metrica === 'f1_coca' ? a.f1_coca ?? 0 : a.f1_macro)))
  const dominio: [number, number] = [0, Math.min(1, Math.ceil(max * 11) / 10)]
  const referencia = ref != null ? { valor: ref, etiqueta: `todas ${numero(ref, 3)}` } : undefined
  return (
    <div>
      <div className="mb-3 flex gap-1" role="radiogroup" aria-label="Métrica de la ablación">
        {(['f1_coca', 'f1_macro'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={metrica === k}
            disabled={k === 'f1_coca' && !r.clases.includes('coca')}
            onClick={() => setMetrica(k)}
            className={clsx(
              'h-7 rounded-md px-2.5 text-xs font-medium transition-colors disabled:opacity-40',
              metrica === k ? 'bg-acento-suave text-acento' : 'text-texto-2 hover:bg-superficie-3',
            )}
          >
            {k === 'f1_coca' ? 'F1 de textura fina' : 'F1 macro'}
          </button>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <p className="mb-1 text-xs font-medium text-texto-2">Sin cada familia (lo que se pierde)</p>
          <BarrasH filas={filas('sin')} dominio={dominio} referencia={referencia} formato={(v) => numero(v, 3)} anchoEtiqueta={150} />
        </div>
        <div>
          <p className="mb-1 text-xs font-medium text-texto-2">Solo cada familia (lo que aporta sola)</p>
          <BarrasH filas={filas('solo')} dominio={dominio} referencia={referencia} formato={(v) => numero(v, 3)} anchoEtiqueta={150} />
        </div>
      </div>
    </div>
  )
}

function PorTamano({ r }: { r: ResultadoModelos }) {
  if (r.por_tamano.length === 0) return <p className="text-xs text-texto-3">Sin datos por tamaño.</p>
  const tieneCoca = r.por_tamano.some((f) => f.f1_coca != null)
  return (
    <div>
      <BarrasH
        filas={r.por_tamano.flatMap((f) => [
          { id: `${f.rango}-oa`, etiqueta: `${f.rango} · exactitud`, valor: f.exactitud, color: COLOR_FAMILIA.espectral, nota: `n = ${f.n}` },
          ...(tieneCoca ? [{ id: `${f.rango}-f1`, etiqueta: `${f.rango} · F1 textura fina`, valor: f.f1_coca ?? null, color: COLOR_CLASE.coca, nota: `n = ${f.n}` }] : []),
        ])}
        formato={(v) => numero(v, 3)}
        anchoEtiqueta={170}
      />
      <ul className="mt-2 flex flex-wrap gap-2 text-[11px] text-texto-3">
        {r.por_tamano.map((f) => (
          <li key={f.rango}>
            <Chip>
              {f.rango}: n = {f.n}
            </Chip>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Areas({ r }: { r: ResultadoModelos }) {
  const max = Math.max(1, ...r.areas.flatMap((a) => [a.ic95[1] ?? a.ha, a.ha_mapa, a.ha]))
  const dom: [number, number] = [0, max * 1.1]
  const filas: FilaBarra[] = r.areas.flatMap((a) => [
    { id: `${a.ventana}-ref`, etiqueta: `${a.titulo.split('—')[0]?.trim() ?? a.ventana} · referencia`, valor: a.ha, lo: a.ic95[0], hi: a.ic95[1], color: a.rol === 'control' ? COLOR_FAMILIA.contexto : COLOR_CLASE.coca, destacado: true, nota: `ee ${numero(a.ee, 1)} ha; n = ${a.n}` },
    { id: `${a.ventana}-mapa`, etiqueta: `${a.titulo.split('—')[0]?.trim() ?? a.ventana} · mapa`, valor: a.ha_mapa, color: 'var(--texto-3)' },
  ])
  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <div className="lg:col-span-3">
        <BarrasH filas={filas} dominio={dom} formato={(v) => `${numero(v, 1)} ha`} anchoEtiqueta={190} etiquetaEje="hectáreas" />
      </div>
      <div className="lg:col-span-2">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-borde text-left text-[11px] text-texto-3">
              <th className="py-1.5 font-medium">Ventana</th>
              <th className="py-1.5 text-right font-medium">Referencia (ha)</th>
              <th className="py-1.5 text-right font-medium">IC 95 %</th>
              <th className="py-1.5 text-right font-medium">Mapa (ha)</th>
            </tr>
          </thead>
          <tbody>
            {r.areas.map((a) => (
              <tr key={a.ventana} className="border-b border-borde/60">
                <td className="py-1.5 pr-2">
                  <div className="font-medium text-texto">{a.titulo.split('—')[0]?.trim()}</div>
                  <div className="text-[10.5px] text-texto-3">{a.rol === 'control' ? 'control' : 'con coca en el censo'}</div>
                </td>
                <td className="py-1.5 text-right font-semibold tabular">{numero(a.ha, 1)}</td>
                <td className="py-1.5 text-right text-texto-2 tabular">
                  {numero(a.ic95[0] ?? 0, 1)} – {numero(a.ic95[1] ?? 0, 1)}
                </td>
                <td className="py-1.5 text-right text-texto-2 tabular">{numero(a.ha_mapa, 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ============================================================================ panel lateral
export function PanelModelos() {
  const { q, ruta, cicloPrestado } = useResultadoActivo()
  const r = q.data
  const mejor = useMemo(() => r?.modelos.find((m) => m.id === r.mejor_modelo), [r])
  if (!ruta) {
    return (
      <EstadoVacio
        titulo="Sin resultados de modelos"
        detalle="Ningún ciclo del índice publica resultados de modelos."
      />
    )
  }
  return (
    <div className="pb-4">
      {r && mejor && (
        <>
          <TituloSeccion>Mejor modelo{cicloPrestado ? ` · ${nombreCicloCorto(cicloPrestado)}` : ''}</TituloSeccion>
          <div className="mx-4 rounded-lg border border-acento/40 bg-acento-suave p-3">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-texto">
              <Trophy className="size-4 text-acento" /> {mejor.nombre}
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
              <div>
                <dt className="text-texto-3">F1 textura fina</dt>
                <dd className="font-semibold tabular">{mejor.metricas.f1_coca == null ? '—' : numero(mejor.metricas.f1_coca, 3)}</dd>
              </div>
              <div>
                <dt className="text-texto-3">F1 macro</dt>
                <dd className="font-semibold tabular">{numero(mejor.metricas.f1_macro, 3)}</dd>
              </div>
              <div>
                <dt className="text-texto-3">κ</dt>
                <dd className="font-semibold tabular">{numero(mejor.metricas.kappa, 3)}</dd>
              </div>
              <div>
                <dt className="text-texto-3">IoU textura fina</dt>
                <dd className="font-semibold tabular">{mejor.metricas.iou_coca == null ? '—' : numero(mejor.metricas.iou_coca, 3)}</dd>
              </div>
            </dl>
          </div>
        </>
      )}
      <TituloSeccion>Secciones</TituloSeccion>
      <nav className="px-2" aria-label="Secciones de Modelos">
        <ul>
          {SECCIONES_MODELOS.map((s) => (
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
      <TituloSeccion>Cómo leer las métricas</TituloSeccion>
      <dl className="space-y-2 px-4 text-[11.5px] leading-relaxed text-texto-2">
        <div>
          <dt className="font-medium text-texto">F1</dt>
          <dd>Media armónica de precisión y exhaustividad: castiga tanto falsas alarmas como omisiones.</dd>
        </div>
        <div>
          <dt className="font-medium text-texto">κ de Cohen</dt>
          <dd>Acuerdo corregido por azar (0 = azar, 1 = perfecto). Entre anotadores, ≥ 0,6 es aceptable.</dd>
        </div>
        <div>
          <dt className="font-medium text-texto">IoU</dt>
          <dd>Intersección sobre unión de los objetos con «textura fina» predichos y de referencia.</dd>
        </div>
        <div>
          <dt className="font-medium text-texto">ECE</dt>
          <dd>Error de calibración esperado: diferencia media entre la confianza y la exactitud real.</dd>
        </div>
        <div>
          <dt className="font-medium text-texto">Bloques espaciales</dt>
          <dd>La validación separa celdas de 1 km completas: ningún objeto de prueba tiene vecinos de entrenamiento.</dd>
        </div>
      </dl>
    </div>
  )
}
