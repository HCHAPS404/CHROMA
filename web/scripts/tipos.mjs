// Genera src/tipos/manifiesto.gen.ts desde el JSON Schema exportado por `coca esquema`.
// Aplana los $defs anidados (p. ej. Indice -> EntradaIndice) para que las referencias
// "#/$defs/X" resuelvan, y emite también los tipos de definiciones no alcanzables.
import { readFileSync, writeFileSync } from 'node:fs'
import { compile } from 'json-schema-to-typescript'

const entrada = new URL('../src/tipos/manifiesto.schema.json', import.meta.url)
const salida = new URL('../src/tipos/manifiesto.gen.ts', import.meta.url)

const esquema = JSON.parse(readFileSync(entrada, 'utf8'))
const defs = { ...(esquema.$defs ?? {}) }

let cambiado = true
while (cambiado) {
  cambiado = false
  for (const [nombre, def] of Object.entries(defs)) {
    if (def && typeof def === 'object' && def.$defs) {
      for (const [n, d] of Object.entries(def.$defs)) {
        if (!(n in defs)) {
          defs[n] = d
          cambiado = true
        }
      }
      const { $defs: _omitido, ...resto } = def
      defs[nombre] = resto
      cambiado = true
    }
  }
}
esquema.$defs = defs

const ts = await compile(esquema, 'Manifiesto', {
  bannerComment:
    '/* Generado por scripts/tipos.mjs desde manifiesto.schema.json — no editar a mano. */',
  additionalProperties: false,
  unreachableDefinitions: true,
  style: { singleQuote: true, semi: false },
})
writeFileSync(salida, ts)
console.log('Tipos escritos en src/tipos/manifiesto.gen.ts')
