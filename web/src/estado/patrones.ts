import { create } from 'zustand'

export type SeccionPatrones = 'grupos' | 'pruebas' | 'revision' | 'validacion'

export const SECCIONES_PATRONES: { id: SeccionPatrones; titulo: string; detalle: string }[] = [
  { id: 'grupos', titulo: 'Grupos', detalle: 'Los patrones descubiertos y sus prototipos' },
  { id: 'pruebas', titulo: 'Pruebas', detalle: 'Cómo se eligió el agrupamiento' },
  { id: 'revision', titulo: 'Revisión de raros', detalle: 'Donde el análisis duda, decides tú' },
  { id: 'validacion', titulo: 'Validación', detalle: 'Qué tan bien acierta el clasificador' },
]

function inicial(): SeccionPatrones {
  const s = new URLSearchParams(window.location.search).get('seccion')
  return SECCIONES_PATRONES.some((x) => x.id === s) ? (s as SeccionPatrones) : 'grupos'
}

interface Estado {
  seccion: SeccionPatrones
  irASeccion: (s: SeccionPatrones) => void
}

export const usePatrones = create<Estado>((set) => ({
  seccion: inicial(),
  irASeccion: (seccion) => set({ seccion }),
}))
