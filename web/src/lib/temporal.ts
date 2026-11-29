import { useQueries } from '@tanstack/react-query'
import type { LineaTiempo } from '../tipos/temporal'
import { ErrorDatos, baseDeRuta } from './datos'

async function leer(ruta: string): Promise<LineaTiempo> {
  const url = `/data/${ruta.replace(/^\/+/, '')}`
  let res: Response
  try {
    res = await fetch(url, { cache: 'no-cache' })
  } catch {
    throw new ErrorDatos('No se pudo contactar el servidor de datos.')
  }
  if (!res.ok) throw new ErrorDatos(res.status === 404 ? `No existe: ${url}` : `Error ${res.status} al leer ${url}`, res.status)
  return (await res.json()) as LineaTiempo
}

export interface EntradaLinea {
  ruta: string
  base: string
  linea: LineaTiempo
}

/** Todas las líneas de tiempo del índice (son pocas y livianas), regiones primero. */
export function useLineas(rutas: string[]) {
  const consultas = useQueries({
    queries: rutas.map((ruta) => ({
      queryKey: ['linea', ruta],
      queryFn: () => leer(ruta),
      staleTime: 60_000,
    })),
  })
  const listas: EntradaLinea[] = []
  consultas.forEach((q, i) => {
    const ruta = rutas[i]
    if (q.data && ruta) listas.push({ ruta, base: baseDeRuta(ruta), linea: q.data })
  })
  listas.sort((a, b) =>
    a.linea.escala === b.linea.escala ? a.linea.titulo.localeCompare(b.linea.titulo, 'es') : a.linea.escala === 'region' ? -1 : 1,
  )
  return {
    lineas: listas,
    cargando: consultas.some((q) => q.isPending),
    error: consultas.find((q) => q.isError)?.error ?? null,
    reintentar: () => consultas.forEach((q) => void q.refetch()),
  }
}

/** Línea por defecto: la región que contiene la ventana activa; si no, la línea de esa ventana; si no, la primera. */
export function lineaPorDefecto(lineas: EntradaLinea[], ventana: string | null): EntradaLinea | undefined {
  if (ventana) {
    const region = lineas.find((l) => l.linea.escala === 'region' && (l.linea.ventanas ?? []).includes(ventana))
    if (region) return region
    const propia = lineas.find((l) => l.linea.escala === 'ventana' && (l.linea.ventanas ?? []).includes(ventana))
    if (propia) return propia
  }
  return lineas[0]
}

/** Esquinas en el formato de MapLibre (sup-izq, sup-der, inf-der, inf-izq). */
export function esquinas(l: { esquinas_wgs84: number[][] }) {
  return l.esquinas_wgs84.map((p) => [p[0] ?? 0, p[1] ?? 0] as [number, number]) as [
    [number, number],
    [number, number],
    [number, number],
    [number, number],
  ]
}
