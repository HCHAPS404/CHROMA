/* Tipos del panel de validación (<ciclo>/panel_validacion.json). Escritos a mano: no forman parte del esquema
   Pydantic del manifiesto. Los campos que pueden faltar o venir nulos se declaran opcionales y anulables. */

export interface IntervaloMetricas {
  f1_macro?: [number, number] | null
  f1_coca?: [number, number] | null
}

export interface ParAnotadores {
  a: string
  b: string
  n: number
  kappa?: number | null
  acuerdo?: number | null
}

export interface EtiquetasValidacion {
  lecturas: number
  arbitrajes?: number | null
  lotes: number
  por_anotador?: Record<string, number> | null
  kappa?: number | null
  acuerdo?: number | null
  pares?: number | null
  parejas?: ParAnotadores[] | null
}

export interface ModeloCongelado {
  nombre?: string | null
  creado?: string | null
  ventanas_entrenamiento?: string[] | null
  n_etiquetas?: number | null
  n_lotes?: number | null
  clases?: string[] | null
  n_rasgos?: number | null
  modelo?: string | null
  cv_bloques_f1_macro?: number | null
  por_clase?: Record<string, number> | null
}

export interface MetricasGlobales {
  n: number
  f1_macro?: number | null
  exactitud?: number | null
  kappa?: number | null
  /** Exactitud de predecir siempre la clase más frecuente. */
  trivial?: number | null
  ic95?: IntervaloMetricas | null
  f1_por_clase?: Record<string, number | null> | null
  ponderadas?: { exactitud?: number | null; f1_macro?: number | null } | null
}

export interface MetricasRegion {
  n: number
  f1_macro?: number | null
  exactitud?: number | null
  trivial?: number | null
}

export interface ControlExterno {
  n: number
  humano_fina?: number | null
  modelo_fina?: number | null
  falsas_alarmas?: number | null
}

export interface PrecisionTop {
  k: number
  precision?: number | null
  base?: number | null
  mejora?: number | null
}

export interface PruebaExterna {
  modelo?: ModeloCongelado | null
  n_etiquetas?: number | null
  ventanas?: string[] | null
  global?: MetricasGlobales | null
  por_ventana?: Record<string, MetricasRegion> | null
  clases?: string[] | null
  matriz?: number[][] | null
  control?: ControlExterno | null
  precision_top?: PrecisionTop[] | null
}

export interface ModeloRegionFuera {
  f1_macro_medio?: number | null
  agrupado?: { f1_macro?: number | null; exactitud?: number | null; kappa?: number | null; n?: number | null } | null
  por_region?: Record<string, MetricasRegion> | null
}

export interface RegionFuera {
  regiones?: string[] | null
  modelos?: Record<string, ModeloRegionFuera> | null
}

export interface AucModelos {
  estables_lr?: number | null
  xgb_todo?: number | null
  lr_todo?: number | null
}

export interface PuntoCurvaBinaria {
  fraccion?: number | null
  n_lotes: number
  auc?: number | null
}

export interface Binaria {
  n_lotes?: number | null
  n_rasgos?: number | null
  prevalencia?: number | null
  auc_por_region?: Record<string, AucModelos> | null
  auc_medio?: AucModelos | null
  rasgos_estables?: Record<string, number> | null
  curva_aprendizaje?: PuntoCurvaBinaria[] | null
}

export interface VentanaExterna {
  rol?: string | null
  p_media?: number | null
  frac_pcca?: number | null
  n?: number | null
}

export interface Externo {
  nombre?: string | null
  exactitud_cv?: number | null
  f1_macro_cv?: number | null
  por_ventana?: Record<string, VentanaExterna> | null
  auc_agrupado?: number | null
}

export interface Alternativa {
  id: string
  nombre: string
  familia: string
  resultado: string
  veredicto: string
  detalle?: string | null
}

export interface PanelValidacion {
  generado: string
  ciclo?: string | null
  etiquetas?: EtiquetasValidacion | null
  prueba_externa?: PruebaExterna | null
  region_fuera?: RegionFuera | null
  binaria?: Binaria | null
  externo?: Externo | null
  anidada?: unknown
  alternativas?: Alternativa[] | null
  limites?: string[] | null
}
