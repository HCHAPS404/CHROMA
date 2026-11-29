import { QueryClient } from '@tanstack/react-query'

/** Cliente de consultas compartido (también lo usan acciones fuera de React, p. ej. tras etiquetar). */
export const cliente = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false },
  },
})
