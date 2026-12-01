/* Tipos de la API de etiquetado (src/coca/etiquetado/rutas.py). Escritos a mano: no forman parte
   del manifiesto de las corridas. Si cambia el backend, actualizar aquí. */

export interface ClaseEtiqueta {
  id: string
  nombre: string
  tecla: string
  color: string
  descripcion: string
  pistas: string[]
}

export interface ConfigEtiquetado {
  ciclo: string
  clases: ClaseEtiqueta[]
  requiere_clave: boolean
  total_muestra: number
}

export interface ItemCola {
  ventana: string
  ciclo: string
  objeto_id: number
  /** [oeste, sur, este, norte] en WGS84 */
  bbox: number[]
  area_ha: number
  doble: boolean
  ya_etiquetado_por: number
}

export type Certeza = 'alta' | 'baja'

export interface EtiquetaEnvio {
  ventana: string
  objeto_id: number
  anotador: string
  clase: string
  certeza: Certeza
  segundos: number
  nota?: string | null
  fondo_fecha?: string | null
  /** «ciego» (por defecto en el servidor) o «revision» (con referencias a la vista). */
  modo?: 'ciego' | 'revision'
}

export interface ProgresoEtiquetado {
  total_muestra: number
  objetos_etiquetados: number
  etiquetas: number
  dobles_objetivo: number
  dobles_completos: number
  por_anotador: Record<string, number>
  /** `necesarias` y `lecturas` (cobertura del equipo en lecturas) existen desde la cola «doble». */
  por_ventana: Record<string, { muestra: number; etiquetados: number; necesarias?: number; lecturas?: number }>
  por_clase: Record<string, number>
  kappa: number | null
  acuerdo_observado: number | null
  pares_kappa: number
  segundos_medios: number | null
  /** Etiquetas de cada persona por ventana (clave en minúsculas). */
  por_anotador_ventana?: Record<string, Record<string, number>>
  /** κ de Cohen por cada pareja de anotadores sobre los lotes que ambos leyeron. */
  parejas?: { a: string; b: string; n: number; kappa: number | null; acuerdo: number | null }[]
  /** «doble»: cada lote necesita 2 lecturas de personas distintas (3 en el núcleo común) y el trabajo se reparte;
   *  «independiente»: cada persona lee toda la muestra por su cuenta; «unica»: reparto de trabajo (1 lectura por lote). */
  cola?: 'doble' | 'independiente' | 'unica' | string
  /** Cola «doble»: lecturas que necesita todo el equipo, las hechas (cada lote cuenta como máximo las suyas) y lotes completos. */
  lecturas_necesarias?: number
  lecturas_hechas?: number
  lotes_completos?: number
}

/* Guía visual de ejemplos por clase: runs/<ciclo>/guia_visual.json (lotes FUERA de la muestra a ciegas). */
export interface EjemploGuia {
  ventana: string
  objeto_id: number
}

export interface GuiaClase {
  lotes: EjemploGuia[]
  /** true: el ejemplo parece el patrón pero no está confirmado (p. ej. «textura fina») */
  orientativo: boolean
  pista: string
}

export type GuiaVisual = Record<string, GuiaClase>

/* Arbitraje: lotes en los que las lecturas a ciegas de distintas personas difirieron. */
export interface Discordante {
  ventana: string
  ciclo: string
  objeto_id: number
  /** [oeste, sur, este, norte] en WGS84 */
  bbox: number[]
  area_ha: number
  nucleo: boolean
  /** Clase leída a ciegas por cada anotador (id de clase). */
  lecturas: Record<string, string>
}

export interface ArbitrajeEnvio {
  ventana: string
  objeto_id: number
  clase: string
  por: string
  nota?: string
}
