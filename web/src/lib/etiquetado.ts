import { useQuery } from '@tanstack/react-query'
import type {
  ArbitrajeEnvio,
  ConfigEtiquetado,
  Discordante,
  EtiquetaEnvio,
  GuiaVisual,
  ItemCola,
  ProgresoEtiquetado,
} from '../tipos/etiquetado'
import { ErrorDatos } from './datos'

const API = '/api/etiquetado'

export const claveItem = (i: { ventana: string; objeto_id: number }) => `${i.ventana}|${i.objeto_id}`

export async function pedir<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, { cache: 'no-cache', ...init })
  } catch {
    throw new ErrorDatos('Sin conexión con el servidor de etiquetado.')
  }
  if (!res.ok) {
    let detalle = ''
    try {
      const cuerpo = (await res.json()) as { detail?: unknown }
      if (typeof cuerpo.detail === 'string') detalle = cuerpo.detail
    } catch {
      /* cuerpo sin JSON */
    }
    throw new ErrorDatos(detalle || `Error ${res.status} en ${url}`, res.status)
  }
  return (await res.json()) as T
}

function cabeceras(clave: string | null): HeadersInit {
  const h: Record<string, string> = { 'Content-Type': 'application/json' }
  if (clave) h['X-Clave'] = clave
  return h
}

export function pedirSiguientes(anotador: string, n: number): Promise<ItemCola[]> {
  const p = new URLSearchParams({ anotador, n: String(n) })
  return pedir<ItemCola[]>(`${API}/siguientes?${p}`)
}

export function enviarEtiqueta(e: EtiquetaEnvio, clave: string | null): Promise<unknown> {
  return pedir(`${API}/etiqueta`, { method: 'POST', headers: cabeceras(clave), body: JSON.stringify(e) })
}

export function borrarEtiqueta(
  e: { ventana: string; objeto_id: number; anotador: string; modo?: 'ciego' | 'revision' },
  clave: string | null,
): Promise<unknown> {
  const p = new URLSearchParams({ ventana: e.ventana, objeto_id: String(e.objeto_id), anotador: e.anotador })
  if (e.modo && e.modo !== 'ciego') p.set('modo', e.modo)
  return pedir(`${API}/etiqueta?${p}`, { method: 'DELETE', headers: cabeceras(clave) })
}

export function pedirDiscordantes(n: number, clave: string | null, ventana?: string): Promise<Discordante[]> {
  const p = new URLSearchParams({ n: String(n) })
  if (ventana) p.set('ventana', ventana)
  return pedir<Discordante[]>(`${API}/discordantes?${p}`, { headers: cabeceras(clave) })
}

export function enviarArbitraje(e: ArbitrajeEnvio, clave: string | null): Promise<unknown> {
  return pedir(`${API}/arbitraje`, { method: 'POST', headers: cabeceras(clave), body: JSON.stringify(e) })
}

export function useConfigEtiquetado() {
  return useQuery({
    queryKey: ['etiquetado', 'config'],
    queryFn: () => pedir<ConfigEtiquetado>(`${API}/config`),
    staleTime: Infinity,
  })
}

/** Ejemplos reales por clase (runs/<ciclo>/guia_visual.json). `null` si la corrida no la tiene. */
export function useGuiaVisual(ciclo: string | undefined) {
  return useQuery({
    queryKey: ['etiquetado', 'guia', ciclo],
    enabled: !!ciclo,
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<GuiaVisual | null> => {
      let res: Response
      try {
        res = await fetch(`/data/${ciclo}/guia_visual.json`, { cache: 'no-cache' })
      } catch {
        throw new ErrorDatos('No se pudo contactar el servidor de datos.')
      }
      if (res.status === 404) return null
      if (!res.ok) throw new ErrorDatos(`Error ${res.status} al leer la guía visual`, res.status)
      return (await res.json()) as GuiaVisual
    },
  })
}

export function useProgreso() {
  return useQuery({
    queryKey: ['etiquetado', 'progreso'],
    queryFn: () => pedir<ProgresoEtiquetado>(`${API}/progreso`),
    refetchInterval: 20_000,
    staleTime: 5_000,
  })
}

/** Bbox ampliado alrededor de un objeto: ~3× su tamaño y al menos `minimoM` metros de lado. */
export function encuadreObjeto(bbox: number[], factor = 3, minimoM = 600): [[number, number], [number, number]] {
  const [o = 0, s = 0, e = 0, n = 0] = bbox
  const cx = (o + e) / 2
  const cy = (s + n) / 2
  const mLat = 111_320
  const mLon = 111_320 * Math.cos((cy * Math.PI) / 180)
  const anchoM = Math.max((e - o) * mLon * factor, minimoM)
  const altoM = Math.max((n - s) * mLat * factor, minimoM)
  const lado = Math.max(anchoM, altoM)
  const dx = lado / 2 / mLon
  const dy = lado / 2 / mLat
  return [
    [cx - dx, cy - dy],
    [cx + dx, cy + dy],
  ]
}
