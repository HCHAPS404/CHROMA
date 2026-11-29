import type { Map as MLMap } from 'maplibre-gl'

/** Referencia global a la instancia del mapa (una sola en la app), para acciones externas. */
export const refMapa: { actual: MLMap | null; bbox: [number, number, number, number] | null } = {
  actual: null,
  bbox: null,
}

// Acceso para pruebas automáticas y depuración desde la consola (solo lectura en la práctica).
declare global {
  interface Window {
    __pdiCoca?: typeof refMapa
  }
}
window.__pdiCoca = refMapa

export function encuadrarVentana(animar = true) {
  const m = refMapa.actual
  const b = refMapa.bbox
  if (!m || !b) return
  m.fitBounds(
    [
      [b[0], b[1]],
      [b[2], b[3]],
    ],
    { padding: { top: 48, bottom: 48, left: 48, right: 48 }, duration: animar ? 700 : 0, maxZoom: 16 },
  )
}

/** Descarga la vista actual del mapa como PNG (requiere preserveDrawingBuffer). */
export function exportarPng(nombre = 'pdi-coca-mapa'): boolean {
  const m = refMapa.actual
  if (!m) return false
  try {
    m.triggerRepaint()
    const url = m.getCanvas().toDataURL('image/png')
    const a = document.createElement('a')
    a.href = url
    a.download = `${nombre}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`
    document.body.appendChild(a)
    a.click()
    a.remove()
    return true
  } catch (e) {
    console.warn('No se pudo exportar el mapa', e)
    return false
  }
}

export function idFuente(clave: string) {
  return `fuente-${clave.replace(':', '-')}`
}
export function idCapa(clave: string, sufijo = '') {
  return `capa-${clave.replace(':', '-')}${sufijo ? `-${sufijo}` : ''}`
}
