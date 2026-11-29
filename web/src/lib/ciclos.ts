import { useQuery } from '@tanstack/react-query'
import type { EntradaIndice, Indice, ResultadoModelos } from '../tipos/manifiesto.gen'
import { ErrorDatos } from './datos'

/** Ciclo de una corrida a partir de su ruta («c1/catatumbo_a/manifest.json» → «c1»). */
export function cicloDeRuta(ruta: string): string {
  return ruta.replace(/^\/+/, '').split('/')[0] ?? ''
}

export function esSintetico(ciclo: string): boolean {
  return /sint[eé]tico/i.test(ciclo)
}

/** «c0» → «Ciclo 0»; «c1_sintetico» → «Ciclo 1 · sintético». */
export function nombreCiclo(ciclo: string): string {
  const m = /^c(\d+)(.*)$/i.exec(ciclo)
  if (!m) return ciclo
  const resto = (m[2] ?? '').replace(/^[_-]+/, '').replace(/_/g, ' ')
  const extra = esSintetico(ciclo) ? 'sintético' : resto
  return `Ciclo ${m[1]}${extra ? ` · ${extra}` : ''}`
}

export interface InfoCiclo {
  ciclo: string
  sintetico: boolean
  /** Fecha de creación más reciente entre sus corridas (ISO). */
  creado: string
  corridas: EntradaIndice[]
}

/** Ciclos del índice, del más reciente al más antiguo. */
export function ciclos(corridas: EntradaIndice[]): InfoCiclo[] {
  const mapa = new Map<string, InfoCiclo>()
  for (const c of corridas) {
    const id = cicloDeRuta(c.ruta)
    const info = mapa.get(id) ?? { ciclo: id, sintetico: esSintetico(id), creado: '', corridas: [] }
    info.corridas.push(c)
    if (c.creado > info.creado) info.creado = c.creado
    mapa.set(id, info)
  }
  return [...mapa.values()].sort((a, b) => (a.creado < b.creado ? 1 : a.creado > b.creado ? -1 : 0))
}

/** Ciclo por defecto: el no sintético más reciente (o el más reciente si todos lo son). */
export function cicloPorDefecto(lista: InfoCiclo[]): InfoCiclo | undefined {
  return lista.find((c) => !c.sintetico) ?? lista[0]
}

/** Corrida de `ciclo` para la ventana `ventana` si existe; si no, la primera del ciclo. */
export function corridaEnCiclo(info: InfoCiclo, ventana: string | null): EntradaIndice | undefined {
  return info.corridas.find((c) => c.ventana === ventana) ?? info.corridas[0]
}

/** Ruta (relativa a /data) del resultado de modelos de un ciclo, si el índice lo declara. */
export function rutaResultado(indice: Indice | undefined, ciclo: string | null): string | null {
  if (!indice || !ciclo) return null
  return (indice.modelos ?? []).find((r) => cicloDeRuta(r) === ciclo) ?? null
}

export function useResultado(ruta: string | null) {
  return useQuery({
    queryKey: ['resultado', ruta],
    enabled: ruta != null,
    staleTime: 30_000,
    queryFn: async () => {
      const url = `/data/${(ruta ?? '').replace(/^\/+/, '')}`
      let res: Response
      try {
        res = await fetch(url, { cache: 'no-cache' })
      } catch {
        throw new ErrorDatos('No se pudo contactar el servidor de datos.')
      }
      if (!res.ok) throw new ErrorDatos(`Error ${res.status} al leer ${url}`, res.status)
      return (await res.json()) as ResultadoModelos
    },
  })
}
