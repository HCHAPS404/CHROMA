import { useEffect, useMemo } from 'react'
import { useTienda, type ClaveCapa } from '../estado/tienda'
import type { Manifiesto } from '../tipos/manifiesto.gen'
import { cicloDeRuta, cicloPorDefecto, ciclos, corridaEnCiclo, rutaResultado, type InfoCiclo } from './ciclos'
import { baseDeRuta, useIndice, useManifiesto } from './datos'

/** Corrida activa: índice, manifiesto, directorio base y aplicación de valores por defecto. */
export function useCorrida() {
  const corrida = useTienda((s) => s.corrida)
  const cicloPedido = useTienda((s) => s.cicloPedido)
  const indice = useIndice()
  const corridas = useMemo(() => indice.data?.corridas ?? [], [indice.data])
  const listaCiclos = useMemo(() => ciclos(corridas), [corridas])
  const existe = corrida != null && corridas.some((c) => c.ruta === corrida)
  // Una corrida de la URL es válida si existe y coincide con el ciclo pedido (si se pidió uno)
  const valida = existe && (cicloPedido == null || cicloDeRuta(corrida) === cicloPedido)
  const manifiesto = useManifiesto(valida ? corrida : null)

  // Elegir corrida si la URL no trae una válida: el ciclo pedido o el no sintético más reciente,
  // conservando la ventana si existe en ese ciclo.
  useEffect(() => {
    if (!indice.data || valida) return
    const pedido = listaCiclos.find((c) => c.ciclo === cicloPedido)
    const info: InfoCiclo | undefined = pedido ?? cicloPorDefecto(listaCiclos)
    const ventana = corridas.find((c) => c.ruta === corrida)?.ventana ?? null
    const destino = info ? corridaEnCiclo(info, ventana) : undefined
    if (destino) useTienda.getState().elegirCorrida(destino.ruta)
  }, [indice.data, valida, listaCiclos, cicloPedido, corrida, corridas])

  // Capas visibles por defecto (solo si no vinieron en la URL para esta corrida)
  useEffect(() => {
    const m = manifiesto.data
    if (!m || !corrida) return
    if (useTienda.getState().visiblesDe === corrida) return
    useTienda.getState().fijarVisibles(capasPorDefecto(m), corrida)
  }, [manifiesto.data, corrida])

  const base = useMemo(() => (corrida ? baseDeRuta(corrida) : '/data/'), [corrida])
  const entrada = corridas.find((c) => c.ruta === corrida) ?? null
  const ciclo = corrida ? cicloDeRuta(corrida) : null
  const infoCiclo = listaCiclos.find((c) => c.ciclo === ciclo) ?? null
  const resultado = rutaResultado(indice.data, ciclo)

  return { indice, manifiesto, base, entrada, corridas, ciclos: listaCiclos, ciclo, infoCiclo, rutaResultado: resultado }
}

export function capasPorDefecto(m: Manifiesto): ClaveCapa[] {
  const r = m.capas.filter((c) => c.visible).map((c) => `r:${c.id}` as const)
  const v = m.vectores.filter((c) => c.visible).map((c) => `v:${c.id}` as const)
  return [...r, ...v]
}

export const TITULOS_GRUPO_RASTER: Record<string, string> = {
  base: 'Imagen',
  indices: 'Índices espectrales',
  terreno: 'Capa 1 · Terreno',
  patron: 'Capa 2 · Patrón',
  contexto: 'Contexto',
  control: 'Control externo',
}

export const TITULOS_GRUPO_VECTOR: Record<string, string> = {
  objetos: 'Objetos segmentados',
  patron: 'Lotes candidatos',
  nucleos: 'Núcleos',
  predios: 'Predios',
}

export const TITULOS_GRUPO_ETAPA: Record<string, string> = {
  adquisicion: 'Adquisición',
  realce: 'Realce y filtrado',
  indices: 'Índices espectrales',
  segmentacion: 'Segmentación',
  objetos: 'Objetos y forma',
  frecuencia: 'Frecuencia',
  modelo: 'Modelos',
  salida: 'Salidas',
}

export const ORDEN_GRUPO_ETAPA = Object.keys(TITULOS_GRUPO_ETAPA)
