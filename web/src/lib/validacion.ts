import { useQuery } from '@tanstack/react-query'
import type { PanelValidacion } from '../tipos/validacion'
import { cicloDeRuta } from './ciclos'
import { useCorrida } from './corrida'
import { json } from './datos'

/** Panel del ciclo activo si el índice lo declara; si no, el último declarado (o null si no hay ninguno). */
export function rutaValidacion(declaradas: string[], ciclo: string | null): string | null {
  return declaradas.find((r) => cicloDeRuta(r) === ciclo) ?? declaradas[declaradas.length - 1] ?? null
}

export function useValidacion() {
  const { indice, ciclo } = useCorrida()
  const ruta = rutaValidacion(indice.data?.validaciones ?? [], ciclo)
  const q = useQuery({
    queryKey: ['validacion', ruta],
    enabled: ruta != null,
    staleTime: 30_000,
    queryFn: () => json<PanelValidacion>(`/data/${(ruta ?? '').replace(/^\/+/, '')}`),
  })
  return { q, ruta, indiceListo: indice.isSuccess }
}
