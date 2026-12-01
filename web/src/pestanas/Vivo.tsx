import clsx from 'clsx'
import { AlertTriangle, ArrowRight, Check, CloudOff, Info, Loader2, Play, RotateCw } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { COLOR_CLASE, NOMBRE_CLASE, pct } from '../componentes/graficos'
import { Boton, Esqueleto, EstadoError, TituloSeccion } from '../componentes/ui'
import { useEtiquetado } from '../estado/etiquetado'
import { useTienda } from '../estado/tienda'
import { cicloDeRuta, nombreCiclo } from '../lib/ciclos'
import { cliente } from '../lib/cliente'
import { ErrorDatos, useIndice } from '../lib/datos'
import { duracion, numero } from '../lib/formato'
import { tituloVentana } from '../lib/patrones'
import { LIMITES_VIVO, lanzarAnalisis, ordenConsola, useEstadoVivo, useResumenAnalisis, type EstadoVivo, type PeticionVivo, type TrabajoVivo, type ZonaVivo } from '../lib/vivo'
import type { EntradaIndice, Indice } from '../tipos/manifiesto.gen'

const ORDEN_CLASES = ['coca', 'mixto', 'bloque', 'pasto', 'incierto']

function corridaDe(corridas: EntradaIndice[], ciclo: string, ventana: string): EntradaIndice | undefined {
  return corridas.find((c) => cicloDeRuta(c.ruta) === ciclo && c.ventana === ventana)
}

function abrirEnZonas(ruta: string) {
  const t = useTienda.getState()
  t.elegirCorrida(ruta)
  t.irA('zonas')
}

/** «mm:ss» para el cronómetro del análisis. */
function reloj(segundos: number): string {
  const s = Math.max(0, Math.round(segundos))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// ============================================================================ visor principal
export function VisorVivo() {
  const q = useEstadoVivo()
  const indice = useIndice()
  const corridas = indice.data?.corridas ?? []
  const [envio, setEnvio] = useState<{ enviando: boolean; error: string | null; pideClave: boolean }>({ enviando: false, error: null, pideClave: false })
  const [clave, setClave] = useState<string>(() => useEtiquetado.getState().clave ?? '')
  const estado = q.data
  const trabajo = estado?.trabajo
  const corriendo = trabajo?.estado === 'corriendo'

  // Al terminar un análisis la corrida es nueva (o cambió): se vuelven a leer el índice y las cifras
  const previo = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (previo.current === 'corriendo' && trabajo?.estado === 'listo') {
      void cliente.invalidateQueries({ queryKey: ['indice'] })
      void cliente.invalidateQueries({ queryKey: ['vivo', 'resumen'] })
      void cliente.invalidateQueries({ queryKey: ['manifiesto'] })
    }
    previo.current = trabajo?.estado
  }, [trabajo?.estado])

  const lanzar = async (p: PeticionVivo) => {
    setEnvio((e) => ({ ...e, enviando: true, error: null }))
    try {
      await lanzarAnalisis({ lon: p.lon, lat: p.lat, km: p.km, nombre: p.nombre }, clave.trim() || null)
      setEnvio({ enviando: false, error: null, pideClave: false })
      await q.refetch()
      document.getElementById('vivo-avance')?.scrollIntoView({ block: 'start' })
    } catch (e) {
      const cod = e instanceof ErrorDatos ? e.estado : undefined
      const mensaje = cod === 401 ? 'La clave de acceso es incorrecta o falta. Escríbela y vuelve a intentarlo.' : e instanceof Error ? e.message : String(e)
      setEnvio({ enviando: false, error: mensaje, pideClave: cod === 401 })
      if (cod === 409) void q.refetch()
    }
  }

  let cuerpo: ReactNode
  if (q.isPending) cuerpo = <Esqueleto className="h-72" />
  else if (q.isError || !estado) cuerpo = <EstadoError error={q.error ?? new Error('Sin respuesta del servidor')} alReintentar={() => void q.refetch()} />
  else {
    const ocupado = corriendo || envio.enviando
    cuerpo = (
      <div className="space-y-5">
        {!estado.disponible && (
          <p className="flex items-start gap-2.5 rounded-xl border border-aviso/40 bg-aviso-suave px-4 py-3 text-sm leading-relaxed text-texto" role="note">
            <CloudOff className="mt-0.5 size-4 shrink-0 text-aviso" aria-hidden />
            El análisis en vivo se ejecuta en el equipo local (necesita la cuenta de Earth Engine). Aquí puedes abrir las zonas ya calculadas.
          </p>
        )}

        {envio.error && (
          <div className="rounded-xl border border-peligro/40 bg-peligro-suave px-4 py-3 text-sm text-texto" role="alert">
            <p className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-peligro" aria-hidden /> {envio.error}
            </p>
            {envio.pideClave && (
              <label className="mt-2 flex items-center gap-2 text-xs text-texto-2">
                Clave de acceso
                <input
                  type="password"
                  value={clave}
                  onChange={(e) => setClave(e.target.value)}
                  autoComplete="off"
                  className="h-8 w-56 rounded-md border border-borde bg-superficie-2 px-2 text-sm text-texto"
                />
              </label>
            )}
          </div>
        )}

        {trabajo && trabajo.estado !== 'inactivo' && (
          <Avance estado={estado} trabajo={trabajo} corridas={corridas} alReintentar={trabajo.peticion && estado.disponible ? () => void lanzar(trabajo.peticion as PeticionVivo) : undefined} ocupado={envio.enviando} />
        )}

        <div className="grid grid-cols-1 gap-5 @3xl:grid-cols-[minmax(0,1fr)_19rem]">
          <section aria-labelledby="vivo-zonas" className="@container min-w-0">
            <Encabezado id="vivo-zonas" titulo="Zonas preparadas" nota={`${numero(estado.zonas.length, 0)} zonas de 2 km ya calculadas`} />
            <div className="grid grid-cols-1 gap-3 @xl:grid-cols-2">
              {estado.zonas.map((z) => (
                <TarjetaZona
                  key={z.ventana}
                  zona={z}
                  entrada={corridaDe(corridas, z.ciclo, z.ventana)}
                  indiceListo={indice.isSuccess}
                  disponible={estado.disponible}
                  ocupado={ocupado}
                  enCurso={corriendo && trabajo?.ventana === z.ventana}
                  alCalcular={() => void lanzar({ lon: z.lon, lat: z.lat, km: z.km, nombre: z.nombre })}
                />
              ))}
            </div>
          </section>

          <div className="min-w-0 space-y-5">
            {estado.disponible && (
              <section aria-labelledby="vivo-otra">
                <Encabezado id="vivo-otra" titulo="Otra coordenada" />
                <Formulario kmMax={estado.km_max} ocupado={ocupado} alEnviar={(p) => void lanzar(p)} />
              </section>
            )}
            <section className="rounded-xl border border-aviso/40 bg-aviso-suave p-4" aria-labelledby="vivo-alcance">
              <h2 id="vivo-alcance" className="mb-1.5 flex items-center gap-2 text-sm font-semibold">
                <Info className="size-4 text-aviso" aria-hidden /> Alcance de esta demostración
              </h2>
              <ul className="space-y-1.5 text-xs leading-relaxed text-texto">
                <li>Las zonas preparadas están dentro de las ventanas con las que se entrenó el modelo: sirven para mostrar el flujo, no para medir rendimiento.</li>
                <li>«Textura fina» es una apariencia visual compatible con coca; no es coca confirmada.</li>
              </ul>
            </section>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="absolute inset-0 overflow-y-auto bg-fondo" data-pestana="vivo">
      <div className="@container mx-auto max-w-[1280px] space-y-5 px-6 py-5">
        <header className="space-y-1.5">
          <h1 className="text-xl font-semibold tracking-tight">Demostración en vivo</h1>
          <p className="max-w-4xl text-sm leading-relaxed text-texto-2">
            El análisis recorre el flujo completo sobre una zona: las 22 etapas de procesamiento, la imagen de 0,6 m de cada lote, sus rasgos de textura y la clasificación con el
            modelo congelado v0. Tarda entre 1,5 y 2 minutos por zona de 2 km.
          </p>
        </header>
        {cuerpo}
      </div>
    </div>
  )
}

function Encabezado({ id, titulo, nota }: { id: string; titulo: string; nota?: string }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-borde pb-2">
      <h2 id={id} className="text-base font-semibold tracking-tight">
        {titulo}
      </h2>
      {nota && <span className="text-xs text-texto-3">{nota}</span>}
    </div>
  )
}

// ---------------------------------------------------------------------------- zonas preparadas
function TarjetaZona({ zona, entrada, indiceListo, disponible, ocupado, enCurso, alCalcular }: {
  zona: ZonaVivo
  entrada: EntradaIndice | undefined
  indiceListo: boolean
  disponible: boolean
  ocupado: boolean
  enCurso: boolean
  alCalcular: () => void
}) {
  const resumen = useResumenAnalisis(zona.ciclo, zona.ventana, entrada != null).data
  const porClase = resumen?.lotes_por_clase ?? null
  const clases = porClase ? [...ORDEN_CLASES.filter((c) => (porClase[c] ?? 0) > 0), ...Object.keys(porClase).filter((c) => !ORDEN_CLASES.includes(c) && (porClase[c] ?? 0) > 0)] : []
  const total = clases.reduce((s, c) => s + (porClase?.[c] ?? 0), 0)
  const mayor = resumen?.top_prob_textura_fina?.[0]

  return (
    <article className={clsx('flex min-w-0 flex-col rounded-xl border bg-superficie p-4', enCurso ? 'border-acento' : 'border-borde')}>
      <h3 className="text-[15px] leading-snug font-semibold">{zona.titulo}</h3>
      <p className="mt-0.5 text-xs text-texto-2 tabular">
        {numero(zona.lat, 5)}°, {numero(zona.lon, 5)}° · {numero(zona.km, 1)} km de lado · dentro de {tituloVentana(zona.ventana_origen)}
      </p>

      <div className="mt-3 flex-1">
        {resumen && resumen.lotes != null ? (
          <>
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5">
              <span>
                <span className="text-2xl font-semibold tabular">{numero(resumen.lotes, 0)}</span> <span className="text-xs text-texto-2">lotes</span>
              </span>
              {resumen.area_ha != null && <span className="text-xs text-texto-2 tabular">{numero(resumen.area_ha, 1)} ha</span>}
              {resumen.total_s != null && <span className="text-xs text-texto-3 tabular">calculado en {duracion(resumen.total_s)}</span>}
            </div>
            {total > 0 && (
              <>
                <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-superficie-3" role="img" aria-label="Lotes por clase de textura">
                  {clases.map((c) => (
                    <span key={c} style={{ width: `${((porClase?.[c] ?? 0) / total) * 100}%`, background: COLOR_CLASE[c] ?? '#999' }} />
                  ))}
                </div>
                <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-texto-2">
                  {clases.map((c) => (
                    <li key={c} className="flex items-center gap-1.5">
                      <span className="size-2 shrink-0 rounded-sm" style={{ background: COLOR_CLASE[c] ?? '#999' }} aria-hidden />
                      <span className="truncate" title={NOMBRE_CLASE[c] ?? c}>
                        {c === 'coca' ? 'Textura fina' : (NOMBRE_CLASE[c] ?? c)}
                      </span>
                      <span className="ml-auto font-medium text-texto tabular">{numero(porClase?.[c] ?? 0, 0)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {mayor && (
              <p className="mt-2 text-[11px] leading-relaxed text-texto-3 tabular">
                Mayor probabilidad de textura fina: lote {mayor.objeto_id}, {pct(mayor.prob, 0)} ({numero(mayor.area_ha, 2)} ha).
              </p>
            )}
          </>
        ) : (
          <p className="text-xs leading-relaxed text-texto-3">
            {!indiceListo ? 'Leyendo el índice…' : entrada ? 'Esta corrida no publica cifras de resumen.' : 'Esta zona todavía no está calculada en este servidor.'}
          </p>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Boton variante="primario" disabled={!entrada} onClick={() => entrada && abrirEnZonas(entrada.ruta)}>
          Ver resultado <ArrowRight className="size-4" aria-hidden />
        </Boton>
        {disponible && (
          <Boton disabled={ocupado} onClick={alCalcular}>
            {enCurso ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <RotateCw className="size-4" aria-hidden />}
            {enCurso ? 'Calculando…' : 'Volver a calcular ahora'}
          </Boton>
        )}
      </div>
      {indiceListo && !entrada && (
        <p className="mt-1.5 text-[11px] leading-relaxed text-texto-3">
          «Ver resultado» está desactivado porque la corrida {zona.ciclo}/{zona.ventana} no figura en el índice{disponible ? '; calcúlala para crearla.' : '.'}
        </p>
      )}
      <code className="mt-3 block overflow-x-auto rounded-md border border-borde bg-superficie-2 px-2 py-1.5 font-mono text-[11px] whitespace-nowrap text-texto-2" title="Orden equivalente de consola">
        {ordenConsola(zona)}
      </code>
    </article>
  )
}

// ---------------------------------------------------------------------------- otra coordenada
const aNumero = (s: string): number => (s.trim() === '' ? NaN : Number(s.trim().replace(',', '.')))

function Formulario({ kmMax, ocupado, alEnviar }: { kmMax: number; ocupado: boolean; alEnviar: (p: PeticionVivo) => void }) {
  const [lon, setLon] = useState('')
  const [lat, setLat] = useState('')
  const [km, setKm] = useState('2')
  const [nombre, setNombre] = useState('consulta')
  const [tocado, setTocado] = useState(false)
  const L = LIMITES_VIVO
  const v = { lon: aNumero(lon), lat: aNumero(lat), km: aNumero(km) }
  const errores = {
    lon: Number.isFinite(v.lon) && v.lon >= L.lon[0] && v.lon <= L.lon[1] ? null : `Entre ${numero(L.lon[0], 0)} y ${numero(L.lon[1], 0)} (Colombia).`,
    lat: Number.isFinite(v.lat) && v.lat >= L.lat[0] && v.lat <= L.lat[1] ? null : `Entre ${numero(L.lat[0], 0)} y ${numero(L.lat[1], 0)} (Colombia).`,
    km: Number.isFinite(v.km) && v.km >= L.kmMin && v.km <= kmMax ? null : `Entre ${numero(L.kmMin, 1)} y ${numero(kmMax, 1)} km.`,
    nombre: nombre.trim().length >= 1 && nombre.trim().length <= 40 ? null : 'De 1 a 40 caracteres.',
  }
  const valido = !errores.lon && !errores.lat && !errores.km && !errores.nombre
  const p: PeticionVivo = { lon: v.lon, lat: v.lat, km: v.km, nombre: nombre.trim() }

  return (
    <form
      noValidate
      className="space-y-3 rounded-xl border border-borde bg-superficie p-4"
      onSubmit={(e) => {
        e.preventDefault()
        setTocado(true)
        if (valido && !ocupado) alEnviar(p)
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Longitud" valor={lon} alCambiar={setLon} error={tocado || lon !== '' ? errores.lon : null} ejemplo="-72,84546" numerico />
        <Campo etiqueta="Latitud" valor={lat} alCambiar={setLat} error={tocado || lat !== '' ? errores.lat : null} ejemplo="8,76355" numerico />
        <Campo etiqueta="Lado (km)" valor={km} alCambiar={setKm} error={errores.km} ejemplo="2" numerico />
        <Campo etiqueta="Nombre" valor={nombre} alCambiar={setNombre} error={errores.nombre} ejemplo="consulta" />
      </div>
      <p className="text-[11px] leading-relaxed text-texto-3">Grados decimales (WGS 84). El tiempo crece con el lado de la zona.</p>
      <Boton type="submit" variante="primario" disabled={ocupado || (tocado && !valido)} className="w-full">
        <Play className="size-4" aria-hidden /> Analizar
      </Boton>
      {valido && (
        <code className="block overflow-x-auto rounded-md border border-borde bg-superficie-2 px-2 py-1.5 font-mono text-[11px] whitespace-nowrap text-texto-2" title="Orden equivalente de consola">
          {ordenConsola(p)}
        </code>
      )}
    </form>
  )
}

function Campo({ etiqueta, valor, alCambiar, error, ejemplo, numerico }: {
  etiqueta: string
  valor: string
  alCambiar: (v: string) => void
  error: string | null
  ejemplo: string
  numerico?: boolean
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[11px] font-medium text-texto-2">{etiqueta}</span>
      <input
        type="text"
        inputMode={numerico ? 'decimal' : undefined}
        value={valor}
        placeholder={ejemplo}
        onChange={(e) => alCambiar(e.target.value)}
        aria-invalid={error != null}
        className={clsx(
          'h-8 w-full min-w-0 rounded-md border bg-superficie-2 px-2 text-sm text-texto tabular placeholder:text-texto-3',
          error ? 'border-peligro/70' : 'border-borde',
        )}
      />
      {error && <span className="mt-0.5 block text-[11px] leading-snug text-peligro">{error}</span>}
    </label>
  )
}

// ---------------------------------------------------------------------------- avance del análisis
function Avance({ estado, trabajo, corridas, alReintentar, ocupado }: {
  estado: EstadoVivo
  trabajo: TrabajoVivo
  corridas: EntradaIndice[]
  alReintentar?: () => void
  ocupado: boolean
}) {
  const [abriendo, setAbriendo] = useState(false)
  const [falta, setFalta] = useState(false)
  const corriendo = trabajo.estado === 'corriendo'
  const listo = trabajo.estado === 'listo'
  const fallo = trabajo.estado === 'error'
  const paso = trabajo.paso ?? 0
  const titulo = trabajo.peticion?.nombre ?? trabajo.ventana ?? 'consulta'
  const registro = (trabajo.registro ?? []).slice(-6)
  const destino = trabajo.resultado ?? (trabajo.ventana ? { ciclo: 'adhoc_v0', ventana: trabajo.ventana } : null)

  // La corrida es nueva: hay que volver a leer el índice antes de navegar
  const abrir = async () => {
    if (!destino) return
    setAbriendo(true)
    setFalta(false)
    try {
      await cliente.invalidateQueries({ queryKey: ['indice'] })
      await cliente.invalidateQueries({ queryKey: ['manifiesto'] })
      const frescas = cliente.getQueryData<Indice>(['indice'])?.corridas ?? corridas
      const entrada = corridaDe(frescas, destino.ciclo, destino.ventana)
      if (entrada) abrirEnZonas(entrada.ruta)
      else setFalta(true)
    } finally {
      setAbriendo(false)
    }
  }

  return (
    <section
      id="vivo-avance"
      aria-live="polite"
      className={clsx('rounded-xl border bg-superficie p-4', fallo ? 'border-peligro/50' : listo ? 'border-acento/60' : 'border-borde')}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          {corriendo && <Loader2 className="size-4 shrink-0 animate-spin text-acento" aria-hidden />}
          {listo && <Check className="size-4 shrink-0 text-acento" aria-hidden />}
          {fallo && <AlertTriangle className="size-4 shrink-0 text-peligro" aria-hidden />}
          <span className="truncate">
            {corriendo ? 'Analizando' : listo ? 'Análisis terminado' : 'El análisis falló'} · «{titulo}»
          </span>
        </h2>
        <div className="flex items-center gap-3">
          {trabajo.segundos != null && (
            <span className="font-mono text-lg font-semibold text-texto tabular" aria-label="Tiempo transcurrido">
              {reloj(trabajo.segundos)}
            </span>
          )}
          {listo && destino && (
            <Boton variante="primario" className="h-9 px-4" disabled={abriendo} onClick={() => void abrir()}>
              Abrir el resultado <ArrowRight className="size-4" aria-hidden />
            </Boton>
          )}
          {fallo && alReintentar && (
            <Boton disabled={ocupado} onClick={alReintentar}>
              <RotateCw className="size-4" aria-hidden /> Reintentar
            </Boton>
          )}
        </div>
      </div>

      <ol className="mt-3 grid grid-cols-1 gap-2 @2xl:grid-cols-4">
        {estado.pasos.map((nombre, k) => {
          const hecho = k < paso || listo
          const actual = corriendo && k === paso
          const detenido = fallo && k === paso
          return (
            <li
              key={nombre}
              aria-current={actual ? 'step' : undefined}
              className={clsx(
                'flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs leading-snug',
                actual ? 'border-acento bg-acento-suave font-semibold text-texto' : detenido ? 'border-peligro/50 bg-peligro-suave text-texto' : 'border-borde bg-superficie-2',
                !actual && !detenido && (hecho ? 'text-texto-2' : 'text-texto-3'),
              )}
            >
              <span
                className={clsx(
                  'flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold tabular',
                  actual ? 'bg-acento text-acento-texto' : hecho ? 'bg-acento-suave text-acento' : 'bg-superficie-3 text-texto-3',
                )}
              >
                {hecho ? <Check className="size-3" aria-hidden /> : k + 1}
              </span>
              {nombre}
            </li>
          )
        })}
      </ol>

      {fallo && trabajo.error && <p className="mt-3 text-sm leading-relaxed break-words text-peligro">{trabajo.error}</p>}
      {falta && <p className="mt-3 text-xs leading-relaxed text-aviso">La corrida todavía no aparece en el índice. Espera unos segundos y vuelve a abrirla.</p>}
      {registro.length > 0 && !listo && (
        <pre className="mt-3 max-h-36 overflow-auto rounded-md border border-borde bg-superficie-2 px-3 py-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-texto-2">
          {registro.join('\n')}
        </pre>
      )}
    </section>
  )
}

// ============================================================================ panel lateral
export function PanelVivo() {
  const q = useEstadoVivo()
  const ciclo = q.data?.zonas[0]?.ciclo
  return (
    <div className="pb-4">
      <TituloSeccion>Qué hace el análisis</TituloSeccion>
      <ol className="space-y-1.5 px-4 text-xs leading-relaxed text-texto-2">
        {(q.data?.pasos ?? []).map((p, i) => (
          <li key={p} className="flex gap-2">
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-superficie-3 text-[10px] font-semibold text-texto-2 tabular">{i + 1}</span>
            {p}
          </li>
        ))}
      </ol>
      <TituloSeccion>Dónde queda el resultado</TituloSeccion>
      <p className="px-4 text-xs leading-relaxed text-texto-2">
        Cada análisis crea una corrida en el ciclo «{ciclo ? nombreCiclo(ciclo) : 'Consultas'}». «Ver resultado» la abre en Zonas; también se puede elegir en los selectores de la
        cabecera.
      </p>
      <TituloSeccion>Si se pide una prueba</TituloSeccion>
      <ul className="list-disc space-y-1.5 px-4 pl-8 text-xs leading-relaxed text-texto-2">
        <li>Abrir una zona preparada: es inmediato.</li>
        {q.data?.disponible ? (
          <>
            <li>Volver a calcular una zona preparada: muestra el flujo completo con avance.</li>
            <li>Otra coordenada: longitud, latitud y lado en kilómetros, dentro de Colombia.</li>
          </>
        ) : (
          <li>Calcular una zona nueva: solo desde el equipo local, con la orden de consola de cada tarjeta.</li>
        )}
      </ul>
    </div>
  )
}
