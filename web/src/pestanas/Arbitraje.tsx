import clsx from 'clsx'
import { AlertTriangle, CircleCheckBig, RotateCw, SkipForward, Users, X } from 'lucide-react'
import { useEffect, useMemo, type ReactNode } from 'react'
import { ConmutadorModo } from '../componentes/ConmutadorModo'
import { MapaDoble, type DatosMapaDoble } from '../componentes/mapa/MapaDoble'
import { Recorte } from '../componentes/Recorte'
import { Boton, Chip, Esqueleto, EstadoError, EstadoVacio, Tecla } from '../componentes/ui'
import { useArbitraje } from '../estado/arbitraje'
import { useEtiquetado } from '../estado/etiquetado'
import { urlArchivo } from '../lib/datos'
import { claveItem, encuadreObjeto, useConfigEtiquetado } from '../lib/etiquetado'
import { numero } from '../lib/formato'
import { precargar, tituloVentana, urlRecorte } from '../lib/patrones'
import { BotonClase, DialogoAnotador, Precarga, useVentana } from './Etiquetado'

// ------------------------------------------------------------------ visor (lienzo principal)

export function VisorArbitraje() {
  const cola = useArbitraje((s) => s.cola)
  const cargando = useArbitraje((s) => s.cargando)
  const agotado = useArbitraje((s) => s.agotado)
  const error = useArbitraje((s) => s.error)
  const dialogoAbierto = useEtiquetado((s) => s.dialogoAbierto)
  const clave = useEtiquetado((s) => s.clave)
  const composicion = useEtiquetado((s) => s.composicion)
  const config = useConfigEtiquetado()
  const item = cola[0]
  const siguiente = cola[1]
  const { manifiesto, base, geo, faltaRuta } = useVentana(item)
  const siguienteOtraVentana = cola.find((i) => i.ventana !== item?.ventana)

  // Cargar los lotes discordantes al entrar y cuando quedan pocos
  useEffect(() => {
    if (!dialogoAbierto && cola.length < 3 && !cargando && !agotado && !error) void useArbitraje.getState().rellenar()
  }, [dialogoAbierto, cola.length, cargando, agotado, error])

  // Precarga del siguiente recorte
  useEffect(() => {
    if (siguiente) precargar([urlRecorte(siguiente.ventana, siguiente.objeto_id, 640, clave)])
  }, [siguiente, clave])

  // Atajos de teclado (mismas teclas que el etiquetado; el resto del flujo no cambia)
  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.closest('input, select, textarea, [cmdk-root], [role="dialog"]') || t.isContentEditable)) return
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
      if (useEtiquetado.getState().dialogoAbierto) return
      const s = useArbitraje.getState()
      const clase = config.data?.clases.find((c) => c.tecla === e.key)
      if (clase) s.decidir(clase.id)
      else if (e.key.toLowerCase() === 's') s.saltar()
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
  if (config.isError) {
    cubierta = <EstadoError error={config.error} alReintentar={() => void config.refetch()} />
  } else if (error && !item) {
    cubierta = <EstadoError error={new Error(error)} alReintentar={() => useArbitraje.getState().recargar()} />
  } else if (!item && agotado) {
    cubierta = (
      <EstadoVacio
        icono={<CircleCheckBig className="size-9 text-acento" strokeWidth={1.5} />}
        titulo="No hay lotes discordantes pendientes"
        detalle={
          <div className="space-y-3">
            <p>Todos los lotes en los que las lecturas a ciegas difirieron ya tienen decisión conjunta.</p>
            <Boton tamano="sm" onClick={() => useArbitraje.getState().recargar()}>
              <RotateCw className="size-3.5" /> Volver a comprobar
            </Boton>
          </div>
        }
      />
    )
  } else if (!item) {
    cubierta = (
      <div className="flex flex-col items-center gap-3 text-sm text-texto-2" role="status">
        <div className="size-7 animate-spin rounded-full border-2 border-borde-fuerte border-t-acento" />
        Cargando los lotes discordantes…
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
            {item.nucleo && <Chip tono="aviso" className="shrink-0">Núcleo común</Chip>}
          </>
        ) : (
          <span className="text-sm text-texto-3">Sin lote en pantalla</span>
        )}
        <Chip className="ml-auto shrink-0">
          <Users className="size-3" /> Arbitraje
        </Chip>
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="relative hidden w-[min(40%,560px)] shrink-0 flex-col gap-2 border-r border-borde bg-superficie p-3 md:flex">
          {item ? (
            <Recorte
              key={claveItem(item)}
              ventana={item.ventana}
              objetoId={item.objeto_id}
              tam={640}
              prioridad
              alt={`Recorte del lote ${item.objeto_id} con su contorno`}
              className="aspect-square w-full rounded-lg border border-borde"
            />
          ) : (
            <Esqueleto className="aspect-square w-full" />
          )}
          <p className="text-[11px] leading-snug text-texto-3">
            Recorte de muy alta resolución con el contorno del lote. Las lecturas previas están en el panel lateral.
          </p>
        </div>
        <div className="relative min-w-0 flex-1">
          <MapaDoble
            datos={datos}
            etiquetaIzq={`Sentinel-2 ${m?.ventana.anio ?? ''} · ${nombreComp} · 10 m`}
            etiquetaDer="Muy alta resolución · Esri World Imagery (fecha variable)"
            notaDer="Zoom útil hasta ≈ nivel 18 (0,6 m/px): más zoom solo agranda"
          />
          {cubierta && <div className="absolute inset-0 z-20 flex items-center justify-center bg-fondo/92 backdrop-blur-sm">{cubierta}</div>}
        </div>
      </div>
      <Precarga item={siguienteOtraVentana} />
      <DialogoAnotador />
    </div>
  )
}

// ------------------------------------------------------------------ panel lateral

export function PanelArbitraje() {
  const config = useConfigEtiquetado()
  const cola = useArbitraje((s) => s.cola)
  const resueltos = useArbitraje((s) => s.resueltos)
  const hayMas = useArbitraje((s) => s.hayMas)
  const cargando = useArbitraje((s) => s.cargando)
  const aviso = useArbitraje((s) => s.aviso)
  const por = useArbitraje((s) => s.por)
  const nota = useArbitraje((s) => s.nota)
  const dialogoAbierto = useEtiquetado((s) => s.dialogoAbierto)
  const item = cola[0]
  const clases = config.data?.clases
  const t = useArbitraje.getState()
  const lecturas = item ? Object.entries(item.lecturas) : []

  return (
    <div className="flex min-h-full flex-col">
      <ConmutadorModo />

      <div className="px-4 pt-2.5">
        <label htmlFor="arbitraje-por" className="text-[11px] font-semibold tracking-wider text-texto-3 uppercase">
          Quiénes arbitran
        </label>
        <input
          id="arbitraje-por"
          value={por}
          onChange={(e) => t.fijarPor(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' || e.key === 'Enter') (e.target as HTMLInputElement).blur()
          }}
          placeholder="p. ej. Helmut y Daniel"
          maxLength={80}
          aria-invalid={por.trim() === ''}
          className="mt-1 h-8 w-full rounded-md border border-borde bg-superficie-2 px-2.5 text-xs text-texto outline-none placeholder:text-texto-3 focus:border-acento"
        />
      </div>

      {aviso && (
        <div className="mx-4 mt-3 rounded-md border border-peligro/40 bg-peligro-suave px-3 py-2 text-xs text-texto" role="alert">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-peligro" />
            <p className="min-w-0 flex-1">{aviso}</p>
            <button type="button" aria-label="Cerrar aviso" onClick={t.cerrarAviso} className="text-texto-3 hover:text-texto">
              <X className="size-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="px-4 pt-3 pb-1.5">
        <h3 className="text-[11px] font-semibold tracking-wider text-texto-3 uppercase">Lecturas a ciegas</h3>
      </div>
      <ul className="space-y-1 px-4" aria-label="Clase que leyó cada persona">
        {!item && <li className="rounded-md border border-borde px-2.5 py-1.5 text-xs text-texto-3">Sin lote en pantalla</li>}
        {lecturas.map(([quien, claseId]) => {
          const clase = clases?.find((c) => c.id === claseId)
          return (
            <li key={quien} className="flex items-center gap-2.5 rounded-md border border-borde px-2.5 py-1.5">
              <span className="min-w-0 flex-1 truncate text-sm font-medium" title={quien}>{quien}</span>
              <span className="flex shrink-0 items-center gap-1.5 text-sm">
                <span
                  className="flex size-[22px] items-center justify-center rounded text-xs font-bold text-black/80 tabular"
                  style={{ backgroundColor: clase?.color ?? 'var(--color-superficie-3)' }}
                  aria-hidden="true"
                >
                  {clase?.tecla ?? '?'}
                </span>
                <span>{clase?.nombre ?? claseId}</span>
              </span>
            </li>
          )
        })}
      </ul>

      <div className="px-4 pt-3 pb-1.5">
        <h3 className="text-[11px] font-semibold tracking-wider text-texto-3 uppercase">Decisión conjunta</h3>
      </div>
      <div className="space-y-1 px-4">
        {config.isPending && Array.from({ length: 6 }, (_, i) => <Esqueleto key={i} className="h-9" />)}
        {config.isError && <EstadoError error={config.error} alReintentar={() => void config.refetch()} />}
        {clases?.map((c) => (
          <BotonClase
            key={c.id}
            clase={c}
            habilitado={!!item && !dialogoAbierto}
            abierta={false}
            alAbrir={() => undefined}
            alElegir={() => t.decidir(c.id)}
          />
        ))}
      </div>

      <div className="mt-2 flex items-center gap-1.5 px-4">
        <Boton tamano="sm" onClick={t.saltar} disabled={cola.length < 2} className="h-8 flex-1" title="Saltar (S)" aria-label="Saltar lote (S)">
          <SkipForward className="size-3.5" /> Saltar <Tecla>S</Tecla>
        </Boton>
      </div>
      <div className="mt-2 px-4">
        <label className="sr-only" htmlFor="nota-arbitraje">
          Nota
        </label>
        <input
          id="nota-arbitraje"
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

      <div className="mt-auto border-t border-borde px-4 py-3" aria-live="polite">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="leading-tight">
            <div className="text-[10px] text-texto-3">Resueltos en esta sesión</div>
            <div className={clsx('text-sm font-semibold tabular', resueltos > 0 && 'text-acento')}>{resueltos}</div>
          </div>
          <div className="text-right leading-tight">
            <div className="text-[10px] text-texto-3">Pendientes</div>
            <div className="text-sm font-semibold tabular">
              {cargando && cola.length === 0 ? '…' : `${cola.length}${hayMas ? '+' : ''}`}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
