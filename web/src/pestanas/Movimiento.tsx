import { useQueries } from '@tanstack/react-query'
import clsx from 'clsx'
import maplibregl, { type StyleSpecification } from 'maplibre-gl'
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Columns2,
  History,
  Map as IconoMapa,
  Pause,
  Play,
  SquareDashed,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Comparador } from '../componentes/Comparador'
import { Boton, BotonIcono, Chip, Deslizador, EsqueletoLista, EstadoError, EstadoVacio, Interruptor, Tecla, TituloSeccion } from '../componentes/ui'
import { useMovimiento } from '../estado/movimiento'
import { useTienda } from '../estado/tienda'
import { cicloDeRuta } from '../lib/ciclos'
import { useCorrida } from '../lib/corrida'
import { urlArchivo } from '../lib/datos'
import { numero } from '../lib/formato'
import { esquinas, lineaPorDefecto, useLineas, type EntradaLinea } from '../lib/temporal'
import type { Manifiesto } from '../tipos/manifiesto.gen'
import type { Fotograma, LineaTiempo } from '../tipos/temporal'

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
const COLOR_PERDIDA = '#D55E00'
const COLOR_CAMBIO = '#c026d3'
const COLOR_NDVI = '#009E73'
const COLOR_CENSO = '#E69F00'

function colorCss(nombre: string, respaldo: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(nombre).trim()
  return v || respaldo
}

// ============================================================================ datos compartidos
/** Línea activa: la elegida por el usuario o, por defecto, la región que contiene la ventana activa. */
function useLineaActiva() {
  const { indice, entrada, corridas } = useCorrida()
  const rutas = useMemo(() => indice.data?.temporales ?? [], [indice.data])
  const { lineas, cargando, error, reintentar } = useLineas(rutas)
  const elegida = useMovimiento((s) => s.linea)
  const activa = lineas.find((l) => l.ruta === elegida) ?? lineaPorDefecto(lineas, entrada?.ventana ?? null)
  return { lineas, activa, cargando: indice.isPending || cargando, error, reintentar, corridas, entrada, sinDatos: indice.isSuccess && rutas.length === 0 }
}

function indiceValido(linea: LineaTiempo | undefined, i: number) {
  const n = linea?.fotogramas.length ?? 0
  if (n === 0) return 0
  return i < 0 || i >= n ? n - 1 : i
}

function aviso(f: Fotograma): string | null {
  if (f.confiable !== false) return null
  const partes: string[] = []
  if (f.escenas != null && f.escenas < 20) partes.push(`${f.escenas} escenas`)
  if (f.cobertura != null && f.cobertura < 0.9) partes.push(`cobertura ${numero(f.cobertura * 100, 0)} %`)
  return partes.length ? `Poco confiable: ${partes.join(' · ')}` : 'Poco confiable'
}

// ============================================================================ visor
export function VisorMovimiento() {
  const { activa, cargando, error, reintentar, sinDatos, corridas, entrada } = useLineaActiva()
  const modo = useMovimiento((s) => s.modo)

  let contenido: ReactNode
  if (error) contenido = <Centro><EstadoError error={error} alReintentar={reintentar} /></Centro>
  else if (sinDatos)
    contenido = (
      <Centro>
        <EstadoVacio
          icono={<History className="size-8" strokeWidth={1.5} />}
          titulo="Todavía no hay líneas de tiempo"
          detalle={<>Genera el movimiento satelital con <code className="rounded bg-superficie-3 px-1">coca temporal</code> y recarga.</>}
        />
      </Centro>
    )
  else if (cargando || !activa)
    contenido = (
      <Centro>
        <div className="flex flex-col items-center gap-3 text-sm text-texto-2" role="status">
          <div className="size-7 animate-spin rounded-full border-2 border-borde-fuerte border-t-acento" />
          Cargando líneas de tiempo…
        </div>
      </Centro>
    )
  else
    contenido = (
      <>
        {modo === 'mapa' ? (
          <MapaTiempo entrada={activa} corridas={corridas} ciclo={entrada ? cicloDeRuta(entrada.ruta) : null} />
        ) : (
          <ComparadorAnios entrada={activa} />
        )}
        <BarraTiempo linea={activa.linea} />
      </>
    )

  return (
    <div className="absolute inset-0 bg-fondo" data-pestana="movimiento">
      {contenido}
    </div>
  )
}

function Centro({ children }: { children: ReactNode }) {
  return <div className="absolute inset-0 flex items-center justify-center">{children}</div>
}

// ---------------------------------------------------------------------------- mapa animado
interface CorridaIndice {
  ruta: string
  ventana: string
  titulo: string
}

function MapaTiempo({ entrada, corridas, ciclo }: { entrada: EntradaLinea; corridas: CorridaIndice[]; ciclo: string | null }) {
  const contenedor = useRef<HTMLDivElement>(null)
  const [mapa, setMapa] = useState<maplibregl.Map | null>(null)
  const [listo, setListo] = useState(false)
  const [construida, setConstruida] = useState<string | null>(null)
  const [cargados, setCargados] = useState(0)
  const [baseFallo, setBaseFallo] = useState(false)
  const creadas = useRef<{ capas: string[]; fuentes: string[]; overlays: Set<string> }>({ capas: [], fuentes: [], overlays: new Set() })
  const tema = useTienda((s) => s.tema)
  const baseSatelital = useTienda((s) => s.baseSatelital)
  const { indice, perdida, acumulada, cambio, ventanas, opPerdida, opCambio } = useMovimiento()
  const { linea, base } = entrada
  const i = indiceValido(linea, indice)

  // Manifiestos de las ventanas contenidas (del ciclo activo) para dibujar sus recuadros
  const objetivo = useMemo(
    () => corridas.filter((c) => (linea.ventanas ?? []).includes(c.ventana) && (ciclo == null || cicloDeRuta(c.ruta) === ciclo)),
    [corridas, linea.ventanas, ciclo],
  )
  const manifiestos = useQueries({
    queries: objetivo.map((c) => ({
      queryKey: ['manifiesto', c.ruta],
      staleTime: 30_000,
      queryFn: async () => {
        const res = await fetch(`/data/${c.ruta}`, { cache: 'no-cache' })
        if (!res.ok) throw new Error(`Error ${res.status}`)
        return (await res.json()) as Manifiesto
      },
    })),
  })
  const recuadros = useMemo(() => {
    const features: GeoJSON.Feature[] = []
    manifiestos.forEach((q, k) => {
      const m = q.data
      const c = objetivo[k]
      if (!m || !c) return
      const e = esquinas(m.ventana)
      features.push({
        type: 'Feature',
        properties: { ruta: c.ruta, titulo: m.ventana.titulo, rol: m.ventana.rol },
        geometry: { type: 'Polygon', coordinates: [[...e, e[0]]] },
      })
    })
    return { type: 'FeatureCollection', features } as GeoJSON.FeatureCollection
  }, [manifiestos.map((q) => q.dataUpdatedAt).join(','), objetivo])

  // Crear el mapa una vez
  useEffect(() => {
    if (!contenedor.current) return
    const estilo: StyleSpecification = {
      version: 8,
      sources: {
        base: {
          type: 'raster',
          tiles: [ESRI],
          tileSize: 256,
          maxzoom: 18, // Esri no tiene imagen del nivel 19 en adelante (tesela gris): se amplía la del 18
          attribution: 'Imagen base © <a href="https://www.esri.com" target="_blank" rel="noreferrer">Esri</a>, Maxar · Sentinel-2 © Copernicus · Hansen GFC',
        },
      },
      layers: [
        { id: 'fondo', type: 'background', paint: { 'background-color': colorCss('--fondo', '#0a0f17') } },
        { id: 'base', type: 'raster', source: 'base', paint: { 'raster-fade-duration': 150, 'raster-opacity': 0.55 } },
      ],
    }
    const m = new maplibregl.Map({
      container: contenedor.current,
      style: estilo,
      center: [-73.5, 6],
      zoom: 6,
      attributionControl: { compact: true },
      maxPitch: 0,
      dragRotate: false,
      fadeDuration: 0,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    })
    m.touchZoomRotate.disableRotation()
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    m.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: 120 }), 'bottom-left')
    m.on('error', (e) => {
      const fuente = (e as { sourceId?: string }).sourceId
      if (fuente === 'base') setBaseFallo(true)
      else console.warn('Mapa de movimiento:', e.error?.message ?? e)
    })
    m.on('load', () => setListo(true))
    setMapa(m)
    const ro = new ResizeObserver(() => m.resize())
    ro.observe(contenedor.current)
    return () => {
      ro.disconnect()
      m.remove()
    }
  }, [])

  // (Re)construir las fuentes de la línea: todos los años precargados como capas independientes
  useEffect(() => {
    if (!mapa || !listo) return
    const m = mapa
    for (const c of creadas.current.capas) if (m.getLayer(c)) m.removeLayer(c)
    for (const f of creadas.current.fuentes) if (m.getSource(f)) m.removeSource(f)
    creadas.current = { capas: [], fuentes: [], overlays: new Set() }
    setCargados(0)
    const coords = esquinas(linea)
    linea.fotogramas.forEach((f, k) => {
      const id = `mov-color-${k}`
      m.addSource(id, { type: 'image', url: urlArchivo(base, f.color), coordinates: coords })
      m.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': 0, 'raster-fade-duration': 0, 'raster-resampling': 'linear' } })
      creadas.current.fuentes.push(id)
      creadas.current.capas.push(id)
    })
    const anillo = [...coords, coords[0]]
    m.addSource('mov-marco', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [anillo] } } })
    m.addLayer({ id: 'mov-marco', type: 'line', source: 'mov-marco', paint: { 'line-color': colorCss('--acento', '#2dd4bf'), 'line-width': 1.4, 'line-dasharray': [3, 2] } })
    m.addSource('mov-ventanas', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
    m.addLayer({ id: 'mov-ventanas-relleno', type: 'fill', source: 'mov-ventanas', paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.04 } })
    m.addLayer({ id: 'mov-ventanas', type: 'line', source: 'mov-ventanas', paint: { 'line-color': '#fde047', 'line-width': 2 } })
    creadas.current.fuentes.push('mov-marco', 'mov-ventanas')
    creadas.current.capas.push('mov-marco', 'mov-ventanas-relleno', 'mov-ventanas')

    // Contar fotogramas cargados para el indicador de precarga
    const listos = new Set<string>()
    const alDatos = (e: maplibregl.MapSourceDataEvent) => {
      if (!e.sourceId?.startsWith('mov-color-') || listos.has(e.sourceId)) return
      if (m.isSourceLoaded(e.sourceId)) {
        listos.add(e.sourceId)
        setCargados(listos.size)
      }
    }
    m.on('sourcedata', alDatos)
    const b = linea.bbox_wgs84
    m.fitBounds([[b[0] ?? 0, b[1] ?? 0], [b[2] ?? 0, b[3] ?? 0]], { padding: 56, duration: 0 })
    setConstruida(entrada.ruta)
    return () => {
      m.off('sourcedata', alDatos)
    }
  }, [mapa, listo, linea, base, entrada.ruta])

  // Capas superpuestas: se crean la primera vez que se activan (perezoso)
  useEffect(() => {
    if (!mapa || construida !== entrada.ruta) return
    const m = mapa
    const coords = esquinas(linea)
    const asegurar = (tipo: 'perdida' | 'cambio') => {
      if (creadas.current.overlays.has(tipo)) return
      creadas.current.overlays.add(tipo)
      linea.fotogramas.forEach((f, k) => {
        const archivo = tipo === 'perdida' ? f.perdida : f.cambio
        if (!archivo) return
        const id = `mov-${tipo}-${k}`
        m.addSource(id, { type: 'image', url: urlArchivo(base, archivo), coordinates: coords })
        m.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': 0, 'raster-fade-duration': 0, 'raster-resampling': 'nearest' } }, 'mov-marco')
        creadas.current.fuentes.push(id)
        creadas.current.capas.push(id)
      })
    }
    if (perdida) asegurar('perdida')
    if (cambio) asegurar('cambio')
  }, [mapa, construida, entrada.ruta, linea, base, perdida, cambio])

  // Año visible y superposiciones (solo cambian opacidades: sin recargas ni parpadeo)
  useEffect(() => {
    if (!mapa || construida !== entrada.ruta) return
    linea.fotogramas.forEach((_, k) => {
      const c = `mov-color-${k}`
      if (mapa.getLayer(c)) mapa.setPaintProperty(c, 'raster-opacity', k === i ? 1 : 0)
      const p = `mov-perdida-${k}`
      if (mapa.getLayer(p)) {
        const ver = perdida && (acumulada ? k <= i : k === i)
        // En modo acumulado, los años anteriores se atenúan para leer la secuencia
        const op = !ver ? 0 : acumulada && k < i ? opPerdida * 0.55 : opPerdida
        mapa.setPaintProperty(p, 'raster-opacity', op)
      }
      const cb = `mov-cambio-${k}`
      if (mapa.getLayer(cb)) mapa.setPaintProperty(cb, 'raster-opacity', cambio && k === i ? opCambio : 0)
    })
    for (const id of ['mov-ventanas', 'mov-ventanas-relleno']) {
      if (mapa.getLayer(id)) mapa.setLayoutProperty(id, 'visibility', ventanas ? 'visible' : 'none')
    }
  }, [mapa, construida, entrada.ruta, linea, i, perdida, acumulada, cambio, ventanas, opPerdida, opCambio])

  // Recuadros de las ventanas de trabajo
  useEffect(() => {
    if (!mapa || construida !== entrada.ruta) return
    const src = mapa.getSource('mov-ventanas') as maplibregl.GeoJSONSource | undefined
    src?.setData(recuadros)
  }, [mapa, construida, entrada.ruta, recuadros])

  // Clic en un recuadro → Zonas de esa ventana; nombre al pasar
  useEffect(() => {
    if (!mapa || !listo) return
    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8, className: 'popup-mov' })
    const mover = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0]
      mapa.getCanvas().style.cursor = f ? 'pointer' : ''
      if (f) popup.setLngLat(e.lngLat).setText(`${String(f.properties?.titulo ?? '')} — clic para ver sus zonas`).addTo(mapa)
    }
    const salir = () => {
      mapa.getCanvas().style.cursor = ''
      popup.remove()
    }
    const clic = (e: maplibregl.MapLayerMouseEvent) => {
      const ruta = e.features?.[0]?.properties?.ruta
      if (typeof ruta !== 'string') return
      popup.remove()
      const t = useTienda.getState()
      t.elegirCorrida(ruta)
      t.irA('zonas')
    }
    mapa.on('mousemove', 'mov-ventanas-relleno', mover)
    mapa.on('mouseleave', 'mov-ventanas-relleno', salir)
    mapa.on('click', 'mov-ventanas-relleno', clic)
    return () => {
      popup.remove()
      mapa.off('mousemove', 'mov-ventanas-relleno', mover)
      mapa.off('mouseleave', 'mov-ventanas-relleno', salir)
      mapa.off('click', 'mov-ventanas-relleno', clic)
    }
  }, [mapa, listo])

  useEffect(() => {
    if (!mapa || !listo) return
    mapa.setPaintProperty('fondo', 'background-color', colorCss('--fondo', '#0a0f17'))
    if (mapa.getLayer('mov-marco')) mapa.setPaintProperty('mov-marco', 'line-color', colorCss('--acento', '#2dd4bf'))
  }, [mapa, listo, tema, construida])

  useEffect(() => {
    if (!mapa || !listo) return
    mapa.setLayoutProperty('base', 'visibility', baseSatelital ? 'visible' : 'none')
  }, [mapa, listo, baseSatelital])

  const total = linea.fotogramas.length
  const f = linea.fotogramas[i]
  const advertencia = f ? aviso(f) : null
  return (
    <div className="absolute inset-0" data-estado={listo && construida === entrada.ruta ? 'listo' : 'creando'}>
      <div ref={contenedor} className="size-full" role="region" aria-label={`Movimiento satelital: ${linea.titulo}`} />
      <div className="pointer-events-none absolute top-3 left-3 z-10 flex max-w-[60%] flex-col gap-1.5">
        <div className="rounded-lg border border-borde bg-superficie/90 px-3 py-2 shadow-flotante backdrop-blur">
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold tracking-tight tabular">{f?.anio ?? '—'}</span>
            <span className="truncate text-xs text-texto-2">{linea.titulo}</span>
          </div>
          <div className="mt-0.5 text-[11px] text-texto-3">
            {linea.escala === 'region' ? 'Vista macro' : 'Ventana'} · {numero(linea.resolucion_m, 0)} m/píxel · Sentinel-2 compuesto anual
          </div>
        </div>
        {advertencia && (
          <div className="flex items-center gap-1.5 self-start rounded-md border border-aviso/40 bg-aviso-suave px-2 py-1 text-[11px] font-medium text-aviso backdrop-blur" role="note">
            <AlertTriangle className="size-3.5" /> {advertencia}
          </div>
        )}
        {cargados < total && (
          <div className="self-start rounded-md bg-superficie/85 px-2 py-1 text-[11px] text-texto-2 backdrop-blur" role="status">
            Precargando fotogramas {cargados}/{total}…
          </div>
        )}
      </div>
      {baseSatelital && baseFallo && (
        <div className="pointer-events-none absolute top-3 left-1/2 z-10 -translate-x-1/2 rounded-md border border-borde bg-superficie/90 px-3 py-1.5 text-xs text-texto-2 backdrop-blur">
          La imagen base no está disponible (sin conexión).
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------- comparador de años
function ComparadorAnios({ entrada }: { entrada: EntradaLinea }) {
  const { linea, base } = entrada
  const { comparaA, comparaB, fijar } = useMovimiento()
  const n = linea.fotogramas.length
  // Por defecto: el primer año confiable frente al último
  const primeroConfiable = Math.max(0, linea.fotogramas.findIndex((f) => f.confiable !== false))
  const a = linea.fotogramas[comparaA != null && comparaA < n ? comparaA : primeroConfiable]
  const b = linea.fotogramas[comparaB != null && comparaB < n ? comparaB : n - 1]
  if (!a || !b) return null
  const opciones = linea.fotogramas.map((f, k) => (
    <option key={f.anio} value={k}>
      {f.anio}
      {f.confiable === false ? ' (poco confiable)' : ''}
    </option>
  ))
  return (
    <div className="absolute inset-x-0 top-0 bottom-[76px] flex flex-col p-4" data-estado="listo">
      <div className="mb-3 flex flex-wrap items-center gap-3 text-xs text-texto-2">
        <label className="flex items-center gap-2">
          Izquierda
          <select
            className="h-7 rounded-md border border-borde bg-superficie-2 px-2 text-xs text-texto"
            value={linea.fotogramas.indexOf(a)}
            onChange={(e) => fijar({ comparaA: Number(e.target.value) })}
          >
            {opciones}
          </select>
        </label>
        <label className="flex items-center gap-2">
          Derecha
          <select
            className="h-7 rounded-md border border-borde bg-superficie-2 px-2 text-xs text-texto"
            value={linea.fotogramas.indexOf(b)}
            onChange={(e) => fijar({ comparaB: Number(e.target.value) })}
          >
            {opciones}
          </select>
        </label>
        <span className="text-texto-3">Arrastra la cortina; rueda para ampliar. Mismo estiramiento en todos los años.</span>
      </div>
      <div className="relative min-h-0 flex-1">
        <Comparador
          izquierda={{ url: urlArchivo(base, a.color), titulo: `${a.anio}${a.confiable === false ? ' · poco confiable' : ''}` }}
          derecha={{ url: urlArchivo(base, b.color), titulo: `${b.anio}${b.confiable === false ? ' · poco confiable' : ''}` }}
        />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------- barra de tiempo
const VELOCIDADES = [
  { s: 2, etiqueta: '0,5×' },
  { s: 1.2, etiqueta: '1×' },
  { s: 0.6, etiqueta: '2×' },
]

function BarraTiempo({ linea }: { linea: LineaTiempo }) {
  const { indice, reproduciendo, segundos, modo, irAIndice, alternarReproducir, fijar } = useMovimiento()
  const n = linea.fotogramas.length
  const i = indiceValido(linea, indice)

  // Reproducción en bucle
  useEffect(() => {
    if (!reproduciendo || modo !== 'mapa' || n < 2) return
    const t = window.setInterval(() => {
      const s = useMovimiento.getState()
      const actual = indiceValido(linea, s.indice)
      s.irAIndice((actual + 1) % n)
    }, segundos * 1000)
    return () => window.clearInterval(t)
  }, [reproduciendo, segundos, modo, n, linea])

  // Teclado: ←/→ año, espacio reproducir (no mientras se escribe)
  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return
      if (useTienda.getState().paletaAbierta) return
      const s = useMovimiento.getState()
      const actual = indiceValido(linea, s.indice)
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        s.alternarReproducir(false)
        s.irAIndice(Math.min(n - 1, actual + 1))
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        s.alternarReproducir(false)
        s.irAIndice(Math.max(0, actual - 1))
      } else if (e.key === ' ' && s.modo === 'mapa') {
        e.preventDefault()
        s.alternarReproducir()
      }
    }
    window.addEventListener('keydown', alTecla)
    return () => window.removeEventListener('keydown', alTecla)
  }, [linea, n])

  return (
    <div className="absolute inset-x-3 bottom-3 z-10 flex items-center gap-3 rounded-xl border border-borde bg-superficie/95 px-3 py-2.5 shadow-flotante backdrop-blur">
      <div className="flex items-center gap-1">
        <BotonIcono etiqueta="Año anterior (←)" onClick={() => { alternarReproducir(false); irAIndice(Math.max(0, i - 1)) }} disabled={modo !== 'mapa' || i === 0}>
          <ChevronLeft className="size-4" />
        </BotonIcono>
        <Boton
          variante="primario"
          tamano="sm"
          className="w-[92px]"
          onClick={() => alternarReproducir()}
          disabled={modo !== 'mapa' || n < 2}
          aria-label={reproduciendo ? 'Pausar (espacio)' : 'Reproducir (espacio)'}
        >
          {reproduciendo ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
          {reproduciendo ? 'Pausa' : 'Reproducir'}
        </Boton>
        <BotonIcono etiqueta="Año siguiente (→)" onClick={() => { alternarReproducir(false); irAIndice(Math.min(n - 1, i + 1)) }} disabled={modo !== 'mapa' || i === n - 1}>
          <ChevronRight className="size-4" />
        </BotonIcono>
      </div>

      <div className="min-w-0 flex-1">
        <div className="relative px-1.5">
          <Deslizador
            valor={i}
            min={0}
            max={Math.max(0, n - 1)}
            paso={1}
            etiqueta="Año"
            alCambiar={(v) => {
              alternarReproducir(false)
              irAIndice(Math.round(v))
            }}
          />
        </div>
        <ol className="mt-1 flex justify-between px-0.5" aria-label="Años">
          {linea.fotogramas.map((f, k) => (
            <li key={f.anio}>
              <button
                type="button"
                onClick={() => {
                  alternarReproducir(false)
                  irAIndice(k)
                }}
                className={clsx(
                  'flex items-center gap-0.5 rounded px-1 text-[11px] tabular transition-colors',
                  k === i ? 'font-semibold text-acento' : 'text-texto-3 hover:text-texto',
                )}
                title={aviso(f) ?? `${f.anio}: ${f.escenas ?? '—'} escenas`}
                aria-current={k === i}
              >
                {f.anio}
                {f.confiable === false && <AlertTriangle className="size-2.5 text-aviso" aria-label="poco confiable" />}
              </button>
            </li>
          ))}
        </ol>
      </div>

      <label className="flex items-center gap-1.5 text-[11px] text-texto-3">
        Velocidad
        <select
          className="h-7 rounded-md border border-borde bg-superficie-2 px-1.5 text-xs text-texto"
          value={segundos}
          onChange={(e) => fijar({ segundos: Number(e.target.value) })}
        >
          {VELOCIDADES.map((v) => (
            <option key={v.s} value={v.s}>
              {v.etiqueta}
            </option>
          ))}
        </select>
      </label>

      <div className="flex rounded-md border border-borde p-0.5" role="group" aria-label="Modo de vista">
        <button
          type="button"
          onClick={() => fijar({ modo: 'mapa' })}
          aria-pressed={modo === 'mapa'}
          className={clsx('flex h-6 items-center gap-1 rounded px-2 text-xs', modo === 'mapa' ? 'bg-acento-suave text-acento' : 'text-texto-2 hover:text-texto')}
        >
          <IconoMapa className="size-3.5" /> Mapa
        </button>
        <button
          type="button"
          onClick={() => {
            alternarReproducir(false)
            fijar({ modo: 'comparar' })
          }}
          aria-pressed={modo === 'comparar'}
          className={clsx('flex h-6 items-center gap-1 rounded px-2 text-xs', modo === 'comparar' ? 'bg-acento-suave text-acento' : 'text-texto-2 hover:text-texto')}
        >
          <Columns2 className="size-3.5" /> Comparar
        </button>
      </div>
    </div>
  )
}

// ============================================================================ panel
export function PanelMovimiento() {
  const { lineas, activa, cargando, error, reintentar, sinDatos } = useLineaActiva()
  const { indice, perdida, acumulada, cambio, ventanas, opPerdida, opCambio, elegirLinea, fijar, irAIndice } = useMovimiento()

  if (error) return <EstadoError error={error} alReintentar={reintentar} />
  if (sinDatos) return <EstadoVacio titulo="Sin líneas de tiempo" detalle="Ejecuta coca temporal para generarlas." />
  if (cargando || !activa) return <EsqueletoLista />

  const l = activa.linea
  const i = indiceValido(l, indice)
  const f = l.fotogramas[i]
  const regiones = lineas.filter((x) => x.linea.escala === 'region')
  const propias = lineas.filter((x) => x.linea.escala === 'ventana')
  const perdidaTotal = l.fotogramas.reduce((s, x) => s + (x.ha_perdida ?? 0), 0)
  const primero = l.anios[0]
  const ultimo = l.anios[l.anios.length - 1]

  return (
    <div className="pb-6">
      <TituloSeccion>Línea de tiempo</TituloSeccion>
      <div className="space-y-3 px-4">
        <Grupo titulo="Regiones · vista macro">
          {regiones.map((x) => (
            <OpcionLinea key={x.ruta} x={x} activa={x.ruta === activa.ruta} alElegir={() => elegirLinea(x.ruta)} />
          ))}
        </Grupo>
        <Grupo titulo="Ventanas de trabajo · 10 m">
          {propias.map((x) => (
            <OpcionLinea key={x.ruta} x={x} activa={x.ruta === activa.ruta} alElegir={() => elegirLinea(x.ruta)} />
          ))}
        </Grupo>
      </div>

      {f && (
        <>
          <TituloSeccion>Año {f.anio}</TituloSeccion>
          <dl className="grid grid-cols-2 gap-2 px-4">
            <Cifra titulo="Pérdida de bosque" valor={numero(f.ha_perdida, 0)} unidad="ha" />
            <Cifra titulo="Escenas Sentinel-2" valor={String(f.escenas ?? '—')} nota={f.cobertura != null ? `cobertura ${numero(f.cobertura * 100, 1)} %` : undefined} />
            <Cifra titulo="NDVI medio" valor={f.ndvi_medio != null ? numero(f.ndvi_medio, 3) : '—'} />
            <Cifra titulo="Cambio del embedding" valor={f.cambio_medio != null ? numero(f.cambio_medio, 3) : '—'} nota="distancia coseno vs año previo" />
          </dl>
          {aviso(f) && (
            <p className="mx-4 mt-2 flex items-start gap-1.5 rounded-md bg-aviso-suave px-2.5 py-2 text-[11px] leading-snug text-aviso" role="note">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> {aviso(f)}: el compuesto puede tener nubes o huecos; no compararlo como los demás años.
            </p>
          )}
        </>
      )}

      <TituloSeccion>Capas superpuestas</TituloSeccion>
      <ul className="space-y-1 px-2">
        <FilaSuperpuesta titulo="Pérdida de bosque del año" color={COLOR_PERDIDA} activo={perdida} alCambiar={(v) => fijar({ perdida: v })} opacidad={opPerdida} alOpacidad={(v) => fijar({ opPerdida: v })}>
          <label className="mt-1 flex items-center gap-2 text-[11px] text-texto-2">
            <Interruptor activo={acumulada} alCambiar={(v) => fijar({ acumulada: v })} etiqueta="Pérdida acumulada" />
            Acumulada desde {primero} (años previos atenuados)
          </label>
        </FilaSuperpuesta>
        <FilaSuperpuesta titulo="Cambio del embedding vs año anterior" color={COLOR_CAMBIO} activo={cambio} alCambiar={(v) => fijar({ cambio: v })} opacidad={opCambio} alOpacidad={(v) => fijar({ opCambio: v })} />
        <FilaSuperpuesta titulo="Recuadros de las ventanas de trabajo" color="#fde047" icono={<SquareDashed className="size-3" />} activo={ventanas} alCambiar={(v) => fijar({ ventanas: v })}>
          <p className="mt-1 text-[11px] text-texto-3">Clic en un recuadro para abrir sus zonas de interés.</p>
        </FilaSuperpuesta>
      </ul>

      <TituloSeccion>Serie {primero}–{ultimo}</TituloSeccion>
      <dl className="grid grid-cols-2 gap-2 px-4">
        <Cifra titulo="Bosque en 2000" valor={numero(l.ha_bosque_2000, 0)} unidad="ha" nota="Hansen, cobertura ≥ 30 %" />
        <Cifra
          titulo={`Pérdida ${primero}–${ultimo}`}
          valor={numero(perdidaTotal, 0)}
          unidad="ha"
          nota={l.ha_bosque_2000 > 0 ? `${numero((perdidaTotal / l.ha_bosque_2000) * 100, 1)} % del bosque de 2000` : undefined}
        />
      </dl>
      <div className="mt-3 space-y-4 px-4">
        <SerieAnual
          titulo="Pérdida de bosque"
          unidad="ha/año"
          tipo="barras"
          color={COLOR_PERDIDA}
          fotogramas={l.fotogramas}
          valor={(x) => x.ha_perdida}
          actual={i}
          alElegir={irAIndice}
          formato={(v) => numero(v, 0)}
        />
        <SerieAnual
          titulo="Cambio medio del embedding"
          unidad="distancia coseno"
          tipo="linea"
          color={COLOR_CAMBIO}
          fotogramas={l.fotogramas}
          valor={(x) => x.cambio_medio ?? null}
          actual={i}
          alElegir={irAIndice}
          formato={(v) => numero(v, 3)}
        />
        <SerieAnual
          titulo="NDVI medio"
          tipo="linea"
          color={COLOR_NDVI}
          fotogramas={l.fotogramas}
          valor={(x) => x.ndvi_medio ?? null}
          actual={i}
          alElegir={irAIndice}
          formato={(v) => numero(v, 3)}
        />
        <SerieCenso linea={l} />
      </div>

      {l.nota && <p className="mx-4 mt-4 text-[11px] leading-relaxed text-texto-3">{l.nota}</p>}
      <p className="mx-4 mt-3 flex flex-wrap items-center gap-1 text-[11px] text-texto-3">
        Atajos: <Tecla>←</Tecla> <Tecla>→</Tecla> año · <Tecla>Espacio</Tecla> reproducir
      </p>
    </div>
  )
}

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-[11px] font-medium text-texto-3">{titulo}</p>
      <div className="space-y-1">{children}</div>
    </div>
  )
}

function OpcionLinea({ x, activa, alElegir }: { x: EntradaLinea; activa: boolean; alElegir: () => void }) {
  const dudosos = x.linea.fotogramas.filter((f) => f.confiable === false).length
  return (
    <button
      type="button"
      onClick={alElegir}
      aria-pressed={activa}
      className={clsx(
        'flex w-full items-center gap-2 rounded-md border px-2.5 py-1.5 text-left transition-colors',
        activa ? 'border-acento/50 bg-acento-suave' : 'border-borde bg-superficie-2 hover:bg-superficie-3',
      )}
    >
      <span className={clsx('min-w-0 flex-1 truncate text-xs', activa ? 'font-semibold text-texto' : 'text-texto-2')}>{x.linea.titulo}</span>
      <Chip>{numero(x.linea.resolucion_m, 0)} m</Chip>
      {dudosos > 0 && (
        <span title={`${dudosos} año(s) poco confiable(s)`} className="text-aviso">
          <AlertTriangle className="size-3" />
        </span>
      )}
    </button>
  )
}

function Cifra({ titulo, valor, unidad, nota }: { titulo: string; valor: string; unidad?: string; nota?: string }) {
  return (
    <div className="rounded-lg border border-borde bg-superficie-2 px-3 py-2.5">
      <dt className="truncate text-[11px] text-texto-3">{titulo}</dt>
      <dd className="mt-0.5 flex items-baseline gap-1">
        <span className="text-lg font-semibold tracking-tight tabular">{valor}</span>
        {unidad && <span className="text-xs text-texto-3">{unidad}</span>}
      </dd>
      {nota && <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-snug text-texto-3">{nota}</p>}
    </div>
  )
}

function FilaSuperpuesta({
  titulo,
  color,
  icono,
  activo,
  alCambiar,
  opacidad,
  alOpacidad,
  children,
}: {
  titulo: string
  color: string
  icono?: ReactNode
  activo: boolean
  alCambiar: (v: boolean) => void
  opacidad?: number
  alOpacidad?: (v: number) => void
  children?: ReactNode
}) {
  return (
    <li className={clsx('rounded-md border px-2.5 py-2 transition-colors', activo ? 'border-borde bg-superficie-2' : 'border-transparent')}>
      <div className="flex items-center gap-2.5">
        <Interruptor activo={activo} alCambiar={alCambiar} etiqueta={titulo} />
        <span className="flex size-3 items-center justify-center rounded-sm" style={{ background: icono ? 'transparent' : color, color }} aria-hidden>
          {icono}
        </span>
        <span className="min-w-0 flex-1 truncate text-xs">{titulo}</span>
      </div>
      {activo && (alOpacidad || children) && (
        <div className="mt-2 pl-[42px]">
          {alOpacidad && opacidad != null && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-texto-3">Opacidad</span>
              <Deslizador valor={opacidad} alCambiar={alOpacidad} etiqueta={`Opacidad: ${titulo}`} />
              <span className="w-9 text-right text-[11px] tabular text-texto-2">{numero(opacidad * 100, 0)} %</span>
            </div>
          )}
          {children}
        </div>
      )}
    </li>
  )
}

// ---------------------------------------------------------------------------- gráficos de la serie
function useAncho(predeterminado = 320): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null)
  const [ancho, setAncho] = useState(predeterminado)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const medir = () => {
      const w = Math.round(el.getBoundingClientRect().width)
      if (w > 0) setAncho(w)
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, ancho]
}

function SerieAnual({
  titulo,
  unidad,
  tipo,
  color,
  fotogramas,
  valor,
  actual,
  alElegir,
  formato,
}: {
  titulo: string
  unidad?: string
  tipo: 'barras' | 'linea'
  color: string
  fotogramas: Fotograma[]
  valor: (f: Fotograma) => number | null
  actual: number
  alElegir: (i: number) => void
  formato: (v: number) => string
}) {
  const [ref, ancho] = useAncho()
  const [sobre, setSobre] = useState<number | null>(null)
  const alto = 92
  const m = { i: 6, d: 6, s: 8, b: 18 }
  const vals = fotogramas.map(valor)
  const finitos = vals.filter((v): v is number => v != null && Number.isFinite(v))
  if (finitos.length === 0) return null
  const max = Math.max(...finitos)
  const min = tipo === 'barras' ? 0 : Math.min(...finitos)
  const rango = max - min || Math.abs(max) || 1
  const lo = tipo === 'barras' ? 0 : min - rango * 0.15
  const hi = max + rango * 0.12
  const n = fotogramas.length
  const paso = (ancho - m.i - m.d) / n
  const x = (k: number) => m.i + paso * (k + 0.5)
  const y = (v: number) => m.s + (alto - m.s - m.b) * (1 - (v - lo) / (hi - lo || 1))
  const k0 = sobre ?? actual
  const v0 = vals[k0]
  const pts = vals.map((v, k) => (v == null ? null : ([x(k), y(v)] as const)))
  // Línea sin interpolar huecos: segmentos solo entre años consecutivos con dato
  const segmentos: string[] = []
  let actualSeg: string[] = []
  pts.forEach((p) => {
    if (p) actualSeg.push(`${p[0]},${p[1]}`)
    else if (actualSeg.length) {
      segmentos.push(actualSeg.join(' '))
      actualSeg = []
    }
  })
  if (actualSeg.length) segmentos.push(actualSeg.join(' '))

  return (
    <figure ref={ref} className="min-w-0">
      <figcaption className="mb-1 flex items-baseline justify-between gap-2 text-[11px]">
        <span className="font-medium text-texto-2">
          {titulo}
          {unidad && <span className="ml-1 font-normal text-texto-3">({unidad})</span>}
        </span>
        <span className="tabular text-texto">
          {fotogramas[k0]?.anio}: <b>{v0 != null ? formato(v0) : '—'}</b>
        </span>
      </figcaption>
      <svg width={ancho} height={alto} className="block overflow-visible" role="img" aria-label={`${titulo} por año`} onMouseLeave={() => setSobre(null)}>
        <line x1={m.i} x2={ancho - m.d} y1={alto - m.b} y2={alto - m.b} stroke="var(--borde-fuerte)" />
        {tipo === 'barras' &&
          vals.map((v, k) => {
            if (v == null) return null
            const f = fotogramas[k]
            const dudoso = f?.confiable === false
            const h = alto - m.b - y(v)
            return (
              <rect
                key={k}
                x={x(k) - paso * 0.32}
                y={y(v)}
                width={paso * 0.64}
                height={Math.max(h, 0.5)}
                rx={2}
                fill={color}
                opacity={k === actual ? 1 : dudoso ? 0.35 : 0.6}
                stroke={k === actual ? 'var(--texto)' : 'none'}
                strokeWidth={1}
                strokeDasharray={dudoso ? '2 2' : undefined}
              />
            )
          })}
        {tipo === 'linea' && (
          <>
            {segmentos.map((s, k) => (
              <polyline key={k} points={s} fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" />
            ))}
            {pts.map((p, k) =>
              p ? (
                <circle
                  key={k}
                  cx={p[0]}
                  cy={p[1]}
                  r={k === actual ? 4 : 2.6}
                  fill={fotogramas[k]?.confiable === false ? 'var(--superficie)' : color}
                  stroke={color}
                  strokeWidth={1.5}
                />
              ) : null,
            )}
          </>
        )}
        {fotogramas.map((f, k) => (
          <g key={f.anio}>
            <text x={x(k)} y={alto - 5} textAnchor="middle" className="tabular" fontSize={9.5} fill={k === actual ? 'var(--acento)' : 'var(--texto-3)'} fontWeight={k === actual ? 600 : 400}>
              {String(f.anio).slice(2)}
            </text>
            <rect
              x={x(k) - paso / 2}
              y={0}
              width={paso}
              height={alto}
              fill="transparent"
              className="cursor-pointer"
              onMouseEnter={() => setSobre(k)}
              onClick={() => alElegir(k)}
            >
              <title>
                {f.anio}: {vals[k] != null ? formato(vals[k] as number) : 'sin dato'}
                {f.confiable === false ? ' · poco confiable' : ''}
              </title>
            </rect>
          </g>
        ))}
      </svg>
    </figure>
  )
}

function SerieCenso({ linea }: { linea: LineaTiempo }) {
  const [ref, ancho] = useAncho()
  const puntos = linea.censo ?? []
  if (!linea.municipio_censo) {
    return (
      <p className="rounded-md border border-borde bg-superficie-2 px-3 py-2 text-[11px] leading-snug text-texto-3">
        Censo de coca: esta línea no tiene municipio de referencia (ventana de control o sin cifras verificadas).
      </p>
    )
  }
  const alto = 92
  const m = { i: 6, d: 6, s: 10, b: 18 }
  const anios = linea.anios
  const n = anios.length
  const paso = (ancho - m.i - m.d) / n
  const x = (anio: number) => m.i + paso * (anios.indexOf(anio) + 0.5)
  const max = Math.max(1, ...puntos.map((p) => p.ha)) * 1.15
  const y = (v: number) => m.s + (alto - m.s - m.b) * (1 - v / max)
  return (
    <figure ref={ref} className="min-w-0">
      <figcaption className="mb-1 flex items-baseline justify-between gap-2 text-[11px]">
        <span className="font-medium text-texto-2">
          Censo de coca · {linea.municipio_censo}
          <span className="ml-1 font-normal text-texto-3">(ha, eje propio)</span>
        </span>
        <span className="text-texto-3">{puntos.length} años con cifra</span>
      </figcaption>
      {puntos.length === 0 ? (
        <p className="text-[11px] text-texto-3">Sin cifras verificadas para este municipio.</p>
      ) : (
        <svg width={ancho} height={alto} className="block overflow-visible" role="img" aria-label={`Censo de coca de ${linea.municipio_censo}`}>
          <line x1={m.i} x2={ancho - m.d} y1={alto - m.b} y2={alto - m.b} stroke="var(--borde-fuerte)" />
          {puntos
            .filter((p) => anios.includes(p.anio))
            .map((p) => (
              <g key={p.anio}>
                <line x1={x(p.anio)} x2={x(p.anio)} y1={alto - m.b} y2={y(p.ha)} stroke={COLOR_CENSO} strokeOpacity={0.35} strokeDasharray="2 2" />
                <circle cx={x(p.anio)} cy={y(p.ha)} r={4.5} fill={COLOR_CENSO} stroke="var(--superficie)" strokeWidth={1.5}>
                  <title>
                    {p.anio}: {numero(p.ha, 0)} ha — {p.fuente}
                  </title>
                </circle>
                <text x={x(p.anio)} y={y(p.ha) - 8} textAnchor="middle" fontSize={9.5} className="tabular" fill="var(--texto-2)">
                  {numero(p.ha / 1000, 1)} mil
                </text>
              </g>
            ))}
          {anios.map((a) => (
            <text key={a} x={x(a)} y={alto - 5} textAnchor="middle" fontSize={9.5} className="tabular" fill="var(--texto-3)">
              {String(a).slice(2)}
            </text>
          ))}
        </svg>
      )}
      <p className="mt-1 text-[10.5px] leading-snug text-texto-3">
        Solo años con cifra verificada; no se interpola entre puntos. Es la cifra del municipio{linea.escala === 'region' ? ', no la de toda la región del mapa' : ''}.
      </p>
    </figure>
  )
}
