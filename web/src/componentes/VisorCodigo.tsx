import * as RDialog from '@radix-ui/react-dialog'
import { useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { Check, Copy, ExternalLink, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { urlCodigo, type CodigoGuia } from '../datos/guiaEtapas'

/** Código fuente servido por la propia aplicación (GET /api/codigo): no depende de que GitHub cargue la página. */
async function leerCodigo(archivo: string): Promise<string> {
  const res = await fetch(`/api/codigo?archivo=${encodeURIComponent(archivo)}`)
  if (!res.ok) throw new Error(res.status === 404 ? 'Archivo no encontrado en el servidor' : `Error ${res.status}`)
  return ((await res.json()) as { texto: string }).texto
}

/** Línea real de la referencia en el código actual: `reg.etapa("id"` para los bloques del pipeline, `def nombre` para funciones.
 *  Si no se encuentra, se usa la línea anotada en la guía. */
function ubicar(lineas: string[], c: CodigoGuia): number | undefined {
  const bloque = /· bloque «(\w+)»/.exec(c.funcion)
  const nombre = c.funcion.split(' ')[0]?.split('.').pop() ?? ''
  const patron = bloque ? new RegExp(String.raw`reg\.etapa\(\s*"${bloque[1]}"`) : new RegExp(String.raw`^\s*(def|class)\s+${nombre}\b`)
  const i = lineas.findIndex((l) => patron.test(l))
  return i >= 0 ? i + 1 : c.linea
}

const indentacion = (l: string) => l.length - l.trimStart().length

/** Rango de la función que empieza en `linea` (1-based): hasta la siguiente línea no vacía con sangría menor o igual. */
function rangoFuncion(lineas: string[], linea: number): [number, number] {
  const i0 = Math.min(Math.max(linea - 1, 0), lineas.length - 1)
  const base = indentacion(lineas[i0] ?? '')
  let fin = i0
  for (let i = i0 + 1; i < lineas.length; i++) {
    const l = lineas[i] ?? ''
    if (l.trim() === '') continue
    if (indentacion(l) <= base && !l.trimStart().startsWith(')')) break
    fin = i
  }
  return [i0 + 1, Math.min(fin + 1, i0 + 400)]
}

// Resaltado mínimo de Python, suficiente para leer en una proyección (palabras clave, cadenas, comentarios y números).
const CLAVES = new Set(
  'def class return if elif else for while in not and or import from as with try except finally raise yield lambda None True False is pass break continue global'.split(
    ' ',
  ),
)
function resaltar(linea: string) {
  const partes: { t: string; c?: string }[] = []
  const re = /(#.*$)|("""|'''|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\b\d+(?:\.\d+)?(?:e-?\d+)?\b)|(\b[A-Za-z_]\w*\b)/g
  let ultimo = 0
  for (let m = re.exec(linea); m; m = re.exec(linea)) {
    if (m.index > ultimo) partes.push({ t: linea.slice(ultimo, m.index) })
    if (m[1]) partes.push({ t: m[1], c: 'text-texto-3 italic' })
    else if (m[2]) partes.push({ t: m[2], c: 'text-[#d97706] dark:text-[#f0b46a]' })
    else if (m[3]) partes.push({ t: m[3], c: 'text-[#0891b2] dark:text-[#67d4e6]' })
    else if (m[4]) partes.push({ t: m[4], c: CLAVES.has(m[4]) ? 'font-semibold text-acento' : undefined })
    ultimo = m.index + m[0].length
  }
  if (ultimo < linea.length) partes.push({ t: linea.slice(ultimo) })
  return partes.map((p, k) =>
    p.c ? (
      <span key={k} className={p.c}>
        {p.t}
      </span>
    ) : (
      p.t
    ),
  )
}

export function VisorCodigo({ codigo, alCerrar }: { codigo: CodigoGuia | null; alCerrar: () => void }) {
  const q = useQuery({
    queryKey: ['codigo', codigo?.archivo],
    queryFn: () => leerCodigo(codigo!.archivo),
    enabled: codigo != null,
    staleTime: Infinity,
    retry: 1,
  })
  const lineas = useMemo(() => (q.data ?? '').split('\n'), [q.data])
  const linea = useMemo(() => (codigo && q.data ? ubicar(lineas, codigo) : codigo?.linea), [codigo, q.data, lineas])
  const [ini, fin] = useMemo(() => (linea && q.data ? rangoFuncion(lineas, linea) : [0, -1]), [linea, q.data, lineas])
  const caja = useRef<HTMLDivElement>(null)
  const [copiado, setCopiado] = useState(false)

  useEffect(() => {
    if (!q.data || !linea) return
    const el = caja.current?.querySelector<HTMLElement>(`[data-linea="${Math.max(linea - 3, 1)}"]`)
    el?.scrollIntoView({ block: 'start' })
  }, [q.data, linea])

  const copiar = () => {
    if (!codigo) return
    void navigator.clipboard?.writeText(`${codigo.archivo}${linea ? `:${linea}` : ''}`)
    setCopiado(true)
    setTimeout(() => setCopiado(false), 1200)
  }

  return (
    <RDialog.Root open={codigo != null} onOpenChange={(v) => !v && alCerrar()}>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-40 bg-black/65 backdrop-blur-[2px]" />
        <RDialog.Content
          aria-describedby={undefined}
          className="fixed top-1/2 left-1/2 z-50 flex h-[88vh] w-[min(94vw,1100px)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-borde bg-superficie shadow-flotante animate-entrar"
        >
          <div className="flex items-start gap-3 border-b border-borde px-4 py-3">
            <div className="min-w-0 flex-1">
              <RDialog.Title className="truncate font-mono text-sm font-semibold">{codigo?.funcion ?? 'Código'}</RDialog.Title>
              <p className="mt-0.5 truncate font-mono text-xs text-texto-2">
                {codigo?.archivo}
                {linea ? `:${linea}` : ''}
                {fin >= ini && ini > 0 ? ` · líneas ${ini}–${fin} resaltadas` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={copiar}
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-borde px-2 text-xs text-texto-2 hover:bg-superficie-3 hover:text-texto"
            >
              {copiado ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} {copiado ? 'Copiado' : 'Copiar ruta'}
            </button>
            {codigo && (
              <a
                href={urlCodigo({ ...codigo, linea })}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-7 items-center gap-1.5 rounded-md border border-borde px-2 text-xs text-texto-2 hover:bg-superficie-3 hover:text-texto"
              >
                <ExternalLink className="size-3.5" /> GitHub
              </a>
            )}
            <RDialog.Close asChild>
              <button type="button" aria-label="Cerrar" className="flex size-7 items-center justify-center rounded-md text-texto-2 hover:bg-superficie-3 hover:text-texto">
                <X className="size-4" />
              </button>
            </RDialog.Close>
          </div>
          <div ref={caja} className="min-h-0 flex-1 overflow-auto bg-superficie-2 py-2 font-mono text-[13px] leading-[1.55]">
            {q.isPending && <p className="px-4 text-sm text-texto-2">Cargando el código…</p>}
            {q.isError && <p className="px-4 text-sm text-peligro">No se pudo cargar: {(q.error as Error).message}</p>}
            {q.data && (
              <table className="w-full border-collapse">
                <tbody>
                  {lineas.map((l, i) => {
                    const n = i + 1
                    const dentro = n >= ini && n <= fin
                    return (
                      <tr key={n} data-linea={n} className={clsx(dentro && 'bg-acento/10', n === linea && 'bg-acento/20')}>
                        <td
                          className={clsx(
                            'w-12 border-r pr-3 pl-3 text-right align-top text-texto-3 tabular select-none',
                            dentro ? 'border-acento' : 'border-borde',
                          )}
                        >
                          {n}
                        </td>
                        <td className="pr-4 pl-4 align-top whitespace-pre text-texto">{resaltar(l)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  )
}
