import * as RDialog from '@radix-ui/react-dialog'
import clsx from 'clsx'
import { ChevronLeft, ChevronRight, ExternalLink, ImageOff, X } from 'lucide-react'
import { useEffect, useState, type KeyboardEvent } from 'react'
import { useEtiquetado } from '../estado/etiquetado'
import { ATRIBUCION_ESRI, tituloVentana, urlRecorte } from '../lib/patrones'
import { Boton, Chip, Esqueleto } from './ui'

/** Recorte de muy alta resolución con el contorno del lote, con estados de carga y de error. */
export function Recorte({
  ventana,
  objetoId,
  tam = 240,
  className,
  alt,
  contorno = true,
  prioridad = false,
}: {
  ventana: string
  objetoId: number
  tam?: number
  className?: string
  alt: string
  contorno?: boolean
  /** Carga inmediata (imagen principal); el resto usa carga diferida. */
  prioridad?: boolean
}) {
  const clave = useEtiquetado((s) => s.clave)
  const src = urlRecorte(ventana, objetoId, tam, clave, contorno)
  const [estado, setEstado] = useState<'carga' | 'ok' | 'error'>('carga')
  useEffect(() => setEstado('carga'), [src])

  return (
    <div className={clsx('relative overflow-hidden bg-superficie-3', className)}>
      {estado === 'carga' && <Esqueleto className="absolute inset-0 rounded-none" />}
      {estado === 'error' ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-2 text-center text-[10px] leading-tight text-texto-3" role="img" aria-label={`${alt}: recorte no disponible`}>
          <ImageOff className="size-4" strokeWidth={1.6} />
          Recorte no disponible
        </div>
      ) : (
        <img
          src={src}
          alt={alt}
          loading={prioridad ? 'eager' : 'lazy'}
          decoding="async"
          draggable={false}
          onLoad={() => setEstado('ok')}
          onError={() => setEstado('error')}
          className={clsx('size-full object-cover transition-opacity duration-200', estado === 'ok' ? 'opacity-100' : 'opacity-0')}
        />
      )}
    </div>
  )
}

/** Línea de atribución obligatoria de la imagen de Esri. */
export function AtribucionEsri({ className }: { className?: string }) {
  return <p className={clsx('text-[10px] leading-tight text-texto-3', className)}>{ATRIBUCION_ESRI}</p>
}

export interface ImagenAmpliada {
  ventana: string
  objeto_id: number
  titulo: string
  detalle?: string
  /** Etiqueta corta de la posición («prototipo 3 de 8»). */
  posicion?: string
}

/** Visor ampliado (640 px) con flechas ←/→ entre las imágenes de una lista. */
export function VisorAmpliado({
  imagenes,
  indice,
  alCambiar,
  alCerrar,
  alIrAZonas,
}: {
  imagenes: ImagenAmpliada[]
  indice: number | null
  alCambiar: (i: number) => void
  alCerrar: () => void
  alIrAZonas?: (ventana: string) => void
}) {
  const abierto = indice !== null && imagenes[indice] !== undefined
  const actual = indice !== null ? imagenes[indice] : undefined
  const n = imagenes.length

  const mover = (d: number) => {
    if (indice === null || n === 0) return
    alCambiar((indice + d + n) % n)
  }
  const alTecla = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      mover(-1)
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      mover(1)
    }
  }

  return (
    <RDialog.Root open={abierto} onOpenChange={(v) => !v && alCerrar()}>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-40 bg-black/65 backdrop-blur-[2px]" />
        <RDialog.Content
          onKeyDown={alTecla}
          aria-describedby={undefined}
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[94vh] w-[min(94vw,760px)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-borde bg-superficie p-4 shadow-flotante animate-entrar"
        >
          <div className="mb-3 flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <RDialog.Title className="truncate text-sm font-semibold">{actual?.titulo ?? 'Recorte'}</RDialog.Title>
              <p className="mt-0.5 truncate text-xs text-texto-2">
                {actual ? `${tituloVentana(actual.ventana)} · lote ${actual.objeto_id}` : ''}
                {actual?.detalle ? ` · ${actual.detalle}` : ''}
              </p>
            </div>
            {actual?.posicion && <Chip>{actual.posicion}</Chip>}
            <RDialog.Close asChild>
              <button type="button" aria-label="Cerrar" className="flex size-7 items-center justify-center rounded-md text-texto-2 hover:bg-superficie-3 hover:text-texto">
                <X className="size-4" />
              </button>
            </RDialog.Close>
          </div>
          <div className="relative mx-auto aspect-square w-full max-w-[min(100%,640px)] overflow-hidden rounded-lg border border-borde" style={{ maxHeight: '68vh' }}>
            {actual && <Recorte key={`${actual.ventana}-${actual.objeto_id}`} ventana={actual.ventana} objetoId={actual.objeto_id} tam={640} alt={actual.titulo} prioridad className="size-full" />}
            {n > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Anterior (flecha izquierda)"
                  onClick={() => mover(-1)}
                  className="absolute top-1/2 left-2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur hover:bg-black/75"
                >
                  <ChevronLeft className="size-5" />
                </button>
                <button
                  type="button"
                  aria-label="Siguiente (flecha derecha)"
                  onClick={() => mover(1)}
                  className="absolute top-1/2 right-2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur hover:bg-black/75"
                >
                  <ChevronRight className="size-5" />
                </button>
              </>
            )}
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <AtribucionEsri />
            {actual && alIrAZonas && (
              <Boton tamano="sm" onClick={() => alIrAZonas(actual.ventana)}>
                <ExternalLink className="size-3.5" /> Ver la ventana en Zonas
              </Boton>
            )}
          </div>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  )
}
