import { AlertTriangle } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { FilaCapa } from '../componentes/FilaCapa'
import { Ficha } from '../componentes/Ficha'
import { EstadoVacio, TituloSeccion } from '../componentes/ui'
import { useTienda, type ClaveCapa } from '../estado/tienda'
import { numero } from '../lib/formato'
import type { Manifiesto } from '../tipos/manifiesto.gen'

const GRUPOS_VECTOR_ZONAS = new Set(['patron', 'nucleos'])

/** Capas que la pestaña muestra: ráster del grupo «patrón» y vectores de lotes/núcleos. */
function capasDeZonas(m: Manifiesto) {
  const raster = m.capas.filter((c) => c.grupo === 'patron')
  const vector = m.vectores.filter((v) => GRUPOS_VECTOR_ZONAS.has(v.grupo))
  return { raster, vector: vector.length > 0 ? vector : m.vectores }
}

export function PanelZonas({ manifiesto }: { manifiesto: Manifiesto }) {
  const corrida = useTienda((s) => s.corrida)
  const visiblesDe = useTienda((s) => s.visiblesDe)
  const { raster, vector } = useMemo(() => capasDeZonas(manifiesto), [manifiesto])

  // Al entrar por primera vez, si no hay ninguna capa de zonas visible, encender las principales.
  // Espera a que se hayan aplicado las capas por defecto de la corrida (o las de la URL).
  useEffect(() => {
    if (!corrida || visiblesDe !== corrida) return
    const s = useTienda.getState()
    const claves: ClaveCapa[] = [...raster.map((c) => `r:${c.id}` as const), ...vector.map((v) => `v:${v.id}` as const)]
    if (claves.some((k) => s.visibles.includes(k))) return
    const encender: ClaveCapa[] = []
    if (raster[0]) encender.push(`r:${raster[0].id}`)
    if (vector[0]) encender.push(`v:${vector[0].id}`)
    if (encender.length) s.fijarVisibles([...new Set([...s.visibles, ...encender])], corrida)
    // Solo al entrar o al cambiar de corrida; apagar capas después no las vuelve a encender.
  }, [corrida, visiblesDe === corrida])

  const advertencias = manifiesto.advertencias ?? []

  return (
    <div className="pb-4">
      {advertencias.length > 0 && (
        <div className="mx-4 mt-4 rounded-lg border border-aviso/30 bg-aviso-suave p-3" role="note">
          <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-aviso">
            <AlertTriangle className="size-3.5" /> Alcance de estos resultados
          </div>
          <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-texto-2">
            {advertencias.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </div>
      )}

      {manifiesto.cifras.length > 0 && (
        <>
          <TituloSeccion>Cifras de la ventana</TituloSeccion>
          <dl className="grid grid-cols-2 gap-2 px-4">
            {manifiesto.cifras.map((c) => (
              <div key={c.id} className="rounded-lg border border-borde bg-superficie-2 px-3 py-2.5" title={c.nota ?? undefined}>
                <dt className="truncate text-[11px] text-texto-3">{c.titulo}</dt>
                <dd className="mt-0.5 flex items-baseline gap-1">
                  <span className="text-lg font-semibold tracking-tight tabular">
                    {typeof c.valor === 'number' ? numero(c.valor, Math.abs(c.valor) < 10 ? 2 : 1) : c.valor}
                  </span>
                  {c.unidad && <span className="text-xs text-texto-3">{c.unidad}</span>}
                </dd>
                {c.nota && <p className="mt-1 line-clamp-2 text-[10.5px] leading-snug text-texto-3">{c.nota}</p>}
              </div>
            ))}
          </dl>
        </>
      )}

      <TituloSeccion>Capas de zonas</TituloSeccion>
      {raster.length + vector.length === 0 ? (
        <EstadoVacio titulo="Sin capas de zonas en esta corrida" />
      ) : (
        <ul className="space-y-1 px-2">
          {raster.map((c) => (
            <FilaCapa
              key={c.id}
              clave={`r:${c.id}`}
              titulo={c.titulo}
              descripcion={c.descripcion}
              leyenda={c.leyenda}
              opacidadBase={c.opacidad ?? 0.85}
              tipo="raster"
            />
          ))}
          {vector.map((v) => (
            <FilaCapa
              key={v.id}
              clave={`v:${v.id}`}
              titulo={v.titulo}
              descripcion={v.descripcion}
              leyenda={v.leyenda}
              opacidadBase={1}
              tipo="vector"
            />
          ))}
        </ul>
      )}

      <TituloSeccion>Ficha</TituloSeccion>
      <Ficha manifiesto={manifiesto} />
    </div>
  )
}
