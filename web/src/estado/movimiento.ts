import { create } from 'zustand'

export type ModoMovimiento = 'mapa' | 'comparar'

interface EstadoMovimiento {
  /** Ruta (relativa a /data) de la línea de tiempo elegida; null = la de por defecto */
  linea: string | null
  /** Índice del año en `linea.anios` */
  indice: number
  reproduciendo: boolean
  /** Segundos por fotograma */
  segundos: number
  modo: ModoMovimiento
  comparaA: number | null
  comparaB: number | null
  perdida: boolean
  acumulada: boolean
  cambio: boolean
  ventanas: boolean
  opPerdida: number
  opCambio: number

  elegirLinea: (ruta: string) => void
  irAIndice: (i: number) => void
  alternarReproducir: (v?: boolean) => void
  fijar: (p: Partial<Omit<EstadoMovimiento, 'elegirLinea' | 'irAIndice' | 'alternarReproducir' | 'fijar'>>) => void
}

function leerUrl() {
  const p = new URLSearchParams(window.location.search)
  return { linea: p.get('linea') }
}

export const useMovimiento = create<EstadoMovimiento>((set) => ({
  linea: leerUrl().linea,
  indice: -1,
  reproduciendo: false,
  segundos: 1.2,
  modo: 'mapa',
  comparaA: null,
  comparaB: null,
  perdida: true,
  acumulada: false,
  cambio: false,
  ventanas: true,
  opPerdida: 0.85,
  opCambio: 0.75,

  elegirLinea: (linea) => set({ linea, indice: -1, reproduciendo: false, comparaA: null, comparaB: null }),
  irAIndice: (indice) => set({ indice }),
  alternarReproducir: (v) => set((s) => ({ reproduciendo: v ?? !s.reproduciendo })),
  fijar: (p) => set(p),
}))
