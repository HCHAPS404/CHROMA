import clsx from 'clsx'
import {
  BrainCircuit,
  Flame,
  History,
  LandPlot,
  Layers,
  LayoutDashboard,
  ScanSearch,
  ShieldCheck,
  Tags,
  Workflow,
  type LucideIcon,
} from 'lucide-react'
import { useRef, type KeyboardEvent } from 'react'
import { useTienda, type Pestana } from '../estado/tienda'
import { Consejo } from './ui'

interface Item {
  id: string
  titulo: string
  icono: LucideIcon
  pestana?: Pestana
  ciclo?: string
}

export const ITEMS: Item[] = [
  { id: 'resumen', titulo: 'Resumen', icono: LayoutDashboard, pestana: 'resumen' },
  { id: 'proceso', titulo: 'Proceso', icono: Workflow, pestana: 'proceso' },
  { id: 'capas', titulo: 'Capas', icono: Layers, pestana: 'capas' },
  { id: 'zonas', titulo: 'Zonas de interés', icono: Flame, pestana: 'zonas' },
  { id: 'modelos', titulo: 'Modelos', icono: BrainCircuit, pestana: 'modelos' },
  { id: 'patrones', titulo: 'Patrones de textura', icono: ScanSearch, pestana: 'patrones' },
  { id: 'etiquetado', titulo: 'Etiquetado', icono: Tags, pestana: 'etiquetado' },
  { id: 'predios', titulo: 'Predios', icono: LandPlot, pestana: 'predios' },
  { id: 'movimiento', titulo: 'Movimiento satelital', icono: History, pestana: 'movimiento' },
  { id: 'validacion', titulo: 'Validación', icono: ShieldCheck, pestana: 'validacion' },
]

/** Índice del primer elemento deshabilitado (para el separador). */
const PRIMERO_FUTURO = ITEMS.findIndex((i) => !i.pestana)

export function BarraNav() {
  const pestana = useTienda((s) => s.pestana)
  const irA = useTienda((s) => s.irA)
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const activos = ITEMS.filter((i) => i.pestana)

  const alTecla = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const i = activos.findIndex((it) => it.pestana === pestana)
    const n = (i + (e.key === 'ArrowDown' ? 1 : -1) + activos.length) % activos.length
    const sig = activos[n]
    if (sig?.pestana) {
      irA(sig.pestana)
      refs.current[ITEMS.indexOf(sig)]?.focus()
    }
  }

  return (
    <nav className="flex w-14 shrink-0 flex-col items-center border-r border-borde bg-superficie py-2">
      <div role="tablist" aria-orientation="vertical" aria-label="Secciones" className="flex flex-col items-center gap-1" onKeyDown={alTecla}>
        {ITEMS.map((it, i) => {
          const activo = it.pestana === pestana
          const deshabilitado = !it.pestana
          const Icono = it.icono
          return (
            <div key={it.id} className="contents">
              {i === PRIMERO_FUTURO && <div className="my-2 h-px w-7 bg-borde" aria-hidden />}
              <Consejo
                texto={
                  <span className="flex items-center gap-2">
                    {it.titulo}
                    {it.ciclo && <span className="rounded bg-aviso-suave px-1 text-[10px] text-aviso">{it.ciclo}</span>}
                  </span>
                }
              >
                <button
                  ref={(el) => {
                    refs.current[i] = el
                  }}
                  type="button"
                  role="tab"
                  aria-selected={activo}
                  aria-disabled={deshabilitado}
                  aria-label={it.ciclo ? `${it.titulo} (disponible en ${it.ciclo})` : it.titulo}
                  tabIndex={activo ? 0 : -1}
                  onClick={() => it.pestana && irA(it.pestana)}
                  className={clsx(
                    'relative flex size-10 items-center justify-center rounded-lg transition-colors',
                    activo && 'bg-acento-suave text-acento',
                    !activo && !deshabilitado && 'text-texto-2 hover:bg-superficie-3 hover:text-texto',
                    deshabilitado && 'cursor-not-allowed text-texto-3/60',
                  )}
                >
                  {activo && <span className="absolute top-2 bottom-2 -left-2 w-0.5 rounded-r bg-acento" aria-hidden />}
                  <Icono className="size-[18px]" strokeWidth={activo ? 2.2 : 1.8} />
                  {deshabilitado && <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-aviso/70" aria-hidden />}
                </button>
              </Consejo>
            </div>
          )
        })}
      </div>
    </nav>
  )
}
