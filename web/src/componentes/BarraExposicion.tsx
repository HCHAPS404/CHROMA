import clsx from 'clsx'
import { ChevronLeft, ChevronRight, Timer, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { RECORRIDO } from '../datos/recorrido'
import { useTienda } from '../estado/tienda'
import { irAPaso, pasoAnterior, pasoSiguiente } from '../lib/exposicion'
import { useValidacion } from '../lib/validacion'
import { Boton, BotonIcono, Chip, Consejo, Tecla } from './ui'

/** Tiempo transcurrido desde que empezó la exposición («mm:ss»). */
function useReloj(inicio: number | null): string {
  const [ahora, setAhora] = useState(() => Date.now())
  useEffect(() => {
    if (inicio == null) return
    setAhora(Date.now())
    const t = setInterval(() => setAhora(Date.now()), 1000)
    return () => clearInterval(t)
  }, [inicio])
  const s = inicio == null ? 0 : Math.max(0, Math.floor((ahora - inicio) / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Barra inferior del modo exposición: pasos del recorrido, tiempo sugerido, guion y navegación. */
export function BarraExposicion() {
  const i = useTienda((s) => s.pasoExpo)
  const sub = useTienda((s) => s.subpasoExpo)
  const inicio = useTienda((s) => s.inicioExpo)
  const reloj = useReloj(inicio)
  const panel = useValidacion().q.data
  const paso = RECORRIDO[Math.min(i, RECORRIDO.length - 1)]

  // ← → cambian de paso y 1–9 saltan a uno. No se interceptan al escribir, con un diálogo abierto, sobre el mapa
  // (las flechas lo desplazan) ni en las pestañas cuyos atajos son números (etiquetar y revisar patrones).
  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat) return
      const d = e.target as HTMLElement | null
      if (d && (d.closest('input, select, textarea, [role="slider"], [role="dialog"], [cmdk-root], .maplibregl-canvas') || d.isContentEditable)) return
      const { pestana } = useTienda.getState()
      if (pestana === 'etiquetado' || pestana === 'patrones') return
      if (e.key === 'ArrowRight') pasoSiguiente()
      else if (e.key === 'ArrowLeft') pasoAnterior()
      else if (/^[1-9]$/.test(e.key) && Number(e.key) <= RECORRIDO.length) irAPaso(Number(e.key) - 1)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', alTecla)
    return () => window.removeEventListener('keydown', alTecla)
  }, [])

  if (!paso) return null
  const anclas = paso.anclas ?? []
  const dato = panel && paso.dato ? paso.dato(panel) : null
  const esPrimero = i === 0 && sub === 0
  const esUltimo = i >= RECORRIDO.length - 1 && sub >= Math.max(anclas.length, 1) - 1

  return (
    <footer
      className="escala-presentacion shrink-0 border-t border-borde-fuerte bg-superficie px-3 py-2"
      aria-label="Recorrido de la exposición"
      data-expo-barra
    >
      <div className="flex items-center gap-3">
        <ol className="flex shrink-0 items-center gap-1" aria-label="Pasos">
          {RECORRIDO.map((p, k) => (
            <li key={p.id}>
              <Consejo texto={`${k + 1}. ${p.titulo} · ${p.tiempo}`} lado="top">
                <button
                  type="button"
                  onClick={() => irAPaso(k)}
                  aria-current={k === i ? 'step' : undefined}
                  aria-label={`Paso ${k + 1}: ${p.titulo}`}
                  className={clsx(
                    'flex size-7 items-center justify-center rounded-full text-xs font-semibold tabular transition-colors',
                    k === i ? 'bg-acento text-acento-texto' : k < i ? 'bg-acento-suave text-acento hover:brightness-125' : 'bg-superficie-3 text-texto-2 hover:bg-borde-fuerte hover:text-texto',
                  )}
                >
                  {k + 1}
                </button>
              </Consejo>
            </li>
          ))}
        </ol>

        <div className="min-w-0 flex-1 border-l border-borde pl-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="text-sm leading-tight font-semibold">
              <span className="text-texto-3 tabular">
                {i + 1}/{RECORRIDO.length}
              </span>{' '}
              {paso.titulo}
            </h2>
            <Chip tono="acento">{paso.tiempo}</Chip>
            {anclas.length > 1 &&
              anclas.map((a, k) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => irAPaso(i, k)}
                  aria-pressed={k === sub}
                  className={clsx(
                    'inline-flex h-5 items-center rounded px-1.5 text-[11px] font-medium whitespace-nowrap transition-colors',
                    k === sub ? 'bg-superficie-3 text-texto ring-1 ring-borde-fuerte' : 'text-texto-3 hover:text-texto',
                  )}
                >
                  {a.titulo}
                </button>
              ))}
          </div>
          <p className="mt-0.5 text-xs leading-snug text-texto-2">
            <span className="mr-1.5 text-[10px] font-semibold tracking-wider text-texto-3 uppercase">Qué decir</span>
            {paso.guion}
            {dato ? ` ${dato}` : ''}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Consejo texto="Tiempo transcurrido. Clic para reiniciarlo." lado="top">
            <button
              type="button"
              onClick={() => useTienda.getState().reiniciarRelojExpo()}
              aria-label={`Tiempo transcurrido: ${reloj}. Reiniciar`}
              className="mr-1 inline-flex h-8 items-center gap-1.5 rounded-md px-2 font-mono text-sm font-semibold text-texto tabular hover:bg-superficie-3"
            >
              <Timer className="size-3.5 text-texto-3" aria-hidden /> {reloj}
            </button>
          </Consejo>
          <span className="mr-1 hidden items-center gap-1 text-[11px] whitespace-nowrap text-texto-3 2xl:flex">
            <Tecla>←</Tecla>
            <Tecla>→</Tecla>
            <Tecla>1</Tecla>–<Tecla>9</Tecla>
          </span>
          <Boton onClick={pasoAnterior} disabled={esPrimero}>
            <ChevronLeft className="size-4" aria-hidden /> Anterior
          </Boton>
          <Boton variante="primario" onClick={pasoSiguiente} disabled={esUltimo}>
            Siguiente <ChevronRight className="size-4" aria-hidden />
          </Boton>
          <Consejo texto="Salir de la exposición" lado="top">
            <BotonIcono etiqueta="Salir de la exposición" onClick={() => useTienda.getState().salirExpo()}>
              <X className="size-4" />
            </BotonIcono>
          </Consejo>
        </div>
      </div>
    </footer>
  )
}
