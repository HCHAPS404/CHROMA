import clsx from 'clsx'
import { Maximize, Minus, Plus } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { BotonIcono } from './ui'

interface Imagen {
  url: string
  titulo: string
}

/**
 * Comparador antes/después: dos imágenes superpuestas, la de la izquierda recortada por una
 * cortina deslizante. Zoom con rueda o botones y arrastre para desplazar (comparten encuadre).
 */
export function Comparador({ izquierda, derecha }: { izquierda: Imagen; derecha: Imagen | null }) {
  const caja = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState(0.5)
  const [zoom, setZoom] = useState(1)
  const [desp, setDesp] = useState({ x: 0, y: 0 })
  const [arrastre, setArrastre] = useState<'cortina' | 'mover' | null>(null)
  const inicio = useRef({ x: 0, y: 0, dx: 0, dy: 0 })
  const [cargadas, setCargadas] = useState<Record<string, boolean>>({})
  const [fallidas, setFallidas] = useState<Record<string, boolean>>({})

  useEffect(() => {
    setZoom(1)
    setDesp({ x: 0, y: 0 })
  }, [izquierda.url, derecha?.url])

  const limitar = useCallback((x: number, y: number, z: number) => {
    const r = caja.current?.getBoundingClientRect()
    if (!r) return { x, y }
    const mx = ((z - 1) * r.width) / 2
    const my = ((z - 1) * r.height) / 2
    return { x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) }
  }, [])

  const fijarZoom = useCallback(
    (z: number) => {
      const nz = Math.max(1, Math.min(12, z))
      setZoom(nz)
      setDesp((d) => limitar(d.x, d.y, nz))
    },
    [limitar],
  )

  const moverCortina = (clientX: number) => {
    const r = caja.current?.getBoundingClientRect()
    if (!r) return
    setPos(Math.max(0, Math.min(1, (clientX - r.left) / r.width)))
  }

  const alPresionar = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    const enCortina = (e.target as HTMLElement).closest('[data-cortina]') != null
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    if (enCortina || zoom === 1) {
      setArrastre('cortina')
      if (derecha) moverCortina(e.clientX)
    } else {
      setArrastre('mover')
      inicio.current = { x: e.clientX, y: e.clientY, dx: desp.x, dy: desp.y }
    }
  }

  const alMover = (e: PointerEvent<HTMLDivElement>) => {
    if (arrastre === 'cortina' && derecha) moverCortina(e.clientX)
    else if (arrastre === 'mover') {
      const i = inicio.current
      setDesp(limitar(i.dx + e.clientX - i.x, i.dy + e.clientY - i.y, zoom))
    }
  }

  // Listener no pasivo: React registra «wheel» como pasivo y no permitiría evitar el desplazamiento.
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  useEffect(() => {
    const el = caja.current
    if (!el) return
    const alRueda = (e: globalThis.WheelEvent) => {
      e.preventDefault()
      fijarZoom(zoomRef.current * (e.deltaY < 0 ? 1.2 : 1 / 1.2))
    }
    el.addEventListener('wheel', alRueda, { passive: false })
    return () => el.removeEventListener('wheel', alRueda)
  }, [fijarZoom])

  const alTecla = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft' && e.shiftKey) setPos((p) => Math.max(0, p - 0.05))
    else if (e.key === 'ArrowRight' && e.shiftKey) setPos((p) => Math.min(1, p + 0.05))
    else if (e.key === '+' || e.key === '=') fijarZoom(zoom * 1.25)
    else if (e.key === '-') fijarZoom(zoom / 1.25)
    else if (e.key === '0') fijarZoom(1)
    else return
    e.preventDefault()
    e.stopPropagation()
  }

  const transform = `translate(${desp.x}px, ${desp.y}px) scale(${zoom})`
  const img = (im: Imagen, extra?: string) => (
    <img
      src={im.url}
      alt={im.titulo}
      draggable={false}
      loading="lazy"
      decoding="async"
      onLoad={() => setCargadas((c) => ({ ...c, [im.url]: true }))}
      onError={() => setFallidas((f) => ({ ...f, [im.url]: true }))}
      className={clsx('absolute inset-0 size-full object-contain pixelado', extra)}
      style={{ transform, transformOrigin: 'center' }}
    />
  )
  const cargando = !cargadas[izquierda.url] || (derecha != null && !cargadas[derecha.url])
  const fallo = fallidas[izquierda.url] || (derecha != null && fallidas[derecha.url])

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <div
        ref={caja}
        tabIndex={0}
        role="group"
        aria-label={`Comparación: ${izquierda.titulo}${derecha ? ` frente a ${derecha.titulo}` : ''}. Mayús + flechas mueven la cortina; + y − hacen zoom.`}
        onPointerDown={alPresionar}
        onPointerMove={alMover}
        onPointerUp={() => setArrastre(null)}
        onPointerCancel={() => setArrastre(null)}
        onKeyDown={alTecla}
        onDoubleClick={() => fijarZoom(zoom > 1 ? 1 : 3)}
        className={clsx(
          'relative min-h-0 flex-1 overflow-hidden rounded-lg border border-borde bg-[repeating-conic-gradient(var(--superficie-2)_0%_25%,var(--superficie)_0%_50%)] bg-[length:16px_16px]',
          arrastre === 'mover' ? 'cursor-grabbing' : zoom > 1 ? 'cursor-grab' : derecha ? 'cursor-ew-resize' : '',
        )}
      >
        {derecha ? (
          <>
            {img(derecha)}
            <div className="absolute inset-0" style={{ clipPath: `inset(0 ${(1 - pos) * 100}% 0 0)` }}>
              {img(izquierda)}
            </div>
            <div
              data-cortina
              className="absolute inset-y-0 z-10 w-6 -translate-x-1/2 cursor-ew-resize"
              style={{ left: `${pos * 100}%` }}
            >
              <div className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-white/90 shadow-[0_0_6px_rgb(0_0_0/0.6)]" />
              <div className="absolute top-1/2 left-1/2 flex h-8 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center gap-0.5 rounded-md bg-white shadow-lg">
                <span className="h-3 w-px bg-slate-500" />
                <span className="h-3 w-px bg-slate-500" />
              </div>
            </div>
            <Etiqueta lado="izq" texto={izquierda.titulo} />
            <Etiqueta lado="der" texto={derecha.titulo} />
          </>
        ) : (
          <>
            {img(izquierda)}
            <Etiqueta lado="izq" texto={izquierda.titulo} />
          </>
        )}
        {cargando && !fallo && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="size-6 animate-spin rounded-full border-2 border-borde-fuerte border-t-acento" aria-label="Cargando imagen" />
          </div>
        )}
        {fallo && (
          <div className="absolute inset-0 flex items-center justify-center bg-superficie/80 text-sm text-peligro" role="alert">
            No se pudo cargar una de las imágenes.
          </div>
        )}
      </div>
      <div className="absolute right-3 bottom-3 z-20 flex items-center gap-0.5 rounded-lg border border-borde bg-superficie/90 p-0.5 shadow-flotante backdrop-blur">
        <BotonIcono etiqueta="Alejar" onClick={() => fijarZoom(zoom / 1.25)} disabled={zoom <= 1}>
          <Minus className="size-4" />
        </BotonIcono>
        <span className="w-11 text-center text-xs text-texto-2 tabular">{Math.round(zoom * 100)}%</span>
        <BotonIcono etiqueta="Acercar" onClick={() => fijarZoom(zoom * 1.25)} disabled={zoom >= 12}>
          <Plus className="size-4" />
        </BotonIcono>
        <BotonIcono etiqueta="Restablecer encuadre" onClick={() => fijarZoom(1)} disabled={zoom === 1}>
          <Maximize className="size-4" />
        </BotonIcono>
      </div>
    </div>
  )
}

function Etiqueta({ lado, texto }: { lado: 'izq' | 'der'; texto: string }) {
  return (
    <span
      className={clsx(
        'pointer-events-none absolute top-3 z-10 max-w-[45%] truncate rounded-md bg-black/65 px-2 py-1 text-xs font-medium text-white backdrop-blur',
        lado === 'izq' ? 'left-3' : 'right-3',
      )}
    >
      {texto}
    </span>
  )
}
