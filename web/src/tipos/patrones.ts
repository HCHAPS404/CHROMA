/* Tipos de la API de patrones (src/coca/etiquetado/patrones_rutas.py). Escritos a mano: no forman parte
   del manifiesto de las corridas. Si cambia el backend, actualizar aquí. */

export interface ReferenciaPatron {
  grupo: number
  ventana: string
  objeto_id: number
  /** Clase visual asignada al grupo del prototipo (por mayoría humana), si ya existe. */
  clase_asignada: string | null
}

/** Un patrón raro pendiente de revisión humana, con los prototipos contra los que se compara. */
export interface ItemRevision {
  ventana: string
  objeto_id: number
  /** [oeste, sur, este, norte] en WGS84 */
  bbox: number[]
  area_ha: number
  grupo: number
  grupo_vecino: number
  /** Distancia al centro de su grupo relativa a la mediana del grupo (1 = típico). */
  rareza: number
  motivo: 'lejos de su grupo' | 'entre dos grupos' | string
  clase_auto: string | null
  /** 3 prototipos del grupo del lote y 3 del grupo vecino, en ese orden. */
  referencias: ReferenciaPatron[]
}
