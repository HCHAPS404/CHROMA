import clsx from 'clsx'
import { Images, Lightbulb, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useEtiquetado } from '../estado/etiquetado'
import { useConfigEtiquetado, useGuiaVisual } from '../lib/etiquetado'
import { tituloVentana } from '../lib/patrones'
import { AtribucionEsri, Recorte, VisorAmpliado, type ImagenAmpliada } from './Recorte'
import { Chip, Esqueleto, EstadoError, EstadoVacio, Tecla } from './ui'

/** Reglas prácticas para reconocer la repetición (también salen como ayuda de la clase 1). */
export const REGLA_REPETICION = 'Palma/siembra ordenada: a 50 m de escala caben ~6–12 puntos iguales alineados en filas.'
export const REGLA_COPAS = 'Copas mezcladas: círculos de tamaños distintos sin orden.'

/** Nombres cortos para las pestañas (los completos vienen del servidor y se muestran en el encabezado). */
const CORTO: Record<string, string> = {
  bloque: 'Ordenado',
  pasto: 'Liso',
  mixto: 'Copas',
  coca: 'Textura fina',
  incierto: 'Incierto',
  no_lote: 'No es lote',
}

/**
 * Cajón con ejemplos reales por clase. Se superpone al mapa de Sentinel-2 (izquierda) y deja a la vista la
 * imagen de muy alta resolución (derecha), que es con la que se compara. No mueve ni redimensiona los mapas.
 * Con el cajón abierto las teclas 1–6 cambian de clase de la guía; no etiquetan (ver `VisorEtiquetado`).
 */
export function GuiaVisual() {
  const abierta = useEtiquetado((s) => s.guiaAbierta)
  const claseId = useEtiquetado((s) => s.guiaClase)
  const bienvenida = useEtiquetado((s) => s.guiaBienvenida)
  const config = useConfigEtiquetado()
  const guia = useGuiaVisual(config.data?.ciclo)
  const [ampliada, setAmpliada] = useState<number | null>(null)

  useEffect(() => setAmpliada(null), [claseId, abierta])

  const clases = config.data?.clases ?? []
  const clase = clases.find((c) => c.id === claseId) ?? clases[0]
  const g = clase ? guia.data?.[clase.id] : undefined
  const lotes = useMemo(() => g?.lotes ?? [], [g])
  const imagenes = useMemo<ImagenAmpliada[]>(
    () =>
      lotes.map((l, i) => ({
        ventana: l.ventana,
        objeto_id: l.objeto_id,
        titulo: clase?.nombre ?? 'Ejemplo',
        detalle: g?.orientativo ? 'ejemplo orientativo, no confirmado' : 'ejemplo de referencia',
        posicion: `${i + 1} de ${lotes.length}`,
      })),
    [lotes, clase, g?.orientativo],
  )

  if (!abierta) return null
  const t = useEtiquetado.getState()

  return (
    <aside
      className="absolute inset-y-0 left-0 z-30 flex w-[min(500px,50%)] flex-col border-r border-borde bg-superficie shadow-flotante animate-entrar"
      aria-label="Guía visual"
      data-guia-visual
    >
      <div className="flex items-center gap-2 border-b border-borde px-3 py-2">
        <Images className="size-4 text-acento" />
        <div className="min-w-0 flex-1 leading-tight">
          <h2 className="text-sm font-semibold">Guía visual</h2>
          <p className="truncate text-[11px] text-texto-3">Ejemplos reales de lotes fuera de tu muestra</p>
        </div>
        <Tecla>G</Tecla>
        <button
          type="button"
          aria-label="Cerrar la guía (G o Esc)"
          onClick={() => t.abrirGuia(false)}
          className="flex size-7 items-center justify-center rounded-md text-texto-2 hover:bg-superficie-3 hover:text-texto"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {bienvenida && (
          <div className="mx-3 mt-3 rounded-md bg-acento-suave px-3 py-2 text-xs font-medium text-acento" role="status">
            Mira los ejemplos; puedes volver con G.
          </div>
        )}

        <div className="mx-3 mt-3 flex gap-2 rounded-md border border-borde bg-superficie-2 px-3 py-2 text-xs leading-relaxed text-texto-2">
          <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-aviso" aria-hidden />
          <div>
            <p className="font-semibold text-texto">Cómo reconocer la repetición</p>
            <ul className="list-disc space-y-0.5 pl-4">
              <li>{REGLA_REPETICION}</li>
              <li>{REGLA_COPAS}</li>
            </ul>
          </div>
        </div>

        <div className="mx-3 mt-3 grid grid-cols-6 gap-1" role="tablist" aria-label="Clase de la guía">
          {clases.map((c) => {
            const activa = c.id === clase?.id
            return (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={activa}
                title={`${c.nombre} (tecla ${c.tecla})`}
                onClick={() => t.elegirClaseGuia(c.id)}
                className={clsx(
                  'flex flex-col items-center gap-0.5 rounded-md border px-1 py-1.5 transition-colors',
                  activa ? 'border-borde-fuerte bg-superficie-3' : 'border-transparent hover:bg-superficie-2',
                )}
              >
                <span
                  className="flex size-[22px] items-center justify-center rounded text-xs font-bold text-black/80 tabular"
                  style={{ backgroundColor: c.color }}
                >
                  {c.tecla}
                </span>
                <span className={clsx('w-full truncate text-center text-[10px] leading-tight', activa ? 'font-medium text-texto' : 'text-texto-3')}>
                  {CORTO[c.id] ?? c.nombre}
                </span>
              </button>
            )
          })}
        </div>

        {clase && (
          <div className="px-3 pt-3 pb-3" role="tabpanel">
            <div className="flex items-center gap-2">
              <span className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: clase.color }} />
              <h3 className="text-sm font-semibold">{clase.nombre}</h3>
            </div>
            {g?.pista ? (
              <p className="mt-1.5 rounded-md border-l-2 bg-superficie-2 px-2.5 py-1.5 text-xs leading-relaxed text-texto" style={{ borderLeftColor: clase.color }}>
                {g.pista}
              </p>
            ) : (
              <p className="mt-1 text-xs leading-relaxed text-texto-2">{clase.descripcion}</p>
            )}
            {g?.orientativo && (
              <div className="mt-2">
                <Chip tono="aviso" className="h-auto min-h-5 py-0.5 whitespace-normal">
                  Orientativo: parece este patrón, no está confirmado
                </Chip>
              </div>
            )}

            <div className="mt-3">
              {guia.isPending ? (
                <div className="grid grid-cols-2 gap-2">
                  {[0, 1, 2, 3].map((i) => (
                    <Esqueleto key={i} className="aspect-square" />
                  ))}
                </div>
              ) : guia.isError ? (
                <EstadoError error={guia.error} alReintentar={() => void guia.refetch()} />
              ) : guia.data === null ? (
                <EstadoVacio titulo="Esta corrida no tiene guía visual" detalle="Los ejemplos se generan con scripts/guia_visual.py." />
              ) : lotes.length === 0 ? (
                <EstadoVacio titulo="Sin ejemplos para esta clase" />
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {lotes.map((l, i) => (
                    <button
                      key={`${l.ventana}-${l.objeto_id}`}
                      type="button"
                      onClick={() => setAmpliada(i)}
                      aria-label={`Ampliar el ejemplo ${i + 1} de ${lotes.length}: ${clase.nombre}, ${tituloVentana(l.ventana)}, lote ${l.objeto_id}`}
                      className="group relative overflow-hidden rounded-md border border-borde focus-visible:outline-2 focus-visible:outline-acento"
                    >
                      <Recorte ventana={l.ventana} objetoId={l.objeto_id} tam={360} alt={`Ejemplo ${i + 1} de ${clase.nombre}`} className="aspect-square w-full" />
                      <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white/90 backdrop-blur-sm">
                        {tituloVentana(l.ventana)} · lote {l.objeto_id}
                      </span>
                      <span className="pointer-events-none absolute inset-0 bg-white/0 transition-colors group-hover:bg-white/8" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="space-y-0.5 border-t border-borde px-3 py-2">
        <AtribucionEsri />
        <p className="text-[10px] leading-tight text-texto-3">
          <Tecla>1</Tecla>–<Tecla>6</Tecla> cambia de clase (no etiqueta) · <Tecla>G</Tecla> o <Tecla>Esc</Tecla> cierra · clic para ampliar, ←/→ entre ejemplos
        </p>
      </div>

      <VisorAmpliado imagenes={imagenes} indice={ampliada} alCambiar={setAmpliada} alCerrar={() => setAmpliada(null)} />
    </aside>
  )
}
