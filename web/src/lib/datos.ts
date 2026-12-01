import { useQuery } from '@tanstack/react-query'
import type { FeatureCollection } from 'geojson'
import type { Indice, Manifiesto } from '../tipos/manifiesto.gen'

export class ErrorDatos extends Error {
  constructor(
    message: string,
    readonly estado?: number,
  ) {
    super(message)
    this.name = 'ErrorDatos'
  }
}

export async function json<T>(url: string): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, { cache: 'no-cache' })
  } catch {
    throw new ErrorDatos('No se pudo contactar el servidor de datos. ¿Está corriendo `coca servir`?')
  }
  if (!res.ok) {
    throw new ErrorDatos(
      res.status === 404 ? `No existe: ${url}` : `Error ${res.status} al leer ${url}`,
      res.status,
    )
  }
  try {
    return (await res.json()) as T
  } catch {
    throw new ErrorDatos(`Respuesta no válida (no es JSON): ${url}`)
  }
}

/** Directorio base (con barra final) de un manifiesto, a partir de su ruta relativa a /data. */
export function baseDeRuta(ruta: string): string {
  const limpia = ruta.replace(/^\/+/, '')
  const i = limpia.lastIndexOf('/')
  return `/data/${i >= 0 ? limpia.slice(0, i + 1) : ''}`
}

/** Resuelve un `archivo` del manifiesto (relativo al directorio del manifiesto) a URL absoluta. */
export function urlArchivo(base: string, archivo: string): string {
  return base + archivo.replace(/^\.?\/+/, '')
}

export function useIndice() {
  return useQuery({
    queryKey: ['indice'],
    queryFn: () => json<Indice>('/data/index.json'),
    staleTime: 30_000,
  })
}

export function useManifiesto(ruta: string | null) {
  return useQuery({
    queryKey: ['manifiesto', ruta],
    queryFn: () => json<Manifiesto>(`/data/${(ruta ?? '').replace(/^\/+/, '')}`),
    enabled: ruta != null,
    staleTime: 30_000,
  })
}

export function useGeojson(url: string | null) {
  return useQuery({
    queryKey: ['geojson', url],
    queryFn: () => json<FeatureCollection>(url ?? ''),
    enabled: url != null,
    staleTime: Infinity,
  })
}
