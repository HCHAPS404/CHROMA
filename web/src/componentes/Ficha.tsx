import { MousePointerClick, X } from 'lucide-react'
import { useTienda } from '../estado/tienda'
import { colorDeValor } from '../lib/color'
import { etiquetaClave, numero, valor } from '../lib/formato'
import type { Manifiesto } from '../tipos/manifiesto.gen'
import { BotonIcono, EstadoVacio } from './ui'

/** Ficha del objeto seleccionado en el mapa, con los campos declarados por la capa. */
export function Ficha({ manifiesto }: { manifiesto: Manifiesto }) {
  const seleccion = useTienda((s) => s.seleccion)
  const seleccionar = useTienda((s) => s.seleccionar)

  if (!seleccion) {
    return (
      <EstadoVacio
        icono={<MousePointerClick className="size-6" strokeWidth={1.5} />}
        titulo="Ningún polígono seleccionado"
        detalle="Haz clic sobre un polígono visible en el mapa para ver su ficha."
      />
    )
  }
  const capa = manifiesto.vectores.find((v) => v.id === seleccion.capa)
  const p = seleccion.propiedades
  const campos = capa?.campos?.length
    ? capa.campos
    : Object.keys(p).map((k) => ({ id: k, titulo: etiquetaClave(k), tipo: 'texto' as const, unidad: null, decimales: 2 }))
  const valorColor = capa?.campo_color ? p[capa.campo_color] : undefined
  const color = capa?.leyenda ? colorDeValor(capa.leyenda, valorColor) : undefined

  return (
    <div className="mx-4 overflow-hidden rounded-lg border border-borde bg-superficie-2 animate-entrar">
      <div className="flex items-start gap-2.5 border-b border-borde px-3 py-2.5">
        {color && <span className="mt-1 size-3 shrink-0 rounded-[3px] ring-1 ring-black/10" style={{ background: color }} aria-hidden />}
        <div className="min-w-0 flex-1">
          <div className="text-[11px] text-texto-3">{capa?.titulo ?? seleccion.capa}</div>
          <div className="truncate text-sm font-semibold">
            {capa?.leyenda?.tipo === 'categorica'
              ? (capa.leyenda.entradas ?? []).find((e) => String(e.valor) === String(valorColor))?.etiqueta ?? 'Objeto'
              : `Objeto ${String(p.id ?? seleccion.id ?? '')}`}
          </div>
        </div>
        <BotonIcono etiqueta="Cerrar ficha" onClick={() => seleccionar(null)} className="size-7">
          <X className="size-4" />
        </BotonIcono>
      </div>
      <dl className="divide-y divide-borde text-xs">
        {campos.map((c) => {
          const v = p[c.id]
          const texto =
            typeof v === 'number' ? numero(v, c.decimales ?? 2) : c.tipo === 'categoria' && capa?.leyenda && c.id === capa.campo_color
              ? (capa.leyenda.entradas ?? []).find((e) => String(e.valor) === String(v))?.etiqueta ?? valor(v)
              : valor(v)
          return (
            <div key={c.id} className="flex items-baseline justify-between gap-3 px-3 py-1.5">
              <dt className="text-texto-2">{c.titulo}</dt>
              <dd className="text-right font-medium tabular">
                {texto}
                {c.unidad && texto !== '—' && <span className="ml-1 font-normal text-texto-3">{c.unidad}</span>}
              </dd>
            </div>
          )
        })}
      </dl>
    </div>
  )
}
