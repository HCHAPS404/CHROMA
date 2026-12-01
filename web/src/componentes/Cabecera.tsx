import { ChevronDown, Command, FlaskConical, ImageDown, MonitorPlay, Moon, PanelRightClose, PanelRightOpen, Presentation, Sun } from 'lucide-react'
import type { ReactNode } from 'react'
import { mapaOculto, useTienda } from '../estado/tienda'
import { corridaEnCiclo, descripcionCiclo, nombreCiclo, tituloVentanaLegible, type InfoCiclo } from '../lib/ciclos'
import { fecha } from '../lib/formato'
import { iniciarExposicion } from '../lib/exposicion'
import { exportarPng } from '../lib/mapa'
import type { EntradaIndice, Manifiesto } from '../tipos/manifiesto.gen'
import { BotonIcono, Chip, Consejo, Esqueleto, Tecla } from './ui'

interface Props {
  corridas: EntradaIndice[]
  ciclos: InfoCiclo[]
  infoCiclo: InfoCiclo | null
  sintetico: boolean
  manifiesto: Manifiesto | undefined
  cargando: boolean
}

function Selector({ etiqueta, valor, alCambiar, deshabilitado, ancho, children }: {
  etiqueta: string
  valor: string
  alCambiar: (v: string) => void
  deshabilitado?: boolean
  ancho: string
  children: ReactNode
}) {
  return (
    <label className={`relative flex items-center ${ancho.startsWith('w-') ? 'shrink-0' : 'min-w-0'}`}>
      <span className="sr-only">{etiqueta}</span>
      <select
        value={valor}
        onChange={(e) => alCambiar(e.target.value)}
        disabled={deshabilitado}
        className={`h-8 ${ancho} min-w-0 cursor-pointer appearance-none truncate rounded-md border border-borde bg-superficie-2 py-0 pr-8 pl-2.5 text-sm font-medium text-texto hover:bg-superficie-3 disabled:cursor-default disabled:opacity-60`}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2 size-4 text-texto-3" />
    </label>
  )
}

export function Cabecera({ corridas, ciclos, infoCiclo, sintetico, manifiesto, cargando }: Props) {
  const corrida = useTienda((s) => s.corrida)
  const tema = useTienda((s) => s.tema)
  const pestana = useTienda((s) => s.pestana)
  const panelAbierto = useTienda((s) => s.panelAbierto)
  const presentacion = useTienda((s) => s.presentacion)
  const expo = useTienda((s) => s.expo)
  const { elegirCorrida, alternarTema, alternarPanel, alternarPresentacion, abrirPaleta } = useTienda.getState()

  return (
    <header className="escala-presentacion flex h-12 shrink-0 items-center gap-3 border-b border-borde bg-superficie px-3">
      <div className="flex items-center gap-2.5 pr-1">
        <img src="/favicon.svg" alt="" className="size-7" />
        <div className="leading-tight">
          <div className="text-sm font-semibold tracking-tight">CHROMA</div>
          <div className="hidden text-[10px] whitespace-nowrap text-texto-3 2xl:block">Patrones compatibles con cultivos de coca</div>
        </div>
      </div>

      <div className="h-6 w-px bg-borde" />

      <div className="flex min-w-0 items-center gap-2">
        {cargando && corridas.length === 0 ? (
          <Esqueleto className="h-7 w-72" />
        ) : (
          <>
            <Selector
              etiqueta="Ciclo"
              valor={infoCiclo?.ciclo ?? ''}
              deshabilitado={ciclos.length === 0}
              ancho="w-[14.5rem]"
              alCambiar={(id) => {
                const info = ciclos.find((c) => c.ciclo === id)
                const actual = corridas.find((c) => c.ruta === corrida)?.ventana ?? null
                const destino = info ? corridaEnCiclo(info, actual) : undefined
                if (destino) elegirCorrida(destino.ruta)
              }}
            >
              {ciclos.length === 0 && <option value="">Sin ciclos</option>}
              {ciclos.map((c) => (
                <option key={c.ciclo} value={c.ciclo} title={descripcionCiclo(c.ciclo) || undefined}>
                  {nombreCiclo(c.ciclo)}
                </option>
              ))}
            </Selector>
            <Selector
              etiqueta="Ventana"
              valor={corrida ?? ''}
              deshabilitado={!infoCiclo}
              ancho="max-w-[19rem]"
              alCambiar={elegirCorrida}
            >
              {!infoCiclo && <option value="">Sin corridas</option>}
              {infoCiclo?.corridas.map((c) => (
                <option key={c.ruta} value={c.ruta}>
                  {tituloVentanaLegible(c.ventana, c.titulo)}
                </option>
              ))}
            </Selector>
          </>
        )}
        {sintetico && (
          <Consejo texto="Este ciclo usa etiquetas sintéticas: solo prueba que la mecánica funciona. Sus números no se reportan." lado="bottom">
            <span
              role="status"
              className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-peligro/50 bg-peligro-suave px-2 text-[11px] font-bold tracking-wide text-peligro uppercase"
            >
              <FlaskConical className="size-3.5" /> Datos sintéticos
            </span>
          </Consejo>
        )}
        {manifiesto && !presentacion && (
          <div className="hidden items-center gap-1.5 xl:flex">
            <Chip>Presupuesto {manifiesto.presupuesto}</Chip>
            <Chip>{manifiesto.ventana.anio}</Chip>
            <span className="hidden pl-1 text-[11px] whitespace-nowrap text-texto-3 tabular 2xl:inline">{fecha(manifiesto.creado)}</span>
          </div>
        )}
      </div>

      <div className="ml-auto flex items-center gap-1">
        <Consejo texto={expo ? 'Salir del recorrido guiado' : 'Recorrido guiado de la sustentación: pasos, tiempos y guion'} lado="bottom">
          <button
            type="button"
            onClick={() => (expo ? useTienda.getState().salirExpo() : iniciarExposicion())}
            aria-pressed={expo}
            aria-label={expo ? 'Salir de la exposición' : 'Iniciar exposición'}
            className={
              expo
                ? 'flex h-8 shrink-0 items-center gap-2 rounded-md border border-acento/50 bg-acento-suave px-2.5 text-xs font-semibold whitespace-nowrap text-acento hover:brightness-110'
                : 'flex h-8 shrink-0 items-center gap-2 rounded-md border border-borde bg-superficie-2 px-2.5 text-xs font-medium whitespace-nowrap text-texto hover:bg-superficie-3'
            }
          >
            <MonitorPlay className="size-3.5" />
            <span className="hidden lg:inline">{expo ? 'Salir de la exposición' : 'Exposición'}</span>
          </button>
        </Consejo>
        <button
          type="button"
          onClick={() => abrirPaleta(true)}
          className="hidden h-8 items-center gap-2 rounded-md border border-borde bg-superficie-2 px-2.5 text-xs text-texto-2 hover:bg-superficie-3 hover:text-texto sm:flex"
          aria-label="Abrir paleta de comandos"
        >
          <Command className="size-3.5" />
          <span className={expo ? 'hidden 2xl:inline' : undefined}>Comandos</span>
          <Tecla>Ctrl</Tecla>
          <Tecla>K</Tecla>
        </button>
        <Consejo
          texto={
            <span className="flex items-center gap-1.5">
              {presentacion ? 'Salir del modo presentación' : 'Modo presentación: letra más grande y sin panel lateral'} <Tecla>P</Tecla>
            </span>
          }
          lado="bottom"
        >
          <BotonIcono etiqueta="Modo presentación" aria-pressed={presentacion} activo={presentacion} onClick={alternarPresentacion}>
            <Presentation className="size-4" />
          </BotonIcono>
        </Consejo>
        <Consejo texto="Exportar la vista del mapa (PNG)" lado="bottom">
          <BotonIcono etiqueta="Exportar mapa a PNG" onClick={() => exportarPng(manifiesto?.ventana.nombre)} disabled={mapaOculto(pestana) || !manifiesto}>
            <ImageDown className="size-4" />
          </BotonIcono>
        </Consejo>
        <Consejo texto={tema === 'oscuro' ? 'Tema claro' : 'Tema oscuro'} lado="bottom">
          <BotonIcono etiqueta="Cambiar tema" onClick={alternarTema}>
            {tema === 'oscuro' ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </BotonIcono>
        </Consejo>
        <Consejo texto={panelAbierto ? 'Ocultar panel' : 'Mostrar panel'} lado="bottom">
          <BotonIcono etiqueta={panelAbierto ? 'Ocultar panel lateral' : 'Mostrar panel lateral'} onClick={() => alternarPanel()}>
            {panelAbierto ? <PanelRightClose className="size-4" /> : <PanelRightOpen className="size-4" />}
          </BotonIcono>
        </Consejo>
      </div>
    </header>
  )
}
