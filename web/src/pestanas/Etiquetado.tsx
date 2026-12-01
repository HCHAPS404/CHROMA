import * as RDialog from '@radix-ui/react-dialog'
import clsx from 'clsx'
import {
  AlertTriangle,
  ChevronDown,
  CircleCheckBig,
  Clock,
  Images,
  RotateCcw,
  RotateCw,
  SkipForward,
  Undo2,
  UserRound,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { GuiaVisual, REGLA_COPAS, REGLA_REPETICION } from '../componentes/GuiaVisual'
import { MapaDoble, type DatosMapaDoble } from '../componentes/mapa/MapaDoble'
import { ConmutadorModo } from '../componentes/ConmutadorModo'
import { Recorte } from '../componentes/Recorte'
import { Boton, Chip, Esqueleto, EstadoError, EstadoVacio, Tecla } from '../componentes/ui'
import { useEtiquetado } from '../estado/etiquetado'
import { urlArchivo, baseDeRuta, useGeojson, useIndice, useManifiesto } from '../lib/datos'
import { claveItem, encuadreObjeto, useConfigEtiquetado, useGuiaVisual, useProgreso } from '../lib/etiquetado'
import { numero } from '../lib/formato'
import { tituloVentana } from '../lib/patrones'
import type { ClaseEtiqueta, EjemploGuia, ItemCola } from '../tipos/etiquetado'

/** Datos de la ventana de un objeto: manifiesto (imagen y esquinas) y polígonos. */
export function useVentana(item: Pick<ItemCola, 'ventana' | 'ciclo'> | undefined) {
  const indice = useIndice()
  const ruta =
    item && indice.data
      ? (indice.data.corridas.find((c) => c.ciclo === item.ciclo && c.ventana === item.ventana)?.ruta ?? null)
      : null
  const manifiesto = useManifiesto(ruta)
  const base = ruta ? baseDeRuta(ruta) : null
  const vec = manifiesto.data?.vectores.find((v) => v.id === 'objetos')
  const geo = useGeojson(base && vec ? urlArchivo(base, vec.archivo) : null)
  const faltaRuta = item !== undefined && indice.isSuccess && ruta === null
  return { indice, manifiesto, base, geo, faltaRuta }
}

/** Precarga silenciosa de la ventana del siguiente objeto (cambiar de ventana no hace esperar). */
export function Precarga({ item }: { item: Pick<ItemCola, 'ventana' | 'ciclo'> | undefined }) {
  useVentana(item)
  return null
}

function minSeg(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// ------------------------------------------------------------------ visor (lienzo principal)

export function VisorEtiquetado() {
  const anotador = useEtiquetado((s) => s.anotador)
  const cola = useEtiquetado((s) => s.cola)
  const cargando = useEtiquetado((s) => s.cargando)
  const agotado = useEtiquetado((s) => s.agotado)
  const errorCola = useEtiquetado((s) => s.errorCola)
  const saltados = useEtiquetado((s) => s.saltados)
  const composicion = useEtiquetado((s) => s.composicion)
  const inicio = useEtiquetado((s) => s.inicio)
  const dialogoAbierto = useEtiquetado((s) => s.dialogoAbierto)
  const guiaAbierta = useEtiquetado((s) => s.guiaAbierta)
  const config = useConfigEtiquetado()
  const item = cola[0]
  const { manifiesto, base, geo, faltaRuta } = useVentana(item)
  const siguienteOtraVentana = cola.find((i) => i.ventana !== item?.ventana)
  const [, setTick] = useState(0)

  // Rellenar la cola cuando baja de 3 objetos
  useEffect(() => {
    if (anotador && cola.length < 3 && !cargando && !agotado && !errorCola) void useEtiquetado.getState().rellenar()
  }, [anotador, cola.length, cargando, agotado, errorCola])

  // Primera vez: la guía visual se abre sola una vez (después, con G o el botón)
  useEffect(() => {
    if (anotador && !dialogoAbierto) useEtiquetado.getState().iniciarGuia()
  }, [anotador, dialogoAbierto])

  // Cronómetro
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [])

  // Atajos de teclado
  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.closest('input, select, textarea, [cmdk-root], [role="dialog"]') || t.isContentEditable)) return
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
      const s = useEtiquetado.getState()
      if (s.dialogoAbierto) return
      const k = e.key.toLowerCase()
      const clase = config.data?.clases.find((c) => c.tecla === e.key)
      if (k === 'g') {
        s.abrirGuia(!s.guiaAbierta)
        e.preventDefault()
        return
      }
      if (s.guiaAbierta) {
        // Con la guía abierta NO se etiqueta: 1–6 solo cambian la clase mostrada; Esc cierra; el resto se ignora.
        if (e.key === 'Escape') s.abrirGuia(false)
        else if (clase) s.elegirClaseGuia(clase.id)
        else return
        e.preventDefault()
        return
      }
      if (clase) s.etiquetar(clase.id)
      else if (k === 'b') s.alternarCerteza()
      else if (k === 's') s.saltar()
      else if (k === 'z' || e.key === 'Backspace') void s.deshacer()
      else if (k === 'v') s.alternarComposicion()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', alTecla)
    return () => window.removeEventListener('keydown', alTecla)
  }, [config.data])

  const m = manifiesto.data
  const datos = useMemo<DatosMapaDoble>(() => {
    const capa = m?.capas.find((c) => c.id === composicion) ?? m?.capas.find((c) => c.id === 'falso_color')
    const esq = m?.ventana.esquinas_wgs84.map((p) => [p[0] ?? 0, p[1] ?? 0] as [number, number])
    return {
      imagen:
        capa && base && esq && esq.length === 4
          ? {
              url: urlArchivo(base, capa.archivo),
              esquinas: esq as [[number, number], [number, number], [number, number], [number, number]],
            }
          : null,
      objetos: geo.data ?? null,
      objetoId: item?.objeto_id ?? null,
      encuadre: item ? encuadreObjeto(item.bbox) : null,
      claveEncuadre: item ? claveItem(item) : null,
    }
  }, [m, base, composicion, geo.data, item])

  const nombreComp = composicion === 'falso_color' ? 'falso color 8-4-3' : 'color verdadero 4-3-2'

  let cubierta: ReactNode = null
  if (!anotador || dialogoAbierto) {
    cubierta = <EstadoVacio icono={<UserRound className="size-8" strokeWidth={1.5} />} titulo="Identifícate para empezar" detalle="Tu nombre queda en cada etiqueta para medir el acuerdo entre anotadores." />
  } else if (config.isError) {
    cubierta = <EstadoError error={config.error} alReintentar={() => void config.refetch()} />
  } else if (errorCola && !item) {
    cubierta = <EstadoError error={new Error(errorCola)} alReintentar={() => { useEtiquetado.setState({ errorCola: null }); void useEtiquetado.getState().rellenar() }} />
  } else if (!item && agotado) {
    cubierta = (
      <EstadoVacio
        icono={<CircleCheckBig className="size-9 text-acento" strokeWidth={1.5} />}
        titulo="Muestra completa para ti"
        detalle={
          <div className="space-y-3">
            <p>No quedan objetos pendientes que te correspondan. Gracias.</p>
            {saltados.length > 0 && (
              <Boton tamano="sm" onClick={() => useEtiquetado.getState().recuperarSaltados()}>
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
        Cargando la cola de objetos…
      </div>
    )
  } else if (faltaRuta || manifiesto.isError || geo.isError) {
    cubierta = (
      <EstadoError
        error={manifiesto.error ?? geo.error ?? new Error(`No hay corrida para la ventana ${item.ventana}`)}
        alReintentar={() => {
          void manifiesto.refetch()
          void geo.refetch()
        }}
      />
    )
  }

  return (
    <div className="absolute inset-0 z-10 flex flex-col bg-fondo">
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-borde bg-superficie px-3">
        {item ? (
          <>
            <span className="truncate text-sm font-semibold">{m?.ventana.titulo ?? tituloVentana(item.ventana)}</span>
            <Chip className="shrink-0">Objeto {item.objeto_id}</Chip>
            <Chip className="shrink-0">{numero(item.area_ha, 2)} ha</Chip>
            {item.doble && <Chip tono="aviso" className="shrink-0">Doble lectura</Chip>}
          </>
        ) : (
          <span className="text-sm text-texto-3">Sin objeto en pantalla</span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Boton
            tamano="sm"
            className="shrink-0 whitespace-nowrap"
            variante={guiaAbierta ? 'primario' : 'borde'}
            onClick={() => useEtiquetado.getState().abrirGuia(!guiaAbierta)}
            aria-pressed={guiaAbierta}
            aria-label="Guía visual con ejemplos por clase (G)"
            title="Ejemplos reales de cada clase y cómo reconocer la repetición"
          >
            <Images className="size-3.5" /> Guía visual {!guiaAbierta && <Tecla>G</Tecla>}
          </Boton>
          <span className="flex shrink-0 items-center gap-1.5 text-xs text-texto-2 tabular" aria-label="Tiempo en este objeto">
            <Clock className="size-3.5" /> {item ? minSeg(Date.now() - inicio) : '—'}
          </span>
          <div className="flex h-7 shrink-0 items-center rounded-md border border-borde bg-superficie-2 p-0.5 text-xs" role="group" aria-label="Composición Sentinel-2">
            {(['falso_color', 'color_verdadero'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => composicion !== c && useEtiquetado.getState().alternarComposicion()}
                aria-pressed={composicion === c}
                className={clsx(
                  'h-6 rounded px-2 whitespace-nowrap transition-colors',
                  composicion === c ? 'bg-acento-suave font-medium text-acento' : 'text-texto-2 hover:text-texto',
                )}
              >
                {c === 'falso_color' ? 'Falso color' : 'Color verdadero'}
              </button>
            ))}
            <span className="px-1.5"><Tecla>V</Tecla></span>
          </div>
        </div>
      </div>
      <div className="relative min-h-0 flex-1">
        <MapaDoble
          datos={datos}
          etiquetaIzq={`Sentinel-2 ${m?.ventana.anio ?? ''} · ${nombreComp} · 10 m`}
          etiquetaDer="Muy alta resolución · Esri World Imagery (fecha variable)"
          notaDer="Zoom útil hasta ≈ nivel 18 (0,6 m/px): más zoom solo agranda"
        />
        {cubierta && <div className="absolute inset-0 z-20 flex items-center justify-center bg-fondo/92 backdrop-blur-sm">{cubierta}</div>}
        {anotador && !dialogoAbierto && <GuiaVisual />}
      </div>
      <Precarga item={siguienteOtraVentana} />
      <DialogoAnotador />
    </div>
  )
}

// ------------------------------------------------------------------ panel lateral

export function PanelEtiquetado() {
  const config = useConfigEtiquetado()
  const anotador = useEtiquetado((s) => s.anotador)
  const item = useEtiquetado((s) => s.cola[0])
  const certeza = useEtiquetado((s) => s.certeza)
  const nota = useEtiquetado((s) => s.nota)
  const historial = useEtiquetado((s) => s.historial)
  const pendientes = useEtiquetado((s) => s.pendientes)
  const aviso = useEtiquetado((s) => s.aviso)
  const [abierta, setAbierta] = useState<string | null>(null)
  const guia = useGuiaVisual(config.data?.ciclo)
  const guiaAbierta = useEtiquetado((s) => s.guiaAbierta)
  const t = useEtiquetado.getState()
  const fallidos = pendientes.filter((p) => p.error)

  return (
    <div className="flex min-h-full flex-col">
      <ConmutadorModo />
      <div className="flex items-center gap-2 px-4 pt-2.5">
        <div className="flex size-7 items-center justify-center rounded-full bg-acento-suave text-acento">
          <UserRound className="size-4" />
        </div>
        <div className="min-w-0 flex-1 leading-tight" title="Lectura ciega al modelo: no ves ninguna predicción ni índice">
          <div className="truncate text-sm font-medium">{anotador ?? 'Sin identificar'}</div>
          <div className="text-[11px] text-texto-3">Anotador · ciego al modelo</div>
        </div>
        <Boton tamano="sm" variante="fantasma" onClick={() => t.abrirDialogo(true)}>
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
                  {fallidos.length === 1 ? '1 etiqueta sin enviar' : `${fallidos.length} etiquetas sin enviar`} (guardadas en este
                  navegador): {fallidos[0]?.error}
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
        <h3 className="text-[11px] font-semibold tracking-wider text-texto-3 uppercase">Clase del objeto</h3>
        <button
          type="button"
          onClick={() => t.abrirGuia(!guiaAbierta)}
          aria-pressed={guiaAbierta}
          title="Ejemplos reales de cada clase (G)"
          className="flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[11px] font-medium text-acento hover:bg-acento-suave"
        >
          <Images className="size-3" /> Guía visual <Tecla>G</Tecla>
        </button>
      </div>
      <div className="space-y-1 px-4">
        {config.isPending && Array.from({ length: 6 }, (_, i) => <Esqueleto key={i} className="h-9" />)}
        {config.isError && <EstadoError error={config.error} alReintentar={() => void config.refetch()} />}
        {config.data?.clases.map((c) => (
          <BotonClase
            key={c.id}
            clase={c}
            habilitado={!!item && !!anotador}
            abierta={abierta === c.id}
            alAbrir={() => setAbierta(abierta === c.id ? null : c.id)}
            ejemplo={guia.data?.[c.id]?.lotes[0] ?? null}
            ejemploOrientativo={guia.data?.[c.id]?.orientativo ?? false}
            ayuda={c.id === 'bloque' ? `${c.descripcion} ${REGLA_REPETICION} ${REGLA_COPAS}` : undefined}
          />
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
              className={clsx(
                'h-7 flex-1 rounded transition-colors',
                certeza === c
                  ? c === 'baja'
                    ? 'bg-aviso-suave font-medium text-aviso'
                    : 'bg-acento-suave font-medium text-acento'
                  : 'text-texto-2 hover:text-texto',
              )}
            >
              {c === 'alta' ? 'Certeza alta' : 'Baja'}
            </button>
          ))}
          <span className="px-1"><Tecla>B</Tecla></span>
        </div>
        <Boton tamano="sm" onClick={t.saltar} disabled={!item} className="h-8 px-2" title="Saltar (S)" aria-label="Saltar objeto (S)">
          <SkipForward className="size-3.5" /> <Tecla>S</Tecla>
        </Boton>
        <Boton tamano="sm" onClick={() => void t.deshacer()} disabled={historial.length === 0} className="h-8 px-2" title="Deshacer (Z)" aria-label="Deshacer la última etiqueta (Z)">
          <Undo2 className="size-3.5" /> <Tecla>Z</Tecla>
        </Boton>
      </div>
      <div className="mt-2 px-4">
        <label className="sr-only" htmlFor="nota-etiqueta">
          Nota
        </label>
        <input
          id="nota-etiqueta"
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

      <ProgresoEquipo />
    </div>
  )
}

export function BotonClase({
  clase,
  habilitado,
  abierta,
  alAbrir,
  alElegir,
  ejemplo,
  ejemploOrientativo = false,
  ayuda,
}: {
  clase: ClaseEtiqueta
  habilitado: boolean
  abierta: boolean
  alAbrir: () => void
  /** Acción al elegir la clase; por defecto etiqueta a ciegas (lo que hace esta pestaña). */
  alElegir?: () => void
  /** Primer ejemplo de la guía visual: se muestra como miniatura al desplegar la ayuda. */
  ejemplo?: EjemploGuia | null
  ejemploOrientativo?: boolean
  /** Texto del tooltip del botón (por defecto, la descripción de la clase). */
  ayuda?: string
}) {
  return (
    <div className={clsx('overflow-hidden rounded-md border transition-colors', abierta ? 'border-borde-fuerte bg-superficie-2' : 'border-borde')}>
      <div className="flex items-stretch">
        <button
          type="button"
          disabled={!habilitado}
          onClick={alElegir ?? (() => useEtiquetado.getState().etiquetar(clase.id))}
          title={ayuda ?? clase.descripcion}
          className="group flex min-w-0 flex-1 items-center gap-2.5 px-2.5 py-1 text-left transition-colors hover:bg-superficie-3 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span
            className="flex size-[22px] shrink-0 items-center justify-center rounded text-xs font-bold text-black/80 tabular"
            style={{ backgroundColor: clase.color }}
          >
            {clase.tecla}
          </span>
          <span className="truncate text-sm font-medium">{clase.nombre}</span>
        </button>
        <button
          type="button"
          onClick={alAbrir}
          aria-expanded={abierta}
          aria-label={`Guía: ${clase.nombre}`}
          className="flex w-8 shrink-0 items-center justify-center border-l border-borde text-texto-3 hover:bg-superficie-3 hover:text-texto"
        >
          <ChevronDown className={clsx('size-3.5 transition-transform', abierta && 'rotate-180')} />
        </button>
      </div>
      {abierta && (
        <div className="flex gap-2.5 border-t border-borde px-3 py-2 text-xs leading-relaxed text-texto-2 animate-entrar">
          <div className="min-w-0 flex-1">
            <p className="text-texto">{clase.descripcion}</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {clase.pistas.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
          {ejemplo && (
            <figure className="w-[112px] shrink-0">
              <Recorte
                ventana={ejemplo.ventana}
                objetoId={ejemplo.objeto_id}
                tam={240}
                alt={`Ejemplo de ${clase.nombre}`}
                className="aspect-square w-full rounded-md border border-borde"
              />
              <figcaption className="mt-0.5 text-[10px] leading-tight text-texto-3">
                Ejemplo{ejemploOrientativo ? ' (orientativo)' : ''} · <Tecla>G</Tecla> para más
              </figcaption>
            </figure>
          )}
        </div>
      )}
    </div>
  )
}

const abrev = (n: string) => n.trim().split(/\s+/)[0]?.slice(0, 5) ?? n
/** Nombre de zona abreviado para las filas estrechas del panel («Catatumbo A» → «Catat. A»): que A y B se distingan. */
const zonaCorta = (v: string) => tituloVentana(v).replace('Catatumbo', 'Catat.').replace('Putumayo', 'Putum.')

function ProgresoEquipo() {
  const progreso = useProgreso()
  const sesion = useEtiquetado((s) => s.sesion)
  const anotador = useEtiquetado((s) => s.anotador)
  const [, setTick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 5000)
    return () => clearInterval(t)
  }, [])
  const p = progreso.data
  const yo = (anotador ?? '').trim().toLowerCase()
  const mias = p?.por_anotador[yo] ?? 0
  const misVentana = p?.por_anotador_ventana?.[yo] ?? {}
  // «doble»: cada lote necesita 2 lecturas de personas distintas (3 en el núcleo común) y el trabajo se reparte,
  // así que «mis lotes / total» no tiene sentido: el avance que importa es el del equipo en lecturas.
  const doble = p?.cola === 'doble'
  const independiente = (p?.cola ?? 'independiente') === 'independiente'
  const minutos = sesion.desde ? (Date.now() - sesion.desde) / 60_000 : 0
  const ritmo = sesion.etiquetas > 0 && minutos > 0.1 ? sesion.etiquetas / minutos : null
  const personas = p ? Object.keys(p.por_anotador).length : 0
  const parejas = (p?.parejas ?? []).filter((x) => x.n > 0)
  const necesarias = p?.lecturas_necesarias ?? 0
  const hechas = p?.lecturas_hechas ?? 0
  const faltan = Math.max(0, necesarias - hechas)
  const fracEquipo = necesarias > 0 ? hechas / necesarias : 0
  const textoMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${Math.round(m % 60)} min` : `${Math.round(m)} min`)
  // Estimación del equipo si todas las personas mantuvieran tu ritmo (solo orientativa, va en el tooltip).
  const minEquipo = doble && ritmo ? faltan / (ritmo * Math.max(1, personas)) : null
  // Modos anteriores: en el independiente cada persona lee toda la muestra; en el único, solo lo que nadie ha leído.
  const meta = p ? (independiente ? p.total_muestra : p.total_muestra + p.dobles_objetivo) : 0
  const restantes = p ? Math.max(0, meta - (independiente ? mias : p.etiquetas)) : 0
  const minRestantes = ritmo ? restantes / ritmo : null
  const frac = p && p.total_muestra > 0 ? mias / p.total_muestra : 0

  return (
    <div className="mt-auto border-t border-borde">
      {doble && p ? (
        <div className="flex items-baseline justify-between gap-2 px-4 pt-2 pb-1">
          <h3 className="text-[11px] font-semibold tracking-wider text-texto-3 uppercase">Tu avance</h3>
          <span className="truncate text-xs tabular" title="El trabajo se reparte entre todas las personas: cada lote lo leen 2 (3 en el núcleo común)">
            {mias > 0 ? (
              <b className="font-semibold">{mias} {mias === 1 ? 'lectura' : 'lecturas'}</b>
            ) : (
              <span className="text-texto-2">Aún no has etiquetado</span>
            )}
            <span className="text-texto-3"> · sesión {sesion.etiquetas} · {ritmo ? `${numero(ritmo, 1)}/min` : '—'}</span>
          </span>
        </div>
      ) : (
        <div className="flex items-center justify-between px-4 pt-2.5 pb-1.5">
          <h3 className="text-[11px] font-semibold tracking-wider text-texto-3 uppercase">Tu avance</h3>
          {progreso.isFetching && <span className="text-[11px] text-texto-3">actualizando…</span>}
        </div>
      )}
      {progreso.isError && !p ? (
        <EstadoError error={progreso.error} alReintentar={() => void progreso.refetch()} />
      ) : !p ? (
        <div className="space-y-2 px-4 pb-4">
          <Esqueleto className="h-3" />
          <Esqueleto className="h-10" />
        </div>
      ) : doble ? (
        <div className="space-y-1 px-4 pb-2">
          <div title={minEquipo !== null ? `≈ ${textoMin(minEquipo)} si todas las personas mantuvieran tu ritmo` : undefined}>
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-medium tabular">
                Equipo: {numero(hechas, 0)}/{numero(necesarias, 0)} lecturas
                <span className="font-normal text-texto-3"> · faltan {numero(faltan, 0)}</span>
              </span>
              <span className="text-texto-3 tabular">{numero(fracEquipo * 100, 0)} %</span>
            </div>
            <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-superficie-3" role="progressbar" aria-valuemin={0} aria-valuemax={necesarias} aria-valuenow={hechas} aria-label="Lecturas hechas por el equipo">
              <div className="h-full rounded-full bg-acento transition-[width] duration-500" style={{ width: `${fracEquipo * 100}%` }} />
            </div>
          </div>
          <div className="text-[10px] leading-none text-texto-3">Por zona: barra y % = cobertura del equipo · <b className="text-acento">número</b> = tus lecturas</div>
          <div className="grid grid-cols-2 gap-x-3">
            {Object.entries(p.por_ventana).map(([v, d]) => {
              const m = misVentana[v] ?? 0
              const nec = d.necesarias ?? 0
              const lec = d.lecturas ?? 0
              return (
                <div key={v} className="flex h-[15px] items-center gap-1.5 text-[10px]" title={`${tituloVentana(v)}: el equipo lleva ${lec} de ${nec} lecturas; tú ${m}`}>
                  <span className="w-[3.6rem] shrink-0 truncate text-texto-2">{zonaCorta(v)}</span>
                  <div className="h-1 min-w-3 flex-1 overflow-hidden rounded-full bg-superficie-3">
                    <div className="h-full rounded-full bg-acento/70" style={{ width: `${nec ? (lec / nec) * 100 : 0}%` }} />
                  </div>
                  <span className="w-7 shrink-0 text-right text-texto-3 tabular">{nec ? numero((lec / nec) * 100, 0) : 0}%</span>
                  <b className="w-5 shrink-0 text-right font-semibold text-acento tabular">{m}</b>
                </div>
              )
            })}
          </div>
          <div className="rounded-md border border-borde bg-superficie-2 px-2.5 py-1 text-[11px] leading-snug">
            <div className="flex justify-between gap-2 text-texto-2 tabular">
              <span>Equipo ({personas} {personas === 1 ? 'persona' : 'personas'})</span>
              <span>{numero(p.lotes_completos ?? 0, 0)} lotes completos{p.segundos_medios !== null && ` · ${numero(p.segundos_medios, 0)} s/lote`}</span>
            </div>
            <div className="flex items-center justify-between text-texto-2">
              <span>Acuerdo (κ de Cohen)</span>
              {p.kappa !== null ? (
                <span className="tabular">
                  <b className="font-semibold text-texto">{numero(p.kappa, 2)}</b>
                  <span className="text-texto-3"> · {numero((p.acuerdo_observado ?? 0) * 100, 0)} % · {p.pares_kappa} pares</span>
                </span>
              ) : (
                <span className="text-texto-3">faltan lecturas comunes ({p.pares_kappa})</span>
              )}
            </div>
            {parejas.length > 1 && (
              <div className="flex flex-wrap gap-x-3 text-[10px] text-texto-3 tabular">
                {parejas.map((x) => (
                  <span key={`${x.a}|${x.b}`} title={`${x.a} · ${x.b}: κ ${x.kappa !== null ? numero(x.kappa, 2) : '—'} sobre ${x.n} lotes comunes`}>
                    {abrev(x.a)}·{abrev(x.b)} {x.kappa !== null ? numero(x.kappa, 2) : '—'} ({x.n})
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-2 px-4 pb-3">
          <div>
            <div className="mb-1 flex items-baseline justify-between text-xs">
              <span className="font-medium tabular">
                {mias} / {p.total_muestra} lotes {mias === 0 && <span className="font-normal text-texto-3">· aún no has etiquetado</span>}
              </span>
              <span className="text-texto-3 tabular">{numero(frac * 100, 0)} %</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-superficie-3" role="progressbar" aria-valuemin={0} aria-valuemax={p.total_muestra} aria-valuenow={mias} aria-label="Lotes que has etiquetado">
              <div className="h-full rounded-full bg-acento transition-[width] duration-500" style={{ width: `${frac * 100}%` }} />
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 text-xs">
            <Dato titulo="Tu sesión" valor={String(sesion.etiquetas)} />
            <Dato titulo="Ritmo" valor={ritmo ? `${numero(ritmo, 1)}/min` : '—'} />
            <Dato titulo="Restante a tu ritmo" valor={minRestantes !== null ? textoMin(minRestantes) : '—'} />
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            {Object.entries(p.por_ventana).map(([v, d]) => {
              const m = misVentana[v] ?? 0
              return (
                <div key={v} className="flex items-center gap-2 text-[11px]">
                  <span className="w-[4.5rem] shrink-0 truncate text-texto-2">{tituloVentana(v)}</span>
                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-superficie-3">
                    <div className="h-full rounded-full bg-acento/70" style={{ width: `${d.muestra ? (m / d.muestra) * 100 : 0}%` }} />
                  </div>
                  <span className="shrink-0 text-right text-texto-3 tabular">
                    {m}/{d.muestra}
                  </span>
                </div>
              )
            })}
          </div>
          <div className="rounded-md border border-borde bg-superficie-2 px-2.5 py-1.5 text-xs">
            <div className="text-[10px] font-semibold tracking-wider text-texto-3 uppercase">Equipo ({personas} {personas === 1 ? 'persona' : 'personas'})</div>
            <div className="mt-0.5 text-[11px] text-texto-2 tabular">
              {p.etiquetas} lecturas · {p.objetos_etiquetados}/{p.total_muestra} lotes con al menos una
              {p.segundos_medios !== null && ` · ${numero(p.segundos_medios, 1)} s/lote`}
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span className="text-texto-2">Acuerdo (κ de Cohen)</span>
              {p.kappa !== null ? (
                <span className="tabular">
                  <b className="font-semibold">{numero(p.kappa, 2)}</b>
                  <span className="text-texto-3"> · {numero((p.acuerdo_observado ?? 0) * 100, 0)} % · {p.pares_kappa} pares</span>
                </span>
              ) : (
                <span className="text-texto-3">faltan lecturas comunes ({p.pares_kappa})</span>
              )}
            </div>
            {parejas.length > 1 && (
              <ul className="mt-1 space-y-0.5 text-[11px] text-texto-3 tabular">
                {parejas.map((x) => (
                  <li key={`${x.a}|${x.b}`} className="flex justify-between gap-2">
                    <span className="truncate">{x.a} · {x.b}</span>
                    <span>{x.kappa !== null ? `κ ${numero(x.kappa, 2)}` : 'κ —'} ({x.n})</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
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

// ------------------------------------------------------------------ identificación

export function DialogoAnotador() {
  const abierto = useEtiquetado((s) => s.dialogoAbierto)
  const anotador = useEtiquetado((s) => s.anotador)
  const claveGuardada = useEtiquetado((s) => s.clave)
  const config = useConfigEtiquetado()
  const [nombre, setNombre] = useState(anotador ?? '')
  const [clave, setClave] = useState(claveGuardada ?? '')
  const requiere = config.data?.requiere_clave ?? false

  useEffect(() => {
    if (abierto) {
      setNombre(anotador ?? '')
      setClave(claveGuardada ?? '')
    }
  }, [abierto, anotador, claveGuardada])

  const valido = nombre.trim().length > 0 && (!requiere || clave.trim().length > 0)
  const enviar = (e: FormEvent) => {
    e.preventDefault()
    if (valido) useEtiquetado.getState().identificar(nombre, requiere ? clave.trim() : clave.trim() || null)
  }

  return (
    <RDialog.Root open={abierto} onOpenChange={(v) => anotador && useEtiquetado.getState().abrirDialogo(v)}>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px]" />
        <RDialog.Content
          className="fixed top-1/2 left-1/2 z-50 w-[min(92vw,420px)] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-borde bg-superficie p-5 shadow-flotante animate-entrar"
          onEscapeKeyDown={(e) => !anotador && e.preventDefault()}
          onPointerDownOutside={(e) => !anotador && e.preventDefault()}
        >
          <RDialog.Title className="text-base font-semibold">¿Quién etiqueta?</RDialog.Title>
          <RDialog.Description className="mt-1 text-xs leading-relaxed text-texto-2">
            Tu nombre se guarda con cada etiqueta para medir el acuerdo entre anotadores (κ). Usa siempre el mismo.
          </RDialog.Description>
          <form onSubmit={enviar} className="mt-4 space-y-3">
            <label className="block text-xs font-medium">
              Nombre
              <input
                autoFocus
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                maxLength={40}
                placeholder="p. ej. Helmut"
                className="mt-1 h-9 w-full rounded-md border border-borde bg-superficie-2 px-3 text-sm outline-none focus:border-acento"
              />
            </label>
            {requiere && (
              <label className="block text-xs font-medium">
                Clave de acceso
                <input
                  type="password"
                  value={clave}
                  onChange={(e) => setClave(e.target.value)}
                  className="mt-1 h-9 w-full rounded-md border border-borde bg-superficie-2 px-3 text-sm outline-none focus:border-acento"
                />
              </label>
            )}
            <div className="rounded-md bg-superficie-2 px-3 py-2 text-[11px] leading-relaxed text-texto-2">
              Atajos: <Tecla>1</Tecla>–<Tecla>6</Tecla> clase · <Tecla>B</Tecla> certeza baja · <Tecla>S</Tecla> saltar ·{' '}
              <Tecla>Z</Tecla> deshacer · <Tecla>V</Tecla> composición. Etiqueta en bloques de 40–45 min.
            </div>
            <div className="flex justify-end gap-2 pt-1">
              {anotador && (
                <RDialog.Close asChild>
                  <Boton variante="fantasma">Cancelar</Boton>
                </RDialog.Close>
              )}
              <Boton variante="primario" type="submit" disabled={!valido}>
                Empezar
              </Boton>
            </div>
          </form>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  )
}
