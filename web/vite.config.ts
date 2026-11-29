import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, normalize, resolve, sep } from 'node:path'
import type { Connect, Plugin } from 'vite'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const TIPOS: Record<string, string> = {
  '.json': 'application/json; charset=utf-8',
  '.geojson': 'application/geo+json; charset=utf-8',
  '.png': 'image/png',
}

/** Sirve web/fixtures en /data cuando VITE_FIXTURE=1 (desarrollo sin corrida real). */
function servirFixture(): Plugin {
  const raiz = resolve(__dirname, 'fixtures')
  const middleware: Connect.NextHandleFunction = (req, res, next) => {
    const url = (req.url ?? '').split('?')[0]
    if (!url.startsWith('/data/')) return next()
    const relativa = decodeURIComponent(url.slice('/data/'.length))
    const ruta = normalize(join(raiz, relativa))
    if (!ruta.startsWith(raiz + sep) || !existsSync(ruta) || !statSync(ruta).isFile()) {
      res.statusCode = 404
      res.end('No encontrado')
      return
    }
    res.setHeader('Content-Type', TIPOS[extname(ruta)] ?? 'application/octet-stream')
    createReadStream(ruta).pipe(res)
  }
  return {
    name: 'servir-fixture',
    configureServer(server) {
      server.middlewares.use(middleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware)
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const fixture = (process.env.VITE_FIXTURE ?? env.VITE_FIXTURE) === '1'
  // VITE_API permite apuntar a otra instancia (p. ej. la de prueba en 8001) sin cambiar el valor por defecto.
  const api = process.env.VITE_API ?? env.VITE_API ?? 'http://127.0.0.1:8000'
  const proxy: Record<string, string> = { '/api': api }
  if (!fixture) proxy['/data'] = api
  return {
    plugins: [react(), tailwindcss(), ...(fixture ? [servirFixture()] : [])],
    server: { port: 5173, proxy },
    preview: { port: 4173, proxy },
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 1500,
      rollupOptions: {
        output: {
          manualChunks: { maplibre: ['maplibre-gl'] },
        },
      },
    },
  }
})
