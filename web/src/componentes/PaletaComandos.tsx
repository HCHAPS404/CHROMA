import { Command } from 'cmdk'
import { Eye, EyeOff, Focus, ImageDown, ListOrdered, MonitorPlay, Moon, PanelLeft, PanelRight, Presentation, ScanSearch, Sun } from 'lucide-react'
import { useEffect } from 'react'
import { SECCIONES_PATRONES, usePatrones } from '../estado/patrones'
import { mapaOculto, useTienda, type ClaveCapa } from '../estado/tienda'
import { iniciarExposicion } from '../lib/exposicion'
import { encuadrarVentana, exportarPng } from '../lib/mapa'
import type { Manifiesto } from '../tipos/manifiesto.gen'
import { ITEMS } from './BarraNav'
import { Tecla } from './ui'

const claseItem =
  'flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-texto-2 data-[selected=true]:bg-acento-suave data-[selected=true]:text-texto data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-40'
const claseGrupo =
  '[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-texto-3 [&_[cmdk-group-heading]]:uppercase'

export function PaletaComandos({ manifiesto }: { manifiesto: Manifiesto | undefined }) {
  const abierta = useTienda((s) => s.paletaAbierta)
  const tema = useTienda((s) => s.tema)
  const visibles = useTienda((s) => s.visibles)
  const presentacion = useTienda((s) => s.presentacion)
  const expo = useTienda((s) => s.expo)
  const navColapsada = useTienda((s) => s.navColapsada)
  const t = useTienda.getState()

  // Atajos globales: Ctrl+K paleta, Ctrl+B barra de navegación y P modo presentación (estos dos, fuera de campos de texto)
  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase()
      const conCtrl = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey
      if (conCtrl && k === 'k') {
        e.preventDefault()
        useTienda.getState().abrirPaleta(!useTienda.getState().paletaAbierta)
        return
      }
      const d = e.target as HTMLElement | null
      if (d && (d.closest('input, select, textarea, [cmdk-root], [role="dialog"]') || d.isContentEditable)) return
      if (e.repeat) return
      if (conCtrl && k === 'b') {
        e.preventDefault()
        useTienda.getState().alternarNav()
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && k === 'p') {
        e.preventDefault()
        useTienda.getState().alternarPresentacion()
      }
    }
    window.addEventListener('keydown', alTecla)
    return () => window.removeEventListener('keydown', alTecla)
  }, [])

  const ejecutar = (f: () => void) => {
    t.abrirPaleta(false)
    f()
  }

  const capas: { clave: ClaveCapa; titulo: string }[] = manifiesto
    ? [
        ...manifiesto.capas.map((c) => ({ clave: `r:${c.id}` as const, titulo: c.titulo })),
        ...manifiesto.vectores.map((v) => ({ clave: `v:${v.id}` as const, titulo: v.titulo })),
      ]
    : []

  return (
    <Command.Dialog
      open={abierta}
      onOpenChange={t.abrirPaleta}
      label="Paleta de comandos"
      overlayClassName="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px]"
      contentClassName="escala-presentacion fixed top-[14vh] left-1/2 z-50 w-[min(560px,92vw)] -translate-x-1/2 overflow-hidden rounded-xl border border-borde bg-superficie shadow-flotante animate-entrar"
    >
      <Command.Input
        placeholder="Buscar pestaña, etapa, capa o acción…"
        className="h-12 w-full border-b border-borde bg-transparent px-4 text-sm text-texto outline-none placeholder:text-texto-3"
      />
      <Command.List className="max-h-[56vh] overflow-y-auto p-1.5">
        <Command.Empty className="px-4 py-8 text-center text-sm text-texto-3">Sin resultados.</Command.Empty>

        <Command.Group heading="Pestañas" className={claseGrupo}>
          {ITEMS.map((it) => {
            const Icono = it.icono
            return (
              <Command.Item
                key={it.id}
                value={`pestaña ${it.titulo}`}
                onSelect={() => ejecutar(() => t.irA(it.pestana))}
                className={claseItem}
              >
                <Icono className="size-4" />
                <span className="flex-1">{it.titulo}</span>
              </Command.Item>
            )
          })}
        </Command.Group>

        <Command.Group heading="Patrones de textura" className={claseGrupo}>
          {SECCIONES_PATRONES.map((s) => (
            <Command.Item
              key={s.id}
              value={`patrones ${s.titulo} ${s.detalle}`}
              onSelect={() =>
                ejecutar(() => {
                  t.irA('patrones')
                  usePatrones.getState().irASeccion(s.id)
                })
              }
              className={claseItem}
            >
              <ScanSearch className="size-4" />
              <span className="flex-1">{s.titulo}</span>
              <span className="truncate text-[11px] text-texto-3">{s.detalle}</span>
            </Command.Item>
          ))}
        </Command.Group>

        {manifiesto && manifiesto.etapas.length > 0 && (
          <Command.Group heading="Etapas" className={claseGrupo}>
            {[...manifiesto.etapas]
              .sort((a, b) => a.orden - b.orden)
              .map((e) => (
                <Command.Item
                  key={e.id}
                  value={`etapa ${e.orden} ${e.titulo} ${e.tema_temario}`}
                  onSelect={() =>
                    ejecutar(() => {
                      t.irA('proceso')
                      t.elegirEtapa(e.id)
                    })
                  }
                  className={claseItem}
                >
                  <ListOrdered className="size-4" />
                  <span className="w-5 text-right text-xs text-texto-3 tabular">{e.orden}</span>
                  <span className="flex-1 truncate">{e.titulo}</span>
                </Command.Item>
              ))}
          </Command.Group>
        )}

        {capas.length > 0 && (
          <Command.Group heading="Capas" className={claseGrupo}>
            {capas.map((c) => {
              const vis = visibles.includes(c.clave)
              return (
                <Command.Item
                  key={c.clave}
                  value={`capa ${c.titulo} ${c.clave}`}
                  onSelect={() =>
                    ejecutar(() => {
                      if (mapaOculto(t.pestana)) t.irA('capas')
                      t.alternarCapa(c.clave)
                    })
                  }
                  className={claseItem}
                >
                  {vis ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  <span className="flex-1 truncate">
                    {vis ? 'Ocultar' : 'Mostrar'} {c.titulo}
                  </span>
                </Command.Item>
              )
            })}
          </Command.Group>
        )}

        <Command.Group heading="Acciones" className={claseGrupo}>
          <Command.Item value="tema claro oscuro" onSelect={() => ejecutar(t.alternarTema)} className={claseItem}>
            {tema === 'oscuro' ? <Sun className="size-4" /> : <Moon className="size-4" />}
            Cambiar a tema {tema === 'oscuro' ? 'claro' : 'oscuro'}
          </Command.Item>
          <Command.Item value="exposición recorrido guiado sustentación pasos" onSelect={() => ejecutar(() => (expo ? t.salirExpo() : iniciarExposicion()))} className={claseItem}>
            <MonitorPlay className="size-4" />
            <span className="flex-1">{expo ? 'Salir de la exposición' : 'Iniciar exposición (recorrido guiado)'}</span>
          </Command.Item>
          <Command.Item value="modo presentación proyectar letra grande" onSelect={() => ejecutar(t.alternarPresentacion)} className={claseItem}>
            <Presentation className="size-4" />
            <span className="flex-1">{presentacion ? 'Salir del modo presentación' : 'Entrar al modo presentación'}</span>
            <Tecla>P</Tecla>
          </Command.Item>
          <Command.Item value="barra de navegación contraer expandir nombres iconos" onSelect={() => ejecutar(t.alternarNav)} className={claseItem}>
            <PanelLeft className="size-4" />
            <span className="flex-1">{navColapsada ? 'Mostrar los nombres en la barra de navegación' : 'Contraer la barra de navegación a iconos'}</span>
            <Tecla>Ctrl</Tecla>
            <Tecla>B</Tecla>
          </Command.Item>
          <Command.Item value="panel lateral mostrar ocultar" onSelect={() => ejecutar(() => t.alternarPanel())} className={claseItem}>
            <PanelRight className="size-4" />
            Mostrar u ocultar el panel lateral
          </Command.Item>
          <Command.Item
            value="encuadrar ventana zoom"
            disabled={!manifiesto}
            onSelect={() =>
              ejecutar(() => {
                if (mapaOculto(t.pestana)) t.irA('capas')
                setTimeout(() => encuadrarVentana(), 0)
              })
            }
            className={claseItem}
          >
            <Focus className="size-4" />
            Encuadrar la ventana en el mapa
          </Command.Item>
          <Command.Item
            value="exportar mapa png imagen"
            disabled={!manifiesto || mapaOculto(t.pestana)}
            onSelect={() => ejecutar(() => exportarPng(manifiesto?.ventana.nombre))}
            className={claseItem}
          >
            <ImageDown className="size-4" />
            Exportar la vista del mapa a PNG
          </Command.Item>
        </Command.Group>
      </Command.List>
    </Command.Dialog>
  )
}
