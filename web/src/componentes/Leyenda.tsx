import { gradienteCss } from '../lib/color'
import { numero } from '../lib/formato'
import type { Leyenda as TLeyenda } from '../tipos/manifiesto.gen'

export function Leyenda({ leyenda, compacta = false }: { leyenda: TLeyenda; compacta?: boolean }) {
  if (leyenda.tipo === 'continua') {
    const min = leyenda.minimo
    const max = leyenda.maximo
    return (
      <div className="space-y-1" aria-label={`Leyenda: ${leyenda.titulo}`}>
        {!compacta && (
          <div className="flex items-baseline justify-between text-[11px] text-texto-2">
            <span>{leyenda.titulo}</span>
            {leyenda.unidad && <span className="text-texto-3">{leyenda.unidad}</span>}
          </div>
        )}
        <div className="h-2 rounded-sm" style={{ background: gradienteCss(leyenda) }} />
        <div className="flex justify-between text-[10px] text-texto-3 tabular">
          <span>{min != null ? numero(min, 2) : ''}</span>
          {min != null && max != null && <span>{numero((min + max) / 2, 2)}</span>}
          <span>{max != null ? numero(max, 2) : ''}</span>
        </div>
      </div>
    )
  }
  const entradas = leyenda.entradas ?? []
  return (
    <div className="space-y-1.5" aria-label={`Leyenda: ${leyenda.titulo}`}>
      {!compacta && <div className="text-[11px] text-texto-2">{leyenda.titulo}</div>}
      <ul className="grid gap-1">
        {entradas.map((e) => (
          <li key={String(e.valor)} className="flex items-center gap-2 text-xs text-texto-2">
            <span
              className="size-3 shrink-0 rounded-[3px] ring-1 ring-black/10"
              style={{ background: e.color }}
              aria-hidden
            />
            <span className="truncate">{e.etiqueta}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
