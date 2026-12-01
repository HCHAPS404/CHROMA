// Prueba de humo sin dependencias: abre cada pestaña en Edge/Chrome sin interfaz vía DevTools Protocol,
// espera en tiempo real, verifica el estado del mapa y falla si hay errores de consola o excepciones.
// Uso:  node scripts/humo.mjs [url-base] [carpeta-capturas]
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const BASE = process.argv[2] ?? 'http://localhost:4173'
const CAPTURAS = process.argv[3] ?? join(tmpdir(), 'pdi-coca-humo')
const PUERTO = 9333
const NAVEGADORES = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
]
const exe = NAVEGADORES.find((p) => existsSync(p))
if (!exe) throw new Error('No se encontró Edge ni Chrome')
mkdirSync(CAPTURAS, { recursive: true })

const perfil = mkdtempSync(join(tmpdir(), 'pdi-coca-perfil-'))
const nav = spawn(exe, [
  '--headless=new', `--remote-debugging-port=${PUERTO}`, `--user-data-dir=${perfil}`, '--no-first-run',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--window-size=${process.env.HUMO_TAM ?? '1440,900'}`, '--hide-scrollbars',
  '--disable-extensions', 'about:blank',
], { stdio: 'ignore' })

const esperar = (ms) => new Promise((r) => setTimeout(r, ms))

async function objetivo() {
  for (let i = 0; i < 50; i++) {
    try {
      const lista = await (await fetch(`http://127.0.0.1:${PUERTO}/json/list`)).json()
      const p = lista.find((t) => t.type === 'page')
      if (p) return p.webSocketDebuggerUrl
    } catch { /* aún arrancando */ }
    await esperar(200)
  }
  throw new Error('El navegador no expuso DevTools')
}

const ws = new WebSocket(await objetivo())
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
let sig = 0
const pendientes = new Map()
const problemas = []
let simulacion = null // { sufijo, cuerpo }: respuesta simulada de un recurso (solo para probar el dibujo de secciones sin datos reales)
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && pendientes.has(m.id)) { pendientes.get(m.id)(m); pendientes.delete(m.id); return }
  if (m.method === 'Fetch.requestPaused') {
    const p = m.params
    if (simulacion && p.request.url.includes(simulacion.sufijo)) {
      cdp('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
        body: Buffer.from(JSON.stringify(simulacion.cuerpo)).toString('base64') })
    } else cdp('Fetch.continueRequest', { requestId: p.requestId })
    return
  }
  if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) {
    problemas.push(`[console.${m.params.type}] ${m.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`)
  } else if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails
    problemas.push(`[excepción] ${d.exception?.description ?? d.text}`)
  } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
    const e = m.params.entry
    // La imagen base de Esri puede fallar sin conexión: la app lo maneja con un aviso.
    if (!/arcgisonline/.test(e.url ?? '')) problemas.push(`[log] ${e.text} ${e.url ?? ''}`)
  }
}
const cdp = (method, params = {}) => new Promise((r) => { const id = ++sig; pendientes.set(id, r); ws.send(JSON.stringify({ id, method, params })) })
const evaluar = async (expr) => (await cdp('Runtime.evaluate', { expression: expr, returnByValue: true })).result?.result?.value

await cdp('Runtime.enable'); await cdp('Log.enable'); await cdp('Page.enable')

// Casos sobre la corrida real (por defecto) o sobre el fixture sintético (HUMO_FIXTURE=1)
const fixture = process.env.HUMO_FIXTURE === '1'
// La barra del modo exposición debe verse entera dentro de la ventana, debajo del contenido (sin taparlo)
const BARRA_EXPO = `(() => { const b = document.querySelector('[data-expo-barra]'); const m = document.querySelector('main'); if (!b || !m) return false;
  const r = b.getBoundingClientRect(); return r.height > 40 && r.bottom <= window.innerHeight + 1 && m.getBoundingClientRect().bottom <= r.top + 1 })()`
const casos = [
  { nombre: 'proceso', url: '/?pestana=proceso', texto: 'Etapas del procesamiento' },
  fixture
    ? { nombre: 'proceso-etapa', url: '/?pestana=proceso&etapa=ndvi', texto: 'NDVI y umbral' }
    : { nombre: 'proceso-etapa', url: '/?pestana=proceso&etapa=fourier', texto: 'Transformada de Fourier 2D' },
  fixture
    ? { nombre: 'capas', url: '/?pestana=capas', texto: 'Capa 2', mapa: true }
    : { nombre: 'capas', url: '/?pestana=capas', texto: 'Capa 1: terreno', mapa: true },
  ...(fixture ? [] : [
    { nombre: 'proceso-segm', url: '/?pestana=proceso&etapa=segmentacion', texto: 'Segmentación en objetos' },
    { nombre: 'proceso-indice', url: '/?pestana=proceso&etapa=indice', texto: 'Índice heurístico' },
  ]),
  ...(fixture ? [] : [
    // Etiquetado: mapa doble propio (atributo data-etiquetado-estado), no el mapa principal
    // Primera vez (perfil nuevo, sin `guia_vista`): la guía se abre sola con el mensaje de bienvenida.
    // Debe ir ANTES que los demás casos de etiquetado: después `guia_vista` ya existe en el perfil.
    { nombre: 'etiquetado-primera-vez', url: '/?pestana=etiquetado&anotador=humo', texto: 'Mira los ejemplos; puedes volver con G.', mapa: true,
      selector: '[data-etiquetado-estado]', diag: false },
    // guia=0: da por vista la guía sin abrirla
    { nombre: 'etiquetado', url: '/?pestana=etiquetado&anotador=humo&guia=0', texto: 'Clase del objeto', mapa: true,
      selector: '[data-etiquetado-estado]', diag: false },
    // Cola «doble» con 8 ventanas (las 4 zonas nuevas aún no existen en los datos reales: respuesta SIMULADA para probar el diseño)
    { nombre: 'etiquetado-doble-8', url: '/?pestana=etiquetado&anotador=humo&guia=0', texto: 'Por zona: barra y %', mapa: true,
      selector: '[data-etiquetado-estado]', diag: false,
      simular: { url: '/api/etiquetado/progreso', modificar: (r) => {
        const v = { catatumbo_a: 300, catatumbo_b: 300, putumayo_a: 300, control_a: 200, narino_a: 250, cauca_a: 250, control_b: 250, control_c: 250 }
        r.cola = 'doble'
        r.por_ventana = {}
        r.por_anotador_ventana = { humo: {} }
        let nec = 0; let hec = 0
        Object.entries(v).forEach(([k, n], i) => {
          const lec = Math.round(n * [0.9, 0.6, 0.5, 0.8, 0.2, 0.1, 0, 0][i])
          r.por_ventana[k] = { muestra: n / 2, etiquetados: lec / 2, necesarias: n, lecturas: lec }
          r.por_anotador_ventana.humo[k] = Math.round(lec / 3)
          nec += n; hec += lec
        })
        r.lecturas_necesarias = nec; r.lecturas_hechas = hec; r.lotes_completos = Math.round(hec / 2.3)
        r.por_anotador = { humo: 120, 'diego molano': 90, daniel: 60 }
        r.etiquetas = 270
        r.parejas = [{ a: 'daniel', b: 'diego molano', n: 55, kappa: 0.5, acuerdo: 0.65 }, { a: 'daniel', b: 'humo', n: 48, kappa: 0.41, acuerdo: 0.6 }, { a: 'diego molano', b: 'humo', n: 60, kappa: 0.44, acuerdo: 0.62 }]
        r.kappa = 0.45; r.acuerdo_observado = 0.62; r.pares_kappa = 163
        return r
      } } },
    // Persona nueva en cola «doble»: aún no ha etiquetado nada (no debe verse como un error)
    { nombre: 'etiquetado-doble-nuevo', url: '/?pestana=etiquetado&anotador=persona-nueva&guia=0', texto: 'Aún no has etiquetado', mapa: true,
      selector: '[data-etiquetado-estado]', diag: false },
    // Guía visual: cajón con ejemplos reales por clase (guia=1 lo abre al entrar)
    { nombre: 'etiquetado-guia', url: '/?pestana=etiquetado&anotador=humo&guia=1', texto: 'Cómo reconocer la repetición', mapa: true,
      selector: '[data-etiquetado-estado]', diag: false },
    // Con la guía abierta, la tecla 4 cambia de clase en la guía (muestra «Orientativo») y NO etiqueta
    { nombre: 'etiquetado-guia-clase4', url: '/?pestana=etiquetado&anotador=humo&guia=1', texto: 'Cómo reconocer la repetición', mapa: true,
      selector: '[data-etiquetado-estado]', diag: false, teclas: [{ tecla: '4', espera: 1500 }] },
    // G cierra el cajón
    { nombre: 'etiquetado-guia-cerrar', url: '/?pestana=etiquetado&anotador=humo&guia=1', texto: 'Cómo reconocer la repetición', mapa: true,
      selector: '[data-etiquetado-estado]', diag: false, teclas: [{ tecla: 'g', espera: 1500 }] },
    // Ayuda de la clase 1 desplegada: texto + miniatura de ejemplo de la guía
    { nombre: 'etiquetado-ayuda-clase', url: '/?pestana=etiquetado&anotador=humo&guia=0', texto: 'para más', mapa: true,
      selector: '[data-etiquetado-estado]', diag: false,
      preparar: `(() => { let n = 0; const t = setInterval(() => { const b = document.querySelector('button[aria-label="Guía: Ordenado y uniforme"]'); if (b || ++n > 40) { clearInterval(t); b && b.click() } }, 250) })()` },
    // Clic en un ejemplo del cajón: visor ampliado (640 px)
    { nombre: 'etiquetado-guia-ampliada', url: '/?pestana=etiquetado&anotador=humo&guia=1', texto: 'ejemplo de referencia', mapa: true,
      selector: '[data-etiquetado-estado]', diag: false,
      preparar: `(() => { let n = 0; const t = setInterval(() => { const b = [...document.querySelectorAll('button')].find(x => (x.getAttribute('aria-label') || '').startsWith('Ampliar el ejemplo 1')); if (b || ++n > 40) { clearInterval(t); b && b.click() } }, 250) })()` },
    // Prueba manual contra el servidor de prueba (crea/borra etiquetas): solo con HUMO_MUTAR=1
    ...(process.env.HUMO_MUTAR === '1' ? [
      { nombre: 'etiquetado-guia-tecla1', url: '/?pestana=etiquetado&anotador=fork-guia&guia=1', texto: 'Cómo reconocer la repetición', mapa: true,
        selector: '[data-etiquetado-estado]', diag: false, teclas: [{ tecla: '1', espera: 1500 }] },
      { nombre: 'etiquetado-guia-cerrada', url: '/?pestana=etiquetado&anotador=fork-guia&guia=0', texto: 'Clase del objeto', mapa: true,
        selector: '[data-etiquetado-estado]', diag: false, teclas: [{ tecla: '2', espera: 1500 }] },
    ] : []),
  ]),
  ...(fixture ? [] : [
    { nombre: 'resumen', url: '/?pestana=resumen', texto: 'Alcance de los resultados', selector: '[data-pestana="resumen"]', diag: false },
    { nombre: 'resumen-cifras', url: '/?pestana=resumen', texto: 'El estudio en cifras', selector: '[data-pestana="resumen"]', diag: false, antes: `(() => { const e = document.querySelector('[data-pestana="resumen"]'); if (e) e.scrollTop = e.scrollHeight * 0.22; })()` },
    { nombre: 'resumen-ventanas', url: '/?pestana=resumen', texto: 'Prueba externa', selector: '[data-pestana="resumen"]', diag: false, antes: `(() => { const e = document.querySelector('[data-pestana="resumen"]'); if (e) e.scrollTop = e.scrollHeight * 0.5; })()` },
    { nombre: 'resumen-fin', url: '/?pestana=resumen&tema=claro', texto: 'trabajo futuro', selector: '[data-pestana="resumen"]', diag: false, antes: `(() => { const e = document.querySelector('[data-pestana="resumen"]'); if (e) e.scrollTop = e.scrollHeight * 1; })()` },
    { nombre: 'resumen-presentacion', url: '/?pestana=resumen&presentacion=1', texto: 'Cómo funciona', selector: '[data-pestana="resumen"]', diag: false },
    { nombre: 'validacion-presentacion', url: '/?pestana=validacion&presentacion=1', texto: 'Prueba externa del modelo congelado', selector: '[data-pestana="validacion"]', diag: false },
    { nombre: 'proceso-guia', url: '/?pestana=proceso&etapa=umbral&presentacion=0', texto: 'Por qué este valor', diag: false, antes: `(() => { document.querySelectorAll('details').forEach((d) => { d.open = true }); const h = [...document.querySelectorAll('*')].find((x) => x.children.length === 0 && /Parámetros del código/i.test(x.textContent || '')); h?.scrollIntoView(); })()` },
    { nombre: 'proceso-codigo', url: '/?pestana=proceso&etapa=umbral&presentacion=0', texto: 'Umbralización', diag: false, espera: 3500, comprobar: `document.body.innerText.includes('resaltadas') && !!document.querySelector('[data-linea="74"]')`,
      antes: `(() => { const b = [...document.querySelectorAll('button[title="Ver el código"]')][1]; b?.click(); })()` },
    { nombre: 'resumen-c1', url: '/?pestana=resumen&ciclo=c1_sintetico', texto: 'Modelos e hipótesis', selector: '[data-pestana="resumen"]', diag: false },
    // Ciclo sin modelos propios: cae al resultado del ciclo real más reciente, con aviso arriba y la tabla debajo
    { nombre: 'modelos-c0', url: '/?pestana=modelos&ciclo=c0', texto: ['no entrena modelos: se muestran los de Ciclo 1', 'Comparación de modelos', 'F1 macro'], selector: '[data-pestana="modelos"]', diag: false },
    // Portada: balance leído del panel de validación
    { nombre: 'resumen-balance', url: '/?pestana=resumen', texto: ['Iniciar exposición', 'Demostración en vivo', 'Qué funcionó y qué no', 'Lo que funcionó', 'Lo que no'], selector: '[data-pestana="resumen"]', diag: false,
      antes: `(() => { document.getElementById('res-balance')?.scrollIntoView(); })()` },
    // Demostración en vivo: zonas preparadas con sus cifras. NO se lanza ningún análisis: el avance se prueba con el estado SIMULADO.
    { nombre: 'vivo', url: '/?pestana=vivo', texto: ['Zonas preparadas', 'Ver resultado', 'Volver a calcular ahora', 'Otra coordenada', 'calculado en', 'coca analizar --lon'], selector: '[data-pestana="vivo"]', diag: false },
    { nombre: 'vivo-presentacion', url: '/?pestana=vivo&presentacion=1', texto: ['Zonas preparadas', 'calculado en'], selector: '[data-pestana="vivo"]', diag: false },
    { nombre: 'vivo-avance', url: '/?pestana=vivo', texto: ['Analizando', 'Textura de cada lote', '0:47'], selector: '[data-pestana="vivo"]', diag: false,
      comprobar: `document.querySelector('#vivo-avance li[aria-current="step"]')?.textContent.includes('Imagen de alta resolución por lote') === true`,
      simular: { url: '/api/vivo/estado', modificar: (r) => { r.trabajo = { estado: 'corriendo', paso: 1, segundos: 47.2, ventana: 'ad_demo_catatumbo_a_1',
        peticion: { lon: -72.84546, lat: 8.76355, km: 2, nombre: 'demo catatumbo a 1', sin_cache: false },
        registro: ['ESTADO SIMULADO PARA PROBAR LA INTERFAZ', 'Pipeline de 22 etapas… 38,6 s', 'Imagen de alta resolución por lote…', '  82 lotes · descargando recortes de 0,6 m'] }; return r } } },
    { nombre: 'vivo-listo', url: '/?pestana=vivo', texto: ['Análisis terminado', 'Abrir el resultado'], selector: '[data-pestana="vivo"]', diag: false,
      simular: { url: '/api/vivo/estado', modificar: (r) => { r.trabajo = { estado: 'listo', paso: 4, segundos: 102.4, ventana: 'ad_demo_catatumbo_a_1',
        peticion: { lon: -72.84546, lat: 8.76355, km: 2, nombre: 'demo catatumbo a 1', sin_cache: false }, registro: [], resultado: { ciclo: 'adhoc_v0', ventana: 'ad_demo_catatumbo_a_1' } }; return r } } },
    { nombre: 'vivo-error', url: '/?pestana=vivo', texto: ['El análisis falló', 'Reintentar', 'ERROR SIMULADO'], selector: '[data-pestana="vivo"]', diag: false,
      simular: { url: '/api/vivo/estado', modificar: (r) => { r.trabajo = { estado: 'error', paso: 0, segundos: 12, ventana: 'ad_consulta',
        peticion: { lon: -72.9, lat: 8.6, km: 2, nombre: 'consulta', sin_cache: false }, registro: ['ERROR SIMULADO: sin credenciales de Earth Engine'], error: 'ERROR SIMULADO: sin credenciales de Earth Engine' }; return r } } },
    // Versión en la nube (SIMULADA): sin formulario ni botones de cálculo
    { nombre: 'vivo-nube', url: '/?pestana=vivo', texto: ['El análisis en vivo se ejecuta en el equipo local', 'Ver resultado'], selector: '[data-pestana="vivo"]', diag: false,
      comprobar: `(() => { const t = document.body.textContent; return !t.includes('Volver a calcular') && !t.includes('Otra coordenada') && !t.includes('Analizar') && t.includes('coca analizar --lon') })()`,
      simular: { url: '/api/vivo/estado', modificar: (r) => { r.disponible = false; return r } } },
    // Modo exposición: barra inferior de pasos; los números saltan a cada paso del recorrido
    { nombre: 'expo', url: '/?expo=1', texto: ['Qué decir', 'Problema y alcance', 'Salir de la exposición'], selector: '[data-pestana="resumen"]', diag: false, comprobar: BARRA_EXPO },
    { nombre: 'expo-flujo', url: '/?expo=1', texto: 'Qué decir', diag: false, teclas: [{ tecla: '2' }], comprobar: `${BARRA_EXPO} && document.querySelector('[data-expo-barra]').textContent.includes('Cómo funciona')` },
    { nombre: 'expo-proceso', url: '/?expo=1', texto: 'Qué decir', diag: false, teclas: [{ tecla: '3' }],
      comprobar: `(() => { const t = document.body.textContent; const d = [...document.querySelectorAll('[aria-label="Detalle de la etapa"] details')];
        const r = { barra: ${BARRA_EXPO}, clave: t.includes('Etapa clave'), etapa: t.includes('Máscara de nubes y compuestos temporales'), plegables: d.length >= 2, cerrados: d.every((x) => !x.open) };
        return Object.values(r).every(Boolean) || r })()` },
    { nombre: 'expo-segmentacion', url: '/?expo=1', texto: 'Qué decir', diag: false, teclas: [{ tecla: '4' }], comprobar: `${BARRA_EXPO} && document.body.textContent.includes('Segmentación en objetos')` },
    { nombre: 'expo-fourier', url: '/?expo=1', texto: 'Qué decir', diag: false, teclas: [{ tecla: '5' }], comprobar: `${BARRA_EXPO} && document.body.textContent.includes('Transformada de Fourier 2D') && document.body.textContent.includes('Ver las 6 vistas')` },
    { nombre: 'expo-zonas', url: '/?expo=1', texto: 'Qué decir', diag: false, teclas: [{ tecla: '6' }, { tecla: '6', espera: 4000 }], comprobar: `${BARRA_EXPO} && new URLSearchParams(location.search).get('corrida') === 'c1/catatumbo_a/manifest.json' && new URLSearchParams(location.search).get('pestana') === 'zonas'` },
    { nombre: 'expo-vivo', url: '/?expo=1', texto: 'Qué decir', diag: false, teclas: [{ tecla: '7' }], comprobar: `${BARRA_EXPO} && document.body.textContent.includes('Zonas preparadas')` },
    { nombre: 'expo-validacion', url: '/?expo=1', texto: 'Qué decir', diag: false, teclas: [{ tecla: '8' }], comprobar: `${BARRA_EXPO} && document.body.textContent.includes('Prueba externa del modelo congelado')` },
    { nombre: 'expo-cierre', url: '/?expo=1', texto: 'Qué decir', diag: false, teclas: [{ tecla: '9' }], comprobar: `${BARRA_EXPO} && document.body.textContent.includes('Lo que funcionó')` },
    // Fuera de la exposición todo sigue igual: sin barra y con todas las pestañas en la navegación
    { nombre: 'expo-fuera', url: '/?pestana=proceso&etapa=umbral', texto: 'Etapas del procesamiento', diag: false,
      comprobar: `!document.querySelector('[data-expo-barra]') && !!document.querySelector('button[data-nav="modelos"]') && !document.body.textContent.includes('Etapa clave ')` },
    { nombre: 'modelos', url: '/?pestana=modelos&ciclo=c1_sintetico', texto: 'Comparación de modelos', selector: '[data-pestana="modelos"]', diag: false },
    { nombre: 'modelos-medio', url: '/?pestana=modelos&ciclo=c1_sintetico', texto: 'Ablación por familia', selector: '[data-pestana="modelos"]', diag: false, antes: `(() => { const e = document.querySelector('[data-pestana="modelos"]'); if (e) e.scrollTop = e.scrollHeight * 0.33; })()` },
    { nombre: 'modelos-abajo', url: '/?pestana=modelos&ciclo=c1_sintetico&tema=claro', texto: 'Áreas con intervalo', selector: '[data-pestana="modelos"]', diag: false, antes: `(() => { const e = document.querySelector('[data-pestana="modelos"]'); if (e) e.scrollTop = e.scrollHeight * 0.62; })()` },
    { nombre: 'modelos-fin', url: '/?pestana=modelos&ciclo=c1_sintetico', texto: 'Importancia de rasgos', selector: '[data-pestana="modelos"]', diag: false, antes: `(() => { const e = document.querySelector('[data-pestana="modelos"]'); if (e) e.scrollTop = e.scrollHeight * 1; })()` },
    // Validación: panel real del ciclo 1; la variante vacía simula un índice sin paneles declarados
    { nombre: 'validacion', url: '/?pestana=validacion', texto: 'Prueba externa del modelo congelado', selector: '[data-pestana="validacion"]', diag: false },
    { nombre: 'validacion-limites', url: '/?pestana=validacion', texto: 'Límites que hay que tener presentes', selector: '[data-pestana="validacion"]', diag: false },
    { nombre: 'validacion-externa', url: '/?pestana=validacion', texto: 'Matriz de confusión del modelo congelado', selector: '[data-pestana="validacion"]', diag: false, antes: `(() => { const e = document.querySelector('[data-pestana="validacion"]'); const s = document.getElementById('val-externa'); if (e && s) e.scrollTop = s.offsetTop + 300; })()` },
    { nombre: 'validacion-region', url: '/?pestana=validacion', texto: 'Región fuera: entrenar sin una región', selector: '[data-pestana="validacion"]', diag: false, antes: `(() => { document.getElementById('val-region')?.scrollIntoView(); })()` },
    { nombre: 'validacion-textura', url: '/?pestana=validacion&tema=claro', texto: 'Rasgos estables entre regiones', selector: '[data-pestana="validacion"]', diag: false, antes: `(() => { document.getElementById('val-textura')?.scrollIntoView(); })()` },
    { nombre: 'validacion-alternativas', url: '/?pestana=validacion', texto: 'Alternativas probadas', selector: '[data-pestana="validacion"]', diag: false, antes: `(() => { document.getElementById('val-alternativas')?.scrollIntoView(); })()` },
    { nombre: 'validacion-filtro', url: '/?pestana=validacion', texto: 'alternativas.', selector: '[data-pestana="validacion"]', diag: false,
      preparar: `(() => { let n = 0; const t = setInterval(() => { const b = [...document.querySelectorAll('button[role="radio"]')].find(x => x.textContent.trim() === 'Rasgos'); if (b || ++n > 40) { clearInterval(t); b && b.click() } }, 250) })()`,
      antes: `(() => { document.getElementById('val-alternativas')?.scrollIntoView(); })()` },
    { nombre: 'validacion-externo', url: '/?pestana=validacion', texto: 'Detalle de AmazonCRIME', selector: '[data-pestana="validacion"]', diag: false, antes: `(() => { const e = document.querySelector('[data-pestana="validacion"]'); if (e) e.scrollTop = e.scrollHeight; })()` },
    { nombre: 'validacion-vacia', url: '/?pestana=validacion', texto: 'Todavía no hay panel de validación', selector: '[data-pestana="validacion"]', diag: false,
      simular: { url: '/data/index.json', modificar: (r) => { r.validaciones = []; return r } } },
    { nombre: 'zonas-c1', url: '/?pestana=zonas&ciclo=c1_sintetico', texto: 'Lotes «compatible con coca» (modelo)', mapa: true },
    // Movimiento satelital: mapa propio dentro de [data-pestana="movimiento"]
    { nombre: 'movimiento', url: '/?pestana=movimiento', texto: 'Regiones · vista macro', mapa: true,
      selector: '[data-pestana="movimiento"] [data-estado]', diag: false },
    { nombre: 'movimiento-ventana', url: '/?pestana=movimiento&linea=temporal/ventana_catatumbo_a/linea.json', texto: 'Ventana · 10 m/píxel', mapa: true,
      selector: '[data-pestana="movimiento"] [data-estado]', diag: false },
    { nombre: 'movimiento-comparar', url: '/?pestana=movimiento', texto: 'Mismo estiramiento en todos los años', mapa: true,
      selector: '[data-pestana="movimiento"] [data-estado]', diag: false,
      preparar: `(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Comparar'); b && b.click(); })()` },
    { nombre: 'movimiento-serie', url: '/?pestana=movimiento&tema=claro', texto: 'Censo de coca', mapa: true,
      selector: '[data-pestana="movimiento"] [data-estado]', diag: false,
      antes: `(() => { const e = document.querySelector('aside .overflow-y-auto'); if (e) e.scrollTop = e.scrollHeight; })()` },
    // Reproducción con capas perezosas (cambio del embedding y pérdida acumulada) encendidas
    { nombre: 'movimiento-reproducir', url: '/?pestana=movimiento', texto: 'Pausa', mapa: true,
      selector: '[data-pestana="movimiento"] [data-estado]', diag: false,
      preparar: `(() => { const sw = [...document.querySelectorAll('button[role="switch"]')];
        const por = (t) => sw.find(b => (b.getAttribute('aria-label') || '').includes(t));
        por('Cambio del embedding')?.click(); por('Pérdida acumulada')?.click();
        [...document.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') || '').startsWith('Reproducir'))?.click(); })()` },
    // Predios: mapa principal visible
    { nombre: 'predios', url: '/?pestana=predios&ciclo=c0&corrida=c0/catatumbo_a/manifest.json', texto: 'Predios con señal', mapa: true },
    { nombre: 'predios-putumayo', url: '/?pestana=predios&ciclo=c0&corrida=c0/putumayo_a/manifest.json', texto: 'Catastro escaso', mapa: true },
    // Patrones de textura: grupos, pruebas, revisión de raros (con recortes de alta resolución) y validación
    { nombre: 'patrones', url: '/?pestana=patrones&seccion=grupos', texto: 'Prototipo 1 = el más típico', selector: '[data-pestana="patrones"]', diag: false },
    { nombre: 'patrones-pruebas', url: '/?pestana=patrones&seccion=pruebas', texto: 'Hallazgo honesto', selector: '[data-pestana="patrones"]', diag: false },
    { nombre: 'patrones-revision', url: '/?pestana=patrones&seccion=revision&anotador=humo', texto: 'Por qué es raro', selector: '[data-pestana="patrones"]', diag: false },
    // Validación con datos SIMULADOS (la real aún no existe): solo comprueba que la sección se dibuja sin errores
    { nombre: 'patrones-validacion-simulada', url: '/?pestana=patrones&seccion=validacion', texto: 'Exhaustividad por clase', selector: '[data-pestana="patrones"]', diag: false,
      simular: { url: '/data/c0/patrones/resumen.json', modificar: (r) => {
        r.validacion = { n: 132, exactitud: 0.71, ic95: [0.63, 0.78], kappa: 0.58, por_clase: { bloque: 0.9, pasto: 0.78, mixto: 0.55, coca: 0.5 },
          matriz: [[18, 2, 1, 0], [3, 40, 6, 2], [2, 8, 17, 4], [0, 3, 4, 22]], clases: ['bloque', 'pasto', 'mixto', 'coca'],
          exactitud_rf: 0.74, ic95_rf: [0.66, 0.81], n_excluidos: 9, nota: 'DATOS SIMULADOS PARA PROBAR LA INTERFAZ. Exactitud del clasificador automático con validación cruzada por bloques de 1 km.' }
        const clases = ['bloque', 'pasto', 'mixto', 'coca', 'pasto', 'mixto']
        r.grupos.forEach((g, i) => { g.clase_asignada = clases[i % clases.length]; g.pureza = 0.5 + 0.08 * i; g.n_etiquetados = 12 + i * 3 })
        return r } } },
    // Flujo real contra el servidor de prueba: etiqueta 2 lotes (teclas 4 y 2) y deshace la última (Z)
    { nombre: 'patrones-revision-accion', url: '/?pestana=patrones&seccion=revision&anotador=fork-prueba', texto: 'Por qué es raro', selector: '[data-pestana="patrones"]', diag: false,
      teclas: [{ tecla: '4', espera: 1500 }, { tecla: '2', espera: 1500 }, { tecla: 'z', espera: 1500 }] },
    { nombre: 'patrones-validacion', url: '/?pestana=patrones&seccion=validacion&tema=claro', texto: 'Validación del clasificador automático', selector: '[data-pestana="patrones"]', diag: false },
  ]),
  { nombre: 'zonas', url: '/?pestana=zonas', texto: 'Cifras de la ventana', mapa: true },
  { nombre: 'zonas-claro', url: '/?pestana=zonas&tema=claro', texto: 'Cifras de la ventana', mapa: true },
]
let fallos = 0
const solo = process.env.HUMO_SOLO ? process.env.HUMO_SOLO.split(',') : null
for (const c of casos.filter((x) => !solo || solo.includes(x.nombre))) {
  const antes = problemas.length
  if (c.simular) {
    const original = await (await fetch(BASE + c.simular.url)).json()
    simulacion = { sufijo: c.simular.url, cuerpo: c.simular.modificar(original) }
    await cdp('Fetch.enable', { patterns: [{ urlPattern: `*${c.simular.url}*` }] })
  }
  await cdp('Page.navigate', { url: BASE + c.url })
  if (c.preparar) { for (let i = 0; i < 40; i++) { await esperar(250); if (await evaluar(`!!document.querySelector('[data-pestana]') || document.readyState === 'complete'`)) break } await esperar(1200); await evaluar(c.preparar) }
  let estado = null
  for (let i = 0; i < 40; i++) {
    await esperar(250)
    estado = await evaluar(`(() => { const m = document.querySelector(${JSON.stringify(c.selector ?? '[data-estado]')}); const t = document.body.textContent; return { mapa: m?.dataset.estado ?? m?.dataset.etiquetadoEstado ?? null, texto: ${JSON.stringify([].concat(c.texto))}.every((x) => t.includes(x)) } })()`)
    if (estado?.texto && (!c.mapa || estado.mapa === 'listo')) break
  }
  await esperar(1500) // dejar cargar imágenes y teselas
  if (c.teclas) {
    for (const t of c.teclas) {
      await esperar(t.espera ?? 1300) // el cliente ignora decisiones en menos de 0,8 s
      const k = t.tecla
      const base = { key: k, code: /^\d$/.test(k) ? `Digit${k}` : `Key${k.toUpperCase()}`, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0) }
      await cdp('Input.dispatchKeyEvent', { type: 'keyDown', text: k, ...base })
      await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
    }
    await esperar(1800) // dejar que terminen los envíos al servidor
  }
  if (c.antes) { await evaluar(c.antes); await esperar(900) } // p. ej. desplazar antes de capturar
  const valorComprobado = c.comprobar ? await evaluar(c.comprobar) : true // condición adicional del caso: expresión que debe dar true (otro valor se imprime como diagnóstico)
  const comprobado = valorComprobado === true
  const shot = await cdp('Page.captureScreenshot', { format: 'png' })
  writeFileSync(join(CAPTURAS, `${c.nombre}.png`), Buffer.from(shot.result.data, 'base64'))
  if (c.mapa && c.diag !== false) {
    const diag = await evaluar(`(() => { const m = window.__pdiCoca?.actual; if (!m) return 'sin mapa';
      const c = m.getCenter(); const capas = m.getStyle().layers.filter(l => (l.layout?.visibility ?? 'visible') === 'visible').map(l => l.id);
      const cv = m.getCanvas();
      return { centro: [+c.lng.toFixed(4), +c.lat.toFixed(4)], zoom: +m.getZoom().toFixed(2), lienzo: [cv.width, cv.height],
        estiloCargado: m.isStyleLoaded(), teselasCargadas: m.areTilesLoaded(), visibles: capas, bbox: window.__pdiCoca.bbox } })()`)
    console.log('      mapa:', JSON.stringify(diag))
  }
  if (c.simular) { await cdp('Fetch.disable'); simulacion = null }
  const nuevos = problemas.slice(antes)
  const ok = estado?.texto && (!c.mapa || estado.mapa === 'listo') && comprobado && nuevos.length === 0
  if (!ok) fallos++
  console.log(`${ok ? 'OK  ' : 'FALLA'} ${c.nombre.padEnd(14)} texto=${estado?.texto} mapa=${estado?.mapa}${c.comprobar ? ` comprobación=${comprobado ? true : JSON.stringify(valorComprobado)}` : ''}${nuevos.length ? `\n      ${nuevos.join('\n      ')}` : ''}`)
}
ws.close(); nav.kill()
console.log(`\nCapturas en ${CAPTURAS}`)
process.exit(fallos ? 1 : 0)
