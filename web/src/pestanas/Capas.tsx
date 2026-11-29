import { EyeOff, Focus, Satellite } from 'lucide-react'
import { useMemo } from 'react'
import { FilaCapa } from '../componentes/FilaCapa'
import { Ficha } from '../componentes/Ficha'
import { Boton, EstadoVacio, Interruptor, TituloSeccion } from '../componentes/ui'
import { useTienda } from '../estado/tienda'
import { TITULOS_GRUPO_RASTER, TITULOS_GRUPO_VECTOR } from '../lib/corrida'
import { encuadrarVentana } from '../lib/mapa'
import type { CapaRaster, CapaVector, Manifiesto } from '../tipos/manifiesto.gen'

function agrupar<T extends { grupo: string }>(items: T[], orden: string[]): [string, T[]][] {
  const m = new Map<string, T[]>()
  for (const it of items) m.set(it.grupo, [...(m.get(it.grupo) ?? []), it])
  return [...m.entries()].sort((a, b) => orden.indexOf(a[0]) - orden.indexOf(b[0]))
}

export function PanelCapas({ manifiesto }: { manifiesto: Manifiesto }) {
  const baseSatelital = useTienda((s) => s.baseSatelital)
  const hayVisibles = useTienda((s) => s.visibles.length > 0)
  const haySeleccion = useTienda((s) => s.seleccion != null)
  const { alternarBase, fijarVisibles } = useTienda.getState()

  const raster = useMemo(() => agrupar<CapaRaster>(manifiesto.capas, Object.keys(TITULOS_GRUPO_RASTER)), [manifiesto])
  const vector = useMemo(() => agrupar<CapaVector>(manifiesto.vectores, Object.keys(TITULOS_GRUPO_VECTOR)), [manifiesto])
  const corrida = useTienda((s) => s.corrida)

  return (
    <div className="pb-4">
      <div className="flex flex-wrap items-center gap-2 px-4 pt-4">
        <Boton tamano="sm" onClick={() => encuadrarVentana()}>
          <Focus className="size-3.5" /> Encuadrar ventana
        </Boton>
        <Boton tamano="sm" variante="fantasma" onClick={() => corrida && fijarVisibles([], corrida)} disabled={!hayVisibles}>
          <EyeOff className="size-3.5" /> Ocultar todas
        </Boton>
      </div>
      <div className="mx-4 mt-3 flex items-center gap-2.5 rounded-md border border-borde px-2.5 py-2">
        <Satellite className="size-4 text-texto-3" />
        <span className="flex-1 text-[13px] text-texto-2">Imagen base satelital</span>
        <Interruptor activo={baseSatelital} alCambiar={alternarBase} etiqueta="Mostrar imagen base satelital" />
      </div>

      {haySeleccion && (
        <>
          <TituloSeccion>Selección</TituloSeccion>
          <Ficha manifiesto={manifiesto} />
        </>
      )}

      {raster.length === 0 && vector.length === 0 && <EstadoVacio titulo="Esta corrida no tiene capas" />}

      {raster.map(([grupo, capas]) => (
        <section key={`r-${grupo}`}>
          <TituloSeccion>{TITULOS_GRUPO_RASTER[grupo] ?? grupo}</TituloSeccion>
          <ul className="space-y-1 px-2">
            {capas.map((c) => (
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
          </ul>
        </section>
      ))}
      {vector.map(([grupo, capas]) => (
        <section key={`v-${grupo}`}>
          <TituloSeccion>{TITULOS_GRUPO_VECTOR[grupo] ?? grupo}</TituloSeccion>
          <ul className="space-y-1 px-2">
            {capas.map((c) => (
              <FilaCapa
                key={c.id}
                clave={`v:${c.id}`}
                titulo={c.titulo}
                descripcion={c.descripcion}
                leyenda={c.leyenda}
                opacidadBase={1}
                tipo="vector"
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
