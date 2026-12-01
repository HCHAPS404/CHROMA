import clsx from 'clsx'
import { ChevronRight, Code2, ExternalLink } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { NO_CALIBRADO, urlCodigo, type CodigoGuia, type GuiaEtapa } from '../datos/guiaEtapas'
import { Chip } from './ui'
import { VisorCodigo } from './VisorCodigo'

const TITULO = 'mb-1.5 text-[11px] font-semibold tracking-wider text-texto-3 uppercase'

/** Sección de la columna de detalle. `plegada` la deja cerrada con el título a la vista: un clic la abre. */
export function SeccionDetalle({ titulo, plegada, children }: { titulo: string; plegada?: boolean; children: ReactNode }) {
  if (!plegada) {
    return (
      <section>
        <h2 className={TITULO}>{titulo}</h2>
        {children}
      </section>
    )
  }
  return (
    <section>
      <details className="group/seccion rounded-md border border-borde bg-superficie-2">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 select-none [&::-webkit-details-marker]:hidden">
          <ChevronRight className="size-3.5 shrink-0 text-texto-3 transition-transform group-open/seccion:rotate-90" />
          <h2 className="text-[11px] font-semibold tracking-wider text-texto-3 uppercase">{titulo}</h2>
        </summary>
        <div className="border-t border-borde p-2.5">{children}</div>
      </details>
    </section>
  )
}

/** «Por qué y cómo»: razón de ser de la etapa, operador que usa y tema del curso. */
export function GuiaPorQue({ guia }: { guia: GuiaEtapa }) {
  return (
    <section>
      <h2 className={TITULO}>Por qué y cómo</h2>
      <div className="space-y-2 rounded-md border border-borde bg-superficie-2 px-3 py-2.5">
        <div>
          <h3 className="text-[11px] font-medium text-texto-3">Por qué existe</h3>
          <p className="text-sm leading-relaxed text-texto">{guia.porQue}</p>
        </div>
        <div>
          <h3 className="text-[11px] font-medium text-texto-3">Cómo funciona</h3>
          <p className="text-sm leading-relaxed text-texto-2">{guia.comoFunciona}</p>
        </div>
        <div className="flex items-start gap-2 border-t border-borde pt-2">
          <Chip tono="acento" className="mt-px shrink-0">
            Tema del curso
          </Chip>
          <span className="text-xs leading-relaxed text-texto-2">{guia.temaDelCurso}</span>
        </div>
      </div>
    </section>
  )
}

/** Parámetros que usa el código, con la razón de cada valor, dónde está el código y una pregunta típica. */
export function GuiaDetalle({ guia, plegada }: { guia: GuiaEtapa; plegada?: boolean }) {
  const [abierto, setAbierto] = useState<CodigoGuia | null>(null)
  return (
    <>
      <VisorCodigo codigo={abierto} alCerrar={() => setAbierto(null)} />
      {guia.parametros.length > 0 && (
        <SeccionDetalle titulo="Parámetros del código" plegada={plegada}>
          <table className="w-full overflow-hidden rounded-md border border-borde bg-superficie text-xs">
            <thead>
              <tr className="border-b border-borde bg-superficie-3 text-left text-[11px] text-texto-3">
                <th scope="col" className="w-[45%] px-2.5 py-1.5 font-medium">
                  Parámetro y valor
                </th>
                <th scope="col" className="px-2.5 py-1.5 font-medium">
                  Por qué este valor
                </th>
              </tr>
            </thead>
            <tbody>
              {guia.parametros.map((p) => (
                <tr key={p.nombre} className="border-b border-borde align-top last:border-0 odd:bg-superficie-2">
                  <th scope="row" className="px-2.5 py-1.5 text-left font-normal">
                    <span className="block text-texto-2">{p.nombre}</span>
                    <span className="block font-medium text-texto tabular">{p.valor}</span>
                  </th>
                  <td className={clsx('px-2.5 py-1.5 leading-relaxed', p.razon === NO_CALIBRADO ? 'text-texto-3' : 'text-texto-2')}>
                    {p.razon === NO_CALIBRADO ? 'Valor convencional; no se calibró.' : p.razon}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </SeccionDetalle>
      )}

      {guia.codigo.length > 0 && (
        <SeccionDetalle titulo="Código" plegada={plegada}>
          <ul className="divide-y divide-borde rounded-md border border-borde bg-superficie-2">
            {guia.codigo.map((c) => (
              <li key={`${c.archivo}-${c.funcion}`} className="flex items-start gap-2 px-2.5 py-1.5">
                <button
                  type="button"
                  onClick={() => setAbierto(c)}
                  title="Ver el código"
                  className="group/cod min-w-0 flex-1 rounded text-left font-mono text-xs leading-relaxed hover:text-acento"
                >
                  <div className="flex items-center gap-1.5 font-medium break-words text-texto group-hover/cod:text-acento">
                    <Code2 className="size-3.5 shrink-0" aria-hidden />
                    {c.funcion}
                  </div>
                  <div className="break-all text-texto-2 underline decoration-borde underline-offset-2 group-hover/cod:decoration-acento">
                    {c.archivo}
                    {c.linea ? `:${c.linea}` : ''}
                  </div>
                </button>
                <a
                  href={urlCodigo(c)}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Abrir ${c.archivo} en GitHub (pestaña nueva)`}
                  title="Abrir en GitHub"
                  className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-md text-texto-2 transition-colors hover:bg-superficie-3 hover:text-texto"
                >
                  <ExternalLink className="size-3.5" />
                </a>
              </li>
            ))}
          </ul>
        </SeccionDetalle>
      )}

      <section>
        <details className="group rounded-md border border-borde bg-superficie-2">
          <summary className="flex cursor-pointer list-none items-start gap-2 px-3 py-2 select-none [&::-webkit-details-marker]:hidden">
            <ChevronRight className="mt-0.5 size-3.5 shrink-0 text-texto-3 transition-transform group-open:rotate-90" />
            <span className="min-w-0">
              <span className="block text-[11px] font-semibold tracking-wider text-texto-3 uppercase">Pregunta típica</span>
              <span className="mt-0.5 block text-sm font-medium leading-snug text-texto">{guia.preguntaTipica.pregunta}</span>
            </span>
          </summary>
          <p className="border-t border-borde px-3 py-2.5 text-sm leading-relaxed text-texto-2">{guia.preguntaTipica.respuesta}</p>
        </details>
      </section>
    </>
  )
}
