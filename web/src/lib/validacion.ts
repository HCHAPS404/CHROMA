import { useQuery } from '@tanstack/react-query'
import type { Alternativa, AucModelos, Binaria, EtiquetasValidacion, Externo, PanelValidacion, PruebaExterna, PuntoCurvaBinaria, RegionFuera } from '../tipos/validacion'
import { cicloDeRuta } from './ciclos'
import { useCorrida } from './corrida'
import { json } from './datos'
import { numero } from './formato'

/** Panel del ciclo activo si el índice lo declara; si no, el último declarado (o null si no hay ninguno). */
export function rutaValidacion(declaradas: string[], ciclo: string | null): string | null {
  return declaradas.find((r) => cicloDeRuta(r) === ciclo) ?? declaradas[declaradas.length - 1] ?? null
}

export function useValidacion() {
  const { indice, ciclo } = useCorrida()
  const ruta = rutaValidacion(indice.data?.validaciones ?? [], ciclo)
  const q = useQuery({
    queryKey: ['validacion', ruta],
    enabled: ruta != null,
    staleTime: 30_000,
    queryFn: () => json<PanelValidacion>(`/data/${(ruta ?? '').replace(/^\/+/, '')}`),
  })
  return { q, ruta, indiceListo: indice.isSuccess }
}

// ============================================================================ formato de nombres
const NOMBRES_ACENTUADOS: Record<string, string> = { narino: 'Nariño' }

/** «narino_a» → «Nariño A»; «catatumbo» → «Catatumbo». */
export function nombreVentana(id: string): string {
  const [base = id, ...resto] = id.split('_')
  const cabeza = NOMBRES_ACENTUADOS[base] ?? base.charAt(0).toUpperCase() + base.slice(1)
  const cola = resto.map((s) => (s.length === 1 ? s.toUpperCase() : s)).join(' ')
  return cola ? `${cabeza} ${cola}` : cabeza
}

export function mayuscula(s: string): string {
  return s.charAt(0).toLocaleUpperCase('es') + s.slice(1)
}

const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y'])

/** «helmut chaparro sandoval» → «Helmut Chaparro Sandoval». Las partículas intermedias quedan en minúscula. */
export function nombrePersona(nombre: string): string {
  return nombre
    .trim()
    .split(/\s+/)
    .map((palabra, i) => {
      const p = palabra.toLocaleLowerCase('es')
      if (i > 0 && PARTICULAS.has(p)) return p
      return p.split('-').map(mayuscula).join('-')
    })
    .join(' ')
}

export const NOMBRE_MODELO: Record<string, string> = { rf: 'Bosque aleatorio', xgb: 'XGBoost', ens: 'Ensamble' }

const p100 = (v: number, d = 1) => `${numero(v * 100, d)} %`
/** Número con decimales fijos («0,60», no «0,6»): las cifras de una misma frase quedan comparables. */
export const fijo = (v: number, d: number) => (Number.isFinite(v) ? v.toLocaleString('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—')
/** Diferencia con signo tipográfico: «+0,004», «−0,021». */
const conSigno = (v: number, d: number) => `${v < 0 ? '−' : '+'}${fijo(Math.abs(v), d)}`

// ============================================================================ escala de κ
export interface NivelKappa {
  nombre: string
  rango: string
}

/** Escala habitual de interpretación de κ (Landis y Koch). */
export function nivelKappa(k: number): NivelKappa {
  if (k < 0) return { nombre: 'inferior al azar', rango: 'menos de 0' }
  if (k < 0.2) return { nombre: 'leve', rango: 'menos de 0,2' }
  if (k < 0.4) return { nombre: 'aceptable (justo)', rango: '0,2–0,4' }
  if (k < 0.6) return { nombre: 'moderado', rango: '0,4–0,6' }
  if (k < 0.8) return { nombre: 'sustancial', rango: '0,6–0,8' }
  return { nombre: 'casi perfecto', rango: '0,8–1' }
}

// ============================================================================ análisis de la matriz de confusión
export interface Confusion {
  referencia: string
  predicha: string
  n: number
  /** Fracción de la fila (de los lotes leídos como `referencia`). */
  fraccionFila: number
}

export interface MetricasClase {
  clase: string
  n: number
  predichos: number
  exhaustividad: number | null
  precision: number | null
  f1: number | null
}

export interface AnalisisMatriz {
  total: number
  confusiones: Confusion[]
  porClase: MetricasClase[]
}

/** Deriva de la matriz (filas = referencia, columnas = predicción) las confusiones más frecuentes y las métricas por clase. */
export function analizarMatriz(clases: string[], matriz: number[][], cuantas = 3): AnalisisMatriz | null {
  const k = clases.length
  if (k === 0 || matriz.length < k) return null
  const celda = (i: number, j: number) => matriz[i]?.[j] ?? 0
  const sumaFila = clases.map((_, i) => clases.reduce((s, _c, j) => s + celda(i, j), 0))
  const sumaCol = clases.map((_, j) => clases.reduce((s, _c, i) => s + celda(i, j), 0))
  const total = sumaFila.reduce((a, b) => a + b, 0)
  if (total === 0) return null
  const confusiones: Confusion[] = []
  clases.forEach((ref, i) =>
    clases.forEach((pred, j) => {
      const n = celda(i, j)
      const fila = sumaFila[i] ?? 0
      if (i !== j && n > 0) confusiones.push({ referencia: ref, predicha: pred, n, fraccionFila: fila ? n / fila : 0 })
    }),
  )
  confusiones.sort((a, b) => b.n - a.n || b.fraccionFila - a.fraccionFila)
  const porClase: MetricasClase[] = clases.map((clase, i) => {
    const vp = celda(i, i)
    const n = sumaFila[i] ?? 0
    const predichos = sumaCol[i] ?? 0
    const exhaustividad = n ? vp / n : null
    const precision = predichos ? vp / predichos : null
    const f1 = exhaustividad != null && precision != null && exhaustividad + precision > 0 ? (2 * exhaustividad * precision) / (exhaustividad + precision) : null
    return { clase, n, predichos, exhaustividad, precision, f1 }
  })
  return { total, confusiones: confusiones.slice(0, cuantas), porClase }
}

// ============================================================================ veredictos de las alternativas
export type CategoriaVeredicto = 'referencia' | 'mejora' | 'equivalente' | 'sin_efecto' | 'descartada' | 'otro'

export const ETIQUETA_CATEGORIA: Record<CategoriaVeredicto, string> = {
  referencia: 'Referencia',
  mejora: 'Con mejora',
  equivalente: 'Equivalente',
  sin_efecto: 'Sin efecto',
  descartada: 'Descartada',
  otro: 'Sin clasificar',
}

/** Clasifica el veredicto libre del panel en una categoría fija. El orden de las pruebas importa. */
export function categoriaVeredicto(veredicto: string): CategoriaVeredicto {
  const t = veredicto.toLowerCase()
  if (/descartad|empeora|no coincide/.test(t)) return 'descartada'
  if (/sin efecto/.test(t)) return 'sin_efecto'
  if (/casi igual|equivalente/.test(t)) return 'equivalente'
  if (/mejor/.test(t)) return 'mejora'
  if (/^base\b|referencia/.test(t)) return 'referencia'
  return 'otro'
}

export function contarVeredictos(alternativas: Alternativa[]): Record<CategoriaVeredicto, number> {
  const c: Record<CategoriaVeredicto, number> = { referencia: 0, mejora: 0, equivalente: 0, sin_efecto: 0, descartada: 0, otro: 0 }
  for (const a of alternativas) c[categoriaVeredicto(a.veredicto)] += 1
  return c
}

/** «11 alternativas probadas: 4 descartadas, 1 sin efecto, 2 con mejora; además, 1 equivalente y 3 de referencia.» */
export function resumenAlternativas(alternativas: Alternativa[]): string {
  const c = contarVeredictos(alternativas)
  const pl = (k: number, uno: string, varios: string) => `${numero(k, 0)} ${k === 1 ? uno : varios}`
  const base = `${pl(alternativas.length, 'alternativa probada', 'alternativas probadas')}: ${pl(c.descartada, 'descartada', 'descartadas')}, ${numero(c.sin_efecto, 0)} sin efecto, ${numero(c.mejora, 0)} con mejora`
  const resto: string[] = []
  if (c.equivalente) resto.push(pl(c.equivalente, 'equivalente', 'equivalentes'))
  if (c.referencia) resto.push(`${numero(c.referencia, 0)} de referencia`)
  if (c.otro) resto.push(`${numero(c.otro, 0)} sin clasificar`)
  return resto.length ? `${base}; además, ${new Intl.ListFormat('es', { type: 'conjunction' }).format(resto)}.` : `${base}.`
}

// ============================================================================ frases de «Lectura» (salen de los números del panel)
/** Franja de ruido declarada en los límites del panel: diferencias de F1 menores no ordenan modelos. */
const UMBRAL_RUIDO_F1 = 0.05
/** Si el último tramo de la curva de aprendizaje cambia menos que esto, se considera aplanada. */
const UMBRAL_PLANO_AUC = 0.01

export function lecturaAcuerdo(e: EtiquetasValidacion): string[] {
  if (e.kappa == null) return ['No hay pares de doble lectura: el acuerdo entre personas no se puede medir en este panel.']
  const nivel = nivelKappa(e.kappa)
  let s = `κ = ${fijo(e.kappa, 2)} entre personas: acuerdo ${nivel.nombre} en la escala habitual (${nivel.rango})`
  if (e.acuerdo != null) s += `; coinciden en el ${p100(e.acuerdo)}${e.pares != null ? ` de los ${numero(e.pares, 0)} pares de lecturas` : ' de los pares'}`
  s += '.'
  const ks = (e.parejas ?? []).flatMap((p) => (p.kappa == null ? [] : [p.kappa]))
  if (ks.length > 1) s += ` Por pareja, κ va de ${fijo(Math.min(...ks), 2)} a ${fijo(Math.max(...ks), 2)}.`
  return [
    s,
    'Fija el techo del modelo porque la referencia son estas mismas lecturas: un modelo no puede coincidir con ellas más de lo que las personas coinciden entre sí.',
  ]
}

export function lecturaExterna(pe: PruebaExterna, kappaPersonas: number | null | undefined): string[] {
  const g = pe.global
  if (!g) return []
  const out: string[] = []
  if (g.exactitud != null && g.trivial != null) {
    const pts = (g.exactitud - g.trivial) * 100
    const igual = Math.abs(pts) < 0.05
    const relacion = igual ? 'iguala la trivial' : pts > 0 ? 'supera la trivial' : 'queda por debajo de la trivial'
    let s = `La exactitud global (${p100(g.exactitud)}) ${relacion} (${p100(g.trivial)})${igual ? '' : ` por ${numero(Math.abs(pts), 1)} puntos`}`
    const ventanas = Object.entries(pe.por_ventana ?? {}).filter(([, m]) => m.exactitud != null && m.trivial != null)
    if (ventanas.length > 0) {
      const superan = ventanas.filter(([, m]) => (m.exactitud ?? 0) > (m.trivial ?? 0))
      s += `; por ventana la supera en ${numero(superan.length, 0)} de ${numero(ventanas.length, 0)}`
      if (superan.length > 0 && superan.length < ventanas.length) s += ` (${superan.map(([id]) => nombreVentana(id)).join(', ')})`
    }
    out.push(`${s}.`)
  }
  if (g.kappa != null && kappaPersonas != null) {
    const d = g.kappa - kappaPersonas
    const relacion = Math.abs(d) < 0.005 ? 'iguala el' : d < 0 ? 'es menor que el' : 'es mayor que el'
    out.push(`El κ del modelo frente a la referencia (${fijo(g.kappa, 2)}) ${relacion} κ entre personas (${fijo(kappaPersonas, 2)}).`)
  }
  return out
}

export function lecturaErrores(a: AnalisisMatriz, nombreClase: (c: string) => string): string[] {
  const out: string[] = []
  const c = a.confusiones[0]
  if (c) out.push(`La confusión más frecuente es leído «${nombreClase(c.referencia)}», predicho «${nombreClase(c.predicha)}»: ${numero(c.n, 0)} lotes (${p100(c.fraccionFila, 0)} de la fila).`)
  const con = a.porClase.flatMap((m) => (m.exhaustividad == null ? [] : [{ clase: m.clase, n: m.n, v: m.exhaustividad }]))
  if (con.length > 1) {
    con.sort((x, y) => x.v - y.v)
    const min = con[0]
    const max = con[con.length - 1]
    if (min && max) out.push(`La exhaustividad por clase va de ${p100(min.v, 0)} («${nombreClase(min.clase)}», n = ${numero(min.n, 0)}) a ${p100(max.v, 0)} («${nombreClase(max.clase)}», n = ${numero(max.n, 0)}).`)
  }
  return out
}

export function lecturaRegion(rf: RegionFuera): string[] {
  const modelos = Object.entries(rf.modelos ?? {}).flatMap(([id, m]) => (m.f1_macro_medio == null ? [] : [{ id, m, f1: m.f1_macro_medio }]))
  modelos.sort((a, b) => b.f1 - a.f1)
  const mejor = modelos[0]
  if (!mejor) return []
  const nombre = (id: string) => NOMBRE_MODELO[id] ?? id
  const regiones = Object.values(mejor.m.por_region ?? {}).filter((r) => r.exactitud != null && r.trivial != null)
  const superan = regiones.filter((r) => (r.exactitud ?? 0) > (r.trivial ?? 0)).length
  let s = `Por F1 macro medio, el valor más alto es el de ${nombre(mejor.id)} (${fijo(mejor.f1, 3)})`
  if (regiones.length > 0) s += `; su exactitud supera la trivial en ${numero(superan, 0)} de ${numero(regiones.length, 0)} regiones`
  const out = [`${s}.`]
  const segundo = modelos[1]
  if (segundo) {
    const d = mejor.f1 - segundo.f1
    const cabeza = `La distancia al siguiente (${nombre(segundo.id)}, ${fijo(segundo.f1, 3)}) es ${fijo(d, 3)}`
    out.push(d < UMBRAL_RUIDO_F1 ? `${cabeza}: cabe dentro de la franja de ruido de ±0,05, así que no alcanza para ordenar los modelos.` : `${cabeza}: supera la franja de ruido de ±0,05.`)
  } else out.push('Diferencias de hasta ±0,05 en F1 entre corridas están dentro del ruido.')
  return out
}

export function lecturaTextura(b: Binaria, nombres: Partial<Record<keyof AucModelos, string>>): string[] {
  const claves: (keyof AucModelos)[] = ['estables_lr', 'xgb_todo', 'lr_todo']
  const medios = claves.flatMap((id) => {
    const v = b.auc_medio?.[id]
    return v == null ? [] : [{ id, v }]
  })
  medios.sort((x, y) => y.v - x.v)
  const mejor = medios[0]
  if (!mejor) return []
  const out = [`El AUC medio más alto es ${fijo(mejor.v, 2)} (${nombres[mejor.id] ?? mejor.id}).`]
  const regiones = Object.entries(b.auc_por_region ?? {}).flatMap(([r, m]) => {
    const v = m[mejor.id]
    return v == null ? [] : [{ r, v }]
  })
  if (regiones.length > 0) {
    const min = regiones.reduce((a, c) => (c.v < a.v ? c : a))
    const sobre = regiones.filter((x) => x.v > 0.5).length
    const d = min.v - 0.5
    const relacion = Math.abs(d) < 0.005 ? 'igual al azar (0,5)' : `${fijo(Math.abs(d), 2)} por ${d > 0 ? 'encima' : 'debajo'} del azar (0,5)`
    out.push(`Su mínimo por región es ${fijo(min.v, 2)} (${nombreVentana(min.r)}), ${relacion}; queda por encima de 0,5 en ${numero(sobre, 0)} de ${numero(regiones.length, 0)} regiones.`)
  }
  return out
}

export function lecturaCurva(curva: PuntoCurvaBinaria[]): string[] {
  const pts = curva.flatMap((c) => (c.auc == null ? [] : [{ n: c.n_lotes, auc: c.auc }]))
  const ultimo = pts[pts.length - 1]
  const penultimo = pts[pts.length - 2]
  if (!ultimo || !penultimo) return []
  const d = ultimo.auc - penultimo.auc
  const base = `De ${numero(penultimo.n, 0)} a ${numero(ultimo.n, 0)} lotes el AUC pasó de ${fijo(penultimo.auc, 3)} a ${fijo(ultimo.auc, 3)} (${conSigno(d, 3)})`
  if (Math.abs(d) < UMBRAL_PLANO_AUC) return [`${base}: la diferencia es menor que 0,01, la curva se aplanó. Con estos rasgos, añadir lotes del mismo tipo cambia poco el resultado.`]
  return [d > 0 ? `${base}: la curva sigue subiendo, más lotes todavía cambian el resultado.` : `${base}: la curva bajó en el último tramo.`]
}

export function lecturaExternoCrime(e: Externo): string[] {
  const out: string[] = []
  if (e.auc_agrupado != null) {
    const d = e.auc_agrupado - 0.5
    out.push(`Frente a nuestras etiquetas el AUC agrupado es ${fijo(e.auc_agrupado, 2)}, ${fijo(Math.abs(d), 2)} por ${d >= 0 ? 'encima' : 'debajo'} del azar (0,5).`)
  }
  const de = (rol: string) => Object.values(e.por_ventana ?? {}).flatMap((v) => (v.rol === rol && v.p_media != null ? [v.p_media] : []))
  const coca = de('coca')
  const control = de('control')
  if (coca.length > 0 && control.length > 0) {
    const c0 = Math.min(...coca)
    const c1 = Math.max(...coca)
    const k0 = Math.min(...control)
    const k1 = Math.max(...control)
    const solapan = c0 <= k1 && k0 <= c1
    out.push(
      `La probabilidad media que asigna va de ${fijo(c0, 2)} a ${fijo(c1, 2)} en las ventanas con coca en el censo y de ${fijo(k0, 2)} a ${fijo(k1, 2)} en los controles: los rangos ${solapan ? 'se solapan' : 'no se solapan'}.`,
    )
  }
  return out
}
