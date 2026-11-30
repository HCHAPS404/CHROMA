import { create } from 'zustand'
import { cliente } from '../lib/cliente'
import { ErrorDatos } from '../lib/datos'
import { borrarEtiqueta, claveItem, enviarEtiqueta, pedirSiguientes } from '../lib/etiquetado'
import type { Certeza, EtiquetaEnvio, ItemCola } from '../tipos/etiquetado'

const LS_ANOTADOR = 'pdi-coca-anotador'
const LS_CLAVE = 'pdi-coca-clave'
const LS_PENDIENTES = 'pdi-coca-etiquetas-pendientes'
const LS_GUIA = 'guia_vista'
const PRECARGA = 10
const MINIMO_COLA = 3
const TIEMPO_MINIMO_MS = 800

export type Composicion = 'falso_color' | 'color_verdadero'

interface Envio {
  etiqueta: EtiquetaEnvio
  error: string | null
}

interface Hecho {
  item: ItemCola
  etiqueta: EtiquetaEnvio
}

interface EstadoEtiquetado {
  anotador: string | null
  clave: string | null
  dialogoAbierto: boolean
  cola: ItemCola[]
  saltados: ItemCola[]
  historial: Hecho[]
  pendientes: Envio[]
  enviando: boolean
  cargando: boolean
  agotado: boolean
  errorCola: string | null
  certeza: Certeza
  nota: string
  composicion: Composicion
  inicio: number
  sesion: { etiquetas: number; desde: number | null }
  aviso: string | null
  /** Cajón «Guía visual» con ejemplos reales por clase (tecla G). */
  guiaAbierta: boolean
  guiaClase: string
  /** Mensaje de la primera apertura automática. */
  guiaBienvenida: boolean

  identificar: (anotador: string, clave: string | null) => void
  abrirDialogo: (abierto: boolean) => void
  rellenar: () => Promise<void>
  etiquetar: (clase: string) => void
  saltar: () => void
  deshacer: () => Promise<void>
  recuperarSaltados: () => void
  reintentar: () => void
  alternarCerteza: () => void
  fijarNota: (nota: string) => void
  alternarComposicion: () => void
  cerrarAviso: () => void
  abrirGuia: (abierta: boolean) => void
  elegirClaseGuia: (id: string) => void
  /** La primera vez que el anotador entra (sin `guia_vista` guardado) abre la guía una sola vez. */
  iniciarGuia: () => void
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

function inicial() {
  const url = new URLSearchParams(window.location.search).get('anotador')?.trim()
  if (url) escribir(LS_ANOTADOR, url)
  let pendientes: Envio[] = []
  try {
    const crudo = leer(LS_PENDIENTES)
    if (crudo) pendientes = (JSON.parse(crudo) as EtiquetaEnvio[]).map((etiqueta) => ({ etiqueta, error: null }))
  } catch {
    pendientes = []
  }
  // ?guia=1 abre la guía al entrar; ?guia=0 la da por vista sin abrirla (capturas y pruebas)
  const guiaUrl = new URLSearchParams(window.location.search).get('guia')
  return { anotador: url || leer(LS_ANOTADOR), clave: leer(LS_CLAVE), pendientes, guiaUrl }
}

const persistirPendientes = (p: Envio[]) =>
  escribir(LS_PENDIENTES, p.length ? JSON.stringify(p.map((e) => e.etiqueta)) : null)

const refrescarProgreso = () => void cliente.invalidateQueries({ queryKey: ['etiquetado', 'progreso'] })

const ini = inicial()

export const useEtiquetado = create<EstadoEtiquetado>((set, get) => {
  /** Envía las etiquetas pendientes en orden; se detiene en el primer fallo (se reintenta después). */
  async function vaciar() {
    if (get().enviando) return
    set({ enviando: true })
    try {
      for (;;) {
        const primero = get().pendientes[0]
        if (!primero || primero.error) break
        try {
          await enviarEtiqueta(primero.etiqueta, get().clave)
          const resto = get().pendientes.filter((p) => p !== primero)
          persistirPendientes(resto)
          set({ pendientes: resto })
          refrescarProgreso()
        } catch (e) {
          const estado = e instanceof ErrorDatos ? e.estado : undefined
          const mensaje = e instanceof Error ? e.message : String(e)
          if (estado === 404 || estado === 422) {
            // El servidor la rechaza por contenido (objeto fuera de muestra, clase inválida): reintentar no sirve.
            const resto = get().pendientes.filter((p) => p !== primero)
            persistirPendientes(resto)
            set({ pendientes: resto, aviso: `Etiqueta descartada por el servidor: ${mensaje}` })
            continue
          }
          set({
            pendientes: get().pendientes.map((p) => (p === primero ? { ...p, error: mensaje } : p)),
            aviso: estado === 401 ? 'La clave de acceso es incorrecta. Corrígela para enviar las etiquetas.' : null,
            dialogoAbierto: estado === 401 ? true : get().dialogoAbierto,
          })
          break
        }
      }
    } finally {
      set({ enviando: false })
    }
  }

  return {
    anotador: ini.anotador,
    clave: ini.clave,
    dialogoAbierto: !ini.anotador,
    cola: [],
    saltados: [],
    historial: [],
    pendientes: ini.pendientes,
    enviando: false,
    cargando: false,
    agotado: false,
    errorCola: null,
    certeza: 'alta',
    nota: '',
    composicion: 'falso_color',
    inicio: Date.now(),
    sesion: { etiquetas: 0, desde: null },
    aviso: null,
    guiaAbierta: ini.guiaUrl === '1',
    guiaClase: 'bloque',
    guiaBienvenida: false,

    identificar: (anotador, clave) => {
      const nombre = anotador.trim()
      if (!nombre) return
      const cambia = nombre.toLowerCase() !== (get().anotador ?? '').toLowerCase()
      escribir(LS_ANOTADOR, nombre)
      escribir(LS_CLAVE, clave)
      set({
        anotador: nombre,
        clave,
        dialogoAbierto: false,
        aviso: null,
        // La clave pudo corregirse: los envíos fallidos vuelven a intentarse
        pendientes: get().pendientes.map((p) => ({ ...p, error: null })),
        ...(cambia
          ? { cola: [], saltados: [], historial: [], agotado: false, sesion: { etiquetas: 0, desde: null } }
          : {}),
      })
      void vaciar()
    },

    abrirDialogo: (dialogoAbierto) => set({ dialogoAbierto }),

    rellenar: async () => {
      const s = get()
      if (!s.anotador || s.cargando || s.agotado) return
      set({ cargando: true, errorCola: null })
      try {
        const excluir = new Set([
          ...s.cola.map(claveItem),
          ...s.saltados.map(claveItem),
          ...s.historial.map((h) => claveItem(h.item)),
          ...s.pendientes.map((p) => claveItem(p.etiqueta)),
        ])
        // El servidor devuelve los primeros n pendientes en orden fijo: se pide más allá de lo ya conocido.
        let n = excluir.size + PRECARGA
        for (let intento = 0; intento < 3; intento++) {
          const items = await pedirSiguientes(s.anotador, n)
          const nuevos = items.filter((i) => !excluir.has(claveItem(i)))
          if (nuevos.length > 0) {
            const actual = get()
            if (actual.anotador !== s.anotador) return
            const ya = new Set(actual.cola.map(claveItem))
            set({ cola: [...actual.cola, ...nuevos.filter((i) => !ya.has(claveItem(i)))].slice(0, actual.cola.length + PRECARGA) })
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
      if (!item || !s.anotador) return
      const ahora = Date.now()
      // Nadie decide bien en menos de ~1 s: evita ráfagas de teclas accidentales (p. ej. al escribir
      // fuera de un campo de texto), que guardaban una etiqueta por tecla.
      if (ahora - s.inicio < TIEMPO_MINIMO_MS) {
        set({ aviso: 'Muy rápido: observa el objeto antes de decidir (tecla ignorada).' })
        return
      }
      const nota = s.nota.trim()
      const etiqueta: EtiquetaEnvio = {
        ventana: item.ventana,
        objeto_id: item.objeto_id,
        anotador: s.anotador,
        clase,
        certeza: s.certeza,
        segundos: Math.round((ahora - s.inicio) / 100) / 10,
        nota: nota || null,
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
        sesion: { etiquetas: s.sesion.etiquetas + 1, desde: s.sesion.desde ?? s.inicio },
      })
      void vaciar()
      if (get().cola.length < MINIMO_COLA) void get().rellenar()
    },

    saltar: () => {
      const s = get()
      const item = s.cola[0]
      if (!item) return
      set({ cola: s.cola.slice(1), saltados: [...s.saltados, item], inicio: Date.now(), nota: '', certeza: 'alta' })
      if (get().cola.length < MINIMO_COLA) void get().rellenar()
    },

    deshacer: async () => {
      const s = get()
      const ultimo = s.historial[s.historial.length - 1]
      if (!ultimo) return
      const k = claveItem(ultimo.etiqueta)
      const sinEnviar = s.pendientes.find((p) => claveItem(p.etiqueta) === k && p.etiqueta.anotador === ultimo.etiqueta.anotador)
      if (sinEnviar && !(s.enviando && s.pendientes[0] === sinEnviar)) {
        const resto = s.pendientes.filter((p) => p !== sinEnviar)
        persistirPendientes(resto)
        set({ pendientes: resto })
      } else {
        try {
          await enviarEtiquetaPendientes()
          await borrarEtiqueta(ultimo.etiqueta, get().clave)
          refrescarProgreso()
        } catch (e) {
          set({ aviso: `No se pudo deshacer: ${e instanceof Error ? e.message : String(e)}` })
          return
        }
      }
      const actual = get()
      set({
        historial: actual.historial.slice(0, -1),
        cola: [ultimo.item, ...actual.cola.filter((i) => claveItem(i) !== k)],
        agotado: false,
        inicio: Date.now(),
        certeza: ultimo.etiqueta.certeza,
        nota: ultimo.etiqueta.nota ?? '',
        sesion: { ...actual.sesion, etiquetas: Math.max(0, actual.sesion.etiquetas - 1) },
      })

      /** Si la etiqueta se estaba enviando justo ahora, espera a que termine antes de borrarla. */
      async function enviarEtiquetaPendientes() {
        for (let i = 0; i < 50 && get().enviando; i++) await new Promise((r) => setTimeout(r, 100))
      }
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
    alternarComposicion: () =>
      set({ composicion: get().composicion === 'falso_color' ? 'color_verdadero' : 'falso_color' }),
    cerrarAviso: () => set({ aviso: null }),

    abrirGuia: (abierta) => {
      const s = get()
      if (s.guiaAbierta === abierta) return
      escribir(LS_GUIA, '1')
      // Al cerrar se reinicia el cronómetro: el tiempo leyendo ejemplos no es tiempo de decisión.
      set(abierta ? { guiaAbierta: true } : { guiaAbierta: false, guiaBienvenida: false, inicio: Date.now() })
    },
    elegirClaseGuia: (id) => set({ guiaClase: id }),
    iniciarGuia: () => {
      if (leer(LS_GUIA)) return
      escribir(LS_GUIA, '1')
      if (ini.guiaUrl === '0') return
      set({ guiaAbierta: true, guiaBienvenida: true })
    },
  }
})

// Al cargar la app, reintentar etiquetas que quedaron sin enviar en una sesión anterior
if (ini.pendientes.length > 0) setTimeout(() => useEtiquetado.getState().reintentar(), 1500)
// Reintento automático periódico de envíos fallidos (p. ej. tras una caída de red)
setInterval(() => {
  const s = useEtiquetado.getState()
  if (!s.enviando && s.pendientes.some((p) => p.error) && !s.aviso) s.reintentar()
}, 15_000)
