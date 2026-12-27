import { registerHooks, stripTypeScriptTypes } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

function prepareForNode(source) {
  const typeExports = new Set()
  for (const m of source.matchAll(/export\s+(?:interface|type)\s+(\w+)/g)) {
    typeExports.add(m[1])
  }
  const desugared = source.replace(/export\s+enum\s+(\w+)\s*\{([\s\S]*?)\}/g, (_m, name, body) => {
    const entries = []
    let nextNum = 0
    for (const rawLine of body.split('\n')) {
      const line = rawLine.replace(/\/\/.*$/, '').trim().replace(/,$/, '')
      if (!line) continue
      const eq = line.indexOf('=')
      if (eq >= 0) {
        const k = line.slice(0, eq).trim()
        const v = line.slice(eq + 1).trim()
        const num = Number(v)
        if (!Number.isNaN(num)) nextNum = num + 1
        entries.push(`${k}: ${v}`)
      } else {
        entries.push(`${line}: ${nextNum++}`)
      }
    }
    return `export const ${name} = Object.freeze({ ${entries.join(', ')} });`
  })
  const stripped = stripTypeScriptTypes(desugared, { mode: 'strip' })
  const stubs = Array.from(typeExports)
    .map((name) => `export const ${name} = undefined;`)
    .join('\n')
  return stubs ? `${stripped}\n${stubs}\n` : stripped
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !/\.[a-z]+$/i.test(specifier)
    ) {
      try {
        return nextResolve(`${specifier}.ts`, context)
      } catch {
        return nextResolve(specifier, context)
      }
    }
    return nextResolve(specifier, context)
  },
  load(url, context, nextLoad) {
    if (url.endsWith('.ts')) {
      const source = readFileSync(fileURLToPath(url), 'utf8')
      const js = prepareForNode(source)
      return { format: 'module', source: js, shortCircuit: true }
    }
    return nextLoad(url, context)
  }
})
