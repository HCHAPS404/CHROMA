import * as RSlider from '@radix-ui/react-slider'
import * as RSwitch from '@radix-ui/react-switch'
import * as RTooltip from '@radix-ui/react-tooltip'
import clsx from 'clsx'
import { AlertTriangle, Inbox, RotateCw } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { forwardRef } from 'react'

export const Boton = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variante?: 'primario' | 'fantasma' | 'borde'; tamano?: 'sm' | 'md' }
>(function Boton({ variante = 'borde', tamano = 'md', className, ...props }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors select-none',
        'disabled:pointer-events-none disabled:opacity-45',
        tamano === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3 text-sm',
        variante === 'primario' && 'bg-acento text-acento-texto hover:brightness-110',
        variante === 'borde' && 'border border-borde bg-superficie-2 text-texto hover:bg-superficie-3',
        variante === 'fantasma' && 'text-texto-2 hover:bg-superficie-3 hover:text-texto',
        className,
      )}
      {...props}
    />
  )
})

export function Consejo({
  texto,
  children,
  lado = 'right',
}: {
  texto: ReactNode
  children: ReactNode
  lado?: 'top' | 'right' | 'bottom' | 'left'
}) {
  return (
    <RTooltip.Root>
      <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
      <RTooltip.Portal>
        <RTooltip.Content
          side={lado}
          sideOffset={8}
          className="z-50 max-w-64 rounded-md border border-borde bg-superficie-3 px-2.5 py-1.5 text-xs text-texto shadow-flotante animate-entrar"
        >
          {texto}
        </RTooltip.Content>
      </RTooltip.Portal>
    </RTooltip.Root>
  )
}

export const BotonIcono = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { etiqueta: string; activo?: boolean }
>(function BotonIcono({ etiqueta, activo, className, children, ...props }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={etiqueta}
      className={clsx(
        'inline-flex size-8 items-center justify-center rounded-md transition-colors',
        'disabled:pointer-events-none disabled:opacity-40',
        activo ? 'bg-acento-suave text-acento' : 'text-texto-2 hover:bg-superficie-3 hover:text-texto',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
})

export function Interruptor({
  activo,
  alCambiar,
  etiqueta,
}: {
  activo: boolean
  alCambiar: (v: boolean) => void
  etiqueta: string
}) {
  return (
    <RSwitch.Root
      checked={activo}
      onCheckedChange={alCambiar}
      aria-label={etiqueta}
      className={clsx(
        'relative inline-flex h-[18px] w-8 shrink-0 cursor-pointer items-center rounded-full transition-colors',
        activo ? 'bg-acento' : 'bg-borde-fuerte',
      )}
    >
      <RSwitch.Thumb className="block size-3.5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[16px]" />
    </RSwitch.Root>
  )
}

export function Deslizador({
  valor,
  alCambiar,
  etiqueta,
  min = 0,
  max = 1,
  paso = 0.01,
  className,
}: {
  valor: number
  alCambiar: (v: number) => void
  etiqueta: string
  min?: number
  max?: number
  paso?: number
  className?: string
}) {
  return (
    <RSlider.Root
      value={[valor]}
      min={min}
      max={max}
      step={paso}
      onValueChange={(v) => alCambiar(v[0] ?? valor)}
      className={clsx('relative flex h-4 w-full touch-none select-none items-center', className)}
    >
      <RSlider.Track className="relative h-1 grow rounded-full bg-borde-fuerte">
        <RSlider.Range className="absolute h-full rounded-full bg-acento" />
      </RSlider.Track>
      <RSlider.Thumb
        aria-label={etiqueta}
        className="block size-3.5 rounded-full border-2 border-acento bg-superficie shadow transition-transform hover:scale-110"
      />
    </RSlider.Root>
  )
}

export function Chip({ children, tono = 'neutro', className }: { children: ReactNode; tono?: 'neutro' | 'acento' | 'aviso'; className?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex h-5 items-center rounded px-1.5 text-[11px] font-medium tabular whitespace-nowrap',
        tono === 'neutro' && 'bg-superficie-3 text-texto-2',
        tono === 'acento' && 'bg-acento-suave text-acento',
        tono === 'aviso' && 'bg-aviso-suave text-aviso',
        className,
      )}
    >
      {children}
    </span>
  )
}

export function TituloSeccion({ children, accion }: { children: ReactNode; accion?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 px-4 pt-4 pb-2">
      <h3 className="text-[11px] font-semibold tracking-wider text-texto-3 uppercase">{children}</h3>
      {accion}
    </div>
  )
}

export function Esqueleto({ className }: { className?: string }) {
  return <div className={clsx('rounded-md bg-superficie-3 animate-brillo', className)} aria-hidden />
}

export function EsqueletoLista({ filas = 6 }: { filas?: number }) {
  return (
    <div className="space-y-2 p-4" role="status" aria-label="Cargando">
      {Array.from({ length: filas }, (_, i) => (
        <Esqueleto key={i} className="h-9" />
      ))}
    </div>
  )
}

export function EstadoVacio({ titulo, detalle, icono }: { titulo: string; detalle?: ReactNode; icono?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 p-8 text-center">
      <div className="text-texto-3">{icono ?? <Inbox className="size-7" strokeWidth={1.5} />}</div>
      <p className="text-sm font-medium text-texto">{titulo}</p>
      {detalle && <div className="max-w-sm text-xs leading-relaxed text-texto-2">{detalle}</div>}
    </div>
  )
}

export function EstadoError({ error, alReintentar }: { error: unknown; alReintentar?: () => void }) {
  const mensaje = error instanceof Error ? error.message : String(error)
  return (
    <div className="flex flex-col items-center justify-center gap-3 p-8 text-center" role="alert">
      <div className="flex size-10 items-center justify-center rounded-full bg-peligro-suave text-peligro">
        <AlertTriangle className="size-5" />
      </div>
      <p className="text-sm font-medium">No se pudieron cargar los datos</p>
      <p className="max-w-sm text-xs leading-relaxed text-texto-2 break-words">{mensaje}</p>
      {alReintentar && (
        <Boton onClick={alReintentar} tamano="sm">
          <RotateCw className="size-3.5" /> Reintentar
        </Boton>
      )}
    </div>
  )
}

export function Tecla({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-borde bg-superficie-2 px-1 font-sans text-[10px] font-medium text-texto-2">
      {children}
    </kbd>
  )
}
