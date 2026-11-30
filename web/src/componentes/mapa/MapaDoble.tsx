import maplibregl, { type GeoJSONSource, type ImageSource, type StyleSpecification } from 'maplibre-gl'
import type { FeatureCollection } from 'geojson'
import { useEffect, useRef, useState, type ReactNode } from 'react'

const ESRI =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
const VACIO: FeatureCollection = { type: 'FeatureCollection', features: [] }

type Esquinas = [[number, number], [number, number], [number, number], [number, number]]

export interface DatosMapaDoble {
  /** URL del PNG Sentinel-2 de la ventana y sus cuatro esquinas (sup-izq, sup-der, inf-der, inf-izq) */
  imagen: { url: string; esquinas: Esquinas } | null
  objetos: FeatureCollection | null
  objetoId: number | null
  encuadre: [[number, number], [number, number]] | null
  /** Cambia con cada objeto: fuerza el reencuadre aunque el bbox coincida */
  claveEncuadre: string | null
}

function colorCss(nombre: string, respaldo: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(nombre).trim()
  return v || respaldo
}

function estilo(conEsri: boolean): StyleSpecification {
  return {
    version: 8,
    sources: conEsri
      ? {
          esri: {
            type: 'raster',
            tiles: [ESRI],
            tileSize: 256,
            maxzoom: 18, // Esri no tiene imagen del nivel 19 en adelante (tesela gris): se amplía la del 18
            attribution:
              '© <a href="https://www.esri.com" target="_blank" rel="noreferrer">Esri</a>, Maxar, Earthstar',
          },
        }
      : {},
    layers: [
      { id: 'fondo', type: 'background', paint: { 'background-color': colorCss('--fondo', '#0a0f17') } },
      ...(conEsri ? [{ id: 'esri', type: 'raster' as const, source: 'esri', paint: { 'raster-fade-duration': 120 } }] : []),
    ],
  }
}

const AMARILLO = '#fde047'

/** Añade la fuente de objetos y sus capas (vecinos tenues, objeto actual destacado con halo). */
function capasObjetos(m: maplibregl.Map) {
  m.addSource('objetos', { type: 'geojson', data: VACIO })
  m.addLayer({
    id: 'vecinos',
    type: 'line',
    source: 'objetos',
    paint: { 'line-color': '#ffffff', 'line-opacity': 0.38, 'line-width': 0.9 },
    filter: ['==', ['literal', 1], 0],
  })
  m.addLayer({
    id: 'actual-halo',
    type: 'line',
    source: 'objetos',
    layout: { 'line-join': 'round' },
    paint: { 'line-color': '#000000', 'line-opacity': 0.65, 'line-width': 5.5 },
    filter: ['==', ['literal', 1], 0],
  })
  m.addLayer({
    id: 'actual',
    type: 'line',
    source: 'objetos',
    layout: { 'line-join': 'round' },
    paint: { 'line-color': AMARILLO, 'line-width': 2.4 },
    filter: ['==', ['literal', 1], 0],
  })
}

function filtrar(m: maplibregl.Map, id: number | null) {
  const igual: maplibregl.FilterSpecification =
    id === null ? ['==', ['literal', 1], 0] : ['==', ['to-number', ['get', 'id']], id]
  const distinto: maplibregl.FilterSpecification =
    id === null ? ['==', ['literal', 1], 1] : ['!=', ['to-number', ['get', 'id']], id]
  m.setFilter('vecinos', distinto)
  m.setFilter('actual-halo', igual)
  m.setFilter('actual', igual)
}

interface Props {
  datos: DatosMapaDoble
  etiquetaIzq: string
  etiquetaDer: string
  /** Segunda línea discreta bajo la etiqueta del mapa derecho (p. ej. el zoom útil de la imagen). */
  notaDer?: string
}

/** Dos mapas con movimiento y zoom enlazados: Sentinel-2 de la ventana (izq.) y muy alta resolución (der.). */
export function MapaDoble({ datos, etiquetaIzq, etiquetaDer, notaDer }: Props) {
  const refIzq = useRef<HTMLDivElement>(null)
  const refDer = useRef<HTMLDivElement>(null)
  const [mapas, setMapas] = useState<{ izq: maplibregl.Map; der: maplibregl.Map } | null>(null)
  const [cargados, setCargados] = useState(0)
  const [esriFallo, setEsriFallo] = useState(false)
  const [pintado, setPintado] = useState<string | null>(null)
  const imagenActual = useRef<string | null>(null)
  const objetosActuales = useRef<FeatureCollection | null>(null)

  useEffect(() => {
    if (!refIzq.current || !refDer.current) return
    const comun = {
      maxPitch: 0,
      dragRotate: false,
      center: [-73, 6] as [number, number],
      zoom: 5,
      fadeDuration: 0,
    }
    const izq = new maplibregl.Map({ container: refIzq.current, style: estilo(false), attributionControl: false, ...comun })
    const der = new maplibregl.Map({ container: refDer.current, style: estilo(true), attributionControl: { compact: true }, ...comun })
    for (const m of [izq, der]) {
      m.touchZoomRotate.disableRotation()
      m.on('load', () => {
        capasObjetos(m)
        setCargados((n) => n + 1)
      })
    }
    izq.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: 100 }), 'bottom-left')
    izq.addControl(
      new maplibregl.AttributionControl({ compact: true, customAttribution: 'Contiene datos Copernicus Sentinel-2' }),
    )
    der.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: 100 }), 'bottom-left')
    der.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right')
    der.on('error', (e) => {
      if ((e as { sourceId?: string }).sourceId === 'esri') setEsriFallo(true)
      else console.warn('Mapa (muy alta resolución):', e.error?.message ?? e)
    })
    izq.on('error', (e) => console.warn('Mapa (Sentinel-2):', e.error?.message ?? e))

    // Sincronía: lo que mueve un mapa lo replica el otro (bandera para evitar el eco)
    let replicando = false
    const enlazar = (a: maplibregl.Map, b: maplibregl.Map) =>
      a.on('move', () => {
        if (replicando) return
        replicando = true
        b.jumpTo({ center: a.getCenter(), zoom: a.getZoom(), bearing: 0, pitch: 0 })
        replicando = false
      })
    enlazar(izq, der)
    enlazar(der, izq)

    setMapas({ izq, der })
    const ro = new ResizeObserver(() => {
      izq.resize()
      der.resize()
    })
    ro.observe(refIzq.current)
    ro.observe(refDer.current)
    return () => {
      ro.disconnect()
      izq.remove()
      der.remove()
    }
  }, [])

  const listos = mapas !== null && cargados >= 2

  // Imagen Sentinel-2 de la ventana (se crea la primera vez y luego solo se actualiza)
  useEffect(() => {
    if (!listos || !mapas || !datos.imagen) return
    const { izq } = mapas
    const clave = `${datos.imagen.url}|${datos.imagen.esquinas.flat().join(',')}`
    if (imagenActual.current === clave) return
    const fuente = izq.getSource('s2') as ImageSource | undefined
    if (fuente) {
      fuente.updateImage({ url: datos.imagen.url, coordinates: datos.imagen.esquinas })
    } else {
      izq.addSource('s2', { type: 'image', url: datos.imagen.url, coordinates: datos.imagen.esquinas })
      izq.addLayer(
        { id: 's2', type: 'raster', source: 's2', paint: { 'raster-resampling': 'nearest', 'raster-fade-duration': 0 } },
        'vecinos',
      )
    }
    imagenActual.current = clave
  }, [listos, mapas, datos.imagen])

  // Polígonos de la ventana
  useEffect(() => {
    if (!listos || !mapas || !datos.objetos || objetosActuales.current === datos.objetos) return
    for (const m of [mapas.izq, mapas.der]) (m.getSource('objetos') as GeoJSONSource | undefined)?.setData(datos.objetos)
    objetosActuales.current = datos.objetos
  }, [listos, mapas, datos.objetos])

  // Objeto actual: filtro y encuadre
  useEffect(() => {
    if (!listos || !mapas) return
    for (const m of [mapas.izq, mapas.der]) filtrar(m, datos.objetoId)
    if (datos.encuadre && datos.claveEncuadre) {
      mapas.izq.fitBounds(datos.encuadre, { padding: 16, duration: 0, maxZoom: 18.5 })
      setPintado(datos.claveEncuadre)
    }
  }, [listos, mapas, datos.objetoId, datos.encuadre, datos.claveEncuadre])

  const estado = !listos
    ? 'creando'
    : !datos.claveEncuadre
      ? 'vacio'
      : pintado === datos.claveEncuadre && datos.objetos && datos.imagen
        ? 'listo'
        : 'cargando'

  return (
    <div className="absolute inset-0 grid grid-cols-2 gap-px bg-borde" data-etiquetado-estado={estado}>
      <Panelito etiqueta={etiquetaIzq}>
        <div ref={refIzq} className="size-full" role="region" aria-label={etiquetaIzq} />
      </Panelito>
      <Panelito etiqueta={etiquetaDer} nota={notaDer}>
        <div ref={refDer} className="size-full" role="region" aria-label={etiquetaDer} />
        {esriFallo && (
          <div className="pointer-events-none absolute inset-x-6 top-12 z-10 rounded-md border border-borde bg-superficie/90 px-3 py-2 text-center text-xs text-texto-2 shadow-flotante backdrop-blur">
            La imagen de muy alta resolución no está disponible (sin conexión). Marca «Incierto» si no puedes decidir.
          </div>
        )}
      </Panelito>
    </div>
  )
}

function Panelito({ etiqueta, nota, children }: { etiqueta: string; nota?: string; children: ReactNode }) {
  return (
    <div className="relative min-w-0 bg-fondo">
      {children}
      <div className="pointer-events-none absolute top-2 left-2 z-10 max-w-[calc(100%-1rem)] rounded bg-black/65 px-2 py-1 text-[11px] font-medium text-white/90 backdrop-blur-sm">
        {etiqueta}
        {nota && <div className="mt-0.5 text-[10px] font-normal text-white/70">{nota}</div>}
      </div>
    </div>
  )
}
