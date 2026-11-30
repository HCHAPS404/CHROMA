import { Command } from 'cmdk'
import { Eye, EyeOff, Focus, ImageDown, ListOrdered, Moon, PanelRight, ScanSearch, Sun } from 'lucide-react'
import { useEffect } from 'react'
import { SECCIONES_PATRONES, usePatrones } from '../estado/patrones'
import { mapaOculto, useTienda, type ClaveCapa } from '../estado/tienda'
import { encuadrarVentana, exportarPng } from '../lib/mapa'
import type { Manifiesto } from '../tipos/manifiesto.gen'
import { ITEMS } from './BarraNav'

const claseItem =
  'flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-texto-2 data-[selected=true]:bg-acento-suave data-[selected=true]:text-texto data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-40'
const claseGrupo =
  '[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-texto-3 [&_[cmdk-group-heading]]:uppercase'

export function PaletaComandos({ manifiesto }: { manifiesto: Manifiesto | undefined }) {
  const abierta = useTienda((s) => s.paletaAbierta)
  const tema = useTienda((s) => s.tema)
  const visibles = useTienda((s) => s.visibles)
  const t = useTienda.getState()

  useEffect(() => {
    const alTecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        useTienda.getState().abrirPaleta(!useTienda.getState().paletaAbierta)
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
      contentClassName="fixed top-[14vh] left-1/2 z-50 w-[min(560px,92vw)] -translate-x-1/2 overflow-hidden rounded-xl border border-borde bg-superficie shadow-flotante animate-entrar"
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
                disabled={!it.pestana}
                onSelect={() => it.pestana && ejecutar(() => t.irA(it.pestana!))}
                className={claseItem}
              >
                <Icono className="size-4" />
                <span className="flex-1">{it.titulo}</span>
                {it.ciclo && <span className="text-[11px] text-aviso">{it.ciclo}</span>}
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
