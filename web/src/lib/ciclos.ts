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

/** Ciclos de consulta en vivo: «adhoc» (solo procesamiento) y «adhoc_<modelo>» (con un modelo congelado). */
export function esConsulta(ciclo: string): boolean {
  return /^adhoc(?:[_-]|$)/i.test(ciclo)
}

/** Ciclos del estudio: los numerados y reales (ni consultas ni sintéticos). */
export function esEstudio(ciclo: string): boolean {
  return /^c\d+$/i.test(ciclo)
}

/** «adhoc_v0» → «v0»; «adhoc» → null. */
function modeloDeConsulta(ciclo: string): string | null {
  const resto = ciclo.replace(/^adhoc[_-]*/i, '').replace(/[_-]*sint[eé]tico$/i, '')
  return resto ? resto.replace(/_/g, ' ') : null
}

/** Apellido y explicación de cada ciclo numerado del estudio. */
const CICLOS_ESTUDIO: Record<string, { nombre: string; descripcion: string }> = {
  '0': { nombre: 'Procesamiento', descripcion: 'Las etapas de procesamiento digital de imágenes, sin etiquetas.' },
  '1': { nombre: 'Modelos', descripcion: 'Clasificación de los lotes con la referencia humana.' },
}

/** Nombre legible de un ciclo: «c0» → «Ciclo 0 · Procesamiento»; «c1» → «Ciclo 1 · Modelos»;
 *  «adhoc» → «Consultas · procesamiento»; «adhoc_v0» → «Consultas · modelo v0»; «c1_sintetico» → «Ciclo 1 · sintético». */
export function nombreCiclo(ciclo: string): string {
  if (esConsulta(ciclo)) {
    const modelo = modeloDeConsulta(ciclo)
    return `Consultas · ${modelo ? `modelo ${modelo}` : 'procesamiento'}${esSintetico(ciclo) ? ' · sintético' : ''}`
  }
  const m = /^c(\d+)(.*)$/i.exec(ciclo)
  if (!m) return ciclo
  if (esSintetico(ciclo)) return `Ciclo ${m[1]} · sintético`
  const resto = (m[2] ?? '').replace(/^[_-]+/, '').replace(/_/g, ' ')
  const extra = resto || CICLOS_ESTUDIO[m[1] ?? '']?.nombre || ''
  return `Ciclo ${m[1]}${extra ? ` · ${extra}` : ''}`
}

/** «Ciclo 1», sin el apellido («Modelos»): para títulos que ya dicen de qué pestaña se trata. */
export function nombreCicloCorto(ciclo: string): string {
  const m = /^c(\d+)/i.exec(ciclo)
  if (m) return `Ciclo ${m[1]}${esSintetico(ciclo) ? ' · sintético' : ''}`
  return nombreCiclo(ciclo)
}

/** Una línea que explica el ciclo (para listas y ayudas). Cadena vacía si no se conoce. */
export function descripcionCiclo(ciclo: string): string {
  if (esSintetico(ciclo)) return 'Etiquetas sintéticas: solo prueba la mecánica; sus números no se reportan.'
  if (esConsulta(ciclo)) {
    const modelo = modeloDeConsulta(ciclo)
    return modelo
      ? `Análisis en vivo de una coordenada con el modelo congelado ${modelo}.`
      : 'Análisis en vivo de una coordenada: solo las etapas de procesamiento.'
  }
  const m = /^c(\d+)$/i.exec(ciclo)
  return CICLOS_ESTUDIO[m?.[1] ?? '']?.descripcion ?? ''
}

/** Orden del selector: numerados del mayor al menor (Ciclo 1, Ciclo 0), consultas y, al final, los sintéticos. */
function rangoCiclo(ciclo: string): [number, number] {
  const n = Number(/^c(\d+)/i.exec(ciclo)?.[1] ?? 0)
  if (esSintetico(ciclo)) return [3, -n]
  if (esConsulta(ciclo)) return [1, modeloDeConsulta(ciclo) ? 1 : 0]
  if (/^c\d+/i.test(ciclo)) return [0, -n]
  return [2, 0]
}

export interface InfoCiclo {
  ciclo: string
  sintetico: boolean
  /** Fecha de creación más reciente entre sus corridas (ISO). */
  creado: string
  corridas: EntradaIndice[]
}

/** Ciclos del índice en el orden del selector (ver `rangoCiclo`). */
export function ciclos(corridas: EntradaIndice[]): InfoCiclo[] {
  const mapa = new Map<string, InfoCiclo>()
  for (const c of corridas) {
    const id = cicloDeRuta(c.ruta)
    const info = mapa.get(id) ?? { ciclo: id, sintetico: esSintetico(id), creado: '', corridas: [] }
    info.corridas.push(c)
    if (c.creado > info.creado) info.creado = c.creado
    mapa.set(id, info)
  }
  return [...mapa.values()].sort((a, b) => {
    const [ga, na] = rangoCiclo(a.ciclo)
    const [gb, nb] = rangoCiclo(b.ciclo)
    return ga - gb || na - nb || a.ciclo.localeCompare(b.ciclo)
  })
}

/** Ciclo por defecto: «c1» si existe; si no, el primer ciclo del estudio, y solo después consultas o sintéticos. */
export function cicloPorDefecto(lista: InfoCiclo[]): InfoCiclo | undefined {
  return (
    lista.find((c) => c.ciclo === 'c1') ??
    lista.find((c) => !c.sintetico && !esConsulta(c.ciclo)) ??
    lista.find((c) => !c.sintetico) ??
    lista[0]
  )
}

/** Corrida de `ciclo` para la ventana `ventana` si existe; si no, la primera del ciclo. */
export function corridaEnCiclo(info: InfoCiclo, ventana: string | null): EntradaIndice | undefined {
  return info.corridas.find((c) => c.ventana === ventana) ?? info.corridas[0]
}

// ------------------------------------------------------------------ nombres de las ventanas de consulta
const LUGAR_CON_TILDE: Record<string, string> = {
  narino: 'Nariño',
  bolivar: 'Bolívar',
  caqueta: 'Caquetá',
  choco: 'Chocó',
  cordoba: 'Córdoba',
  guainia: 'Guainía',
  vaupes: 'Vaupés',
  tibu: 'Tibú',
}
const CONECTORES = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y'])

/** «catatumbo a» → «Catatumbo A»; «valle del guamuez» → «Valle del Guamuez»; «narino a» → «Nariño A». */
function nombreLugar(palabras: string[]): string {
  return palabras
    .map((p, i) => {
      const min = p.toLowerCase()
      const conTilde = LUGAR_CON_TILDE[min]
      if (conTilde) return conTilde
      if (i > 0 && CONECTORES.has(min)) return min
      if (i > 0 && /^[a-z]$/.test(min)) return min.toUpperCase()
      return min.charAt(0).toUpperCase() + min.slice(1)
    })
    .join(' ')
}

/** Título de una ventana de consulta a partir de su id: «ad_demo_catatumbo_a_1» → «Demostración · Catatumbo A · zona 1»;
 *  «ad_prueba_valle_del_guamuez» → «Consulta · Prueba Valle del Guamuez». */
function tituloConsulta(id: string): string {
  const palabras = id.replace(/^ad_+/i, '').split(/[_\s]+/).filter(Boolean)
  const demo = palabras[0]?.toLowerCase() === 'demo'
  if (demo) palabras.shift()
  const ultimo = palabras[palabras.length - 1]
  const zona = palabras.length > 1 && ultimo && /^\d+$/.test(ultimo) ? palabras.pop() : undefined
  return [demo ? 'Demostración' : 'Consulta', nombreLugar(palabras), zona ? `zona ${Number(zona)}` : ''].filter(Boolean).join(' · ')
}

/** Título con que se muestra una ventana. Las del estudio conservan el del índice. Las de consulta («ad_*») cuyo título
 *  es el automático («Consulta — demo catatumbo a 1») se renombran a partir del id; un título puesto a mano se respeta. */
export function tituloVentanaLegible(nombre: string, titulo?: string | null): string {
  if (!/^ad_/i.test(nombre)) return titulo || nombre
  const limpio = (t: string) => t.toLowerCase().replace(/[^a-z0-9áéíóúüñ]+/g, ' ').trim()
  const automatico = limpio(`consulta ${nombre.replace(/^ad_+/i, '')}`)
  if (titulo && limpio(titulo) !== automatico) return titulo
  return tituloConsulta(nombre)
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
