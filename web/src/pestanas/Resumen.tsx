import { useQueries } from '@tanstack/react-query'
import clsx from 'clsx'
import { AlertTriangle, ArrowRight, BrainCircuit, Check, ChevronRight, ExternalLink, FlaskConical, MonitorPlay, Radio, ShieldCheck, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { nombrePestana } from '../componentes/BarraNav'
import { COLOR_CLASE, NOMBRE_CLASE, pct } from '../componentes/graficos'
import { Boton, Chip, Esqueleto, EstadoError, EstadoVacio, TituloSeccion } from '../componentes/ui'
import { useTienda, type Pestana } from '../estado/tienda'
import { cicloDeRuta, descripcionCiclo, esEstudio, esSintetico, nombreCiclo, nombreCicloCorto, tituloVentanaLegible, useResultado } from '../lib/ciclos'
import { useCorrida } from '../lib/corrida'
import { baseDeRuta, json, urlArchivo } from '../lib/datos'
import { desplazarA, iniciarExposicion } from '../lib/exposicion'
import { numero, valor } from '../lib/formato'
import { tituloVentana } from '../lib/patrones'
import { fijo, nivelKappa, nombreVentana, useValidacion } from '../lib/validacion'
import type { EntradaIndice, Etapa, Manifiesto, ResultadoModelos } from '../tipos/manifiesto.gen'
import type { PanelValidacion } from '../tipos/validacion'

// ============================================================================ constantes explicadas
/** Reparto de las ventanas del estudio si el panel de validación no lo declara (prueba_externa.modelo.ventanas_entrenamiento
 *  y prueba_externa.ventanas). Es el diseño del estudio: cuatro ventanas para entrenar y cuatro que el modelo nunca vio. */
const ENTRENAMIENTO_POR_DEFECTO = ['catatumbo_a', 'catatumbo_b', 'putumayo_a', 'control_a']
const PRUEBA_POR_DEFECTO = ['narino_a', 'cauca_a', 'control_b', 'control_c']

const REPOSITORIO = 'https://github.com/HCHAPS404/CHROMA'

/** Líneas de trabajo futuro (texto del equipo; no salen de los datos). */
const TRABAJO_FUTURO: { titulo: string; detalle: string }[] = [
  { titulo: 'Verdad de terreno', detalle: 'Contrastar las clases con los polígonos de SIMCI o con visitas de campo; hoy la referencia es solo lectura visual.' },
  { titulo: 'Series temporales más finas', detalle: 'Composiciones más frecuentes que las bimestrales, para resolver el ciclo de cosecha que ahora queda submuestreado.' },
  { titulo: 'Imagen multiespectral de dron', detalle: 'Resolución centimétrica con bandas fuera del visible sobre un subconjunto de lotes, para separar textura de especie.' },
]

interface Destino {
  pestana: Pestana
  /** Etapa que se abre en Proceso. */
  etapa?: string
  /** Sección de Validación a la que se desplaza. */
  ancla?: string
}

/** Los seis bloques del flujo. Cada etapa del manifiesto cae en un bloque por su id (si figura en `ids`) o, si no, por su grupo. */
const BLOQUES: { id: string; titulo: string; detalle: string; grupos: string[]; ids: string[]; destinos: Destino[] }[] = [
  { id: 'adquisicion', titulo: 'Adquisición', detalle: 'Sentinel-2 y Sentinel-1 a 10 m, e imagen de 0,6 m para leer la textura.', grupos: ['adquisicion'], ids: [], destinos: [{ pestana: 'proceso', etapa: 'adquisicion' }] },
  { id: 'realce', titulo: 'Realce y filtrado', detalle: 'Remuestreo, contraste, reducción de ruido y registro entre fechas.', grupos: ['realce'], ids: [], destinos: [{ pestana: 'proceso', etapa: 'ruido' }] },
  { id: 'indices', titulo: 'Índices y desmezcla', detalle: 'NDVI, NDMI y radar por píxel; fracciones de dosel, suelo y cultivo.', grupos: ['indices'], ids: [], destinos: [{ pestana: 'capas' }] },
  { id: 'segmentacion', titulo: 'Segmentación en lotes', detalle: 'Umbrales, bordes y morfología; cuenca y fusión de regiones hasta polígonos.', grupos: ['segmentacion'], ids: ['segmentacion', 'poligonos'], destinos: [{ pestana: 'proceso', etapa: 'segmentacion' }] },
  { id: 'rasgos', titulo: 'Rasgos', detalle: 'Forma, textura (GLCM, LBP, Fourier, Gabor) y plantilla de copas por lote.', grupos: ['objetos', 'frecuencia'], ids: [], destinos: [{ pestana: 'proceso', etapa: 'textura' }] },
  { id: 'clasificacion', titulo: 'Clasificación y validación', detalle: 'Cuatro clases visuales por lote, mapa de calor y prueba en ventanas no vistas.', grupos: ['modelo', 'salida'], ids: [], destinos: [{ pestana: 'modelos' }, { pestana: 'validacion' }] },
]

const RECORRIDO: { destino: Destino; mostrar: string }[] = [
  { destino: { pestana: 'proceso' }, mostrar: 'Una ventana etapa por etapa: entrada, salida, fórmula y parámetros de cada operación.' },
  { destino: { pestana: 'capas' }, mostrar: 'Los productos sobre el mapa: índices, clases de terreno y mapa de calor, con opacidad ajustable.' },
  { destino: { pestana: 'zonas' }, mostrar: 'Los lotes con mayor puntaje y sus cifras; clic en un lote para ver sus rasgos.' },
  { destino: { pestana: 'patrones' }, mostrar: 'Los grupos de textura que salen sin etiquetas y qué rasgos los separan.' },
  { destino: { pestana: 'modelos' }, mostrar: 'Comparación de modelos, ablación por familia de rasgos e hipótesis.' },
  { destino: { pestana: 'validacion' }, mostrar: 'Acuerdo entre personas, prueba externa, región fuera y alternativas descartadas.' },
]

function ir(d: Destino) {
  const t = useTienda.getState()
  if (d.etapa) t.elegirEtapa(d.etapa)
  t.irA(d.pestana)
  if (d.ancla) desplazarA(d.ancla)
}

// ============================================================================ datos
function useManifiestos(entradas: EntradaIndice[]) {
  return useQueries({
    queries: entradas.map((c) => ({
      queryKey: ['manifiesto', c.ruta],
      queryFn: () => json<Manifiesto>(`/data/${c.ruta.replace(/^\/+/, '')}`),
      staleTime: 30_000,
    })),
  })
}

interface GrupoVentanas {
  id: string
  titulo: string
  detalle: string
  entradas: EntradaIndice[]
}

/** Corrida con que se muestra cada ventana: la del ciclo real más alto que la tenga (c1 antes que c0). */
function entradaDeVentana(corridas: EntradaIndice[], ventana: string): EntradaIndice | undefined {
  return corridas
    .filter((c) => c.ventana === ventana && esEstudio(cicloDeRuta(c.ruta)))
    .sort((a, b) => cicloDeRuta(b.ruta).localeCompare(cicloDeRuta(a.ruta), undefined, { numeric: true }))[0]
}

function gruposDeVentanas(corridas: EntradaIndice[], panel: PanelValidacion | undefined, delCiclo: EntradaIndice[]): GrupoVentanas[] {
  const pe = panel?.prueba_externa
  const entrenamiento = pe?.modelo?.ventanas_entrenamiento?.length ? pe.modelo.ventanas_entrenamiento : ENTRENAMIENTO_POR_DEFECTO
  const prueba = pe?.ventanas?.length ? pe.ventanas : PRUEBA_POR_DEFECTO
  const resolver = (ids: string[]) => ids.map((v) => entradaDeVentana(corridas, v)).filter((e): e is EntradaIndice => e != null)
  const grupos: GrupoVentanas[] = [
    { id: 'entrenamiento', titulo: 'Entrenamiento', detalle: 'Con sus lecturas se ajustó el modelo.', entradas: resolver(entrenamiento) },
    { id: 'prueba', titulo: 'Prueba externa', detalle: 'El modelo congelado nunca las vio; solo sirven para medirlo.', entradas: resolver(prueba) },
  ].filter((g) => g.entradas.length > 0)
  // Índices que no contienen las ventanas del estudio (p. ej. datos de prueba): se muestran las del ciclo activo.
  if (grupos.length === 0 && delCiclo.length > 0) return [{ id: 'ciclo', titulo: 'Ventanas del ciclo activo', detalle: '', entradas: delCiclo }]
  return grupos
}

const cifra = (m: Manifiesto, id: string): number | null => {
  const v = m.cifras.find((c) => c.id === id)?.valor
  return typeof v === 'number' ? v : null
}

const capitalizar = (s: string) => s.replace(/(^|\s)(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())

function bloqueDeEtapa(e: Etapa): string | null {
  return (BLOQUES.find((b) => b.ids.includes(e.id)) ?? BLOQUES.find((b) => b.grupos.includes(e.grupo)))?.id ?? null
}

// ============================================================================ visor principal
export function VisorResumen() {
  const { infoCiclo, rutaResultado, indice, corridas, manifiesto } = useCorrida()
  const { q: validacion, ruta: rutaPanel, indiceListo } = useValidacion()
  const panel = validacion.data
  const grupos = gruposDeVentanas(corridas, panel, infoCiclo?.corridas ?? [])
  const entradas = grupos.flatMap((g) => g.entradas)
  const consultas = useManifiestos(entradas)
  const resultado = useResultado(rutaResultado)
  const r = resultado.data
  const expo = useTienda((s) => s.expo)

  let cuerpo: ReactNode
  if (indice.isError) cuerpo = <EstadoError error={indice.error} alReintentar={() => void indice.refetch()} />
  else if (!infoCiclo) cuerpo = <Esqueleto className="h-64" />
  else {
    const porRuta = new Map<string, (typeof consultas)[number]>()
    entradas.forEach((e, i) => {
      const q = consultas[i]
      if (q) porRuta.set(e.ruta, q)
    })
    const manifiestos = consultas.map((q) => q.data).filter((m): m is Manifiesto => m != null)
    const cargandoVentanas = consultas.some((q) => q.isPending)
    // Referencia para contar etapas: una corrida del ciclo de procesamiento (c0) si está cargada; si no, la activa.
    const referencia = manifiestos.find((m) => m.ciclo === 'c0') ?? manifiesto.data ?? manifiestos[0]
    const etapas = referencia?.etapas ?? []
    const conteo = new Map<string, number>()
    for (const e of etapas) {
      const b = bloqueDeEtapa(e)
      if (b) conteo.set(b, (conteo.get(b) ?? 0) + 1)
    }
    const idsEtapaActiva = new Set((manifiesto.data?.etapas ?? []).map((e) => e.id))
    const anio = referencia?.ventana.anio

    cuerpo = (
      <div className="space-y-8">
        {/* a) Encabezado */}
        <header id="res-inicio" className="grid scroll-mt-5 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
          <div className="space-y-2.5">
            <div className="text-[11px] font-semibold tracking-wider text-texto-3 uppercase">Procesamiento Digital de Imágenes · Universidad Distrital · proyecto final</div>
            <h1 className="text-2xl font-semibold tracking-tight">CHROMA</h1>
            <p className="max-w-3xl text-sm leading-relaxed text-texto-2">
              CHROMA procesa imagen satelital{anio ? ` de ${anio}` : ''} (Sentinel-2 y Sentinel-1 a 10 m, e imagen de 0,6 m){' '}
              {etapas.length > 0 ? `con ${numero(etapas.length, 0)} etapas de procesamiento digital de imágenes` : 'con una cadena de procesamiento digital de imágenes'}, segmenta el
              paisaje agropecuario en lotes y mide la textura de cada uno. Con esos rasgos clasifica los lotes en clases de textura visual y contrasta el resultado con lecturas
              humanas en ventanas que el modelo no vio.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1.5">
              <Boton variante="primario" className="h-9 px-4" onClick={() => (expo ? useTienda.getState().salirExpo() : iniciarExposicion())}>
                <MonitorPlay className="size-4" aria-hidden /> {expo ? 'Salir de la exposición' : 'Iniciar exposición'}
              </Boton>
              <Boton className="h-9 px-4" onClick={() => ir({ pestana: 'vivo' })}>
                <Radio className="size-4" aria-hidden /> Demostración en vivo
              </Boton>
              <span className="text-xs text-texto-3">{expo ? 'Recorrido en curso: los pasos están en la barra inferior.' : 'Recorrido guiado de 20 minutos, paso a paso.'}</span>
            </div>
          </div>
          <section className="self-start rounded-xl border border-aviso/40 bg-aviso-suave p-4" aria-labelledby="resumen-alcance">
            <h2 id="resumen-alcance" className="mb-1.5 flex items-center gap-2 text-sm font-semibold">
              <AlertTriangle className="size-4 text-aviso" aria-hidden /> Alcance de los resultados
            </h2>
            <p className="text-xs leading-relaxed text-texto">
              La clase «{NOMBRE_CLASE.coca ?? 'textura fina'}» describe una apariencia visual, no una confirmación. No hay verdad de terreno: la referencia son lecturas visuales
              de estudiantes, y ninguna cifra de la aplicación mide presencia de coca.
            </p>
          </section>
        </header>

        {/* b) Cómo funciona */}
        <Seccion id="res-flujo" titulo="Cómo funciona" nota={etapas.length > 0 ? `${numero(etapas.length, 0)} etapas por ventana, agrupadas en seis bloques` : undefined}>
          <ol className="grid gap-x-0 gap-y-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
            {BLOQUES.map((b, i) => {
              const n = conteo.get(b.id) ?? 0
              return (
                <li key={b.id} className="relative flex pr-5 last:pr-0">
                  <div className="flex min-w-0 flex-1 flex-col rounded-xl border border-borde bg-superficie p-3.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[11px] font-semibold text-texto-3 tabular">{i + 1}</span>
                      {etapas.length > 0 && (
                        <span className="text-[11px] text-texto-3 tabular">
                          {numero(n, 0)} {n === 1 ? 'etapa' : 'etapas'}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1 text-sm leading-snug font-semibold">{b.titulo}</h3>
                    <p className="mt-1 flex-1 text-xs leading-relaxed text-texto-2">{b.detalle}</p>
                    <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1">
                      {b.destinos.map((d) => (
                        <Enlace key={d.pestana} onClick={() => ir(d.etapa && !idsEtapaActiva.has(d.etapa) ? { pestana: d.pestana } : d)}>
                          Ver en {nombrePestana(d.pestana)}
                        </Enlace>
                      ))}
                    </div>
                  </div>
                  {i < BLOQUES.length - 1 && <ChevronRight className="absolute top-1/2 right-0 size-5 -translate-y-1/2 text-texto-3" strokeWidth={1.6} aria-hidden />}
                </li>
              )
            })}
          </ol>
        </Seccion>

        {/* c) El estudio en cifras */}
        <Seccion
          titulo="El estudio en cifras"
          nota={panel ? `Del índice, los manifiestos y el panel de validación${panel.ciclo ? ` (${nombreCicloCorto(panel.ciclo)})` : ''}` : 'Del índice y los manifiestos'}
        >
          <CifrasEstudio manifiestos={manifiestos} nVentanas={entradas.length} cargando={cargandoVentanas} panel={panel} />
          {!panel && indiceListo && (
            <p className="mt-3 text-xs leading-relaxed text-texto-2">
              {validacion.isError
                ? 'No se pudo leer el panel de validación; faltan las cifras de lecturas y de validación.'
                : rutaPanel == null
                  ? 'El índice no declara un panel de validación: no hay cifras de lecturas ni de validación que mostrar.'
                  : 'Cargando el panel de validación…'}
            </p>
          )}
        </Seccion>

        {r && <ConclusionModelos r={r} />}

        {/* d) Las ventanas */}
        <Seccion titulo="Las ventanas" nota="Clic en una ventana para abrirla en Zonas">
          {grupos.length === 0 ? (
            <EstadoVacio titulo="El índice no contiene ventanas" />
          ) : (
            <div className="space-y-5">
              {grupos.map((g) => (
                <div key={g.id}>
                  <div className="mb-2 flex flex-wrap items-baseline gap-x-2.5">
                    <h3 className="text-sm font-semibold">{g.titulo}</h3>
                    <span className="text-xs text-texto-3">
                      {numero(g.entradas.length, 0)} {g.entradas.length === 1 ? 'ventana' : 'ventanas'}
                      {g.detalle ? ` · ${g.detalle}` : ''}
                    </span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {g.entradas.map((c) => {
                      const q = porRuta.get(c.ruta)
                      return <TarjetaVentana key={c.ruta} entrada={c} manifiesto={q?.data} error={q?.error ?? null} cargando={q?.isPending ?? true} />
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Seccion>

        {/* e) Recorrido */}
        <Seccion titulo="Recorrido sugerido para la sustentación">
          <ol className="grid gap-2 lg:grid-cols-2">
            {RECORRIDO.map((p, i) => (
              <li key={p.destino.pestana}>
                <button
                  type="button"
                  onClick={() => ir(p.destino)}
                  className="group flex w-full items-start gap-3 rounded-xl border border-borde bg-superficie p-3 text-left transition-colors hover:bg-superficie-2"
                >
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-superficie-3 text-xs font-semibold text-texto-2 tabular">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{nombrePestana(p.destino.pestana)}</span>
                    <span className="block text-xs leading-relaxed text-texto-2">{p.mostrar}</span>
                  </span>
                  <ArrowRight className="mt-1 size-4 shrink-0 text-texto-3 transition-colors group-hover:text-acento" aria-hidden />
                </button>
              </li>
            ))}
          </ol>
        </Seccion>

        {/* f) Balance: lo que funcionó y lo que no, leído del panel de validación */}
        {panel && (
          <Seccion id="res-balance" titulo="Qué funcionó y qué no" nota={`Cifras del panel de validación${panel.ciclo ? ` (${nombreCicloCorto(panel.ciclo)})` : ''}`}>
            <Balance panel={panel} />
          </Seccion>
        )}

        {/* g) Límites y trabajo futuro */}
        <Seccion id="res-limites" titulo="Límites y trabajo futuro">
          <div className="grid gap-3 lg:grid-cols-2">
            <div className="rounded-xl border border-borde bg-superficie p-4">
              <h3 className="mb-2 text-sm font-semibold">Límites</h3>
              {panel?.limites?.length ? (
                <ul className="space-y-1.5 text-xs leading-relaxed text-texto-2">
                  {panel.limites.map((l) => (
                    <li key={l} className="flex gap-2">
                      <span className="mt-[7px] size-1 shrink-0 rounded-full bg-texto-3" aria-hidden />
                      {l}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs leading-relaxed text-texto-2">El panel de validación no declara límites.</p>
              )}
            </div>
            <div className="rounded-xl border border-borde bg-superficie p-4">
              <h3 className="mb-2 text-sm font-semibold">Trabajo futuro</h3>
              <ul className="space-y-2 text-xs leading-relaxed">
                {TRABAJO_FUTURO.map((t) => (
                  <li key={t.titulo}>
                    <span className="font-medium text-texto">{t.titulo}.</span> <span className="text-texto-2">{t.detalle}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Seccion>
      </div>
    )
  }

  return (
    <div className="absolute inset-0 overflow-y-auto bg-fondo" data-pestana="resumen">
      <div className="mx-auto max-w-[1400px] px-6 py-5">{cuerpo}</div>
    </div>
  )
}

function Seccion({ id, titulo, nota, children }: { id?: string; titulo: string; nota?: string; children: ReactNode }) {
  return (
    <section id={id} aria-label={titulo} className="scroll-mt-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-borde pb-2">
        <h2 className="text-base font-semibold tracking-tight">{titulo}</h2>
        {nota && <span className="text-xs text-texto-3">{nota}</span>}
      </div>
      {children}
    </section>
  )
}

function Enlace({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1 rounded text-xs font-medium text-acento hover:underline">
      {children} <ArrowRight className="size-3.5" aria-hidden />
    </button>
  )
}

// ---------------------------------------------------------------------------- cifras
function Cifra({ titulo, valor: v, detalle, lectura, ancla }: { titulo: string; valor: ReactNode; detalle?: ReactNode; lectura: string; ancla?: string }) {
  return (
    <div className="flex flex-col rounded-xl border border-borde bg-superficie p-3.5">
      <div className="text-[11px] text-texto-3">{titulo}</div>
      <div className="mt-0.5 text-2xl font-semibold tabular">{v}</div>
      {detalle && <div className="text-xs text-texto-2 tabular">{detalle}</div>}
      <p className="mt-2 flex-1 text-xs leading-relaxed text-texto-2">{lectura}</p>
      {ancla && (
        <div className="mt-2">
          <Enlace onClick={() => ir({ pestana: 'validacion', ancla })}>Ver en Validación</Enlace>
        </div>
      )}
    </div>
  )
}

const n2 = (v: number | null | undefined, d = 2) => (v == null || !Number.isFinite(v) ? '—' : numero(v, d))

function CifrasEstudio({ manifiestos, nVentanas, cargando, panel }: { manifiestos: Manifiesto[]; nVentanas: number; cargando: boolean; panel: PanelValidacion | undefined }) {
  const control = manifiestos.filter((m) => m.ventana.rol === 'control').length
  const lotes = manifiestos.reduce((s, m) => s + (cifra(m, 'objetos') ?? 0), 0)
  const parcial = cargando || manifiestos.length < nVentanas
  const et = panel?.etiquetas
  const personas = Object.keys(et?.por_anotador ?? {}).length
  const g = panel?.prueba_externa?.global
  const ic = g?.ic95?.f1_macro
  const nPrueba = panel?.prueba_externa?.ventanas?.length ?? 0

  // Región fuera: el modelo con mejor F1 macro medio entre regiones
  const nombreModelo = (id: string) => panel?.alternativas?.find((a) => a.id === id)?.nombre ?? id.toUpperCase()
  const mejorRegion = Object.entries(panel?.region_fuera?.modelos ?? {})
    .map(([id, m]) => ({ id, f1: m.f1_macro_medio }))
    .filter((x): x is { id: string; f1: number } => typeof x.f1 === 'number')
    .sort((a, b) => b.f1 - a.f1)[0]
  const nRegiones = panel?.region_fuera?.regiones?.length ?? 0

  // Textura fina frente al resto: el mejor AUC medio entre regiones
  const aucs = Object.values(panel?.binaria?.auc_medio ?? {}).filter((v): v is number => typeof v === 'number')
  const mejorAuc = aucs.length > 0 ? Math.max(...aucs) : null

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Cifra
        titulo="Ventanas del estudio"
        valor={numero(nVentanas, 0)}
        detalle={parcial ? 'leyendo los manifiestos…' : `${numero(nVentanas - control, 0)} con coca en el censo · ${numero(control, 0)} de control`}
        lectura="«Con coca en el censo» indica que el censo reporta coca en la zona, no en cada lote. Las de control son zonas agropecuarias sin coca reportada."
      />
      <Cifra
        titulo="Lotes segmentados"
        valor={parcial && lotes === 0 ? '—' : numero(lotes, 0)}
        detalle={parcial ? 'leyendo los manifiestos…' : `objetos agropecuarios en ${numero(manifiestos.length, 0)} ventanas`}
        lectura="Unidades que produce la segmentación. Todo lo demás (rasgos, clases, lecturas) se mide por lote, no por píxel."
      />
      {et && (
        <>
          <Cifra
            titulo="Lecturas humanas"
            valor={numero(et.lecturas, 0)}
            detalle={`${numero(et.lotes, 0)} lotes leídos${personas > 0 ? ` · ${numero(personas, 0)} ${personas === 1 ? 'persona' : 'personas'}` : ''}`}
            lectura="Cada lectura es la clase visual que una persona asignó a un lote sin ver las de las demás. Es la única referencia del estudio."
            ancla="val-etiquetas"
          />
          <Cifra
            titulo="κ entre personas"
            valor={n2(et.kappa)}
            detalle={`acuerdo observado ${pct(et.acuerdo)}${et.pares != null ? ` · ${numero(et.pares, 0)} pares de lecturas` : ''}`}
            lectura="κ de Cohen: 0 es el acuerdo esperado por azar y 1 el acuerdo total. Es el techo: el modelo no puede coincidir con la referencia más que las personas entre sí."
            ancla="val-etiquetas"
          />
        </>
      )}
      {g && (
        <Cifra
          titulo="Prueba externa · F1 macro"
          valor={n2(g.f1_macro)}
          detalle={
            <>
              {ic ? `IC 95 % ${n2(ic[0])}–${n2(ic[1])} · ` : ''}exactitud {pct(g.exactitud)} frente a {pct(g.trivial)} de la trivial
            </>
          }
          lectura={`Modelo congelado medido en ${nPrueba > 0 ? `${numero(nPrueba, 0)} ventanas` : 'ventanas'} que no vio (${numero(g.n, 0)} lotes). La trivial es responder siempre la clase más frecuente.`}
          ancla="val-externa"
        />
      )}
      {mejorRegion && (
        <Cifra
          titulo="Región fuera · mejor F1 macro medio"
          valor={n2(mejorRegion.f1)}
          detalle={nombreModelo(mejorRegion.id)}
          lectura={`Se entrena sin una región y se mide en ella${nRegiones > 0 ? `, para cada una de las ${numero(nRegiones, 0)} regiones` : ''}; la cifra es la media. Mide cuánto se sostiene el modelo al cambiar de paisaje.`}
          ancla="val-region"
        />
      )}
      {mejorAuc != null && (
        <Cifra
          titulo="Textura fina frente al resto · AUC medio"
          valor={n2(mejorAuc)}
          detalle={`azar = 0,5${panel?.binaria?.prevalencia != null ? ` · textura fina en ${pct(panel.binaria.prevalencia, 0)} de los lotes` : ''}`}
          lectura="Probabilidad de que un lote leído como textura fina reciba más puntaje que uno leído con otra clase, en una región no vista."
          ancla="val-textura"
        />
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------- balance
interface PuntoBalance {
  id: string
  texto: ReactNode
  ancla: string
}

/** «Qué funcionó y qué no»: cada punto sale de los números y textos del panel; el que no tiene dato se omite. */
function Balance({ panel }: { panel: PanelValidacion }) {
  const pe = panel.prueba_externa
  const b = panel.binaria
  const alternativas = panel.alternativas ?? []
  const si: PuntoBalance[] = []
  const no: PuntoBalance[] = []

  const top = pe?.precision_top?.find((t) => t.k === 10)
  if (top?.precision != null) {
    si.push({
      id: 'top',
      ancla: 'val-externa',
      texto: (
        <>
          Entre los {numero(top.k, 0)} lotes con mayor puntaje del modelo congelado en la prueba externa, la precisión es <Num>{pct(top.precision, 0)}</Num>
          {top.base != null ? <> frente a una base de <Num>{pct(top.base, 0)}</Num></> : null}
          {top.mejora != null ? <> (<Num>{fijo(top.mejora, 2)}×</Num>)</> : null}.
        </>
      ),
    })
  }

  const medios = Object.entries(b?.auc_medio ?? {}).filter((x): x is [string, number] => typeof x[1] === 'number')
  const mejor = medios.sort((x, y) => y[1] - x[1])[0]
  if (mejor) {
    const porRegion = Object.values(b?.auc_por_region ?? {})
      .map((m) => (m as Record<string, number | null | undefined>)[mejor[0]])
      .filter((v): v is number => typeof v === 'number')
    si.push({
      id: 'auc',
      ancla: 'val-textura',
      texto: (
        <>
          «Textura fina frente al resto» con región fuera: AUC medio <Num>{fijo(mejor[1], 2)}</Num>
          {porRegion.length > 0 ? (
            <>
              ; supera 0,5 en <Num>{numero(porRegion.filter((v) => v > 0.5).length, 0)} de {numero(porRegion.length, 0)}</Num> regiones
            </>
          ) : null}
          .
        </>
      ),
    })
  }

  const plantilla = alternativas.find((a) => a.id === 'plantilla')
  if (plantilla) si.push({ id: 'plantilla', ancla: 'val-alternativas', texto: <>{plantilla.nombre}: {plantilla.resultado}.</> })

  const ventanas = Object.entries(pe?.por_ventana ?? {}).filter(([, m]) => m.exactitud != null && m.trivial != null)
  if (ventanas.length > 0) {
    const sinSuperar = ventanas.filter(([, m]) => (m.exactitud ?? 0) <= (m.trivial ?? 0))
    no.push({
      id: 'trivial',
      ancla: 'val-externa',
      texto: (
        <>
          En cuatro clases, la exactitud de la prueba externa no supera la trivial en <Num>{numero(sinSuperar.length, 0)} de {numero(ventanas.length, 0)}</Num> ventanas
          {sinSuperar.length > 0 && sinSuperar.length < ventanas.length ? ` (${sinSuperar.map(([v]) => nombreVentana(v)).join(', ')})` : ''}
          {pe?.global?.exactitud != null && pe.global.trivial != null ? (
            <>
              ; en conjunto, <Num>{pct(pe.global.exactitud)}</Num> frente a <Num>{pct(pe.global.trivial)}</Num>
            </>
          ) : null}
          .
        </>
      ),
    })
  }

  const kappa = panel.etiquetas?.kappa
  if (kappa != null) {
    no.push({
      id: 'kappa',
      ancla: 'val-etiquetas',
      texto: (
        <>
          El acuerdo entre personas es κ = <Num>{fijo(kappa, 2)}</Num> ({nivelKappa(kappa).nombre} en la escala habitual)
          {panel.etiquetas?.acuerdo != null ? <>; coinciden en <Num>{pct(panel.etiquetas.acuerdo)}</Num> de los pares</> : null}. Es el techo del modelo.
        </>
      ),
    })
  }

  const descartadas = alternativas.filter((a) => /descartad|empeora/i.test(a.veredicto))
  if (descartadas.length > 0) {
    no.push({
      id: 'descartadas',
      ancla: 'val-alternativas',
      texto: (
        <>
          <Num>{numero(descartadas.length, 0)}</Num> {descartadas.length === 1 ? 'alternativa descartada' : 'alternativas descartadas'} o que empeoran el resultado:{' '}
          {new Intl.ListFormat('es', { type: 'conjunction' }).format(descartadas.map((a) => a.nombre))}.
        </>
      ),
    })
  }

  const columna = (titulo: string, puntos: PuntoBalance[], positivo: boolean) => (
    <div className="rounded-xl border border-borde bg-superficie p-4">
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <span className={clsx('flex size-5 items-center justify-center rounded-full', positivo ? 'bg-acento-suave text-acento' : 'bg-peligro-suave text-peligro')} aria-hidden>
          {positivo ? <Check className="size-3.5" /> : <X className="size-3.5" />}
        </span>
        {titulo}
      </h3>
      {puntos.length === 0 ? (
        <p className="text-xs leading-relaxed text-texto-3">El panel de validación no trae estas cifras.</p>
      ) : (
        <ul className="divide-y divide-borde">
          {puntos.map((p) => (
            <li key={p.id} className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0">
              <p className="min-w-0 text-[13px] leading-relaxed text-texto-2">{p.texto}</p>
              <button
                type="button"
                onClick={() => ir({ pestana: 'validacion', ancla: p.ancla })}
                className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded text-xs font-medium text-acento hover:underline"
              >
                Validación <ArrowRight className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {columna('Lo que funcionó', si, true)}
      {columna('Lo que no', no, false)}
    </div>
  )
}

function Num({ children }: { children: ReactNode }) {
  return <span className="font-semibold text-texto tabular">{children}</span>
}

// ---------------------------------------------------------------------------- ventanas
function TarjetaVentana({ entrada, manifiesto: m, error, cargando }: {
  entrada: EntradaIndice
  manifiesto: Manifiesto | undefined
  error: Error | null
  cargando: boolean
}) {
  const abrir = () => {
    const t = useTienda.getState()
    t.elegirCorrida(entrada.ruta)
    t.irA('zonas')
  }
  if (cargando) return <Esqueleto className="h-[300px] rounded-xl" />
  if (error || !m) {
    return (
      <div className="rounded-xl border border-borde bg-superficie">
        <EstadoError error={error ?? new Error('Manifiesto no disponible')} />
      </div>
    )
  }
  const base = baseDeRuta(entrada.ruta)
  const titulo = tituloVentanaLegible(m.ventana.nombre, m.ventana.titulo)
  const fondo = m.capas.find((c) => c.id === 'color_verdadero')
  const calor = m.capas.find((c) => c.id === 'calor_modelo') ?? m.capas.find((c) => c.id === 'calor')
  const control = m.ventana.rol === 'control'
  const objetos = m.cifras.find((c) => c.id === 'objetos')
  return (
    <article className="overflow-hidden rounded-xl border border-borde bg-superficie">
      <button type="button" onClick={abrir} className="group block w-full text-left" aria-label={`Abrir ${titulo} en Zonas de interés`}>
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-superficie-3">
          {fondo && <img src={urlArchivo(base, fondo.archivo)} alt="" className="absolute inset-0 size-full object-cover" loading="lazy" />}
          {calor && <img src={urlArchivo(base, calor.archivo)} alt="" className="absolute inset-0 size-full object-cover" loading="lazy" />}
          <div className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/70 to-transparent p-2.5 text-white">
            <span className="text-[11px] opacity-90">{calor ? calor.titulo : 'Sin mapa de calor'}</span>
            <span className="flex items-center gap-1 text-xs font-medium opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
              Abrir en Zonas <ArrowRight className="size-3.5" />
            </span>
          </div>
          <span
            className={clsx(
              'absolute top-2 left-2 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold',
              control ? 'bg-sky-900/80 text-sky-100' : 'bg-black/60 text-white',
            )}
          >
            {control ? <ShieldCheck className="size-3" /> : <span className="size-2 rounded-full" style={{ background: COLOR_CLASE.coca }} />}
            {control ? 'Control' : 'Coca en el censo'}
          </span>
        </div>
        <div className="p-3">
          <h4 className="text-sm leading-snug font-semibold">{tituloVentana(m.ventana.nombre)}</h4>
          <p className="truncate text-xs text-texto-2" title={titulo}>
            {titulo.includes('—') ? titulo.split('—').slice(1).join('—').trim() : titulo}
          </p>
          <p className="mt-1 text-[11px] text-texto-3 tabular">
            {numero(m.ventana.km, 0)}×{numero(m.ventana.km, 0)} km
            {objetos ? ` · ${valor(objetos.valor, 0)} lotes` : ''} · {m.etapas.length} etapas · {nombreCicloCorto(cicloDeRuta(entrada.ruta))}
          </p>
        </div>
      </button>
    </article>
  )
}

// ---------------------------------------------------------------------------- hipótesis del ciclo activo
function ConclusionModelos({ r }: { r: ResultadoModelos }) {
  const mejor = r.modelos.find((m) => m.id === r.mejor_modelo)
  return (
    <section className={clsx('rounded-xl border p-4', r.sintetico ? 'border-peligro/40 bg-peligro-suave' : 'border-borde bg-superficie')}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          <BrainCircuit className="size-4 text-acento" aria-hidden /> Modelos e hipótesis
          <span className="font-normal text-texto-3">{nombreCicloCorto(r.ciclo)} · estimado dentro de las ventanas de entrenamiento</span>
          {r.sintetico && (
            <Chip className="!bg-peligro-suave !text-peligro">
              <FlaskConical className="mr-1 size-3" /> sintético: no reportar
            </Chip>
          )}
        </h2>
        <Boton tamano="sm" variante="fantasma" onClick={() => ir({ pestana: 'modelos' })}>
          Ver en Modelos <ArrowRight className="size-3.5" />
        </Boton>
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        <div className="rounded-lg bg-superficie-2 p-3 text-xs">
          <div className="text-[11px] text-texto-3">Mejor modelo</div>
          <div className="text-sm font-semibold">{mejor?.nombre ?? r.mejor_modelo}</div>
          <div className="mt-1 text-texto-2 tabular">
            F1 macro {mejor ? numero(mejor.metricas.f1_macro, 3) : '—'} · κ {mejor ? numero(mejor.metricas.kappa, 3) : '—'}
          </div>
          <div className="text-texto-2 tabular">{numero(r.n_objetos, 0)} lotes con lectura</div>
        </div>
        {r.hipotesis.map((h) => (
          <div key={h.id} className="rounded-lg bg-superficie-2 p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">{h.id}</span>
              <span
                className={clsx(
                  'rounded px-1.5 py-0.5 text-[11px] font-semibold',
                  h.resultado === 'se_sostiene' && 'bg-acento-suave text-acento',
                  h.resultado === 'no_se_sostiene' && 'bg-peligro-suave text-peligro',
                  h.resultado === 'no_concluyente' && 'bg-aviso-suave text-aviso',
                )}
              >
                {h.resultado === 'se_sostiene' ? 'Se sostiene' : h.resultado === 'no_se_sostiene' ? 'No se sostiene' : 'No concluyente'}
              </span>
            </div>
            <p className="mt-1 leading-relaxed text-texto-2">{h.enunciado}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

// ============================================================================ panel lateral
export function PanelResumen() {
  const { infoCiclo, ciclos, manifiesto } = useCorrida()
  const { q: validacion } = useValidacion()
  const m = manifiesto.data
  if (!infoCiclo) return null
  const equipo = Object.keys(validacion.data?.etiquetas?.por_anotador ?? {})
    .map(capitalizar)
    .sort((a, b) => a.localeCompare(b, 'es'))
  return (
    <div className="pb-4">
      <TituloSeccion>Ciclos disponibles</TituloSeccion>
      <ul className="space-y-1 px-2">
        {ciclos.map((c) => {
          const activo = c.ciclo === infoCiclo.ciclo
          const descripcion = descripcionCiclo(c.ciclo)
          return (
            <li key={c.ciclo}>
              <button
                type="button"
                onClick={() => {
                  const destino = c.corridas.find((x) => x.ventana === m?.ventana.nombre) ?? c.corridas[0]
                  if (destino) useTienda.getState().elegirCorrida(destino.ruta)
                }}
                className={clsx(
                  'block w-full rounded-md px-2 py-1.5 text-left',
                  activo ? 'bg-acento-suave' : 'hover:bg-superficie-3',
                )}
                aria-current={activo ? 'true' : undefined}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className={clsx('truncate text-sm', activo ? 'font-medium text-acento' : 'text-texto')}>{nombreCiclo(c.ciclo)}</span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    {esSintetico(c.ciclo) && <Chip className="!bg-peligro-suave !text-peligro">sintético</Chip>}
                    <span className="text-[11px] text-texto-3 tabular">{c.corridas.length} vent.</span>
                  </span>
                </span>
                {descripcion && <span className="mt-0.5 block text-[11px] leading-snug text-texto-3">{descripcion}</span>}
              </button>
            </li>
          )
        })}
      </ul>

      {equipo.length > 0 && (
        <>
          <TituloSeccion>Equipo</TituloSeccion>
          <ul className="space-y-1 px-4 text-sm text-texto">
            {equipo.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <p className="px-4 pt-1.5 text-[11px] leading-relaxed text-texto-3">Autores del proyecto y lectores de la referencia visual.</p>
        </>
      )}

      <TituloSeccion>Repositorio</TituloSeccion>
      <a href={REPOSITORIO} target="_blank" rel="noreferrer" className="mx-4 inline-flex items-center gap-1.5 text-xs font-medium break-all text-acento hover:underline">
        {REPOSITORIO.replace(/^https:\/\//, '')} <ExternalLink className="size-3.5 shrink-0" aria-hidden />
      </a>

      {m ? (
        <>
          <TituloSeccion>Fuentes de datos</TituloSeccion>
          <ul className="space-y-1 px-4 text-xs leading-relaxed text-texto-2">
            {(m.fuentes ?? []).map((f) => (
              <li key={f}>· {f}</li>
            ))}
          </ul>
        </>
      ) : (
        <EstadoVacio titulo="Cargando corrida…" />
      )}
    </div>
  )
}
