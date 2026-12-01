import { useQuery } from '@tanstack/react-query'
import type { ResultadoPatrones } from '../tipos/manifiesto.gen'
import type { ItemRevision } from '../tipos/patrones'
import { cicloDeRuta, tituloVentanaLegible } from './ciclos'
import { ErrorDatos, useIndice } from './datos'
import { pedir } from './etiquetado'

export const ATRIBUCION_ESRI = 'Imagen © Esri, Maxar, Earthstar Geographics'

export const TITULO_VENTANA: Record<string, string> = {
  catatumbo_a: 'Catatumbo A',
  catatumbo_b: 'Catatumbo B',
  putumayo_a: 'Putumayo A',
  control_a: 'Control A',
  narino_a: 'Nariño A',
  cauca_a: 'Cauca A',
  control_b: 'Control B',
  control_c: 'Control C',
}
/** Nombre corto de una ventana; para ids desconocidos se deriva del id («guaviare_a» → «Guaviare a») y las
 *  consultas siguen la regla común («ad_demo_catatumbo_a_1» → «Demostración · Catatumbo A · zona 1»). */
export const tituloVentana = (v: string) => {
  const conocido = TITULO_VENTANA[v]
  if (conocido) return conocido
  if (/^ad_/i.test(v)) return tituloVentanaLegible(v)
  const t = v.replace(/_/g, ' ').trim()
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : v
}

// ------------------------------------------------------------------ colores de los grupos
// Paleta distinta de la de las clases visuales (Okabe-Ito): los grupos son hallazgos del algoritmo
// y no deben confundirse con las clases que decide el humano.
const PALETA_GRUPOS = [
  '#8B5CF6',
  '#EC4899',
  '#3B82F6',
  '#84CC16',
  '#06B6D4',
  '#F43F5E',
  '#A78BFA',
  '#0EA5E9',
  '#D946EF',
  '#22C55E',
  '#EAB308',
  '#6366F1',
]
export const colorGrupo = (id: number) => PALETA_GRUPOS[(Math.max(1, id) - 1) % PALETA_GRUPOS.length] ?? '#8B5CF6'

/** Texto negro o blanco según la luminancia del fondo (contraste suficiente en ambos temas). */
export function textoSobre(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return lum > 0.6 ? '#0b1220' : '#ffffff'
}

/** Colores por familia de rasgos de textura (Okabe-Ito ampliada; seguros para daltonismo). */
export const COLOR_FAMILIA_TEXTURA: Record<string, string> = {
  color: '#0072B2',
  variacion: '#D55E00',
  glcm: '#E69F00',
  lbp: '#999999',
  fourier: '#009E73',
  copas: '#56B4E9',
  gabor: '#CC79A7',
}
export const NOMBRE_FAMILIA_TEXTURA: Record<string, string> = {
  color: 'Color',
  variacion: 'Variación y bordes',
  glcm: 'Textura GLCM',
  lbp: 'Patrones binarios locales',
  fourier: 'Fourier',
  copas: 'Copas y sombras',
  gabor: 'Gabor',
}

// ------------------------------------------------------------------ recortes de alta resolución
/** URL de un recorte con el contorno del lote dibujado (la clave solo se añade si hay una guardada). */
export function urlRecorte(ventana: string, objetoId: number, tam: number, clave: string | null, contorno = true): string {
  const p = new URLSearchParams({ contorno: contorno ? '1' : '0', tam: String(tam) })
  if (clave) p.set('k', clave)
  return `/api/crops/${encodeURIComponent(ventana)}/${objetoId}.jpg?${p}`
}

const yaPrecargadas = new Set<string>()
/** Precarga silenciosa: el navegador las deja en caché y el siguiente lote aparece sin espera. */
export function precargar(urls: string[]) {
  for (const u of urls) {
    if (yaPrecargadas.has(u)) continue
    yaPrecargadas.add(u)
    const img = new Image()
    img.decoding = 'async'
    img.src = u
  }
}

// ------------------------------------------------------------------ resultado del descubrimiento
export interface PatronesCargados {
  /** Ciclo de cuyo directorio se leyó (puede ser distinto del activo: los patrones dependen de la imagen, no de las etiquetas). */
  ciclo: string
  resultado: ResultadoPatrones
}

async function leer(ruta: string): Promise<ResultadoPatrones | null> {
  const url = `/data/${ruta.replace(/^\/+/, '')}`
  let res: Response
  try {
    res = await fetch(url, { cache: 'no-cache' })
  } catch {
    throw new ErrorDatos('No se pudo contactar el servidor de datos.')
  }
  if (res.status === 404) return null
  if (!res.ok) throw new ErrorDatos(`Error ${res.status} al leer ${url}`, res.status)
  return (await res.json()) as ResultadoPatrones
}

/** Resultado de patrones del ciclo activo; si ese ciclo no tiene, el de c0 (donde viven los objetos). */
export function useResultadoPatrones(ciclo: string | null) {
  const indice = useIndice()
  const declaradas = indice.data?.patrones ?? []
  return useQuery({
    queryKey: ['patrones', ciclo, declaradas.join('|')],
    enabled: indice.isSuccess && ciclo != null,
    staleTime: 30_000,
    retry: false,
    queryFn: async (): Promise<PatronesCargados | null> => {
      // Con índice, solo se piden rutas declaradas (probar una que no existe deja un 404 en la consola). Las rutas
      // adivinadas se usan únicamente si el índice no declara ninguna (servidores antiguos).
      const candidatos =
        declaradas.length > 0
          ? [...declaradas.filter((r) => cicloDeRuta(r) === ciclo), ...declaradas.filter((r) => cicloDeRuta(r) !== ciclo)]
          : [`${ciclo}/patrones/resumen.json`, 'c0/patrones/resumen.json']
      for (const ruta of [...new Set(candidatos)]) {
        const r = await leer(ruta)
        if (r) return { ciclo: cicloDeRuta(ruta), resultado: r }
      }
      return null
    },
  })
}

// ------------------------------------------------------------------ cola de revisión
export function pedirRaros(anotador: string, n: number): Promise<ItemRevision[]> {
  const p = new URLSearchParams({ anotador, n: String(n) })
  return pedir<ItemRevision[]>(`/api/patrones/raros?${p}`)
}

export const claveRevision = (i: { ventana: string; objeto_id: number }) => `${i.ventana}|${i.objeto_id}`

/** URLs que hay que precargar para decidir un lote: su recorte y las miniaturas de sus referencias. */
export function urlsDeItem(i: ItemRevision, clave: string | null): string[] {
  return [
    urlRecorte(i.ventana, i.objeto_id, 640, clave),
    ...i.referencias.map((r) => urlRecorte(r.ventana, r.objeto_id, 240, clave)),
  ]
}
