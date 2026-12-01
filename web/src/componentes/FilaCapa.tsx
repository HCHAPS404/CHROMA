import clsx from 'clsx'
import { Info } from 'lucide-react'
import { useTienda, type ClaveCapa } from '../estado/tienda'
import type { Leyenda as TLeyenda } from '../tipos/manifiesto.gen'
import { TECNICA_CAPA, TECNICA_VECTOR } from '../datos/tecnicas'
import { LineaTecnica } from './IndicadorTecnica'
import { Leyenda } from './Leyenda'
import { Consejo, Deslizador, Interruptor } from './ui'

interface Props {
  clave: ClaveCapa
  titulo: string
  descripcion?: string | null
  leyenda?: TLeyenda | null
  opacidadBase: number
  tipo: 'raster' | 'vector'
}

/** Una capa en el panel: interruptor, opacidad y leyenda (estas dos solo si está visible). */
export function FilaCapa({ clave, titulo, descripcion, leyenda, opacidadBase, tipo }: Props) {
  const visible = useTienda((s) => s.visibles.includes(clave))
  const opacidad = useTienda((s) => s.opacidades[clave] ?? opacidadBase)
  const { alternarCapa, fijarOpacidad } = useTienda.getState()
  const id = clave.slice(2)
  const tecnica = tipo === 'raster' ? TECNICA_CAPA[id] : TECNICA_VECTOR[id]

  return (
    <li className={clsx('rounded-md border transition-colors', visible ? 'border-borde bg-superficie-2' : 'border-transparent')}>
      <div className="flex items-center gap-2.5 px-2.5 py-2">
        <Interruptor activo={visible} alCambiar={(v) => alternarCapa(clave, v)} etiqueta={`Mostrar ${titulo}`} />
        <button
          type="button"
          onClick={() => alternarCapa(clave)}
          className={clsx('min-w-0 flex-1 truncate text-left text-[13px]', visible ? 'font-medium text-texto' : 'text-texto-2')}
        >
          {titulo}
        </button>
        <span className="shrink-0 text-[10px] text-texto-3 uppercase">{tipo === 'raster' ? 'ráster' : 'vector'}</span>
        {descripcion && (
          <Consejo texto={descripcion} lado="left">
            <button type="button" aria-label={`Acerca de ${titulo}`} className="shrink-0 text-texto-3 hover:text-texto-2">
              <Info className="size-3.5" />
            </button>
          </Consejo>
        )}
      </div>
      {tecnica && <LineaTecnica tecnica={tecnica} />}
      {visible && (
        <div className="space-y-2.5 border-t border-borde px-2.5 pt-2 pb-2.5 animate-entrar">
          <div className="flex items-center gap-3">
            <span className="w-14 shrink-0 text-[11px] text-texto-3">Opacidad</span>
            <Deslizador valor={opacidad} alCambiar={(v) => fijarOpacidad(clave, v)} etiqueta={`Opacidad de ${titulo}`} />
            <span className="w-8 shrink-0 text-right text-[11px] text-texto-2 tabular">{Math.round(opacidad * 100)}%</span>
          </div>
          {leyenda && <Leyenda leyenda={leyenda} />}
        </div>
      )}
    </li>
  )
}
