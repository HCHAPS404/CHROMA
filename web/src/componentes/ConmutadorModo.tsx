import clsx from 'clsx'
import { useArbitraje, type ModoEtiquetado } from '../estado/arbitraje'

const MODOS: { id: ModoEtiquetado; nombre: string; ayuda: string }[] = [
  { id: 'etiquetar', nombre: 'Etiquetar', ayuda: 'Lectura individual a ciegas' },
  { id: 'arbitraje', nombre: 'Arbitraje', ayuda: 'Sesión conjunta sobre los lotes en los que las lecturas difirieron' },
]

/** Conmutador entre el etiquetado a ciegas y el arbitraje de lotes discordantes. */
export function ConmutadorModo() {
  const modo = useArbitraje((s) => s.modo)
  return (
    <div className="px-4 pt-3">
      <div className="flex h-8 items-center rounded-md border border-borde bg-superficie-2 p-0.5 text-xs" role="group" aria-label="Modo de trabajo">
        {MODOS.map((m) => (
          <button
            key={m.id}
            type="button"
            title={m.ayuda}
            aria-pressed={modo === m.id}
            onClick={() => useArbitraje.getState().fijarModo(m.id)}
            className={clsx(
              'h-7 flex-1 rounded transition-colors',
              modo === m.id ? 'bg-acento-suave font-medium text-acento' : 'text-texto-2 hover:text-texto',
            )}
          >
            {m.nombre}
          </button>
        ))}
      </div>
    </div>
  )
}
