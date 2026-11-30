import clsx from 'clsx'
import { colorGrupo, textoSobre } from '../lib/patrones'
import { COLOR_CLASE, NOMBRE_CLASE } from './graficos'
import { Chip } from './ui'

/** Insignia numerada de un grupo de patrones (color propio, distinto del de las clases visuales). */
export function Insignia({ id, grande = false }: { id: number; grande?: boolean }) {
  const color = colorGrupo(id)
  return (
    <span
      className={clsx('inline-flex shrink-0 items-center justify-center rounded-lg font-bold tabular', grande ? 'size-9 text-base' : 'size-6 text-xs')}
      style={{ background: color, color: textoSobre(color) }}
      aria-label={`Grupo ${id}`}
    >
      {id}
    </span>
  )
}

/** Chip con la clase visual asignada a un grupo, o «Sin asignar todavía». */
export function ChipClase({ clase }: { clase: string | null | undefined }) {
  if (!clase) return <Chip tono="aviso">Sin asignar todavía</Chip>
  return (
    <span className="inline-flex h-5 items-center gap-1.5 rounded bg-superficie-3 px-1.5 text-[11px] font-medium whitespace-nowrap text-texto">
      <span className="size-2 rounded-sm" style={{ background: COLOR_CLASE[clase] ?? '#999' }} aria-hidden />
      {NOMBRE_CLASE[clase] ?? clase}
    </span>
  )
}
