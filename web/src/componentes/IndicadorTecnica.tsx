import clsx from 'clsx'
import { BrainCircuit, ScanLine } from 'lucide-react'
import { NOMBRE_TIPO, type Tecnica, type TipoTecnica } from '../datos/tecnicas'

const TONO: Record<TipoTecnica, string> = {
  pdi: 'border-acento/40 bg-acento/10 text-acento',
  ia: 'border-[#8b5cf6]/50 bg-[#8b5cf6]/12 text-[#8b5cf6]',
  mixta: 'border-[#0ea5e9]/50 bg-[#0ea5e9]/12 text-[#0ea5e9]',
  reglas: 'border-borde bg-superficie-3 text-texto-2',
}

export function EtiquetaTipo({ tipo, className }: { tipo: TipoTecnica; className?: string }) {
  return (
    <span className={clsx('inline-flex shrink-0 items-center rounded border px-1.5 py-px text-[10px] font-semibold tracking-wide uppercase', TONO[tipo], className)}>
      {NOMBRE_TIPO[tipo]}
    </span>
  )
}

/** Bloque completo para la columna de detalle de Proceso: técnicas de PDI e IA usadas en la etapa, con el porqué. */
export function IndicadorTecnica({ tecnica }: { tecnica: Tecnica }) {
  return (
    <section>
      <div className="mb-1.5 flex items-center gap-2">
        <h2 className="text-[11px] font-semibold tracking-wider text-texto-3 uppercase">Herramientas de esta etapa</h2>
        <EtiquetaTipo tipo={tecnica.tipo} />
      </div>
      <div className="space-y-2.5 rounded-md border border-borde bg-superficie-2 px-3 py-2.5">
        <div>
          <h3 className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-texto-3">
            <ScanLine className="size-3.5" aria-hidden /> Procesamiento digital de imágenes
          </h3>
          {tecnica.pdi.length > 0 ? (
            <ul className="flex flex-wrap gap-1.5">
              {tecnica.pdi.map((t) => (
                <li key={t} className="rounded border border-borde bg-superficie px-1.5 py-0.5 text-xs text-texto">
                  {t}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-texto-3">Ninguna técnica propia: es un producto externo.</p>
          )}
        </div>
        <div className="border-t border-borde pt-2">
          <h3 className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-texto-3">
            <BrainCircuit className="size-3.5" aria-hidden /> Inteligencia artificial
          </h3>
          {tecnica.ia.length > 0 ? (
            <ul className="space-y-1.5">
              {tecnica.ia.map((u) => (
                <li key={u.nombre} className="text-xs leading-relaxed">
                  <span className="font-semibold text-texto">{u.nombre}</span>
                  <span className="text-texto-3"> · {u.clase}</span>
                  <span className="block text-texto-2">{u.porQue}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-texto-3">No usa IA: procesamiento clásico de la imagen.</p>
          )}
        </div>
        {tecnica.nota && <p className="border-t border-borde pt-2 text-xs text-texto-2 italic">{tecnica.nota}</p>}
      </div>
    </section>
  )
}

/** Línea compacta para cada capa del mapa. */
export function LineaTecnica({ tecnica }: { tecnica: Tecnica }) {
  const ia = tecnica.ia.map((u) => u.nombre).join(', ')
  const pdi = tecnica.pdi.join(', ')
  return (
    <div className="flex items-start gap-1.5 px-2.5 pb-1.5 pl-[52px] text-[11px] leading-snug text-texto-3">
      <EtiquetaTipo tipo={tecnica.tipo} className="mt-px" />
      <span className="min-w-0">
        {pdi && <span>PDI: {pdi}</span>}
        {pdi && ia && <span> · </span>}
        {ia && <span>IA: {ia}</span>}
      </span>
    </div>
  )
}
