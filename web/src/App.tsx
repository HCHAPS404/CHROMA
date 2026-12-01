import * as RTooltip from '@radix-ui/react-tooltip'
import clsx from 'clsx'
import type { ReactNode } from 'react'
import { FolderSearch } from 'lucide-react'
import { BarraExposicion } from './componentes/BarraExposicion'
import { BarraNav } from './componentes/BarraNav'
import { Cabecera } from './componentes/Cabecera'
import { LimiteError } from './componentes/LimiteError'
import { MapaVentana } from './componentes/mapa/MapaVentana'
import { PaletaComandos } from './componentes/PaletaComandos'
import { EsqueletoLista, EstadoError, EstadoVacio } from './componentes/ui'
import { mapaOculto, useTienda, type Pestana } from './estado/tienda'
import { tituloVentanaLegible } from './lib/ciclos'
import { useCorrida } from './lib/corrida'
import { PanelCapas } from './pestanas/Capas'
import { useArbitraje } from './estado/arbitraje'
import { PanelArbitraje, VisorArbitraje } from './pestanas/Arbitraje'
import { PanelEtiquetado, VisorEtiquetado } from './pestanas/Etiquetado'
import { PanelModelos, VisorModelos } from './pestanas/Modelos'
import { PanelMovimiento, VisorMovimiento } from './pestanas/Movimiento'
import { PanelPatrones, VisorPatrones } from './pestanas/Patrones'
import { PanelPredios } from './pestanas/Predios'
import { PanelProceso, VisorProceso } from './pestanas/Proceso'
import { PanelResumen, VisorResumen } from './pestanas/Resumen'
import { PanelValidacion, VisorValidacion } from './pestanas/Validacion'
import { PanelVivo, VisorVivo } from './pestanas/Vivo'
import { PanelZonas } from './pestanas/Zonas'

const TITULO_PANEL: Record<Pestana, string> = {
  resumen: 'Proyecto',
  modelos: 'Modelos',
  patrones: 'Patrones de textura',
  proceso: 'Etapas del procesamiento',
  capas: 'Capas',
  zonas: 'Zonas de interés',
  etiquetado: 'Etiquetado',
  predios: 'Predios',
  movimiento: 'Movimiento satelital',
  validacion: 'Validación',
  vivo: 'Demostración en vivo',
}

/** Pestañas cuyo visor incluye un mapa propio: no se amplían en modo presentación (sí su cabecera, barra y panel). */
const VISOR_CON_MAPA: Pestana[] = ['etiquetado', 'movimiento']

export function App() {
  const pestana = useTienda((s) => s.pestana)
  const modoEtiquetado = useArbitraje((s) => s.modo)
  const panelAbierto = useTienda((s) => s.panelAbierto)
  const expo = useTienda((s) => s.expo)
  const corrida = useTienda((s) => s.corrida)
  const { indice, manifiesto, base, corridas, ciclos, infoCiclo } = useCorrida()
  const m = manifiesto.data

  const sinCorridas = indice.isSuccess && corridas.length === 0

  let lienzo: ReactNode
  if (indice.isError) {
    lienzo = <Centro><EstadoError error={indice.error} alReintentar={() => void indice.refetch()} /></Centro>
  } else if (sinCorridas) {
    lienzo = (
      <Centro>
        <EstadoVacio
          icono={<FolderSearch className="size-8" strokeWidth={1.5} />}
          titulo="Todavía no hay corridas"
          detalle={
            <>
              Ejecuta el pipeline con <code className="rounded bg-superficie-3 px-1">uv run coca correr</code> y recarga.
            </>
          }
        />
      </Centro>
    )
  } else if (manifiesto.isError) {
    lienzo = <Centro><EstadoError error={manifiesto.error} alReintentar={() => void manifiesto.refetch()} /></Centro>
  } else if (!m) {
    lienzo = (
      <Centro>
        <div className="flex flex-col items-center gap-3 text-sm text-texto-2" role="status">
          <div className="size-7 animate-spin rounded-full border-2 border-borde-fuerte border-t-acento" />
          Cargando corrida…
        </div>
      </Centro>
    )
  } else {
    lienzo = (
      <>
        <LimiteError nombre="Mapa" clave={corrida ?? ''}>
          <MapaVentana manifiesto={m} base={base} oculto={mapaOculto(pestana)} />
        </LimiteError>
        {/* Los visores que tapan el mapa van en su propia capa: es la que se amplía en modo presentación. El mapa
            queda fuera, y también los visores que llevan uno dentro: un `zoom` en los ancestros de MapLibre
            descuadra el puntero. */}
        <div className={clsx(!VISOR_CON_MAPA.includes(pestana) && 'escala-presentacion', mapaOculto(pestana) ? 'absolute inset-0' : 'hidden')}>
          {pestana === 'proceso' && (
            <LimiteError nombre="Proceso" clave={`${corrida}-proceso`}>
              <VisorProceso manifiesto={m} base={base} />
            </LimiteError>
          )}
          {pestana === 'modelos' && (
            <LimiteError nombre="Modelos" clave={`${corrida}-modelos`}>
              <VisorModelos />
            </LimiteError>
          )}
          {pestana === 'patrones' && (
            <LimiteError nombre="Patrones" clave="patrones">
              <VisorPatrones />
            </LimiteError>
          )}
          {pestana === 'resumen' && (
            <LimiteError nombre="Resumen" clave={`${corrida}-resumen`}>
              <VisorResumen />
            </LimiteError>
          )}
          {pestana === 'movimiento' && (
            <LimiteError nombre="Movimiento satelital" clave="movimiento">
              <VisorMovimiento />
            </LimiteError>
          )}
          {pestana === 'validacion' && (
            <LimiteError nombre="Validación" clave={`${corrida}-validacion`}>
              <VisorValidacion />
            </LimiteError>
          )}
          {pestana === 'vivo' && (
            <LimiteError nombre="Demostración en vivo" clave="vivo">
              <VisorVivo />
            </LimiteError>
          )}
          {pestana === 'etiquetado' && (
            <LimiteError nombre="Etiquetado" clave="etiquetado">
              {modoEtiquetado === 'arbitraje' ? <VisorArbitraje /> : <VisorEtiquetado />}
            </LimiteError>
          )}
        </div>
      </>
    )
  }

  let panel: ReactNode
  if (indice.isPending || (corrida && manifiesto.isPending)) panel = <EsqueletoLista />
  else if (!m) panel = null
  else if (pestana === 'proceso') panel = <PanelProceso manifiesto={m} />
  else if (pestana === 'capas') panel = <PanelCapas manifiesto={m} />
  else if (pestana === 'etiquetado') panel = modoEtiquetado === 'arbitraje' ? <PanelArbitraje /> : <PanelEtiquetado />
  else if (pestana === 'modelos') panel = <PanelModelos />
  else if (pestana === 'patrones') panel = <PanelPatrones />
  else if (pestana === 'resumen') panel = <PanelResumen />
  else if (pestana === 'movimiento') panel = <PanelMovimiento />
  else if (pestana === 'validacion') panel = <PanelValidacion />
  else if (pestana === 'vivo') panel = <PanelVivo />
  else if (pestana === 'predios') panel = <PanelPredios manifiesto={m} />
  else panel = <PanelZonas manifiesto={m} />

  return (
    <RTooltip.Provider delayDuration={300} skipDelayDuration={100}>
      <div className="flex h-full flex-col">
        <Cabecera
          corridas={corridas}
          ciclos={ciclos}
          infoCiclo={infoCiclo}
          sintetico={infoCiclo?.sintetico ?? false}
          manifiesto={m}
          cargando={indice.isPending}
        />
        <div className="flex min-h-0 flex-1">
          <BarraNav />
          <main className="relative min-w-0 flex-1 overflow-hidden" aria-label={TITULO_PANEL[pestana]}>
            {lienzo}
          </main>
          <aside
            className={clsx(
              'escala-presentacion flex shrink-0 flex-col border-l border-borde bg-superficie transition-[width] duration-200',
              panelAbierto ? 'w-[360px]' : 'w-0 overflow-hidden border-l-0',
            )}
            aria-label={`Panel: ${TITULO_PANEL[pestana]}`}
            aria-hidden={!panelAbierto}
          >
            <div className="flex h-11 shrink-0 items-center border-b border-borde px-4">
              <h2 className="truncate text-sm font-semibold">{TITULO_PANEL[pestana]}</h2>
              {m && pestana !== 'etiquetado' && pestana !== 'resumen' && pestana !== 'modelos' && pestana !== 'patrones' && pestana !== 'movimiento' && pestana !== 'validacion' && pestana !== 'vivo' && <span className="ml-auto truncate pl-2 text-[11px] text-texto-3">{tituloVentanaLegible(m.ventana.nombre, m.ventana.titulo)}</span>}
            </div>
            <div className="min-h-0 w-[360px] flex-1 overflow-y-auto">
              <LimiteError nombre={TITULO_PANEL[pestana]} clave={`${corrida}-${pestana}`}>
                {panel}
              </LimiteError>
            </div>
          </aside>
        </div>
        {expo && <BarraExposicion />}
      </div>
      <PaletaComandos manifiesto={m} />
    </RTooltip.Provider>
  )
}

function Centro({ children }: { children: ReactNode }) {
  return <div className="absolute inset-0 flex items-center justify-center bg-fondo">{children}</div>
}
