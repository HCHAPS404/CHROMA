import clsx from 'clsx'
import { AlertTriangle, CheckCircle2, Fingerprint, Maximize2, Microscope, SearchX } from 'lucide-react'
import { useMemo, useState } from 'react'
import {
  BarrasH,
  COLOR_CLASE,
  GraficoXY,
  LeyendaSimple,
  Marco,
  MatrizConfusion,
  NOMBRE_CLASE,
  pct,
  type FilaBarra,
} from '../componentes/graficos'
import { ChipClase, Insignia } from '../componentes/PiezasPatrones'
import { AtribucionEsri, Recorte, VisorAmpliado, type ImagenAmpliada } from '../componentes/Recorte'
import { Chip, EsqueletoLista, EstadoError, EstadoVacio, TituloSeccion } from '../componentes/ui'
import { SECCIONES_PATRONES, usePatrones, type SeccionPatrones } from '../estado/patrones'
import { useTienda } from '../estado/tienda'
import { cicloDeRuta, esSintetico, nombreCiclo } from '../lib/ciclos'
import { useCorrida } from '../lib/corrida'
import { useIndice } from '../lib/datos'
import { useProgreso } from '../lib/etiquetado'
import { numero } from '../lib/formato'
import { COLOR_FAMILIA_TEXTURA, NOMBRE_FAMILIA_TEXTURA, colorGrupo, useResultadoPatrones, type PatronesCargados } from '../lib/patrones'
import type { GrupoPatron, PruebaRepresentacion, RasgoClave, ResultadoPatrones } from '../tipos/manifiesto.gen'
import { PanelRevision, VisorRevision } from './PatronesRevision'

/** Lotes a ciegas que bastan para una primera validación (estimación del equipo). */
const OBJETIVO_VALIDACION = 150

const COLOR_REPRESENTACION: Record<string, string> = {
  manual: 'var(--acento)',
  cnn: '#CC79A7',
  ambas: '#E69F00',
}
const NOMBRE_REPRESENTACION: Record<string, string> = {
  manual: 'Rasgos manuales (75)',
  cnn: 'ResNet-18 preentrenada',
  ambas: 'Ambas miradas',
}

// ============================================================================ piezas compartidas
function Cifra({ titulo, valor, nota }: { titulo: string; valor: string; nota?: string }) {
  return (
    <div className="rounded-lg border border-borde bg-superficie px-3 py-2">
      <div className="text-[11px] text-texto-3">{titulo}</div>
      <div className="text-lg leading-tight font-semibold tabular">{valor}</div>
      {nota && <div className="mt-0.5 text-[10.5px] leading-tight text-texto-3">{nota}</div>}
    </div>
  )
}

function useIrAZonas() {
  const indice = useIndice()
  return (ventana: string) => {
    const t = useTienda.getState()
    const corridas = indice.data?.corridas ?? []
    const ciclo = t.corrida ? cicloDeRuta(t.corrida) : null
    const destino = corridas.find((c) => cicloDeRuta(c.ruta) === ciclo && c.ventana === ventana) ?? corridas.find((c) => c.ventana === ventana)
    if (destino) t.elegirCorrida(destino.ruta)
    t.irA('zonas')
  }
}

// ============================================================================ visor principal
export function VisorPatrones() {
  const seccion = usePatrones((s) => s.seccion)
  const { ciclo, indice } = useCorrida()
  const q = useResultadoPatrones(ciclo)

  return (
    <div className="absolute inset-0 z-10 flex flex-col bg-fondo" data-pestana="patrones" data-seccion={seccion}>
      <BarraSecciones resultado={q.data?.resultado} />
      <div className="relative min-h-0 flex-1">
        {seccion === 'revision' ? (
          <VisorRevision resultado={q.data?.resultado ?? null} />
        ) : (
          <div className="absolute inset-0 overflow-y-auto">
            <div className="mx-auto max-w-[1280px] px-6 py-5">
              <Cuerpo seccion={seccion} cargando={!indice.isSuccess || q.isPending} error={q.isError ? q.error : null} reintentar={() => void q.refetch()} datos={q.data ?? null} cicloActivo={ciclo} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function Cuerpo({
  seccion,
  cargando,
  error,
  reintentar,
  datos,
  cicloActivo,
}: {
  seccion: SeccionPatrones
  cargando: boolean
  error: unknown
  reintentar: () => void
  datos: PatronesCargados | null
  cicloActivo: string | null
}) {
  if (cargando) return <EsqueletoLista filas={8} />
  if (error) return <EstadoError error={error} alReintentar={reintentar} />
  if (!datos) {
    return (
      <EstadoVacio
        icono={<Fingerprint className="size-8" strokeWidth={1.5} />}
        titulo="Todavía no hay patrones de textura"
        detalle={
          <>
            El descubrimiento de patrones mide 75 rasgos de textura de cada lote en la imagen de muy alta resolución y los agrupa. Se genera con{' '}
            <code className="rounded bg-superficie-3 px-1">coca alta-res</code> y <code className="rounded bg-superficie-3 px-1">coca patrones</code>.
          </>
        }
      />
    )
  }
  const { resultado, ciclo } = datos
  const otro = cicloActivo && ciclo !== cicloActivo
  return (
    <div className="space-y-5">
      {otro && (
        <p className="rounded-lg border border-borde bg-superficie px-3 py-2 text-xs text-texto-2">
          {cicloActivo ? nombreCiclo(cicloActivo) : 'El ciclo activo'} no tiene patrones propios: se muestran los de {nombreCiclo(ciclo)}, donde viven los lotes segmentados. Los patrones
          dependen de la imagen, no de las etiquetas.
        </p>
      )}
      {seccion === 'grupos' && <SeccionGrupos r={resultado} ciclo={ciclo} />}
      {seccion === 'pruebas' && <SeccionPruebas r={resultado} />}
      {seccion === 'validacion' && <SeccionValidacion r={resultado} />}
    </div>
  )
}

function BarraSecciones({ resultado }: { resultado: ResultadoPatrones | undefined }) {
  const seccion = usePatrones((s) => s.seccion)
  return (
    <div className="flex h-11 shrink-0 items-center gap-3 border-b border-borde bg-superficie px-3">
      <div role="tablist" aria-label="Secciones de Patrones" className="flex items-center gap-1">
        {SECCIONES_PATRONES.map((s) => {
          const activo = s.id === seccion
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={activo}
              onClick={() => usePatrones.getState().irASeccion(s.id)}
              title={s.detalle}
              className={clsx(
                'flex h-8 items-center gap-1.5 rounded-md px-3 text-sm transition-colors',
                activo ? 'bg-acento-suave font-medium text-acento' : 'text-texto-2 hover:bg-superficie-3 hover:text-texto',
              )}
            >
              {s.titulo}
              {s.id === 'revision' && resultado && <Chip>{numero(resultado.n_raros, 0)}</Chip>}
              {s.id === 'validacion' && resultado && (resultado.validacion ? <CheckCircle2 className="size-3.5" /> : <Chip tono="aviso">pendiente</Chip>)}
            </button>
          )
        })}
      </div>
      <p className="ml-auto hidden truncate text-[11px] text-texto-3 lg:block">{SECCIONES_PATRONES.find((s) => s.id === seccion)?.detalle}</p>
    </div>
  )
}

// ============================================================================ 1. grupos
function SeccionGrupos({ r, ciclo }: { r: ResultadoPatrones; ciclo: string }) {
  const irAZonas = useIrAZonas()
  const [visor, setVisor] = useState<{ grupo: GrupoPatron; i: number } | null>(null)
  const grupos = useMemo(() => [...r.grupos].sort((a, b) => b.n - a.n), [r.grupos])
  const imagenes = useMemo<ImagenAmpliada[]>(
    () =>
      visor
        ? visor.grupo.prototipos.map((p, i) => ({
            ventana: p.ventana,
            objeto_id: p.objeto_id,
            titulo: `Grupo ${visor.grupo.id} · prototipo ${i + 1}${i === 0 ? ' (el más típico)' : ''}`,
            detalle: `distancia al centro del grupo ${numero(p.distancia, 2)}`,
            posicion: `${i + 1} de ${visor.grupo.prototipos.length}`,
          }))
        : [],
    [visor],
  )

  return (
    <div className="space-y-5">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight">Patrones de textura · {nombreCiclo(ciclo)}</h1>
          {esSintetico(ciclo) && <Chip tono="aviso">sintético</Chip>}
        </div>
        <p className="max-w-[78ch] text-sm leading-relaxed text-texto-2">
          Cada lote se describe con {r.n_rasgos} rasgos de textura medidos en la imagen de muy alta resolución (color, bordes, GLCM, Fourier, copas y sombras, Gabor). El algoritmo los agrupa sin
          saber nada de cultivos: cada grupo es un <b className="text-texto">patrón</b>. Los <b className="text-texto">prototipos</b> son los lotes más típicos y diversos de cada grupo: es lo que
          comparas a ojo para decidir qué significa cada patrón.
        </p>
        <ul className="space-y-1.5">
          {(r.advertencias ?? []).map((a) => (
            <li key={a} className="flex items-start gap-2 rounded-lg border border-aviso/40 bg-aviso-suave px-3 py-2 text-xs leading-relaxed">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-aviso" />
              {a}
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          <Cifra titulo="Lotes analizados" valor={numero(r.n_objetos, 0)} nota={r.n_sin_foto ? `${r.n_sin_foto} sin foto utilizable` : 'todos con foto'} />
          <Cifra titulo="Grupos" valor={String(r.k)} nota={`K-medias · ${NOMBRE_REPRESENTACION[r.representacion] ?? r.representacion}`} />
          <Cifra titulo="Rasgos por lote" valor={String(r.n_rasgos)} nota="7 familias de textura" />
          <Cifra titulo="Patrones raros" valor={numero(r.n_raros, 0)} nota={`rareza ≥ ${numero(r.umbral_rareza, 2)} o entre dos grupos`} />
          <Cifra titulo="Clase asignada" valor={`${r.grupos.filter((g) => g.clase_asignada).length} de ${r.k}`} nota="grupos con significado fijado" />
        </div>
      </header>

      {grupos.map((g) => (
        <TarjetaGrupo key={g.id} g={g} alAmpliar={(i) => setVisor({ grupo: g, i })} />
      ))}

      <VisorAmpliado
        imagenes={imagenes}
        indice={visor ? visor.i : null}
        alCambiar={(i) => setVisor((v) => (v ? { ...v, i } : v))}
        alCerrar={() => setVisor(null)}
        alIrAZonas={(v) => {
          setVisor(null)
          irAZonas(v)
        }}
      />
    </div>
  )
}

function TarjetaGrupo({ g, alAmpliar }: { g: GrupoPatron; alAmpliar: (i: number) => void }) {
  const color = colorGrupo(g.id)
  return (
    <article id={`grupo-${g.id}`} className="rounded-xl border border-borde bg-superficie p-4" style={{ borderLeft: `4px solid ${color}` }} aria-label={`Grupo ${g.id}`}>
      <header className="flex flex-wrap items-start gap-3">
        <Insignia id={g.id} grande />
        <div className="min-w-0 flex-1">
          <h2 className="text-base leading-snug font-semibold">{g.resumen}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <Chip>{numero(g.n, 0)} lotes</Chip>
            <Chip>{numero(g.fraccion * 100, 1)} % del total</Chip>
            <ChipClase clase={g.clase_asignada} />
            {g.pureza != null && (
              <Chip tono="acento">
                Pureza {pct(g.pureza, 0)} · n = {g.n_etiquetados ?? 0}
              </Chip>
            )}
          </div>
        </div>
      </header>

      <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-8">
        {g.prototipos.map((p, i) => (
          <button
            key={`${p.ventana}-${p.objeto_id}`}
            type="button"
            onClick={() => alAmpliar(i)}
            aria-label={`Prototipo ${i + 1} del grupo ${g.id}: ver ampliado`}
            className="group relative aspect-square overflow-hidden rounded-md border border-borde outline-offset-2 transition-transform hover:z-10 hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-acento"
          >
            <Recorte ventana={p.ventana} objetoId={p.objeto_id} tam={240} alt={`Prototipo ${i + 1} del grupo ${g.id}`} className="size-full" />
            <span className="absolute top-1 left-1 flex size-5 items-center justify-center rounded bg-black/65 text-[11px] font-semibold text-white tabular">{i + 1}</span>
            <span className="absolute right-1 bottom-1 flex size-5 items-center justify-center rounded bg-black/55 text-white opacity-0 transition-opacity group-hover:opacity-100">
              <Maximize2 className="size-3" />
            </span>
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5">
        <p className="text-[11px] text-texto-3">Prototipo 1 = el más típico del grupo; los demás son los más diversos entre los típicos. Clic para ampliar.</p>
        <AtribucionEsri />
      </div>

      <div className="mt-4">
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <h3 className="text-[11px] font-semibold tracking-wider text-texto-3 uppercase">Rasgos que más lo separan del resto</h3>
          <span className="hidden text-[11px] text-texto-3 sm:block">← más bajo que el resto · más alto que el resto →</span>
        </div>
        <BarrasEfecto rasgos={g.rasgos_clave} />
      </div>
    </article>
  )
}

function BarrasEfecto({ rasgos }: { rasgos: RasgoClave[] }) {
  const maxAbs = Math.max(1, ...rasgos.map((r) => Math.abs(r.efecto)))
  const escala = Math.ceil(maxAbs * 2) / 2
  return (
    <ul className="grid gap-x-8 gap-y-2 lg:grid-cols-2">
      {rasgos.map((r) => {
        const w = Math.min(50, (Math.abs(r.efecto) / escala) * 50)
        const positivo = r.efecto >= 0
        return (
          <li key={r.rasgo} className="grid grid-cols-[minmax(0,1fr)_132px_44px] items-center gap-3" title={`${r.titulo}: ${r.frase} (d = ${numero(r.efecto, 2)}, familia ${NOMBRE_FAMILIA_TEXTURA[r.familia] ?? r.familia})`}>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="size-2 shrink-0 rounded-sm" style={{ background: COLOR_FAMILIA_TEXTURA[r.familia] ?? '#999' }} aria-hidden />
                <span className="truncate text-xs font-medium text-texto">{r.titulo}</span>
              </div>
              <div className="truncate text-[11px] text-texto-3">
                {r.frase} · {NOMBRE_FAMILIA_TEXTURA[r.familia] ?? r.familia}
              </div>
            </div>
            <div className="relative h-2.5 rounded-full bg-superficie-3" role="img" aria-label={`Efecto ${numero(r.efecto, 2)} desviaciones estándar`}>
              <div className="absolute inset-y-[-2px] left-1/2 w-px bg-borde-fuerte" aria-hidden />
              <div
                className={clsx('absolute inset-y-0 rounded-full', positivo ? 'bg-acento' : 'bg-aviso')}
                style={{ left: positivo ? '50%' : `${50 - w}%`, width: `${w}%` }}
              />
            </div>
            <div className="text-right text-[11px] text-texto-2 tabular">{`${positivo ? '+' : '−'}${numero(Math.abs(r.efecto), 2)}`}</div>
          </li>
        )
      })}
    </ul>
  )
}

// ============================================================================ 2. pruebas
function SeccionPruebas({ r }: { r: ResultadoPatrones }) {
  const [verTabla, setVerTabla] = useState(false)
  const reps = useMemo(() => [...new Set(r.pruebas.map((p) => p.representacion))], [r.pruebas])
  const elegida = r.pruebas.find((p) => p.elegida)
  const ks = r.pruebas.map((p) => p.k)
  const kMin = Math.min(...ks)
  const kMax = Math.max(...ks)
  const mejorSil = (rep: string) => Math.max(...r.pruebas.filter((p) => p.representacion === rep).map((p) => p.silueta))
  const silMax = Math.max(...r.pruebas.map((p) => p.silueta))
  const yMaxSil = Math.max(0.1, Math.ceil((silMax + 0.02) * 20) / 20)

  const serie = (campo: 'silueta' | 'estabilidad') =>
    reps.map((rep) => ({
      id: rep,
      nombre: NOMBRE_REPRESENTACION[rep] ?? rep,
      color: COLOR_REPRESENTACION[rep] ?? '#999',
      puntos: r.pruebas.filter((p) => p.representacion === rep).sort((a, b) => a.k - b.k).map((p) => ({ x: p.k, y: p[campo] })),
    }))
  const conElegida = (campo: 'silueta' | 'estabilidad') =>
    elegida ? [...serie(campo), { id: 'elegida', nombre: `Elegida: ${NOMBRE_REPRESENTACION[elegida.representacion] ?? elegida.representacion}, k = ${elegida.k}`, color: 'var(--texto)', puntos: [{ x: elegida.k, y: elegida[campo] }] }] : serie(campo)

  const filasF: FilaBarra[] = r.rasgos_globales.map((g, i) => ({
    id: g.rasgo,
    etiqueta: g.titulo,
    valor: g.F,
    color: COLOR_FAMILIA_TEXTURA[g.familia] ?? '#999',
    destacado: i < 3,
    nota: NOMBRE_FAMILIA_TEXTURA[g.familia] ?? g.familia,
  }))
  const familias = [...new Set(r.rasgos_globales.map((g) => g.familia))]
  const maxF = Math.max(...r.rasgos_globales.map((g) => g.F))

  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <h1 className="text-xl font-semibold tracking-tight">Cómo se eligió el agrupamiento</h1>
        <p className="max-w-[80ch] text-sm leading-relaxed text-texto-2">
          No se fijó el número de grupos ni la forma de medir la textura: se probaron {reps.length} representaciones con k de {kMin} a {kMax} ({r.pruebas.length} pruebas) y se eligió la mejor combinación de dos
          criterios. <b className="text-texto">Silueta</b>: cuán separados están los grupos entre sí (−1 a 1; cerca de 0, los grupos se tocan). <b className="text-texto">Estabilidad</b>: cuánto se repiten los mismos
          grupos al volver a agrupar con subconjuntos del 80 % de los lotes (1 = idénticos).
        </p>
        <HallazgoHonesto r={r} mejorSil={mejorSil} reps={reps} elegida={elegida} />
      </header>

      <div className="grid gap-5 xl:grid-cols-2">
        <Marco
          titulo="Silueta por número de grupos"
          subtitulo="Más alto = grupos más separados. El punto resaltado es la combinación elegida."
          pie={<LeyendaSimple items={[...reps.map((rep) => ({ color: COLOR_REPRESENTACION[rep] ?? '#999', etiqueta: NOMBRE_REPRESENTACION[rep] ?? rep, trazo: 'linea' as const })), ...(elegida ? [{ color: 'var(--texto)', etiqueta: 'Elegida' }] : [])]} />}
        >
          <GraficoXY series={conElegida('silueta')} dominioX={[kMin - 0.5, kMax + 0.5]} dominioY={[0, yMaxSil]} tituloX="número de grupos (k)" tituloY="silueta" formatoX={(v) => numero(v, 0)} lineaV={elegida ? { x: elegida.k, etiqueta: `k = ${elegida.k}` } : undefined} />
        </Marco>
        <Marco titulo="Estabilidad por número de grupos" subtitulo="Más alto = los grupos reaparecen al remuestrear. Un k estable pero con silueta baja indica un continuo, no islas.">
          <GraficoXY series={conElegida('estabilidad')} dominioX={[kMin - 0.5, kMax + 0.5]} dominioY={[0, 1]} tituloX="número de grupos (k)" tituloY="estabilidad (ARI)" formatoX={(v) => numero(v, 0)} lineaV={elegida ? { x: elegida.k, etiqueta: `k = ${elegida.k}` } : undefined} />
        </Marco>
      </div>

      <Marco
        titulo="Rasgos que más separan los grupos"
        subtitulo="Estadístico F del ANOVA de cada rasgo entre los grupos elegidos: más alto = el rasgo varía más entre grupos que dentro de ellos."
        pie={<LeyendaSimple items={familias.map((f) => ({ color: COLOR_FAMILIA_TEXTURA[f] ?? '#999', etiqueta: NOMBRE_FAMILIA_TEXTURA[f] ?? f }))} />}
      >
        <BarrasH filas={filasF} dominio={[0, Math.ceil(maxF / 100) * 100]} formato={(v) => numero(v, 0)} anchoEtiqueta={200} />
      </Marco>

      <Marco
        titulo={`Las ${r.pruebas.length} pruebas`}
        subtitulo="Puntaje = media de la silueta (llevada a 0–1) y la estabilidad."
        accion={
          <button type="button" onClick={() => setVerTabla((v) => !v)} aria-expanded={verTabla} className="rounded-md border border-borde bg-superficie-2 px-2.5 py-1 text-xs text-texto-2 hover:bg-superficie-3 hover:text-texto">
            {verTabla ? 'Ocultar tabla' : 'Ver tabla'}
          </button>
        }
      >
        {verTabla ? <TablaPruebas pruebas={r.pruebas} /> : <p className="text-xs text-texto-3">La tabla completa está oculta para no recargar la vista.</p>}
      </Marco>
    </div>
  )
}

function HallazgoHonesto({
  r,
  mejorSil,
  reps,
  elegida,
}: {
  r: ResultadoPatrones
  mejorSil: (rep: string) => number
  reps: string[]
  elegida: PruebaRepresentacion | undefined
}) {
  const manual = reps.includes('manual') ? mejorSil('manual') : null
  const cnn = reps.includes('cnn') ? mejorSil('cnn') : null
  const ambas = reps.includes('ambas') ? mejorSil('ambas') : null
  const sil = elegida?.silueta
  return (
    <div className="rounded-lg border border-borde bg-superficie p-3 text-xs leading-relaxed">
      <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-texto-3 uppercase">
        <Microscope className="size-3.5" /> Hallazgo honesto
      </div>
      <ul className="list-disc space-y-1 pl-4 text-texto-2">
        <li>
          La combinación elegida ({elegida ? `${NOMBRE_REPRESENTACION[elegida.representacion] ?? elegida.representacion}, k = ${elegida.k}` : '—'}) es muy estable (
          {elegida ? numero(elegida.estabilidad, 2) : '—'}), pero su silueta es baja ({sil != null ? numero(sil, 2) : '—'}): las texturas forman un <b className="text-texto">continuo</b>, no islas
          separadas. Los grupos sirven para ordenar el paisaje y comparar, no son fronteras naturales.
        </li>
        {manual != null && cnn != null && (
          <li>
            Los rasgos manuales de procesamiento de imágenes separan mejor (silueta máxima {numero(manual, 2)}) que la ResNet-18 preentrenada ({numero(cnn, 2)}
            {ambas != null ? ` · ambas juntas ${numero(ambas, 2)}` : ''}): aquí Fourier, GLCM, bordes y copas rinden más que una red sin reentrenar.
          </li>
        )}
        <li>
          El significado de cada grupo (qué clase visual representa) no lo da el algoritmo: lo fija la referencia humana, con la validación y la revisión de patrones raros ({numero(r.n_raros, 0)} lotes).
        </li>
      </ul>
    </div>
  )
}

function TablaPruebas({ pruebas }: { pruebas: PruebaRepresentacion[] }) {
  const orden = [...pruebas].sort((a, b) => a.representacion.localeCompare(b.representacion) || a.k - b.k)
  return (
    <div className="max-h-[420px] overflow-auto rounded-md border border-borde">
      <table className="w-full text-xs tabular">
        <thead className="sticky top-0 bg-superficie-2 text-left text-texto-3">
          <tr>
            <th className="px-3 py-1.5 font-medium">Representación</th>
            <th className="px-3 py-1.5 text-right font-medium">k</th>
            <th className="px-3 py-1.5 text-right font-medium">Silueta</th>
            <th className="px-3 py-1.5 text-right font-medium">Estabilidad</th>
            <th className="px-3 py-1.5 text-right font-medium">Puntaje</th>
          </tr>
        </thead>
        <tbody>
          {orden.map((p) => (
            <tr key={`${p.representacion}-${p.k}`} className={clsx('border-t border-borde', p.elegida && 'bg-acento-suave font-medium')}>
              <td className="px-3 py-1.5">
                <span className="mr-2 inline-block size-2 rounded-sm" style={{ background: COLOR_REPRESENTACION[p.representacion] ?? '#999' }} aria-hidden />
                {NOMBRE_REPRESENTACION[p.representacion] ?? p.representacion}
                {p.elegida && <span className="ml-2 text-acento">elegida</span>}
              </td>
              <td className="px-3 py-1.5 text-right">{p.k}</td>
              <td className="px-3 py-1.5 text-right">{numero(p.silueta, 3)}</td>
              <td className="px-3 py-1.5 text-right">{numero(p.estabilidad, 3)}</td>
              <td className="px-3 py-1.5 text-right">{numero(p.puntaje, 3)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ============================================================================ 4. validación
function SeccionValidacion({ r }: { r: ResultadoPatrones }) {
  const v = r.validacion
  const progreso = useProgreso()
  const p = progreso.data
  const etiquetados = p?.objetos_etiquetados ?? 0
  const frac = Math.min(1, etiquetados / OBJETIVO_VALIDACION)
  const pendientes = (r.advertencias ?? []).filter((a) => /^Validación/i.test(a))

  if (!v) {
    return (
      <div className="space-y-5">
        <h1 className="text-xl font-semibold tracking-tight">Validación del clasificador automático</h1>
        <div className="mx-auto max-w-2xl rounded-xl border border-borde bg-superficie p-6">
          <EstadoVacio
            icono={<SearchX className="size-8" strokeWidth={1.5} />}
            titulo="Todavía no se puede medir qué tan bien acierta"
            detalle={
              <div className="space-y-2.5">
                <p>
                  Para medirlo hacen falta lotes etiquetados <b className="text-texto">a ciegas</b> por el equipo (pestaña Etiquetado): con unos 100–150 basta. Luego Helmut corre la validación, que compara los grupos con esas
                  etiquetas, fija la clase de cada grupo por mayoría y mide la exactitud con validación cruzada por bloques espaciales, frente a un bosque aleatorio de referencia.
                </p>
                {pendientes.map((a) => (
                  <p key={a} className="text-texto-3">
                    {a}
                  </p>
                ))}
              </div>
            }
          />
          <div className="mt-2">
            <div className="mb-1 flex items-baseline justify-between text-xs">
              <span className="font-medium tabular">
                {progreso.isPending ? '—' : numero(etiquetados, 0)} de ~{OBJETIVO_VALIDACION} lotes etiquetados a ciegas
              </span>
              <span className="text-texto-3 tabular">{numero(frac * 100, 0)} %</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-superficie-3" role="progressbar" aria-valuemin={0} aria-valuemax={OBJETIVO_VALIDACION} aria-valuenow={Math.min(etiquetados, OBJETIVO_VALIDACION)} aria-label="Progreso hacia la validación">
              <div className="h-full rounded-full bg-acento transition-[width] duration-500" style={{ width: `${frac * 100}%` }} />
            </div>
            {progreso.isError && <p className="mt-1.5 text-[11px] text-texto-3">No se pudo leer el progreso del etiquetado.</p>}
            <div className="mt-3 flex justify-center">
              <button type="button" onClick={() => useTienda.getState().irA('etiquetado')} className="rounded-md border border-borde bg-superficie-2 px-3 py-1.5 text-xs font-medium text-texto hover:bg-superficie-3">
                Ir a Etiquetado
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const filasExactitud: FilaBarra[] = [
    { id: 'auto', etiqueta: 'Clasificador automático', valor: v.exactitud, lo: v.ic95[0], hi: v.ic95[1], color: 'var(--acento)', destacado: true },
    { id: 'rf', etiqueta: 'Bosque aleatorio (ref.)', valor: v.exactitud_rf, lo: v.ic95_rf[0], hi: v.ic95_rf[1], color: '#CC79A7' },
  ]
  const filasClase: FilaBarra[] = v.clases.map((c) => ({ id: c, etiqueta: NOMBRE_CLASE[c] ?? c, valor: v.por_clase[c] ?? null, color: COLOR_CLASE[c] ?? '#999' }))
  const grupos = [...r.grupos].sort((a, b) => a.id - b.id)

  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <h1 className="text-xl font-semibold tracking-tight">Validación del clasificador automático</h1>
        <p className="max-w-[80ch] text-sm leading-relaxed text-texto-2">{v.nota}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Cifra titulo="Exactitud" valor={pct(v.exactitud, 1)} nota={`IC 95 %: ${pct(v.ic95[0], 1)} – ${pct(v.ic95[1], 1)}`} />
          <Cifra titulo="κ de Cohen" valor={numero(v.kappa, 2)} nota="acuerdo con la referencia humana" />
          <Cifra titulo="Lotes de referencia" valor={numero(v.n, 0)} nota="etiquetados a ciegas, 4 clases visuales" />
          <Cifra titulo="Fuera de la medida" valor={numero(v.n_excluidos, 0)} nota="«incierto» o «no es lote»" />
        </div>
      </header>

      <div className="grid gap-5 xl:grid-cols-2">
        <Marco titulo="Exactitud frente a la referencia" subtitulo="Barras de error: intervalo de confianza del 95 % (Wilson). Validación cruzada por bloques espaciales de 1 km." pie="Si el clasificador automático no supera al bosque aleatorio, los grupos no aportan más que los rasgos sueltos.">
          <BarrasH filas={filasExactitud} dominio={[0, 1]} formato={(x) => pct(x, 1)} anchoEtiqueta={190} />
        </Marco>
        <Marco titulo="Exhaustividad por clase" subtitulo="De los lotes de cada clase según el humano, qué fracción acierta el clasificador.">
          <BarrasH filas={filasClase} dominio={[0, 1]} formato={(x) => pct(x, 0)} anchoEtiqueta={190} />
        </Marco>
      </div>

      <Marco titulo="Matriz de confusión" subtitulo="Filas: clase según el humano a ciegas. Columnas: clase propuesta por el clasificador automático (grupo → clase por mayoría, fuera de pliegue).">
        <MatrizConfusion clases={v.clases} valores={v.matriz} />
      </Marco>

      <Marco titulo="Clase asignada a cada grupo" subtitulo="Por mayoría de las etiquetas humanas de los lotes del grupo. La pureza es la fracción que coincide con esa clase.">
        <div className="overflow-x-auto rounded-md border border-borde">
          <table className="w-full text-xs tabular">
            <thead className="bg-superficie-2 text-left text-texto-3">
              <tr>
                <th className="px-3 py-1.5 font-medium">Grupo</th>
                <th className="px-3 py-1.5 font-medium">Patrón</th>
                <th className="px-3 py-1.5 font-medium">Clase asignada</th>
                <th className="px-3 py-1.5 text-right font-medium">Pureza</th>
                <th className="px-3 py-1.5 text-right font-medium">Etiquetados</th>
              </tr>
            </thead>
            <tbody>
              {grupos.map((g) => (
                <tr key={g.id} className="border-t border-borde align-top">
                  <td className="px-3 py-2">
                    <Insignia id={g.id} />
                  </td>
                  <td className="max-w-[44ch] px-3 py-2 text-texto-2">{g.resumen}</td>
                  <td className="px-3 py-2">
                    <ChipClase clase={g.clase_asignada} />
                  </td>
                  <td className="px-3 py-2 text-right">{g.pureza != null ? pct(g.pureza, 0) : '—'}</td>
                  <td className="px-3 py-2 text-right">{numero(g.n_etiquetados ?? 0, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Marco>
    </div>
  )
}

// ============================================================================ panel lateral
export function PanelPatrones() {
  const seccion = usePatrones((s) => s.seccion)
  if (seccion === 'revision') return <PanelRevision />
  return <PanelResumen />
}

function PanelResumen() {
  const { ciclo } = useCorrida()
  const q = useResultadoPatrones(ciclo)
  const r = q.data?.resultado
  const seccion = usePatrones((s) => s.seccion)
  const elegida = r?.pruebas.find((p) => p.elegida)

  return (
    <div className="pb-4">
      <TituloSeccion>Cómo trabaja el equipo</TituloSeccion>
      <ol className="space-y-2 px-4 text-[12px] leading-relaxed text-texto-2">
        <li className="flex gap-2">
          <PasoNumero n={1} />
          <span>
            <b className="text-texto">El análisis</b> mide la textura de cada lote y descubre grupos de patrones, sin etiquetas.
          </span>
        </li>
        <li className="flex gap-2">
          <PasoNumero n={2} />
          <span>
            <b className="text-texto">Tú validas</b> una muestra a ciegas (pestaña Etiquetado): con ella se mide el acierto y se fija qué clase es cada grupo.
          </span>
        </li>
        <li className="flex gap-2">
          <PasoNumero n={3} />
          <span>
            <b className="text-texto">Tú revisas lo raro</b>: los lotes lejos de su grupo o entre dos grupos, comparándolos con los prototipos.
          </span>
        </li>
      </ol>

      {r && (
        <>
          <TituloSeccion>Hallazgo</TituloSeccion>
          <div className="mx-4 rounded-lg border border-acento/40 bg-acento-suave p-3 text-xs">
            <dl className="grid grid-cols-2 gap-2">
              <div>
                <dt className="text-texto-3">Grupos</dt>
                <dd className="font-semibold tabular">{r.k}</dd>
              </div>
              <div>
                <dt className="text-texto-3">Patrones raros</dt>
                <dd className="font-semibold tabular">{numero(r.n_raros, 0)}</dd>
              </div>
              <div>
                <dt className="text-texto-3">Silueta</dt>
                <dd className="font-semibold tabular">{elegida ? numero(elegida.silueta, 2) : '—'}</dd>
              </div>
              <div>
                <dt className="text-texto-3">Estabilidad</dt>
                <dd className="font-semibold tabular">{elegida ? numero(elegida.estabilidad, 2) : '—'}</dd>
              </div>
            </dl>
            <p className="mt-2 leading-relaxed text-texto-2">{NOMBRE_REPRESENTACION[r.representacion] ?? r.representacion} · K-medias · {r.n_rasgos} rasgos de textura.</p>
          </div>
        </>
      )}

      <TituloSeccion>Secciones</TituloSeccion>
      <nav className="px-2" aria-label="Secciones de Patrones">
        <ul>
          {SECCIONES_PATRONES.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => usePatrones.getState().irASeccion(s.id)}
                aria-current={seccion === s.id ? 'page' : undefined}
                className={clsx('w-full rounded-md px-2 py-1.5 text-left transition-colors hover:bg-superficie-3', seccion === s.id ? 'bg-acento-suave text-acento' : 'text-texto-2 hover:text-texto')}
              >
                <span className="block text-sm font-medium">{s.titulo}</span>
                <span className="block text-[11px] text-texto-3">{s.detalle}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>

      {r && seccion === 'grupos' && (
        <>
          <TituloSeccion>Ir a un grupo</TituloSeccion>
          <ul className="flex flex-wrap gap-1.5 px-4">
            {[...r.grupos]
              .sort((a, b) => a.id - b.id)
              .map((g) => (
                <li key={g.id}>
                  <button type="button" onClick={() => document.getElementById(`grupo-${g.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })} aria-label={`Ir al grupo ${g.id}`} title={g.resumen}>
                    <Insignia id={g.id} />
                  </button>
                </li>
              ))}
          </ul>
        </>
      )}

      <TituloSeccion>Cómo leer esto</TituloSeccion>
      <dl className="space-y-2 px-4 text-[11.5px] leading-relaxed text-texto-2">
        <div>
          <dt className="font-medium text-texto">Grupo</dt>
          <dd>Lotes con textura parecida según los 75 rasgos. Es un hallazgo del algoritmo, no una clase.</dd>
        </div>
        <div>
          <dt className="font-medium text-texto">Prototipo</dt>
          <dd>Lote típico de su grupo. Compararlo a ojo con un lote dudoso es la forma más rápida de decidir.</dd>
        </div>
        <div>
          <dt className="font-medium text-texto">Patrón raro</dt>
          <dd>Lote lejos del centro de su grupo, o a medio camino entre dos grupos. Ahí el análisis duda.</dd>
        </div>
        <div>
          <dt className="font-medium text-texto">Efecto (d)</dt>
          <dd>Diferencia de un rasgo entre el grupo y el resto, en desviaciones estándar. |d| &gt; 0,8 es grande.</dd>
        </div>
        <div>
          <dt className="font-medium text-texto">Silueta · estabilidad</dt>
          <dd>Separación entre grupos y repetibilidad al remuestrear (ver Pruebas).</dd>
        </div>
      </dl>
      <p className="mt-3 px-4 text-[10.5px] leading-relaxed text-texto-3">
        Las imágenes de muy alta resolución son de Esri y solo se usan para interpretación; no se redistribuyen.
      </p>
    </div>
  )
}

function PasoNumero({ n }: { n: number }) {
  return <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-superficie-3 text-[11px] font-semibold text-texto-2 tabular">{n}</span>
}

