import { RECORRIDO, type PasoRecorrido } from '../datos/recorrido'
import { useTienda } from '../estado/tienda'
import type { Indice } from '../tipos/manifiesto.gen'
import { cicloDeRuta } from './ciclos'
import { cliente } from './cliente'

let intento: ReturnType<typeof setInterval> | null = null

/** Desplaza la pantalla hasta el elemento `id`. La pestaña puede estar montándose o cargando datos: se reintenta
 *  unos segundos y se repite una vez más para corregir el salto de las imágenes que terminan de cargar. */
export function desplazarA(id: string) {
  if (intento) clearInterval(intento)
  let n = 0
  let hechos = 0
  intento = setInterval(() => {
    const el = document.getElementById(id)
    if (el) {
      el.scrollIntoView({ block: 'start' })
      hechos += 1
    }
    if (hechos >= 2 || ++n > 30) {
      if (intento) clearInterval(intento)
      intento = null
    }
  }, 150)
}

/** Lleva la aplicación al estado de un paso: corrida, pestaña, etapa, vista y sección. */
function aplicar(paso: PasoRecorrido, subpaso: number) {
  const t = useTienda.getState()
  if (paso.ciclo) {
    const corridas = cliente.getQueryData<Indice>(['indice'])?.corridas ?? []
    const delCiclo = corridas.filter((c) => cicloDeRuta(c.ruta) === paso.ciclo)
    const destino = delCiclo.find((c) => c.ventana === paso.ventana) ?? delCiclo[0]
    if (destino) t.elegirCorrida(destino.ruta)
  }
  // Después de elegir la corrida: cambiar de corrida borra la etapa elegida
  if (paso.etapa) {
    t.pedirVista(paso.vista ? { etapa: paso.etapa, vista: paso.vista } : null)
    t.elegirEtapa(paso.etapa)
  }
  t.irA(paso.pestana)
  const ancla = paso.anclas?.[subpaso]
  if (ancla) desplazarA(ancla.id)
}

/** Va al paso `i` del recorrido (y a su sección `subpaso`). Fuera de rango no hace nada. */
export function irAPaso(i: number, subpaso = 0) {
  const paso = RECORRIDO[i]
  if (!paso) return
  const sub = Math.max(0, Math.min(subpaso, (paso.anclas?.length ?? 1) - 1))
  useTienda.getState().fijarPasoExpo(i, sub)
  aplicar(paso, sub)
}

/** «Siguiente»: recorre primero las secciones del paso y luego pasa al paso siguiente. */
export function pasoSiguiente() {
  const { pasoExpo, subpasoExpo } = useTienda.getState()
  const secciones = RECORRIDO[pasoExpo]?.anclas?.length ?? 1
  if (subpasoExpo < secciones - 1) irAPaso(pasoExpo, subpasoExpo + 1)
  else irAPaso(pasoExpo + 1)
}

export function pasoAnterior() {
  const { pasoExpo, subpasoExpo } = useTienda.getState()
  if (subpasoExpo > 0) irAPaso(pasoExpo, subpasoExpo - 1)
  else {
    const previo = RECORRIDO[pasoExpo - 1]
    if (previo) irAPaso(pasoExpo - 1, (previo.anclas?.length ?? 1) - 1)
  }
}

/** Activa el modo exposición y abre el primer paso. */
export function iniciarExposicion() {
  useTienda.getState().iniciarExpo()
  irAPaso(0)
}
