// Genera docs/MAPA_ETAPAS.md a partir de web/src/datos/guiaEtapas.ts (una sola fuente de contenido).
// Uso: node web/scripts/mapa-etapas.mjs      (Node ≥ 22.18: importa TypeScript sin compilar)
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const aqui = dirname(fileURLToPath(import.meta.url))
const fuente = resolve(aqui, '../src/datos/guiaEtapas.ts')
const destino = resolve(aqui, '../../docs/MAPA_ETAPAS.md')
const { GUIA_ETAPAS, NO_CALIBRADO, REPO_URL, urlCodigo } = await import(pathToFileURL(fuente).href)

const celda = (t) => String(t).replaceAll('|', '\\|').replaceAll('\n', ' ')
const ref = (c) => `\`${c.archivo.replace(/^src\/coca\//, '')}:${c.funcion}\``
const etapas = Object.entries(GUIA_ETAPAS)
const total = etapas.reduce((s, [, g]) => s + g.parametros.length, 0)
const sinCalibrar = etapas.reduce((s, [, g]) => s + g.parametros.filter((p) => p.razon === NO_CALIBRADO).length, 0)

const L = []
L.push('# Mapa de etapas de CHROMA', '')
L.push(
  '> Generado desde `web/src/datos/guiaEtapas.ts` con `node web/scripts/mapa-etapas.mjs`. No editar a mano:',
  '> el mismo contenido se muestra en la pestaña **Proceso** de la aplicación.',
  '',
)
L.push(
  `Cubre ${etapas.length} etapas: las 22 de \`src/coca/pipeline.py\` (Ciclo 0) y la de clasificación que añade ` +
    '`src/coca/modelos/aplicar.py` (Ciclo 1). Las rutas de la columna «Archivo:función» son relativas a `src/coca/`.',
  '',
)
L.push(
  `**Honestidad sobre los parámetros.** De ${total} parámetros documentados, ${sinCalibrar} tienen como razón ` +
    `«${NO_CALIBRADO}»: ni el código ni los documentos del repositorio explican su valor. No se afirma ninguna ` +
    'validación que no esté en el repositorio.',
  '',
)
L.push('| N.º | Etapa | Tema del curso | Qué hace | Archivo:función | Parámetros clave |')
L.push('|---|---|---|---|---|---|')
etapas.forEach(([id, g], i) => {
  const codigo = g.codigo.filter((c) => !c.funcion.includes('bloque «')).slice(0, 3)
  const params = g.parametros.slice(0, 3).map((p) => `${p.nombre}: ${p.valor}`)
  L.push(
    `| ${i + 1} | **${celda(g.titulo)}** (\`${id}\`) | ${celda(g.temaDelCurso)} | ${celda(g.queHace)} | ` +
      `${codigo.map(ref).map(celda).join('<br>')} | ${params.map(celda).join('<br>')} |`,
  )
})
L.push('')

L.push('## Detalle por etapa', '')
etapas.forEach(([id, g], i) => {
  L.push(`### ${i + 1}. ${g.titulo} (\`${id}\`)`, '')
  L.push(`**Tema del curso:** ${g.temaDelCurso}`, '')
  L.push(`**Por qué existe.** ${g.porQue}`, '')
  L.push(`**Cómo funciona.** ${g.comoFunciona}`, '')
  L.push('| Parámetro | Valor | Por qué este valor |', '|---|---|---|')
  for (const p of g.parametros) L.push(`| ${celda(p.nombre)} | ${celda(p.valor)} | ${celda(p.razon)} |`)
  L.push('')
  L.push('**Código**', '')
  for (const c of g.codigo) {
    L.push(`- [\`${c.archivo}${c.linea ? `:${c.linea}` : ''}\`](${urlCodigo(c)}) · \`${c.funcion}\``)
  }
  L.push('')
  L.push(`**Pregunta típica.** ${g.preguntaTipica.pregunta}`, '')
  L.push(`**Respuesta.** ${g.preguntaTipica.respuesta}`, '')
})
L.push('---', '', `Repositorio: ${REPO_URL}`, '')

mkdirSync(dirname(destino), { recursive: true })
writeFileSync(destino, L.join('\n'), 'utf8')
console.log(`${destino}: ${etapas.length} etapas · ${total} parámetros · ${sinCalibrar} «${NO_CALIBRADO}»`)
console.log(etapas.map(([id]) => id).join(', '))
