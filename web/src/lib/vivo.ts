import { useQuery } from '@tanstack/react-query'
import { ErrorDatos } from './datos'
import { pedir } from './etiquetado'

const API = '/api/vivo'

export interface ZonaVivo {
  nombre: string
  titulo: string
  ventana_origen: string
  lon: number
  lat: number
  km: number
  /** Ventana y ciclo de la corrida ya calculada. */
  ventana: string
  ciclo: string
}

export interface PeticionVivo {
  lon: number
  lat: number
  km: number
  nombre: string
  sin_cache?: boolean
}

export interface TrabajoVivo {
  estado: 'inactivo' | 'corriendo' | 'listo' | 'error'
  /** Índice del paso en curso; vale `pasos.length` al terminar. */
  paso?: number
  registro?: string[]
  segundos?: number
  peticion?: PeticionVivo
  ventana?: string
  resultado?: { ciclo: string; ventana: string }
  error?: string
}

export interface EstadoVivo {
  /** `false` en la versión en la nube: allí no se puede lanzar el análisis. */
  disponible: boolean
  zonas: ZonaVivo[]
  pasos: string[]
  km_max: number
  trabajo: TrabajoVivo
}

/** Estado de la demostración en vivo. Mientras hay un análisis en curso se consulta cada 2 s. */
export function useEstadoVivo() {
  return useQuery({
    queryKey: ['vivo', 'estado'],
    queryFn: () => pedir<EstadoVivo>(`${API}/estado`),
    staleTime: 0,
    refetchInterval: (q) => (q.state.data?.trabajo.estado === 'corriendo' ? 2000 : false),
  })
}

/** Lanza el análisis. Los errores llegan como ErrorDatos con `estado` 401, 409 o 422 y un mensaje legible. */
export async function lanzarAnalisis(p: PeticionVivo, clave: string | null): Promise<{ ok: boolean; ventana: string }> {
  const cabeceras: Record<string, string> = { 'Content-Type': 'application/json' }
  if (clave) cabeceras['X-Clave'] = clave
  let res: Response
  try {
    res = await fetch(`${API}/analizar`, { method: 'POST', cache: 'no-cache', headers: cabeceras, body: JSON.stringify(p) })
  } catch {
    throw new ErrorDatos('Sin conexión con el servidor.')
  }
  if (!res.ok) {
    // `detail` es un texto (errores propios) o una lista de errores de validación del esquema
    let detalle = ''
    try {
      const cuerpo = (await res.json()) as { detail?: unknown }
      if (typeof cuerpo.detail === 'string') detalle = cuerpo.detail
      else if (Array.isArray(cuerpo.detail))
        detalle = cuerpo.detail
          .map((d) => (d && typeof d === 'object' && typeof (d as { msg?: unknown }).msg === 'string' ? (d as { msg: string }).msg : ''))
          .filter(Boolean)
          .join(' · ')
    } catch {
      /* cuerpo sin JSON */
    }
    throw new ErrorDatos(detalle || `Error ${res.status} al lanzar el análisis`, res.status)
  }
  return (await res.json()) as { ok: boolean; ventana: string }
}

export interface ResumenAnalisis {
  lotes?: number | null
  area_ha?: number | null
  lotes_por_clase?: Record<string, number> | null
  top_prob_textura_fina?: { objeto_id: number; prob: number; area_ha: number }[] | null
  total_s?: number | null
  aviso?: string | null
}

/** Cifras de una corrida de consulta (`resumen_analisis.json`). `null` si la corrida no lo tiene. Solo se pide
 *  cuando la corrida figura en el índice (`habilitado`): pedir una que no existe deja un 404 en la consola. */
export function useResumenAnalisis(ciclo: string, ventana: string, habilitado: boolean) {
  return useQuery({
    queryKey: ['vivo', 'resumen', ciclo, ventana],
    enabled: habilitado,
    staleTime: 30_000,
    retry: false,
    queryFn: async (): Promise<ResumenAnalisis | null> => {
      let res: Response
      try {
        res = await fetch(`/data/${ciclo}/${ventana}/resumen_analisis.json`, { cache: 'no-cache' })
      } catch {
        return null
      }
      if (!res.ok) return null
      try {
        return (await res.json()) as ResumenAnalisis
      } catch {
        return null
      }
    },
  })
}

/** Límites de la coordenada que también valida el servidor (Colombia continental e insular). */
export const LIMITES_VIVO = { lon: [-82, -66], lat: [-5, 13], kmMin: 0.5 } as const

/** Orden equivalente de consola. */
export function ordenConsola(p: { lon: number; lat: number; km: number; nombre: string }): string {
  return `coca analizar --lon ${p.lon} --lat ${p.lat} --km ${p.km} --nombre "${p.nombre}"`
}
