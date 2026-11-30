import clsx from 'clsx'
import { AlertTriangle, CircleCheckBig, Clock, Info, RotateCcw, RotateCw, SkipForward, Undo2, UserRound, X } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ChipClase, Insignia } from '../componentes/PiezasPatrones'
import { AtribucionEsri, Recorte, VisorAmpliado, type ImagenAmpliada } from '../componentes/Recorte'
import { Boton, Chip, Esqueleto, EstadoError, EstadoVacio, Tecla } from '../componentes/ui'
import { useEtiquetado } from '../estado/etiquetado'
import { useRevision } from '../estado/revision'
import { useTienda } from '../estado/tienda'
import { cicloDeRuta } from '../lib/ciclos'
import { useIndice } from '../lib/datos'
import { useConfigEtiquetado } from '../lib/etiquetado'
import { numero } from '../lib/formato'
import { precargar, tituloVentana, urlsDeItem } from '../lib/patrones'
import type { ResultadoPatrones } from '../tipos/manifiesto.gen'
import type { ItemRevision, ReferenciaPatron } from '../tipos/patrones'
import { BotonClase, DialogoAnotador } from './Etiquetado'

function minSeg(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// ============================================================================ pantalla de trabajo
export function VisorRevision({ resultado }: { resultado: ResultadoPatrones | null }) {
  const anotador = useEtiquetado((s) => s.anotador)
  const clave = useEtiquetado((s) => s.clave)
  const dialogoAbierto = useEtiquetado((s) => s.dialogoAbierto)
  const config = useConfigEtiquetado()
  const indice = useIndice()
  const cola = useRevision((s) => s.cola)
  const cargando = useRevision((s) => s.cargando)
  const agotado = useRevision((s) => s.agotado)
  const errorCola = useRevision((s) => s.errorCola)
  const saltados = useRevision((s) => s.saltados)
  const inicio = useRevision((s) => s.inicio)
  const sesion = useRevision((s) => s.sesion)
  const item = cola[0]
  const [ampliar, setAmpliar] = useState<number | null>(null)
  const [, setTick] = useState(0)

  // Rellenar la cola cuando baja de 3 lotes
  useEffect(() => {
    useRevision.getState().sincronizarAnotador()
    if (anotador && cola.length < 3 && !cargando && !agotado && !errorCola) void useRevision.getState().rellenar()
  }, [anotador, cola.length, cargando, agotado, errorCola])

  // Cronómetro
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [])

  // Precarga del siguiente lote y de sus referencias: el flujo no espera a las imágenes
  useEffect(() => {
    for (const i of cola.slice(1, 3)) precargar(urlsDeItem(i, clave))
  }, [cola, clave])

  useEffect(() => setAmpliar(null), [item?.ventana, item?.objeto_id])

  // Atajos de teclado (los mismos que el etiquetado)
  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.closest('input, select, textarea, [cmdk-root], [role="dialog"]') || t.isContentEditable)) return
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
      if (useEtiquetado.getState().dialogoAbierto) return
      const s = useRevision.getState()
      const k = e.key.toLowerCase()
      const clase = config.data?.clases.find((c) => c.tecla === e.key)
      if (clase) s.etiquetar(clase.id)
      else if (k === 'b') s.alternarCerteza()
      else if (k === 's') s.saltar()
      else if (k === 'z' || e.key === 'Backspace') void s.deshacer()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', alTecla)
    return () => window.removeEventListener('keydown', alTecla)
  }, [config.data])

  const grupoPorId = useMemo(() => new Map((resultado?.grupos ?? []).map((g) => [g.id, g])), [resultado])
  const irAZonas = (ventana: string) => {
    const t = useTienda.getState()
    const corridas = indice.data?.corridas ?? []
    const ciclo = t.corrida ? cicloDeRuta(t.corrida) : null
    const destino = corridas.find((c) => cicloDeRuta(c.ruta) === ciclo && c.ventana === ventana) ?? corridas.find((c) => c.ventana === ventana)
    if (destino) t.elegirCorrida(destino.ruta)
    t.irA('zonas')
  }

  const imagenes = useMemo<ImagenAmpliada[]>(() => {
    if (!item) return []
    const contador = new Map<number, number>()
    return item.referencias.map((r) => {
      const i = (contador.get(r.grupo) ?? 0) + 1
      contador.set(r.grupo, i)
      return {
        ventana: r.ventana,
        objeto_id: r.objeto_id,
        titulo: `Prototipo ${i} del grupo ${r.grupo}${r.grupo === item.grupo_vecino && r.grupo !== item.grupo ? ' (vecino)' : ''}`,
        detalle: r.clase_asignada ? `clase asignada: ${r.clase_asignada}` : 'grupo sin clase asignada',
        posicion: `${[...item.referencias].indexOf(r) + 1} de ${item.referencias.length}`,
      }
    })
  }, [item])

  let cubierta: ReactNode = null
  if (!anotador || dialogoAbierto) {
    cubierta = <EstadoVacio icono={<UserRound className="size-8" strokeWidth={1.5} />} titulo="Identifícate para empezar" detalle="Es el mismo nombre que usas en Etiquetado: así tus revisiones quedan a tu nombre." />
  } else if (config.isError) {
    cubierta = <EstadoError error={config.error} alReintentar={() => void config.refetch()} />
  } else if (errorCola && !item) {
    cubierta = (
      <EstadoError
        error={new Error(errorCola)}
        alReintentar={() => {
          useRevision.setState({ errorCola: null })
          void useRevision.getState().rellenar()
        }}
      />
    )
  } else if (!item && agotado) {
    cubierta = (
      <EstadoVacio
        icono={<CircleCheckBig className="size-9 text-acento" strokeWidth={1.5} />}
        titulo="No quedan patrones raros por revisar"
        detalle={
          <div className="space-y-3">
            <p>Revisaste todos los lotes raros que te corresponden (o la tabla de patrones todavía no existe en este servidor).</p>
            {saltados.length > 0 && (
              <Boton tamano="sm" onClick={() => useRevision.getState().recuperarSaltados()}>
                <RotateCcw className="size-3.5" /> Volver a los {saltados.length} saltados
              </Boton>
            )}
          </div>
        }
      />
    )
  } else if (!item) {
    cubierta = (
      <div className="flex flex-col items-center gap-3 text-sm text-texto-2" role="status">
        <div className="size-7 animate-spin rounded-full border-2 border-borde-fuerte border-t-acento" />
        Cargando los patrones raros…
      </div>
    )
  }

  return (
    <div className="absolute inset-0 flex flex-col" data-revision={item ? 'listo' : 'vacio'}>
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-borde bg-superficie-2 px-3">
        {item ? (
          <>
            <span className="truncate text-sm font-semibold">{tituloVentana(item.ventana)}</span>
            <Chip>Lote {item.objeto_id}</Chip>
            <Chip>{numero(item.area_ha, 2)} ha</Chip>
            <Chip tono="aviso">{item.motivo}</Chip>
          </>
        ) : (
          <span className="text-sm text-texto-3">Sin lote en pantalla</span>
        )}
        <div className="ml-auto flex items-center gap-3 text-xs text-texto-2 tabular">
          <span title="Revisados en esta sesión">Revisados: {sesion.etiquetas}</span>
          <span className="flex items-center gap-1.5" aria-label="Tiempo en este lote">
            <Clock className="size-3.5" /> {item ? minSeg(Date.now() - inicio) : '—'}
          </span>
        </div>
      </div>
      <p className="flex shrink-0 items-center gap-2 border-b border-aviso/30 bg-aviso-suave px-3 py-1.5 text-[11.5px] leading-snug text-texto" role="note">
        <Info className="size-3.5 shrink-0 text-aviso" />
        <span>
          <b>Revisión asistida:</b> ves las referencias. Estas etiquetas no entran a la medida de exactitud a ciegas.
        </span>
      </p>

      <div className="relative min-h-0 flex-1">
        {item && (
          <div className="absolute inset-0 overflow-y-auto">
            <div className="mx-auto grid max-w-[1180px] gap-4 p-4">
              <div className="grid items-start gap-4 lg:grid-cols-[auto_minmax(0,1fr)]">
                <figure className="m-0 justify-self-start">
                  <div className="relative aspect-square overflow-hidden rounded-lg border border-borde-fuerte" style={{ height: 'min(36vh, 400px)' }}>
                    <Recorte key={`${item.ventana}-${item.objeto_id}`} ventana={item.ventana} objetoId={item.objeto_id} tam={640} alt={`Lote ${item.objeto_id} de ${tituloVentana(item.ventana)}`} prioridad className="size-full" />
                  </div>
                  <figcaption className="mt-1.5">
                    <AtribucionEsri />
                  </figcaption>
                </figure>
                <InfoLote item={item} resultado={grupoPorId} />
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <BloqueReferencias
                  titulo={`Prototipos del grupo ${item.grupo}`}
                  grupo={item.grupo}
                  resumen={grupoPorId.get(item.grupo)?.resumen}
                  refs={item.referencias.filter((r) => r.grupo === item.grupo)}
                  todas={item.referencias}
                  alAmpliar={setAmpliar}
                />
                <BloqueReferencias
                  titulo={`Prototipos del grupo vecino ${item.grupo_vecino}`}
                  grupo={item.grupo_vecino}
                  resumen={grupoPorId.get(item.grupo_vecino)?.resumen}
                  refs={item.referencias.filter((r) => r.grupo === item.grupo_vecino)}
                  todas={item.referencias}
                  alAmpliar={setAmpliar}
                />
              </div>
            </div>
          </div>
        )}
        {cubierta && <div className="absolute inset-0 z-20 flex items-center justify-center bg-fondo/92 backdrop-blur-sm">{cubierta}</div>}
      </div>

      <VisorAmpliado imagenes={imagenes} indice={ampliar} alCambiar={setAmpliar} alCerrar={() => setAmpliar(null)} alIrAZonas={(v) => { setAmpliar(null); irAZonas(v) }} />
      <DialogoAnotador />
    </div>
  )
}

function InfoLote({ item, resultado }: { item: ItemRevision; resultado: Map<number, ResultadoPatrones['grupos'][number]> }) {
  const g = resultado.get(item.grupo)
  const v = resultado.get(item.grupo_vecino)
  const lejos = item.motivo === 'lejos de su grupo'
  return (
    <section className="space-y-3 rounded-xl border border-borde bg-superficie p-4" aria-label="Por qué es un patrón raro">
      <div>
        <h2 className="text-[11px] font-semibold tracking-wider text-texto-3 uppercase">Por qué es raro</h2>
        <p className="mt-1 text-sm leading-relaxed text-texto">
          {lejos ? (
            <>
              Su textura queda a <b className="tabular">{numero(item.rareza, 2)}×</b> la distancia típica del centro del grupo {item.grupo}: no se parece del todo a ninguno de sus prototipos.
            </>
          ) : (
            <>
              Está casi a la misma distancia de los grupos {item.grupo} y {item.grupo_vecino}: puede ser de cualquiera de los dos o de un patrón intermedio.
            </>
          )}
        </p>
      </div>

      <dl className="space-y-2.5">
        <FilaGrupo etiqueta="Grupo más cercano" id={item.grupo} resumen={g?.resumen} clase={g?.clase_asignada} />
        <FilaGrupo etiqueta="Grupo vecino" id={item.grupo_vecino} resumen={v?.resumen} clase={v?.clase_asignada} />
      </dl>

      {item.clase_auto && (
        <p className="flex flex-wrap items-center gap-2 text-xs text-texto-2">
          Propuesta automática: <ChipClase clase={item.clase_auto} />
        </p>
      )}

      <p className="rounded-md bg-superficie-2 px-3 py-2 text-xs leading-relaxed text-texto-2">
        <b className="text-texto">Cómo decidir:</b> compara el lote con los prototipos de abajo. ¿Se parece más a los del grupo {item.grupo} o a los del {item.grupo_vecino}? Si no se parece a ninguno, decide por lo que ves, con
        certeza baja (<Tecla>B</Tecla>), o marca «Incierto».
      </p>
    </section>
  )
}

function FilaGrupo({ etiqueta, id, resumen, clase }: { etiqueta: string; id: number; resumen: string | undefined; clase: string | null | undefined }) {
  return (
    <div className="flex items-start gap-2.5">
      <Insignia id={id} />
      <div className="min-w-0 flex-1">
        <dt className="flex flex-wrap items-center gap-2 text-[11px] text-texto-3">
          {etiqueta}
          <ChipClase clase={clase} />
        </dt>
        <dd className="text-xs leading-snug text-texto-2">{resumen ?? `Grupo ${id}`}</dd>
      </div>
    </div>
  )
}

function BloqueReferencias({
  titulo,
  grupo,
  resumen,
  refs,
  todas,
  alAmpliar,
}: {
  titulo: string
  grupo: number
  resumen: string | undefined
  refs: ReferenciaPatron[]
  todas: ReferenciaPatron[]
  alAmpliar: (i: number) => void
}) {
  const asignada = refs[0]?.clase_asignada ?? null
  return (
    <section className="rounded-xl border border-borde bg-superficie p-3" aria-label={titulo} title={resumen}>
      <header className="mb-2 flex flex-wrap items-center gap-2">
        <Insignia id={grupo} />
        <h3 className="text-sm font-semibold">{titulo}</h3>
        <ChipClase clase={asignada} />
      </header>
      <div className="grid grid-cols-3 gap-2">
        {refs.map((r, i) => (
          <button
            key={`${r.ventana}-${r.objeto_id}`}
            type="button"
            onClick={() => alAmpliar(todas.indexOf(r))}
            aria-label={`${titulo}: prototipo ${i + 1}, ampliar`}
            className="group relative aspect-square overflow-hidden rounded-md border border-borde outline-offset-2 transition-transform hover:scale-[1.02] focus-visible:outline-2 focus-visible:outline-acento"
          >
            <Recorte ventana={r.ventana} objetoId={r.objeto_id} tam={240} alt={`${titulo}: prototipo ${i + 1}`} className="size-full" />
            <span className="absolute top-1 left-1 flex size-5 items-center justify-center rounded bg-black/65 text-[11px] font-semibold text-white tabular">{i + 1}</span>
          </button>
        ))}
        {refs.length === 0 && <p className="col-span-3 py-6 text-center text-xs text-texto-3">Sin prototipos disponibles</p>}
      </div>
      <p className="mt-1.5">
        <AtribucionEsri />
      </p>
    </section>
  )
}

// ============================================================================ panel lateral
export function PanelRevision() {
  const config = useConfigEtiquetado()
  const anotador = useEtiquetado((s) => s.anotador)
  const item = useRevision((s) => s.cola[0])
  const certeza = useRevision((s) => s.certeza)
  const nota = useRevision((s) => s.nota)
  const historial = useRevision((s) => s.historial)
  const pendientes = useRevision((s) => s.pendientes)
  const saltados = useRevision((s) => s.saltados)
  const aviso = useRevision((s) => s.aviso)
  const sesion = useRevision((s) => s.sesion)
  const [abierta, setAbierta] = useState<string | null>(null)
  const [, setTick] = useState(0)
  const t = useRevision.getState()
  const fallidos = pendientes.filter((p) => p.error)

  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 5000)
    return () => clearInterval(id)
  }, [])
  const minutos = sesion.desde ? (Date.now() - sesion.desde) / 60_000 : 0
  const ritmo = sesion.etiquetas > 0 && minutos > 0.1 ? sesion.etiquetas / minutos : null

  return (
    <div className="flex min-h-full flex-col">
      <div className="flex items-center gap-2 px-4 pt-2.5">
        <div className="flex size-7 items-center justify-center rounded-full bg-acento-suave text-acento">
          <UserRound className="size-4" />
        </div>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-sm font-medium">{anotador ?? 'Sin identificar'}</div>
          <div className="text-[11px] text-texto-3">Anotador · revisión asistida</div>
        </div>
        <Boton tamano="sm" variante="fantasma" onClick={() => useEtiquetado.getState().abrirDialogo(true)}>
          Cambiar
        </Boton>
      </div>

      {(aviso || fallidos.length > 0) && (
        <div className="mx-4 mt-3 rounded-md border border-peligro/40 bg-peligro-suave px-3 py-2 text-xs text-texto" role="alert">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-peligro" />
            <div className="min-w-0 flex-1 space-y-1">
              {aviso && <p>{aviso}</p>}
              {fallidos.length > 0 && (
                <p>
                  {fallidos.length === 1 ? '1 revisión sin enviar' : `${fallidos.length} revisiones sin enviar`} (guardadas en este navegador): {fallidos[0]?.error}
                </p>
              )}
            </div>
            {aviso && !fallidos.length && (
              <button type="button" aria-label="Cerrar aviso" onClick={t.cerrarAviso} className="text-texto-3 hover:text-texto">
                <X className="size-3.5" />
              </button>
            )}
          </div>
          {fallidos.length > 0 && (
            <Boton tamano="sm" className="mt-2" onClick={t.reintentar}>
              <RotateCw className="size-3.5" /> Reintentar envío
            </Boton>
          )}
        </div>
      )}

      <div className="flex items-center justify-between px-4 pt-2.5 pb-1.5">
        <h3 className="text-[11px] font-semibold tracking-wider text-texto-3 uppercase">Clase del lote</h3>
        <span className="text-[11px] text-texto-3">tecla · guía</span>
      </div>
      <div className="space-y-1 px-4">
        {config.isPending && Array.from({ length: 6 }, (_, i) => <Esqueleto key={i} className="h-9" />)}
        {config.isError && <EstadoError error={config.error} alReintentar={() => void config.refetch()} />}
        {config.data?.clases.map((c) => (
          <BotonClase key={c.id} clase={c} habilitado={!!item && !!anotador} abierta={abierta === c.id} alAbrir={() => setAbierta(abierta === c.id ? null : c.id)} alElegir={() => useRevision.getState().etiquetar(c.id)} />
        ))}
      </div>

      <div className="mt-2 flex items-center gap-1.5 px-4">
        <div className="flex h-8 min-w-0 flex-1 items-center rounded-md border border-borde bg-superficie-2 p-0.5 text-xs" role="group" aria-label="Certeza (tecla B)">
          {(['alta', 'baja'] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => certeza !== c && t.alternarCerteza()}
              aria-pressed={certeza === c}
              className={clsx('h-7 flex-1 rounded transition-colors', certeza === c ? (c === 'baja' ? 'bg-aviso-suave font-medium text-aviso' : 'bg-acento-suave font-medium text-acento') : 'text-texto-2 hover:text-texto')}
            >
              {c === 'alta' ? 'Certeza alta' : 'Baja'}
            </button>
          ))}
          <span className="px-1">
            <Tecla>B</Tecla>
          </span>
        </div>
        <Boton tamano="sm" onClick={t.saltar} disabled={!item} className="h-8 px-2" title="Saltar (S)" aria-label="Saltar lote (S)">
          <SkipForward className="size-3.5" /> <Tecla>S</Tecla>
        </Boton>
        <Boton tamano="sm" onClick={() => void t.deshacer()} disabled={historial.length === 0} className="h-8 px-2" title="Deshacer (Z)" aria-label="Deshacer la última revisión (Z)">
          <Undo2 className="size-3.5" /> <Tecla>Z</Tecla>
        </Boton>
      </div>
      <div className="mt-2 px-4">
        <label className="sr-only" htmlFor="nota-revision">
          Nota
        </label>
        <input
          id="nota-revision"
          value={nota}
          onChange={(e) => t.fijarNota(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' || e.key === 'Enter') (e.target as HTMLInputElement).blur()
          }}
          placeholder="Nota opcional (Enter para volver a los atajos)"
          maxLength={200}
          className="h-8 w-full rounded-md border border-borde bg-superficie-2 px-2.5 text-xs text-texto outline-none placeholder:text-texto-3 focus:border-acento"
        />
      </div>

      <div className="mt-auto border-t border-borde px-4 py-3">
        <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-texto-3 uppercase">Tu sesión</h3>
        <div className="grid grid-cols-3 gap-2 text-xs">
          <Dato titulo="Revisados" valor={String(sesion.etiquetas)} />
          <Dato titulo="Ritmo" valor={ritmo ? `${numero(ritmo, 1)}/min` : '—'} />
          <Dato titulo="Saltados" valor={String(saltados.length)} />
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-texto-3">
          Son revisiones asistidas (modo «revisión»): se guardan aparte y no cuentan en el avance ni en el κ de la lectura a ciegas.
        </p>
      </div>
    </div>
  )
}

function Dato({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <div className="min-w-0 leading-tight">
      <div className="truncate text-[10px] text-texto-3">{titulo}</div>
      <div className="text-sm font-semibold tabular">{valor}</div>
    </div>
  )
}
