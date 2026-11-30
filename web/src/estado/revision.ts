import { create } from 'zustand'
import { cliente } from '../lib/cliente'
import { ErrorDatos } from '../lib/datos'
import { borrarEtiqueta, enviarEtiqueta } from '../lib/etiquetado'
import { claveRevision, pedirRaros, precargar, urlsDeItem } from '../lib/patrones'
import type { Certeza, EtiquetaEnvio } from '../tipos/etiquetado'
import type { ItemRevision } from '../tipos/patrones'
import { useEtiquetado } from './etiquetado'

const LS_PENDIENTES = 'pdi-coca-revision-pendientes'
const PRECARGA = 10
const MINIMO_COLA = 3
const TIEMPO_MINIMO_MS = 800

interface Envio {
  etiqueta: EtiquetaEnvio
  error: string | null
}
interface Hecho {
  item: ItemRevision
  etiqueta: EtiquetaEnvio
}

interface EstadoRevision {
  /** Anotador para el que se armó la cola (el anotador es el mismo que usa la pestaña Etiquetado). */
  anotadorCola: string | null
  cola: ItemRevision[]
  saltados: ItemRevision[]
  historial: Hecho[]
  pendientes: Envio[]
  enviando: boolean
  cargando: boolean
  agotado: boolean
  errorCola: string | null
  certeza: Certeza
  nota: string
  inicio: number
  sesion: { etiquetas: number; desde: number | null }
  aviso: string | null

  rellenar: () => Promise<void>
  etiquetar: (clase: string) => void
  saltar: () => void
  deshacer: () => Promise<void>
  recuperarSaltados: () => void
  reintentar: () => void
  alternarCerteza: () => void
  fijarNota: (nota: string) => void
  cerrarAviso: () => void
  /** Vacía la cola si cambió el anotador. */
  sincronizarAnotador: () => void
}

function leer(clave: string): string | null {
  try {
    return localStorage.getItem(clave)
  } catch {
    return null
  }
}
function escribir(clave: string, valor: string | null) {
  try {
    if (valor === null) localStorage.removeItem(clave)
    else localStorage.setItem(clave, valor)
  } catch {
    /* almacenamiento no disponible */
  }
}

function pendientesIniciales(): Envio[] {
  try {
    const crudo = leer(LS_PENDIENTES)
    if (crudo) return (JSON.parse(crudo) as EtiquetaEnvio[]).map((etiqueta) => ({ etiqueta, error: null }))
  } catch {
    /* JSON dañado: se descartan */
  }
  return []
}

const persistirPendientes = (p: Envio[]) =>
  escribir(LS_PENDIENTES, p.length ? JSON.stringify(p.map((e) => e.etiqueta)) : null)

const refrescarProgreso = () => void cliente.invalidateQueries({ queryKey: ['etiquetado', 'progreso'] })

const claveAcceso = () => useEtiquetado.getState().clave
const anotadorActual = () => useEtiquetado.getState().anotador

const inicialPendientes = pendientesIniciales()

export const useRevision = create<EstadoRevision>((set, get) => {
  /** Envía las revisiones pendientes en orden; se detiene en el primer fallo (se reintenta después). */
  async function vaciar() {
    if (get().enviando) return
    set({ enviando: true })
    try {
      for (;;) {
        const primero = get().pendientes[0]
        if (!primero || primero.error) break
        try {
          await enviarEtiqueta(primero.etiqueta, claveAcceso())
          const resto = get().pendientes.filter((p) => p !== primero)
          persistirPendientes(resto)
          set({ pendientes: resto })
          refrescarProgreso()
        } catch (e) {
          const estado = e instanceof ErrorDatos ? e.estado : undefined
          const mensaje = e instanceof Error ? e.message : String(e)
          if (estado === 404 || estado === 422) {
            // El servidor la rechaza por contenido (objeto fuera de la tabla, clase inválida, demasiado rápida)
            const resto = get().pendientes.filter((p) => p !== primero)
            persistirPendientes(resto)
            set({ pendientes: resto, aviso: `Revisión descartada por el servidor: ${mensaje}` })
            continue
          }
          set({
            pendientes: get().pendientes.map((p) => (p === primero ? { ...p, error: mensaje } : p)),
            aviso: estado === 401 ? 'La clave de acceso es incorrecta. Corrígela para enviar las revisiones.' : null,
          })
          if (estado === 401) useEtiquetado.getState().abrirDialogo(true)
          break
        }
      }
    } finally {
      set({ enviando: false })
    }
  }

  return {
    anotadorCola: null,
    cola: [],
    saltados: [],
    historial: [],
    pendientes: inicialPendientes,
    enviando: false,
    cargando: false,
    agotado: false,
    errorCola: null,
    certeza: 'alta',
    nota: '',
    inicio: Date.now(),
    sesion: { etiquetas: 0, desde: null },
    aviso: null,

    sincronizarAnotador: () => {
      const a = anotadorActual()
      if (get().anotadorCola !== a) {
        set({
          anotadorCola: a,
          cola: [],
          saltados: [],
          historial: [],
          agotado: false,
          errorCola: null,
          sesion: { etiquetas: 0, desde: null },
          inicio: Date.now(),
        })
      }
    },

    rellenar: async () => {
      get().sincronizarAnotador()
      const anotador = anotadorActual()
      const s = get()
      if (!anotador || s.cargando || s.agotado) return
      set({ cargando: true, errorCola: null })
      try {
        const excluir = new Set([
          ...s.cola.map(claveRevision),
          ...s.saltados.map(claveRevision),
          ...s.historial.map((h) => claveRevision(h.item)),
          ...s.pendientes.map((p) => claveRevision(p.etiqueta)),
        ])
        // El servidor devuelve los primeros n pendientes en orden fijo: se pide más allá de lo ya conocido.
        let n = excluir.size + PRECARGA
        for (let intento = 0; intento < 3; intento++) {
          const items = await pedirRaros(anotador, n)
          const nuevos = items.filter((i) => !excluir.has(claveRevision(i)))
          if (nuevos.length > 0) {
            const actual = get()
            if (anotadorActual() !== anotador) return
            const ya = new Set(actual.cola.map(claveRevision))
            const cola = [...actual.cola, ...nuevos.filter((i) => !ya.has(claveRevision(i)))].slice(0, actual.cola.length + PRECARGA)
            set({ cola })
            const clave = claveAcceso()
            for (const i of cola.slice(0, 3)) precargar(urlsDeItem(i, clave))
            return
          }
          if (items.length < n) {
            set({ agotado: true })
            return
          }
          n *= 2
        }
      } catch (e) {
        set({ errorCola: e instanceof Error ? e.message : String(e) })
      } finally {
        set({ cargando: false })
      }
    },

    etiquetar: (clase) => {
      const s = get()
      const item = s.cola[0]
      const anotador = anotadorActual()
      if (!item || !anotador) return
      const ahora = Date.now()
      // Misma protección que el etiquetado: ignora ráfagas de teclas accidentales.
      if (ahora - s.inicio < TIEMPO_MINIMO_MS) {
        set({ aviso: 'Muy rápido: compara con las referencias antes de decidir (tecla ignorada).' })
        return
      }
      const nota = s.nota.trim()
      const etiqueta: EtiquetaEnvio = {
        ventana: item.ventana,
        objeto_id: item.objeto_id,
        anotador,
        clase,
        certeza: s.certeza,
        segundos: Math.round((ahora - s.inicio) / 100) / 10,
        nota: nota || null,
        modo: 'revision',
      }
      const pendientes = [...s.pendientes, { etiqueta, error: null }]
      persistirPendientes(pendientes)
      set({
        cola: s.cola.slice(1),
        historial: [...s.historial, { item, etiqueta }].slice(-50),
        pendientes,
        certeza: 'alta',
        nota: '',
        inicio: ahora,
        aviso: null,
        sesion: { etiquetas: s.sesion.etiquetas + 1, desde: s.sesion.desde ?? s.inicio },
      })
      void vaciar()
      if (get().cola.length < MINIMO_COLA) void get().rellenar()
    },

    saltar: () => {
      const s = get()
      const item = s.cola[0]
      if (!item) return
      set({ cola: s.cola.slice(1), saltados: [...s.saltados, item], inicio: Date.now(), nota: '', certeza: 'alta', aviso: null })
      if (get().cola.length < MINIMO_COLA) void get().rellenar()
    },

    deshacer: async () => {
      const s = get()
      const ultimo = s.historial[s.historial.length - 1]
      if (!ultimo) return
      const k = claveRevision(ultimo.etiqueta)
      const sinEnviar = s.pendientes.find((p) => claveRevision(p.etiqueta) === k && p.etiqueta.anotador === ultimo.etiqueta.anotador)
      if (sinEnviar && !(s.enviando && s.pendientes[0] === sinEnviar)) {
        const resto = s.pendientes.filter((p) => p !== sinEnviar)
        persistirPendientes(resto)
        set({ pendientes: resto })
      } else {
        try {
          for (let i = 0; i < 50 && get().enviando; i++) await new Promise((r) => setTimeout(r, 100))
          await borrarEtiqueta({ ...ultimo.etiqueta, modo: 'revision' }, claveAcceso())
          refrescarProgreso()
        } catch (e) {
          set({ aviso: `No se pudo deshacer: ${e instanceof Error ? e.message : String(e)}` })
          return
        }
      }
      const actual = get()
      set({
        historial: actual.historial.slice(0, -1),
        cola: [ultimo.item, ...actual.cola.filter((i) => claveRevision(i) !== k)],
        agotado: false,
        inicio: Date.now(),
        certeza: ultimo.etiqueta.certeza,
        nota: ultimo.etiqueta.nota ?? '',
        sesion: { ...actual.sesion, etiquetas: Math.max(0, actual.sesion.etiquetas - 1) },
      })
    },

    recuperarSaltados: () => {
      const s = get()
      set({ cola: [...s.cola, ...s.saltados], saltados: [], agotado: false, inicio: Date.now() })
    },

    reintentar: () => {
      set({ pendientes: get().pendientes.map((p) => ({ ...p, error: null })), aviso: null })
      void vaciar()
    },

    alternarCerteza: () => set({ certeza: get().certeza === 'alta' ? 'baja' : 'alta' }),
    fijarNota: (nota) => set({ nota }),
    cerrarAviso: () => set({ aviso: null }),
  }
})

// Al cargar la app, reintentar revisiones que quedaron sin enviar en una sesión anterior
if (inicialPendientes.length > 0) setTimeout(() => useRevision.getState().reintentar(), 2000)
// Reintento automático periódico de envíos fallidos (p. ej. tras una caída de red)
setInterval(() => {
  const s = useRevision.getState()
  if (!s.enviando && s.pendientes.some((p) => p.error) && !s.aviso) s.reintentar()
}, 15_000)
