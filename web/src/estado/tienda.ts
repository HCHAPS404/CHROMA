import { create } from 'zustand'
import { useMovimiento } from './movimiento'
import { usePatrones } from './patrones'

export type Pestana = 'resumen' | 'proceso' | 'capas' | 'zonas' | 'modelos' | 'patrones' | 'etiquetado' | 'predios' | 'movimiento' | 'validacion' | 'vivo'

/** Pestañas que ocupan el área principal con su propio visor (el mapa queda oculto). */
export function mapaOculto(p: Pestana): boolean {
  return p === 'proceso' || p === 'etiquetado' || p === 'modelos' || p === 'resumen' || p === 'movimiento' || p === 'patrones' || p === 'validacion' || p === 'vivo'
}
export type Tema = 'oscuro' | 'claro'

/** Clave de capa en el mapa: «r:<id>» para ráster, «v:<id>» para vector (los id pueden coincidir). */
export type ClaveCapa = `r:${string}` | `v:${string}`

export interface Seleccion {
  capa: string
  id: string | number | undefined
  propiedades: Record<string, unknown>
}

interface Estado {
  pestana: Pestana
  corrida: string | null
  /** Ciclo pedido en la URL (`?ciclo=`) mientras no haya una corrida de ese ciclo elegida. */
  cicloPedido: string | null
  etapa: string | null
  visibles: ClaveCapa[]
  /** Corrida para la que ya se aplicaron las capas visibles por defecto (o vinieron en la URL). */
  visiblesDe: string | null
  opacidades: Record<string, number>
  tema: Tema
  panelAbierto: boolean
  /** Barra de navegación reducida a iconos. */
  navColapsada: boolean
  /** Modo presentación: escala mayor y panel lateral oculto, para proyectar. */
  presentacion: boolean
  /** Estado del panel lateral antes de entrar al modo presentación (se restaura al salir). */
  panelAntes: boolean
  /** Modo exposición: recorrido guiado de la sustentación (barra inferior de pasos y navegación reducida). */
  expo: boolean
  /** Paso del recorrido (índice en RECORRIDO) y sección dentro del paso. */
  pasoExpo: number
  subpasoExpo: number
  /** Si el modo presentación ya estaba activo al iniciar la exposición (al salir se deja como estaba). */
  presentacionAntesExpo: boolean
  /** Momento en que empezó la exposición (ms), para el cronómetro de la barra inferior. */
  inicioExpo: number | null
  /** Proceso: mostrar solo las etapas clave. `null` = según el modo (clave en exposición, todas fuera). */
  etapasClave: boolean | null
  /** Proceso: vista que debe abrirse en la etapa indicada (la fija el recorrido; se consume al mostrarla). */
  vistaPedida: { etapa: string; vista: string } | null
  paletaAbierta: boolean
  seleccion: Seleccion | null
  baseSatelital: boolean

  irA: (p: Pestana) => void
  elegirCorrida: (ruta: string) => void
  pedirCiclo: (ciclo: string | null) => void
  elegirEtapa: (id: string | null) => void
  alternarCapa: (clave: ClaveCapa, visible?: boolean) => void
  fijarVisibles: (claves: ClaveCapa[], deCorrida: string) => void
  fijarOpacidad: (clave: ClaveCapa, valor: number) => void
  alternarTema: () => void
  alternarPanel: (abierto?: boolean) => void
  alternarNav: () => void
  alternarPresentacion: () => void
  iniciarExpo: () => void
  salirExpo: () => void
  fijarPasoExpo: (paso: number, subpaso?: number) => void
  reiniciarRelojExpo: () => void
  fijarEtapasClave: (v: boolean | null) => void
  pedirVista: (v: { etapa: string; vista: string } | null) => void
  abrirPaleta: (abierta: boolean) => void
  seleccionar: (s: Seleccion | null) => void
  alternarBase: () => void
}

const PESTANAS: Pestana[] = ['resumen', 'proceso', 'capas', 'zonas', 'modelos', 'patrones', 'etiquetado', 'predios', 'movimiento', 'validacion', 'vivo']

const CLAVE_NAV = 'pdi-coca-nav'
const CLAVE_PRESENTACION = 'pdi-coca-presentacion'
const CLAVE_EXPO = 'pdi-coca-expo'
const CLAVE_PASO_EXPO = 'pdi-coca-expo-paso'
/** Por debajo de este ancho la barra de navegación arranca reducida a iconos (si no hay preferencia guardada). */
const ANCHO_NAV_EXPANDIDA = 1280

function leerPreferencia(clave: string): string | null {
  try {
    return localStorage.getItem(clave)
  } catch {
    return null
  }
}

function guardarPreferencia(clave: string, valor: string) {
  try {
    localStorage.setItem(clave, valor)
  } catch {
    /* almacenamiento no disponible: la preferencia dura lo que la sesión */
  }
}

function leerUrl() {
  const p = new URLSearchParams(window.location.search)
  const pestana = p.get('pestana')
  const capas = p.get('capas')
  const tema = p.get('tema') ?? leerPreferencia('pdi-coca-tema')
  const corrida = p.get('corrida')
  const nav = leerPreferencia(CLAVE_NAV)
  // `?presentacion=1|0` manda sobre la preferencia guardada (útil para abrir ya en modo de proyección)
  const presentacionSola = (p.get('presentacion') ?? leerPreferencia(CLAVE_PRESENTACION)) === '1'
  // `?expo=1|0` manda sobre la preferencia guardada. La exposición activa también el modo presentación.
  const expo = (p.get('expo') ?? leerPreferencia(CLAVE_EXPO)) === '1'
  const paso = Number(p.get('paso') ?? leerPreferencia(CLAVE_PASO_EXPO) ?? 1)
  const presentacion = presentacionSola || expo
  return {
    // Sin pestaña en la URL se abre la portada
    pestana: PESTANAS.includes(pestana as Pestana) ? (pestana as Pestana) : 'resumen',
    navColapsada: nav ? nav === 'colapsada' : window.innerWidth < ANCHO_NAV_EXPANDIDA,
    presentacion,
    expo,
    pasoExpo: expo && Number.isInteger(paso) && paso >= 1 ? paso - 1 : 0,
    presentacionAntesExpo: presentacionSola,
    corrida,
    cicloPedido: p.get('ciclo'),
    etapa: p.get('etapa'),
    visibles: capas
      ? (capas.split(',').filter((c) => /^[rv]:.+/.test(c)) as ClaveCapa[])
      : ([] as ClaveCapa[]),
    // Si la URL trae capas, se respetan y no se sobrescriben con los valores por defecto.
    visiblesDe: capas !== null ? corrida : null,
    tema: (tema === 'claro' ? 'claro' : 'oscuro') as Tema,
    capasEnUrl: capas !== null,
  }
}

const { capasEnUrl, ...inicial } = leerUrl()

export const useTienda = create<Estado>((set, get) => ({
  ...inicial,
  opacidades: {},
  panelAbierto: !inicial.presentacion,
  panelAntes: true,
  subpasoExpo: 0,
  inicioExpo: inicial.expo ? Date.now() : null,
  etapasClave: null,
  vistaPedida: null,
  paletaAbierta: false,
  seleccion: null,
  baseSatelital: true,

  irA: (pestana) => set({ pestana }),
  elegirCorrida: (corrida) => {
    const previa = get().corrida
    if (corrida === previa) return
    if (previa === null) {
      // Primera corrida (la URL no traía una válida): conservar etapa y capas pedidas en la URL.
      set({ corrida, cicloPedido: null, visiblesDe: capasEnUrl ? corrida : null })
      return
    }
    set({ corrida, cicloPedido: null, etapa: null, seleccion: null, visiblesDe: null, visibles: [] })
  },
  pedirCiclo: (cicloPedido) => set({ cicloPedido }),
  elegirEtapa: (etapa) => set({ etapa }),
  alternarCapa: (clave, visible) => {
    const actual = new Set(get().visibles)
    const mostrar = visible ?? !actual.has(clave)
    if (mostrar) actual.add(clave)
    else actual.delete(clave)
    const s = get().seleccion
    set({
      visibles: [...actual],
      seleccion: !mostrar && s && `v:${s.capa}` === clave ? null : s,
    })
  },
  fijarVisibles: (claves, deCorrida) => set({ visibles: claves, visiblesDe: deCorrida }),
  fijarOpacidad: (clave, valor) => set({ opacidades: { ...get().opacidades, [clave]: valor } }),
  alternarTema: () => set({ tema: get().tema === 'oscuro' ? 'claro' : 'oscuro' }),
  alternarPanel: (abierto) => set({ panelAbierto: abierto ?? !get().panelAbierto }),
  alternarNav: () => {
    const navColapsada = !get().navColapsada
    guardarPreferencia(CLAVE_NAV, navColapsada ? 'colapsada' : 'abierta')
    set({ navColapsada })
  },
  alternarPresentacion: () => {
    const { presentacion, panelAbierto, panelAntes } = get()
    guardarPreferencia(CLAVE_PRESENTACION, presentacion ? '0' : '1')
    // Al entrar se oculta el panel lateral (se puede reabrir a mano); al salir vuelve a como estaba.
    if (presentacion) set({ presentacion: false, panelAbierto: panelAntes })
    else set({ presentacion: true, panelAntes: panelAbierto, panelAbierto: false })
  },
  iniciarExpo: () => {
    const { expo, presentacion, panelAbierto } = get()
    if (expo) return
    guardarPreferencia(CLAVE_EXPO, '1')
    guardarPreferencia(CLAVE_PASO_EXPO, '1')
    set({
      expo: true,
      pasoExpo: 0,
      subpasoExpo: 0,
      inicioExpo: Date.now(),
      etapasClave: null,
      presentacionAntesExpo: presentacion,
      // La exposición se proyecta: activa el modo presentación si no lo estaba (y recuerda el panel para restaurarlo)
      ...(presentacion ? {} : { presentacion: true, panelAntes: panelAbierto, panelAbierto: false }),
    })
  },
  salirExpo: () => {
    const { expo, presentacionAntesExpo, presentacion, panelAntes } = get()
    if (!expo) return
    guardarPreferencia(CLAVE_EXPO, '0')
    set({
      expo: false,
      subpasoExpo: 0,
      inicioExpo: null,
      etapasClave: null,
      vistaPedida: null,
      // Todo vuelve a como estaba: si el modo presentación lo activó la exposición, se apaga y reaparece el panel
      ...(presentacion && !presentacionAntesExpo ? { presentacion: false, panelAbierto: panelAntes } : {}),
    })
  },
  fijarPasoExpo: (pasoExpo, subpasoExpo = 0) => {
    guardarPreferencia(CLAVE_PASO_EXPO, String(pasoExpo + 1))
    set({ pasoExpo, subpasoExpo })
  },
  reiniciarRelojExpo: () => set({ inicioExpo: Date.now() }),
  fijarEtapasClave: (etapasClave) => set({ etapasClave }),
  pedirVista: (vistaPedida) => set({ vistaPedida }),
  abrirPaleta: (paletaAbierta) => set({ paletaAbierta }),
  seleccionar: (seleccion) => set({ seleccion }),
  alternarBase: () => set({ baseSatelital: !get().baseSatelital }),
}))

/** Mantiene la URL y el tema del documento sincronizados con el estado. */
export function sincronizarUrl(): () => void {
  const escribir = (s: Estado) => {
    const p = new URLSearchParams()
    p.set('pestana', s.pestana)
    if (s.corrida) {
      p.set('ciclo', s.corrida.split('/')[0] ?? '')
      p.set('corrida', s.corrida)
    } else if (s.cicloPedido) p.set('ciclo', s.cicloPedido)
    if (s.etapa) p.set('etapa', s.etapa)
    if (s.visiblesDe !== null) p.set('capas', s.visibles.join(','))
    if (s.tema !== 'oscuro') p.set('tema', s.tema)
    if (s.expo) {
      p.set('expo', '1')
      p.set('paso', String(s.pasoExpo + 1))
    }
    const linea = useMovimiento.getState().linea
    if (s.pestana === 'movimiento' && linea) p.set('linea', linea)
    if (s.pestana === 'patrones') p.set('seccion', usePatrones.getState().seccion)
    const nueva = `${window.location.pathname}?${p.toString()}`
    if (nueva !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState(null, '', nueva)
    }
    document.documentElement.dataset.tema = s.tema
    // El atributo activa la escala de proyección definida en index.css (.escala-presentacion)
    if (s.presentacion) document.documentElement.dataset.presentacion = ''
    else delete document.documentElement.dataset.presentacion
    guardarPreferencia('pdi-coca-tema', s.tema)
  }
  escribir(useTienda.getState())
  const quitar1 = useTienda.subscribe(escribir)
  const quitar2 = useMovimiento.subscribe(() => escribir(useTienda.getState()))
  const quitar3 = usePatrones.subscribe(() => escribir(useTienda.getState()))
  return () => {
    quitar1()
    quitar2()
    quitar3()
  }
}
