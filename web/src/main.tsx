import '@fontsource-variable/inter'
import './index.css'
import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { sincronizarUrl } from './estado/tienda'
import { cliente } from './lib/cliente'


sincronizarUrl()

const raiz = document.getElementById('raiz')
if (!raiz) throw new Error('No se encontró el elemento #raiz')

createRoot(raiz).render(
  <StrictMode>
    <QueryClientProvider client={cliente}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
)
