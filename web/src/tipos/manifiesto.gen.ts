/* Generado por scripts/tipos.mjs desde manifiesto.schema.json — no editar a mano. */

export type VersionEsquema = '1'
export type Ciclo = string
export type Presupuesto = string
export type Creado = string
export type DuracionTotalS = number
export type Nombre = string
export type Titulo = string
export type Region = string
export type Rol = 'coca' | 'control'
export type Lon = number
export type Lat = number
export type Km = number
export type Anio = number
export type Epsg = number
/**
 * Columnas (píxeles)
 */
export type Ancho = number
/**
 * Filas (píxeles)
 */
export type Alto = number
export type ResolucionM = number
/**
 * Afín GDAL [a, b, c, d, e, f] en la proyección UTM
 */
export type Transform = number[]
/**
 * Cuatro esquinas [lon, lat] en orden: sup-izq, sup-der, inf-der, inf-izq
 */
export type EsquinasWgs84 = number[][]
/**
 * [oeste, sur, este, norte]
 */
export type BboxWgs84 = number[]
export type Id = string
export type Orden = number
export type Titulo1 = string
export type Grupo =
  'adquisicion' | 'realce' | 'indices' | 'segmentacion' | 'objetos' | 'frecuencia' | 'modelo' | 'salida'
export type TemaTemario = string
/**
 * Semanas del temario que aplica
 */
export type Semana = number[]
export type Descripcion = string
/**
 * Expresión en texto plano / LaTeX ligero
 */
export type Formula = string | null
export type Id1 = string
export type Titulo2 = string
/**
 * Ruta relativa al directorio de la corrida (PNG)
 */
export type Archivo = string
export type Rol1 = 'entrada' | 'salida' | 'figura'
export type Descripcion1 = string | null
export type Vistas = Vista[]
export type Etiqueta = string
export type Bordes = number[]
export type Conteos = number[]
export type Umbral = number | null
export type UmbralEtiqueta = string | null
export type Histogramas = Histograma[]
export type DuracionS = number
export type Etapas = Etapa[]
export type Id2 = string
export type Titulo3 = string
export type Grupo1 = 'base' | 'indices' | 'terreno' | 'patron' | 'contexto' | 'control'
/**
 * PNG RGBA alineado con esquinas_wgs84 de la ventana
 */
export type Archivo1 = string
export type Tipo = 'continua' | 'categorica'
export type Titulo4 = string
export type Unidad = string | null
export type Minimo = number | null
export type Maximo = number | null
/**
 * Rampa (continua), de mínimo a máximo
 */
export type Colores = string[]
export type Valor = number | string
export type Color = string
export type Etiqueta1 = string
/**
 * Clases (categórica)
 */
export type Entradas = EntradaLeyenda[]
export type Descripcion2 = string | null
export type Opacidad = number
export type Visible = boolean
export type Capas = CapaRaster[]
export type Id3 = string
export type Titulo5 = string
export type Grupo2 = 'objetos' | 'patron' | 'nucleos' | 'predios'
/**
 * GeoJSON en EPSG:4326
 */
export type Archivo2 = string
export type Geometria = 'poligono' | 'punto'
export type Id4 = string
export type Titulo6 = string
export type Tipo1 = 'numero' | 'texto' | 'categoria'
export type Unidad1 = string | null
export type Decimales = number
export type Campos = CampoVector[]
export type CampoColor = string | null
export type Descripcion3 = string | null
export type Visible1 = boolean
export type Vectores = CapaVector[]
export type Id5 = string
export type Titulo7 = string
export type Valor1 = number | string
export type Unidad2 = string | null
export type Nota = string | null
export type Cifras = Cifra[]
export type Advertencias = string[]
export type Fuentes = string[]
export type Ciclo1 = string
export type Ventana1 = string
export type Titulo8 = string
export type Creado1 = string
/**
 * Ruta relativa a /data del manifest.json
 */
export type Ruta = string
export type Corridas = EntradaIndice[]
/**
 * Rutas (relativas a /data) de resultados de modelos: <ciclo>/modelos/resultado.json
 */
export type Modelos = string[]
/**
 * Rutas (relativas a /data) de líneas de tiempo: temporal/<id>/linea.json
 */
export type Temporales = string[]
/**
 * Rutas (relativas a /data) de resultados de patrones: <ciclo>/patrones/resumen.json
 */
export type Patrones = string[]
/**
 * Rutas (relativas a /data) del panel de validación: <ciclo>/panel_validacion.json
 */
export type Validaciones = string[]
export type Familia = string
export type Modo = 'sin' | 'solo' | 'todas'
export type F1Macro = number
export type F1Coca = number | null
export type Ventana2 = string
export type Titulo9 = string
export type Rol2 = string
/**
 * Área de referencia «coca» estimada con el diseño muestral
 */
export type Ha = number
export type Ic95 = number[]
export type Ee = number
export type N = number
/**
 * Área que el mapa clasifica como coca (sin corregir)
 */
export type HaMapa = number
export type Rango = string
export type N1 = number
export type Exactitud = number
export type F1Coca1 = number | null
export type Entrena = string
export type Prueba = string
export type NPrueba = number
export type Exactitud1 = number
export type F1Macro1 = number
export type Kappa = number
export type F1Coca2 = number | null
export type PrecisionCoca = number | null
export type ExhaustividadCoca = number | null
export type IouCoca = number | null
export type DiceCoca = number | null
export type Ece = number | null
export type Id6 = string
export type Enunciado = string
export type Resultado = 'se_sostiene' | 'no_se_sostiene' | 'no_concluyente'
export type Evidencia = string
export type Rasgo = string
export type Familia1 = string
export type Valor2 = number
export type Confianza = number
export type Exactitud2 = number
export type N2 = number
export type Umbral1 = number
export type Cobertura = number
export type Exactitud3 = number
export type X = number
export type Y = number
export type YLo = number | null
export type YHi = number | null
export type Id7 = string
export type Nombre1 = string
export type Descripcion4 = string
/**
 * Filas = referencia, columnas = predicción, en el orden de `clases`
 */
export type Matriz = number[][]
export type Ciclo2 = string
export type Creado2 = string
/**
 * True si las etiquetas son sintéticas (solo prueba de mecánica)
 */
export type Sintetico = boolean
export type NEtiquetas = number
export type NObjetos = number
export type Clases = string[]
export type KappaAnotadores = number | null
export type MejorModelo = string
export type Temperatura = number
export type UmbralIncierto = number
export type Modelos1 = ResultadoModelo[]
export type Generalizacion1 = Generalizacion[]
export type Ablacion1 = Ablacion[]
export type CurvaAprendizaje = PuntoCurva[]
export type PorTamano = FilaTamano[]
export type CalibracionAntes = PuntoCalibracion[]
export type CalibracionDespues = PuntoCalibracion[]
export type Cobertura1 = PuntoCobertura[]
export type Importancias = Importancia[]
export type Areas = AreaVentana[]
export type Hipotesis1 = Hipotesis[]
export type Advertencias1 = string[]
export type Anio1 = number
/**
 * PNG del compuesto anual (mismo estiramiento en todos los años)
 */
export type Color1 = string
/**
 * PNG RGBA: pérdida de bosque de ese año (Hansen)
 */
export type Perdida = string | null
/**
 * PNG RGBA: cambio del embedding frente al año anterior
 */
export type Cambio = string | null
export type HaPerdida = number
export type NdviMedio = number | null
export type CambioMedio = number | null
export type Escenas = number
/**
 * Fracción de píxeles con dato válido en el compuesto
 */
export type Cobertura2 = number
/**
 * False si hay pocas escenas o cobertura < 90 %
 */
export type Confiable = boolean
export type Anio2 = number
export type Ha1 = number
export type Fuente = string
export type Id8 = string
export type Titulo10 = string
export type Escala = 'ventana' | 'region'
export type ResolucionM1 = number
export type EsquinasWgs841 = number[][]
export type BboxWgs841 = number[]
export type Anios = number[]
export type Fotogramas = Fotograma[]
export type HaBosque2000 = number
export type MunicipioCenso = string | null
export type Censo = PuntoCenso[]
/**
 * Ventanas de trabajo contenidas (para dibujar sus recuadros)
 */
export type Ventanas = string[]
export type Nota1 = string | null
export type Id9 = number
export type N3 = number
export type Fraccion = number
/**
 * Clase visual asignada a este grupo (por mayoría humana)
 */
export type ClaseAsignada = string | null
/**
 * Fracción de lotes etiquetados por humanos que coinciden
 */
export type Pureza = number | null
export type NEtiquetados = number
/**
 * El patrón en una frase
 */
export type Resumen = string
export type Descripcion5 = string[]
export type Rasgo1 = string
export type Titulo11 = string
export type Familia2 = string
/**
 * Diferencia grupo − resto, en desviaciones estándar (d de Cohen)
 */
export type Efecto = number
/**
 * Cómo se ve ese rasgo en palabras
 */
export type Frase = string
export type RasgosClave = RasgoClave[]
export type Ventana3 = string
export type ObjetoId = number
/**
 * Distancia al centro del grupo (0 = el más típico)
 */
export type Distancia = number
export type Prototipos = PrototipoPatron[]
export type Representacion = string
export type K = number
export type Silueta = number
export type Estabilidad = number
export type Puntaje = number
export type Elegida = boolean
export type Rasgo2 = string
export type Titulo12 = string
export type Familia3 = string
export type F = number
/**
 * Lotes con etiqueta humana a ciegas usados (4 clases visuales)
 */
export type N4 = number
export type Exactitud4 = number
export type Ic952 = number[]
export type Kappa1 = number
export type Matriz1 = number[][]
export type Clases1 = string[]
/**
 * Referencia: bosque aleatorio sobre los mismos rasgos de textura
 */
export type ExactitudRf = number
export type Ic95Rf = number[]
/**
 * Lotes humanos «incierto» o «no es lote», fuera de esta medida
 */
export type NExcluidos = number
export type Nota2 = string
export type Ciclo3 = string
export type Creado3 = string
export type NObjetos1 = number
export type NSinFoto = number
export type Representacion1 = string
export type K1 = number
export type NRasgos = number
export type Grupos = GrupoPatron[]
export type Pruebas = PruebaRepresentacion[]
export type RasgosGlobales = RasgoGlobal[]
export type UmbralRareza = number
export type NRaros = number
export type Advertencias2 = string[]

export interface Manifiesto {
  version_esquema?: VersionEsquema
  ciclo: Ciclo
  presupuesto: Presupuesto
  creado: Creado
  duracion_total_s: DuracionTotalS
  ventana: Ventana
  etapas: Etapas
  capas: Capas
  vectores: Vectores
  cifras: Cifras
  advertencias?: Advertencias
  fuentes?: Fuentes
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "Ventana".
 */
export interface Ventana {
  nombre: Nombre
  titulo: Titulo
  region: Region
  rol: Rol
  lon: Lon
  lat: Lat
  km: Km
  anio: Anio
  epsg: Epsg
  ancho: Ancho
  alto: Alto
  resolucion_m: ResolucionM
  transform: Transform
  esquinas_wgs84: EsquinasWgs84
  bbox_wgs84: BboxWgs84
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "Etapa".
 */
export interface Etapa {
  id: Id
  orden: Orden
  titulo: Titulo1
  grupo: Grupo
  tema_temario: TemaTemario
  semana?: Semana
  descripcion: Descripcion
  formula?: Formula
  parametros?: Parametros
  metricas?: Metricas
  vistas?: Vistas
  histogramas?: Histogramas
  duracion_s?: DuracionS
}
export interface Parametros {
  [k: string]: string | number | boolean | null
}
export interface Metricas {
  [k: string]: string | number | null
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "Vista".
 */
export interface Vista {
  id: Id1
  titulo: Titulo2
  archivo: Archivo
  rol?: Rol1
  descripcion?: Descripcion1
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "Histograma".
 */
export interface Histograma {
  etiqueta: Etiqueta
  bordes: Bordes
  conteos: Conteos
  umbral?: Umbral
  umbral_etiqueta?: UmbralEtiqueta
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "CapaRaster".
 */
export interface CapaRaster {
  id: Id2
  titulo: Titulo3
  grupo: Grupo1
  archivo: Archivo1
  leyenda: Leyenda
  descripcion?: Descripcion2
  opacidad?: Opacidad
  visible?: Visible
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "Leyenda".
 */
export interface Leyenda {
  tipo: Tipo
  titulo: Titulo4
  unidad?: Unidad
  minimo?: Minimo
  maximo?: Maximo
  colores?: Colores
  entradas?: Entradas
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "EntradaLeyenda".
 */
export interface EntradaLeyenda {
  valor: Valor
  color: Color
  etiqueta: Etiqueta1
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "CapaVector".
 */
export interface CapaVector {
  id: Id3
  titulo: Titulo5
  grupo: Grupo2
  archivo: Archivo2
  geometria?: Geometria
  campos?: Campos
  campo_color?: CampoColor
  leyenda?: Leyenda | null
  descripcion?: Descripcion3
  visible?: Visible1
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "CampoVector".
 */
export interface CampoVector {
  id: Id4
  titulo: Titulo6
  tipo: Tipo1
  unidad?: Unidad1
  decimales?: Decimales
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "Cifra".
 */
export interface Cifra {
  id: Id5
  titulo: Titulo7
  valor: Valor1
  unidad?: Unidad2
  nota?: Nota
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "EntradaIndice".
 */
export interface EntradaIndice {
  ciclo: Ciclo1
  ventana: Ventana1
  titulo: Titulo8
  creado: Creado1
  ruta: Ruta
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "Indice".
 */
export interface Indice {
  corridas: Corridas
  modelos?: Modelos
  temporales?: Temporales
  patrones?: Patrones
  validaciones?: Validaciones
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "Ablacion".
 */
export interface Ablacion {
  familia: Familia
  modo: Modo
  f1_macro: F1Macro
  f1_coca?: F1Coca
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "AreaVentana".
 */
export interface AreaVentana {
  ventana: Ventana2
  titulo: Titulo9
  rol: Rol2
  ha: Ha
  ic95: Ic95
  ee: Ee
  n: N
  ha_mapa: HaMapa
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "FilaTamano".
 */
export interface FilaTamano {
  rango: Rango
  n: N1
  exactitud: Exactitud
  f1_coca?: F1Coca1
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "Generalizacion".
 */
export interface Generalizacion {
  entrena: Entrena
  prueba: Prueba
  n_prueba: NPrueba
  metricas: MetricasModelo
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "MetricasModelo".
 */
export interface MetricasModelo {
  exactitud: Exactitud1
  f1_macro: F1Macro1
  kappa: Kappa
  f1_por_clase: F1PorClase
  f1_coca?: F1Coca2
  precision_coca?: PrecisionCoca
  exhaustividad_coca?: ExhaustividadCoca
  iou_coca?: IouCoca
  dice_coca?: DiceCoca
  ece?: Ece
}
export interface F1PorClase {
  [k: string]: number
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "Hipotesis".
 */
export interface Hipotesis {
  id: Id6
  enunciado: Enunciado
  resultado: Resultado
  evidencia: Evidencia
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "Importancia".
 */
export interface Importancia {
  rasgo: Rasgo
  familia: Familia1
  valor: Valor2
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "PuntoCalibracion".
 */
export interface PuntoCalibracion {
  confianza: Confianza
  exactitud: Exactitud2
  n: N2
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "PuntoCobertura".
 */
export interface PuntoCobertura {
  umbral: Umbral1
  cobertura: Cobertura
  exactitud: Exactitud3
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "PuntoCurva".
 */
export interface PuntoCurva {
  x: X
  y: Y
  y_lo?: YLo
  y_hi?: YHi
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "ResultadoModelo".
 */
export interface ResultadoModelo {
  id: Id7
  nombre: Nombre1
  descripcion: Descripcion4
  metricas: MetricasModelo
  ic95?: Ic951
  matriz: Matriz
}
export interface Ic951 {
  [k: string]: number[]
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "ResultadoModelos".
 */
export interface ResultadoModelos {
  ciclo: Ciclo2
  creado: Creado2
  sintetico: Sintetico
  n_etiquetas: NEtiquetas
  n_objetos: NObjetos
  clases: Clases
  por_clase: PorClase
  kappa_anotadores: KappaAnotadores
  mejor_modelo: MejorModelo
  temperatura: Temperatura
  umbral_incierto: UmbralIncierto
  modelos: Modelos1
  generalizacion: Generalizacion1
  control: Control
  ablacion: Ablacion1
  curva_aprendizaje: CurvaAprendizaje
  por_tamano: PorTamano
  calibracion_antes: CalibracionAntes
  calibracion_despues: CalibracionDespues
  cobertura: Cobertura1
  importancias: Importancias
  areas: Areas
  hipotesis: Hipotesis1
  advertencias?: Advertencias1
}
export interface PorClase {
  [k: string]: number
}
export interface Control {
  [k: string]: number | string
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "Fotograma".
 */
export interface Fotograma {
  anio: Anio1
  color: Color1
  perdida?: Perdida
  cambio?: Cambio
  ha_perdida: HaPerdida
  ndvi_medio?: NdviMedio
  cambio_medio?: CambioMedio
  escenas?: Escenas
  cobertura?: Cobertura2
  confiable?: Confiable
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "PuntoCenso".
 */
export interface PuntoCenso {
  anio: Anio2
  ha: Ha1
  fuente: Fuente
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "LineaTiempo".
 */
export interface LineaTiempo {
  id: Id8
  titulo: Titulo10
  escala: Escala
  resolucion_m: ResolucionM1
  esquinas_wgs84: EsquinasWgs841
  bbox_wgs84: BboxWgs841
  anios: Anios
  fotogramas: Fotogramas
  ha_bosque_2000: HaBosque2000
  municipio_censo?: MunicipioCenso
  censo?: Censo
  ventanas?: Ventanas
  nota?: Nota1
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "GrupoPatron".
 */
export interface GrupoPatron {
  id: Id9
  n: N3
  fraccion: Fraccion
  clase_asignada?: ClaseAsignada
  pureza?: Pureza
  n_etiquetados?: NEtiquetados
  resumen: Resumen
  descripcion: Descripcion5
  rasgos_clave: RasgosClave
  prototipos: Prototipos
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "RasgoClave".
 */
export interface RasgoClave {
  rasgo: Rasgo1
  titulo: Titulo11
  familia: Familia2
  efecto: Efecto
  frase: Frase
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "PrototipoPatron".
 */
export interface PrototipoPatron {
  ventana: Ventana3
  objeto_id: ObjetoId
  distancia: Distancia
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "PruebaRepresentacion".
 */
export interface PruebaRepresentacion {
  representacion: Representacion
  k: K
  silueta: Silueta
  estabilidad: Estabilidad
  puntaje: Puntaje
  elegida?: Elegida
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "RasgoGlobal".
 */
export interface RasgoGlobal {
  rasgo: Rasgo2
  titulo: Titulo12
  familia: Familia3
  F: F
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "ValidacionPatrones".
 */
export interface ValidacionPatrones {
  n: N4
  exactitud: Exactitud4
  ic95: Ic952
  kappa: Kappa1
  por_clase: PorClase1
  matriz: Matriz1
  clases: Clases1
  exactitud_rf: ExactitudRf
  ic95_rf: Ic95Rf
  n_excluidos: NExcluidos
  nota: Nota2
}
export interface PorClase1 {
  [k: string]: number
}
/**
 * This interface was referenced by `Manifiesto`'s JSON-Schema
 * via the `definition` "ResultadoPatrones".
 */
export interface ResultadoPatrones {
  ciclo: Ciclo3
  creado: Creado3
  n_objetos: NObjetos1
  n_sin_foto: NSinFoto
  representacion: Representacion1
  k: K1
  n_rasgos: NRasgos
  grupos: Grupos
  pruebas: Pruebas
  rasgos_globales: RasgosGlobales
  umbral_rareza: UmbralRareza
  n_raros: NRaros
  validacion?: ValidacionPatrones | null
  advertencias?: Advertencias2
}
