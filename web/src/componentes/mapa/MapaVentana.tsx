import maplibregl, {
  type GeoJSONSource,
  type MapGeoJSONFeature,
  type MapLayerMouseEvent,
  type StyleSpecification,
} from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { useTienda, type ClaveCapa } from '../../estado/tienda'
import { expresionColor } from '../../lib/color'
import { urlArchivo } from '../../lib/datos'
import { encuadrarVentana, idCapa, idFuente, refMapa } from '../../lib/mapa'
import type { Manifiesto } from '../../tipos/manifiesto.gen'

const ESRI =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'

function colorCss(nombre: string, respaldo: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(nombre).trim()
  return v || respaldo
}

function estiloInicial(): StyleSpecification {
  return {
    version: 8,
    sources: {
      base: {
        type: 'raster',
        tiles: [ESRI],
        tileSize: 256,
        maxzoom: 18, // Esri no tiene imagen del nivel 19 en adelante (tesela gris): se amplía la del 18
        attribution:
          'Imagen base © <a href="https://www.esri.com" target="_blank" rel="noreferrer">Esri</a>, Maxar, Earthstar Geographics',
      },
    },
    layers: [
      { id: 'fondo', type: 'background', paint: { 'background-color': colorCss('--fondo', '#0a0f17') } },
      { id: 'base', type: 'raster', source: 'base', paint: { 'raster-fade-duration': 150 } },
    ],
  }
}

interface Props {
  manifiesto: Manifiesto
  base: string
  oculto: boolean
}

/** Mapa único de la app. Las capas se crean una vez por manifiesto; luego solo cambian visibilidad y opacidad. */
/** Orden de apilado de los grupos ráster (menor = más abajo). */
const ORDEN_Z: Record<string, number> = { base: 0, indices: 1, terreno: 2, contexto: 3, control: 4, patron: 5 }

export function MapaVentana({ manifiesto, base, oculto }: Props) {
  const contenedor = useRef<HTMLDivElement>(null)
  const [mapa, setMapa] = useState<maplibregl.Map | null>(null)
  const [listo, setListo] = useState(false)
  const [baseFallo, setBaseFallo] = useState(false)
  /** Se incrementa cada vez que se reconstruyen las capas, para reaplicar visibilidad y estados. */
  const [version, setVersion] = useState(0)
  const creadas = useRef<{ capas: string[]; fuentes: string[] }>({ capas: [], fuentes: [] })
  const hover = useRef<{ fuente: string; id: string | number } | null>(null)
  const sel = useRef<{ fuente: string; id: string | number } | null>(null)

  const visibles = useTienda((s) => s.visibles)
  const opacidades = useTienda((s) => s.opacidades)
  const tema = useTienda((s) => s.tema)
  const baseSatelital = useTienda((s) => s.baseSatelital)
  const seleccion = useTienda((s) => s.seleccion)

  // Crear el mapa una sola vez
  useEffect(() => {
    if (!contenedor.current) return
    const m = new maplibregl.Map({
      container: contenedor.current,
      style: estiloInicial(),
      center: [manifiesto.ventana.lon, manifiesto.ventana.lat],
      zoom: 12,
      attributionControl: { compact: true },
      canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true },
      maxPitch: 0,
      dragRotate: false,
    })
    m.touchZoomRotate.disableRotation()
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right')
    m.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: 120 }), 'bottom-left')
    m.on('error', (e) => {
      const fuente = (e as { sourceId?: string }).sourceId
      if (fuente === 'base') setBaseFallo(true)
      else console.warn('Mapa:', e.error?.message ?? e)
    })
    m.on('load', () => setListo(true))
    refMapa.actual = m
    setMapa(m)
    const ro = new ResizeObserver(() => m.resize())
    ro.observe(contenedor.current)
    return () => {
      ro.disconnect()
      refMapa.actual = null
      m.remove()
    }
    // El centro inicial solo importa al crear; los cambios de manifiesto se manejan abajo.
  }, [])

  // (Re)construir capas cuando cambia el manifiesto
  useEffect(() => {
    if (!mapa || !listo) return
    const m = mapa
    for (const c of creadas.current.capas) if (m.getLayer(c)) m.removeLayer(c)
    for (const f of creadas.current.fuentes) if (m.getSource(f)) m.removeSource(f)
    creadas.current = { capas: [], fuentes: [] }
    hover.current = null
    sel.current = null

    const v = manifiesto.ventana
    const esq = v.esquinas_wgs84.map((p) => [p[0] ?? 0, p[1] ?? 0] as [number, number])
    if (esq.length !== 4) {
      console.error('esquinas_wgs84 debe tener 4 puntos')
      return
    }
    const coords = esq as [[number, number], [number, number], [number, number], [number, number]]
    const anillo = [...coords, coords[0]]
    const fuentes = creadas.current.fuentes
    const capas = creadas.current.capas
    const acento = colorCss('--acento', '#2dd4bf')

    // Ráster debajo de los vectores, apilados por grupo (imagen base abajo, patrón arriba) y,
    // dentro de cada grupo, en orden inverso al del manifiesto: la primera capa listada queda encima.
    // Así no depende de en qué orden el pipeline añadió las capas (p. ej. las del modelo en el Ciclo 1).
    const ordenadas = manifiesto.capas
      .map((c, i) => ({ c, i }))
      .sort((a, b) => (ORDEN_Z[a.c.grupo] ?? 3) - (ORDEN_Z[b.c.grupo] ?? 3) || b.i - a.i)
      .map((x) => x.c)
    for (const c of ordenadas) {
      const clave: ClaveCapa = `r:${c.id}`
      const f = idFuente(clave)
      m.addSource(f, { type: 'image', url: urlArchivo(base, c.archivo), coordinates: coords })
      fuentes.push(f)
      const id = idCapa(clave)
      m.addLayer({
        id,
        type: 'raster',
        source: f,
        layout: { visibility: 'none' },
        paint: { 'raster-opacity': c.opacidad ?? 0.85, 'raster-resampling': 'nearest', 'raster-fade-duration': 0 },
      })
      capas.push(id)
    }

    // Máscara fuera de la ventana y contorno
    m.addSource('ventana', {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { tipo: 'mascara' },
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [-180, -85],
                  [180, -85],
                  [180, 85],
                  [-180, 85],
                  [-180, -85],
                ],
                [...anillo].reverse(),
              ],
            },
          },
          { type: 'Feature', properties: { tipo: 'borde' }, geometry: { type: 'Polygon', coordinates: [anillo] } },
        ],
      },
    })
    fuentes.push('ventana')
    m.addLayer({
      id: 'ventana-mascara',
      type: 'fill',
      source: 'ventana',
      filter: ['==', ['get', 'tipo'], 'mascara'],
      paint: { 'fill-color': '#000000', 'fill-opacity': 0.38 },
    })
    capas.push('ventana-mascara')

    // Vectores
    for (const vec of manifiesto.vectores) {
      const clave: ClaveCapa = `v:${vec.id}`
      const f = idFuente(clave)
      m.addSource(f, { type: 'geojson', data: urlArchivo(base, vec.archivo), generateId: true })
      fuentes.push(f)
      const color = expresionColor(vec.leyenda, vec.campo_color)
      if (vec.geometria === 'punto') {
        const id = idCapa(clave, 'punto')
        m.addLayer({
          id,
          type: 'circle',
          source: f,
          layout: { visibility: 'none' },
          paint: {
            'circle-color': color,
            'circle-radius': ['case', ['boolean', ['feature-state', 'hover'], false], 7, 5],
            'circle-stroke-color': ['case', ['boolean', ['feature-state', 'sel'], false], acento, '#ffffff'],
            'circle-stroke-width': ['case', ['boolean', ['feature-state', 'sel'], false], 2.5, 1],
          },
        })
        capas.push(id)
      } else {
        const relleno = idCapa(clave, 'relleno')
        const linea = idCapa(clave, 'linea')
        m.addLayer({
          id: relleno,
          type: 'fill',
          source: f,
          layout: { visibility: 'none' },
          paint: {
            'fill-color': color,
            'fill-opacity': [
              'case',
              ['boolean', ['feature-state', 'sel'], false],
              0.85,
              ['boolean', ['feature-state', 'hover'], false],
              0.75,
              0.5,
            ],
          },
        })
        m.addLayer({
          id: linea,
          type: 'line',
          source: f,
          layout: { visibility: 'none', 'line-join': 'round' },
          paint: {
            'line-color': [
              'case',
              ['boolean', ['feature-state', 'sel'], false],
              acento,
              ['boolean', ['feature-state', 'hover'], false],
              '#ffffff',
              color,
            ],
            'line-width': [
              'case',
              ['boolean', ['feature-state', 'sel'], false],
              2.5,
              ['boolean', ['feature-state', 'hover'], false],
              1.8,
              0.8,
            ],
          },
        })
        capas.push(relleno, linea)
      }
    }

    m.addLayer({
      id: 'ventana-borde',
      type: 'line',
      source: 'ventana',
      filter: ['==', ['get', 'tipo'], 'borde'],
      paint: { 'line-color': acento, 'line-width': 1.6, 'line-dasharray': [3, 2] },
    })
    capas.push('ventana-borde')

    const b = v.bbox_wgs84
    refMapa.bbox = [b[0] ?? 0, b[1] ?? 0, b[2] ?? 0, b[3] ?? 0]
    encuadrarVentana(false)
    // Forzar que el efecto de visibilidad se aplique sobre las capas nuevas
    setVersion((n) => n + 1)
  }, [mapa, listo, manifiesto, base])

  // Visibilidad y opacidad
  useEffect(() => {
    if (!mapa || !listo) return
    const vis = new Set(visibles)
    for (const c of manifiesto.capas) {
      const clave: ClaveCapa = `r:${c.id}`
      const id = idCapa(clave)
      if (!mapa.getLayer(id)) continue
      mapa.setLayoutProperty(id, 'visibility', vis.has(clave) ? 'visible' : 'none')
      mapa.setPaintProperty(id, 'raster-opacity', opacidades[clave] ?? c.opacidad ?? 0.85)
    }
    for (const vec of manifiesto.vectores) {
      const clave: ClaveCapa = `v:${vec.id}`
      const mostrar = vis.has(clave) ? 'visible' : 'none'
      const op = opacidades[clave] ?? 1
      for (const suf of vec.geometria === 'punto' ? ['punto'] : ['relleno', 'linea']) {
        const id = idCapa(clave, suf)
        if (!mapa.getLayer(id)) continue
        mapa.setLayoutProperty(id, 'visibility', mostrar)
        if (suf === 'relleno') {
          mapa.setPaintProperty(id, 'fill-opacity', [
            'case',
            ['boolean', ['feature-state', 'sel'], false],
            Math.min(1, 0.85 * op + 0.1),
            ['boolean', ['feature-state', 'hover'], false],
            0.75 * op,
            0.5 * op,
          ])
        } else if (suf === 'linea') {
          mapa.setPaintProperty(id, 'line-opacity', Math.max(0.25, op))
        } else {
          mapa.setPaintProperty(id, 'circle-opacity', op)
        }
      }
    }
  }, [mapa, listo, manifiesto, visibles, opacidades, version])

  // Tema y base satelital
  useEffect(() => {
    if (!mapa || !listo) return
    mapa.setPaintProperty('fondo', 'background-color', colorCss('--fondo', '#0a0f17'))
    const acento = colorCss('--acento', '#2dd4bf')
    if (mapa.getLayer('ventana-borde')) mapa.setPaintProperty('ventana-borde', 'line-color', acento)
  }, [mapa, listo, tema])

  useEffect(() => {
    if (!mapa || !listo) return
    mapa.setLayoutProperty('base', 'visibility', baseSatelital ? 'visible' : 'none')
  }, [mapa, listo, baseSatelital])

  // Interacción: hover y selección sobre capas vector interactivas
  useEffect(() => {
    if (!mapa || !listo) return
    const interactivas = manifiesto.vectores.map((vec) =>
      idCapa(`v:${vec.id}`, vec.geometria === 'punto' ? 'punto' : 'relleno'),
    )
    const fuenteDeCapa = new Map(
      manifiesto.vectores.map((vec) => [
        idCapa(`v:${vec.id}`, vec.geometria === 'punto' ? 'punto' : 'relleno'),
        { fuente: idFuente(`v:${vec.id}`), id: vec.id },
      ]),
    )

    const limpiarHover = () => {
      if (hover.current && mapa.getSource(hover.current.fuente)) {
        mapa.setFeatureState({ source: hover.current.fuente, id: hover.current.id }, { hover: false })
      }
      hover.current = null
    }

    const primeraBajo = (e: MapLayerMouseEvent): MapGeoJSONFeature | undefined => {
      const activas = interactivas.filter((l) => mapa.getLayer(l) && mapa.getLayoutProperty(l, 'visibility') === 'visible')
      if (activas.length === 0) return undefined
      return mapa.queryRenderedFeatures(e.point, { layers: activas })[0]
    }

    const alMover = (e: MapLayerMouseEvent) => {
      const f = primeraBajo(e)
      const info = f ? fuenteDeCapa.get(f.layer.id) : undefined
      if (!f || !info || f.id === undefined) {
        limpiarHover()
        mapa.getCanvas().style.cursor = ''
        return
      }
      if (hover.current?.fuente === info.fuente && hover.current.id === f.id) return
      limpiarHover()
      hover.current = { fuente: info.fuente, id: f.id }
      mapa.setFeatureState({ source: info.fuente, id: f.id }, { hover: true })
      mapa.getCanvas().style.cursor = 'pointer'
    }

    const alClic = (e: MapLayerMouseEvent) => {
      const f = primeraBajo(e)
      const info = f ? fuenteDeCapa.get(f.layer.id) : undefined
      if (!f || !info) {
        useTienda.getState().seleccionar(null)
        return
      }
      useTienda.getState().seleccionar({
        capa: info.id,
        id: f.id,
        propiedades: (f.properties ?? {}) as Record<string, unknown>,
      })
    }

    mapa.on('mousemove', alMover)
    mapa.on('mouseout', limpiarHover)
    mapa.on('click', alClic)
    return () => {
      mapa.off('mousemove', alMover)
      mapa.off('mouseout', limpiarHover)
      mapa.off('click', alClic)
    }
  }, [mapa, listo, manifiesto, version])

  // Reflejar la selección (también si se limpia desde el panel)
  useEffect(() => {
    if (!mapa || !listo) return
    if (sel.current && mapa.getSource(sel.current.fuente)) {
      mapa.setFeatureState({ source: sel.current.fuente, id: sel.current.id }, { sel: false })
    }
    sel.current = null
    if (seleccion && seleccion.id !== undefined) {
      const fuente = idFuente(`v:${seleccion.capa}`)
      const src = mapa.getSource(fuente) as GeoJSONSource | undefined
      if (src) {
        mapa.setFeatureState({ source: fuente, id: seleccion.id }, { sel: true })
        sel.current = { fuente, id: seleccion.id }
      }
    }
  }, [mapa, listo, seleccion, version])

  return (
    <div
      className={oculto ? 'invisible absolute inset-0 [&_.maplibregl-control-container]:hidden' : 'absolute inset-0'}
      aria-hidden={oculto}
      data-estado={!listo ? 'creando' : version > 0 ? 'listo' : 'cargado'}
      data-capas-visibles={visibles.join(',')}
    >
      <div ref={contenedor} className="size-full" role="region" aria-label="Mapa de la ventana de análisis" />
      {baseSatelital && baseFallo && (
        <div className="pointer-events-none absolute top-3 left-1/2 z-10 -translate-x-1/2 rounded-md border border-borde bg-superficie/90 px-3 py-1.5 text-xs text-texto-2 shadow-flotante backdrop-blur">
          La imagen base satelital no está disponible (sin conexión). Se muestra el fondo liso.
        </div>
      )}
    </div>
  )
}
