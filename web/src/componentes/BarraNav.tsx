import clsx from 'clsx'
import {
  BrainCircuit,
  ChevronDown,
  Flame,
  History,
  LandPlot,
  Layers,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  ScanSearch,
  ShieldCheck,
  Tags,
  Workflow,
  type LucideIcon,
} from 'lucide-react'
import { useState, type KeyboardEvent } from 'react'
import { PESTANAS_RECORRIDO } from '../datos/recorrido'
import { useTienda, type Pestana } from '../estado/tienda'
import { Consejo, Tecla } from './ui'

export interface Item {
  id: Pestana
  /** Nombre completo (ayudas, paleta de comandos). */
  titulo: string
  /** Nombre que se lee en la barra. */
  corto: string
  icono: LucideIcon
  pestana: Pestana
}

export interface GrupoNav {
  id: string
  titulo: string
  items: Item[]
}

/** Pestañas en el orden en que se cuenta el proyecto: qué es, cómo se procesa, qué resulta, cómo se aprende y qué lo respalda. */
export const GRUPOS_NAV: GrupoNav[] = [
  {
    id: 'proyecto',
    titulo: 'Proyecto',
    items: [{ id: 'resumen', titulo: 'Resumen', corto: 'Resumen', icono: LayoutDashboard, pestana: 'resumen' }],
  },
  {
    id: 'procesamiento',
    titulo: 'Procesamiento',
    items: [
      { id: 'proceso', titulo: 'Proceso', corto: 'Proceso', icono: Workflow, pestana: 'proceso' },
      { id: 'capas', titulo: 'Capas', corto: 'Capas', icono: Layers, pestana: 'capas' },
    ],
  },
  {
    id: 'resultados',
    titulo: 'Resultados',
    items: [
      { id: 'zonas', titulo: 'Zonas de interés', corto: 'Zonas', icono: Flame, pestana: 'zonas' },
      { id: 'vivo', titulo: 'Demostración en vivo', corto: 'En vivo', icono: Radio, pestana: 'vivo' },
      { id: 'predios', titulo: 'Predios', corto: 'Predios', icono: LandPlot, pestana: 'predios' },
      { id: 'movimiento', titulo: 'Movimiento satelital', corto: 'Movimiento', icono: History, pestana: 'movimiento' },
    ],
  },
  {
    id: 'aprendizaje',
    titulo: 'Aprendizaje',
    items: [
      { id: 'patrones', titulo: 'Patrones de textura', corto: 'Patrones', icono: ScanSearch, pestana: 'patrones' },
      { id: 'etiquetado', titulo: 'Etiquetado', corto: 'Etiquetado', icono: Tags, pestana: 'etiquetado' },
      { id: 'modelos', titulo: 'Modelos', corto: 'Modelos', icono: BrainCircuit, pestana: 'modelos' },
    ],
  },
  {
    id: 'evidencia',
    titulo: 'Evidencia',
    items: [{ id: 'validacion', titulo: 'Validación', corto: 'Validación', icono: ShieldCheck, pestana: 'validacion' }],
  },
]

export const ITEMS: Item[] = GRUPOS_NAV.flatMap((g) => g.items)

/** Nombre corto de una pestaña («zonas» → «Zonas»), el mismo que se lee en la barra. */
export function nombrePestana(p: Pestana): string {
  return ITEMS.find((i) => i.pestana === p)?.corto ?? p
}

/** En modo exposición la barra se reduce a las pestañas del recorrido; el resto queda en el desplegable «Más». */
const GRUPO_RECORRIDO: GrupoNav = {
  id: 'recorrido',
  titulo: 'Exposición',
  items: PESTANAS_RECORRIDO.flatMap((p) => ITEMS.filter((i) => i.pestana === p)),
}
const ITEMS_MAS: Item[] = ITEMS.filter((i) => !PESTANAS_RECORRIDO.includes(i.pestana))

export function BarraNav() {
  const pestana = useTienda((s) => s.pestana)
  const colapsada = useTienda((s) => s.navColapsada)
  const expo = useTienda((s) => s.expo)
  const [masAbierto, setMasAbierto] = useState(false)
  const { irA, alternarNav } = useTienda.getState()
  // «Más» se abre solo si la pestaña activa está dentro (p. ej. al llegar por la paleta de comandos)
  const mas = masAbierto || ITEMS_MAS.some((i) => i.pestana === pestana)
  const grupos: GrupoNav[] = expo ? [GRUPO_RECORRIDO, ...(mas ? [{ id: 'mas', titulo: 'Más', items: ITEMS_MAS }] : [])] : GRUPOS_NAV

  // Flechas arriba/abajo mueven el foco entre las pestañas (Enter o espacio la abren, como cualquier botón)
  const alTecla = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const botones = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-nav]')]
    const i = botones.indexOf(document.activeElement as HTMLButtonElement)
    if (i < 0) return
    e.preventDefault()
    botones[(i + (e.key === 'ArrowDown' ? 1 : -1) + botones.length) % botones.length]?.focus()
  }

  return (
    <nav
      aria-label="Secciones"
      className={clsx(
        'escala-presentacion flex shrink-0 flex-col border-r border-borde bg-superficie transition-[width] duration-200',
        colapsada ? 'w-14' : 'w-48',
      )}
    >
      <div className={clsx('min-h-0 flex-1 overflow-x-hidden overflow-y-auto pb-2', colapsada ? 'px-2 pt-2' : 'px-2')} onKeyDown={alTecla}>
        {grupos.map((g, gi) => (
          <div key={g.id} role="group" aria-label={g.titulo}>
            {g.id === 'mas' ? null : colapsada ? (
              gi > 0 && <div className="mx-auto my-1.5 h-px w-7 bg-borde" aria-hidden />
            ) : (
              <div className="px-2.5 pt-3.5 pb-1 text-[10px] font-semibold tracking-wider whitespace-nowrap text-texto-3 uppercase" aria-hidden>
                {g.titulo}
              </div>
            )}
            <ul className={clsx('flex flex-col gap-0.5', colapsada && 'items-center')}>
              {g.items.map((it) => {
                const activo = it.pestana === pestana
                const Icono = it.icono
                const boton = (
                  <button
                    type="button"
                    data-nav={it.id}
                    aria-current={activo ? 'page' : undefined}
                    aria-label={it.titulo}
                    title={!colapsada && it.titulo !== it.corto ? it.titulo : undefined}
                    onClick={() => irA(it.pestana)}
                    className={clsx(
                      'relative flex h-9 items-center rounded-lg transition-colors',
                      colapsada ? 'w-10 justify-center' : 'w-full gap-2.5 px-2.5 text-left',
                      activo ? 'bg-acento-suave text-acento' : 'text-texto-2 hover:bg-superficie-3 hover:text-texto',
                    )}
                  >
                    {activo && <span className="absolute top-2 bottom-2 -left-2 w-0.5 rounded-r bg-acento" aria-hidden />}
                    <Icono className="size-[18px] shrink-0" strokeWidth={activo ? 2.2 : 1.8} />
                    {!colapsada && <span className={clsx('truncate text-[13px]', activo ? 'font-semibold' : 'font-medium')}>{it.corto}</span>}
                  </button>
                )
                return <li key={it.id}>{colapsada ? <Consejo texto={it.titulo}>{boton}</Consejo> : boton}</li>
              })}
            </ul>
            {expo && g.id === 'recorrido' && (
              <div className={clsx('mt-2 border-t border-borde pt-2', colapsada && 'flex justify-center')}>
                {(() => {
                  const boton = (
                    <button
                      type="button"
                      data-nav="mas"
                      aria-expanded={mas}
                      aria-label={mas ? 'Ocultar las demás pestañas' : 'Mostrar las demás pestañas'}
                      onClick={() => setMasAbierto(!mas)}
                      className={clsx(
                        'flex h-9 items-center rounded-lg text-texto-3 transition-colors hover:bg-superficie-3 hover:text-texto',
                        colapsada ? 'w-10 justify-center' : 'w-full gap-2.5 px-2.5 text-left',
                      )}
                    >
                      <ChevronDown className={clsx('size-[18px] shrink-0 transition-transform', mas && 'rotate-180')} strokeWidth={1.8} />
                      {!colapsada && (
                        <>
                          <span className="flex-1 truncate text-[13px] font-medium">Más</span>
                          <span className="text-[11px] tabular">{ITEMS_MAS.length}</span>
                        </>
                      )}
                    </button>
                  )
                  return colapsada ? <Consejo texto={mas ? 'Ocultar las demás pestañas' : `Más pestañas (${ITEMS_MAS.length})`}>{boton}</Consejo> : boton
                })()}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className={clsx('shrink-0 border-t border-borde p-2', colapsada && 'flex justify-center')}>
        {colapsada ? (
          <Consejo
            texto={
              <span className="flex items-center gap-1.5">
                Mostrar los nombres <Tecla>Ctrl</Tecla>
                <Tecla>B</Tecla>
              </span>
            }
          >
            <button
              type="button"
              aria-label="Expandir la barra de navegación"
              aria-expanded={false}
              onClick={alternarNav}
              className="flex size-10 items-center justify-center rounded-lg text-texto-3 transition-colors hover:bg-superficie-3 hover:text-texto"
            >
              <PanelLeftOpen className="size-[18px]" strokeWidth={1.8} />
            </button>
          </Consejo>
        ) : (
          <button
            type="button"
            aria-label="Contraer la barra de navegación"
            aria-expanded
            onClick={alternarNav}
            className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-texto-3 transition-colors hover:bg-superficie-3 hover:text-texto"
          >
            <PanelLeftClose className="size-[18px] shrink-0" strokeWidth={1.8} />
            <span className="flex-1 truncate text-xs">Contraer</span>
            <span className="flex items-center gap-0.5">
              <Tecla>Ctrl</Tecla>
              <Tecla>B</Tecla>
            </span>
          </button>
        )}
      </div>
    </nav>
  )
}
