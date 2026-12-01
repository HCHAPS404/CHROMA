import { create } from 'zustand'
import { cliente } from '../lib/cliente'
import { ErrorDatos } from '../lib/datos'
import { claveItem, enviarArbitraje, pedirDiscordantes } from '../lib/etiquetado'
import type { Discordante } from '../tipos/etiquetado'
import { useEtiquetado } from './etiquetado'

const LS_POR = 'pdi-coca-arbitraje-por'
const LOTE = 20
const MINIMO_COLA = 3
const TIEMPO_MINIMO_MS = 800

export type ModoEtiquetado = 'etiquetar' | 'arbitraje'

interface EstadoArbitraje {
  modo: ModoEtiquetado
  cola: Discordante[]
  cargando: boolean
  /** El servidor no tiene más lotes discordantes que los ya cargados. */
  agotado: boolean
  /** La última petición devolvió el lote completo: puede haber más pendientes de los que se cuentan. */
  hayMas: boolean
  error: string | null
  aviso: string | null
  resueltos: number
  inicio: number
  por: string
  nota: string

  fijarModo: (modo: ModoEtiquetado) => void
  fijarPor: (por: string) => void
  fijarNota: (nota: string) => void
  cerrarAviso: () => void
  rellenar: () => Promise<void>
  recargar: () => void
  decidir: (clase: string) => void
  saltar: () => void
}

function leerPor(): string {
  try {
    return localStorage.getItem(LS_POR) ?? ''
  } catch {
    return ''
  }
}

export const useArbitraje = create<EstadoArbitraje>((set, get) => ({
  modo: 'etiquetar',
  cola: [],
  cargando: false,
  agotado: false,
  hayMas: false,
  error: null,
  aviso: null,
  resueltos: 0,
  inicio: Date.now(),
  por: leerPor(),
  nota: '',

  fijarModo: (modo) => {
    if (get().modo === modo) return
    set({ modo, aviso: null, inicio: Date.now() })
  },

  fijarPor: (por) => {
    try {
      localStorage.setItem(LS_POR, por)
    } catch {
      /* almacenamiento no disponible */
    }
    set({ por })
  },

  fijarNota: (nota) => set({ nota }),
  cerrarAviso: () => set({ aviso: null }),

  rellenar: async () => {
    const s = get()
    if (s.cargando || s.agotado) return
    set({ cargando: true, error: null })
    try {
      const items = await pedirDiscordantes(LOTE, useEtiquetado.getState().clave)
      const actual = get()
      const ya = new Set(actual.cola.map(claveItem))
      const nuevos = items.filter((i) => !ya.has(claveItem(i)))
      set({
        cola: [...actual.cola, ...nuevos],
        hayMas: items.length >= LOTE,
        agotado: nuevos.length === 0,
        ...(actual.cola.length === 0 && nuevos.length > 0 ? { inicio: Date.now() } : {}),
      })
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) })
    } finally {
      set({ cargando: false })
    }
  },

  recargar: () => {
    set({ agotado: false, error: null })
    void get().rellenar()
  },

  decidir: (clase) => {
    const s = get()
    const item = s.cola[0]
    if (!item) return
    const por = s.por.trim()
    if (!por) {
      set({ aviso: 'Escribe primero quiénes arbitran (p. ej. «Helmut y Daniel») para registrar la decisión.' })
      return
    }
    const ahora = Date.now()
    // Misma protección que el etiquetado a ciegas: evita ráfagas de teclas accidentales.
    if (ahora - s.inicio < TIEMPO_MINIMO_MS) {
      set({ aviso: 'Muy rápido: observa el lote antes de decidir (tecla ignorada).' })
      return
    }
    const nota = s.nota.trim()
    set({ cola: s.cola.slice(1), resueltos: s.resueltos + 1, nota: '', inicio: ahora, aviso: null })
    if (get().cola.length < MINIMO_COLA) void get().rellenar()
    enviarArbitraje(
      { ventana: item.ventana, objeto_id: item.objeto_id, clase, por, ...(nota ? { nota } : {}) },
      useEtiquetado.getState().clave,
    )
      .then(() => {
        void cliente.invalidateQueries({ queryKey: ['etiquetado', 'progreso'] })
      })
      .catch((e: unknown) => {
        // No se pudo registrar: el lote vuelve al principio para decidirlo de nuevo.
        const estado = e instanceof ErrorDatos ? e.estado : undefined
        const actual = get()
        set({
          cola: [item, ...actual.cola.filter((i) => claveItem(i) !== claveItem(item))],
          resueltos: Math.max(0, actual.resueltos - 1),
          inicio: Date.now(),
          agotado: false,
          aviso:
            estado === 401
              ? 'La clave de acceso es incorrecta: corrígela (botón «Cambiar» del etiquetado) y vuelve a decidir.'
              : `No se pudo registrar la decisión: ${e instanceof Error ? e.message : String(e)}`,
        })
      })
  },

  saltar: () => {
    const s = get()
    const item = s.cola[0]
    if (!item || s.cola.length < 2) return
    set({ cola: [...s.cola.slice(1), item], nota: '', inicio: Date.now(), aviso: null })
  },
}))
