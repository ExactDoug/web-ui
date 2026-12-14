// Asset lookups (an object's asset, a node's component assets) read the asset links of the
// fixtures, and capability tests the node fixtures' flags (any other clause is ignored); every
// other query gets the fixed result set in query.json.
import fs from 'node:fs'
import { linkedAssets } from '../_lib/assets.js'
import { CAPABILITY_BITS } from '../_lib/nodeCapabilities.js'
import { objectsOfClass } from '../_lib/objectStore.js'

const STATIC_RESULT = new URL('./query.json', import.meta.url)

function readBody(req) {
  return new Promise((resolve) => {
    let body = ''
    req.on('data', (chunk) => {
      body += chunk
    })
    req.on('end', () => {
      try {
        resolve(JSON.parse(body))
      } catch {
        resolve({})
      }
    })
  })
}

const CAPABILITY_TEST = /\(\$object\.capabilities & 0x([0-9a-f]+)\) (!=|==) 0/g

function capabilityMatches(query) {
  const tests = [...query.matchAll(CAPABILITY_TEST)].map(([, mask, op]) => ({
    mask: Number.parseInt(mask, 16),
    present: op === '!=',
  }))
  return objectsOfClass(['Node'])
    .filter((node) =>
      tests.every(({ mask, present }) => {
        const key = Object.keys(CAPABILITY_BITS).find((name) => CAPABILITY_BITS[name] === mask)
        return !!node.capabilities?.[key] === present
      }),
    )
    .map(({ id, name, class: objectClass, status, ipAddress }) => ({
      object: { id, name, class: objectClass, status, ipAddress },
      fields: {},
    }))
}

export default async function (req) {
  const { query = '' } = await readBody(req)
  const linked = /\$object->linkedObjectId == (\d+)/.exec(query)
  if (linked && query.includes('componentSerial')) {
    return linkedAssets(Number(linked[1]), { components: query.includes('serial != ""') })
  }
  if (query.includes('$object.capabilities &')) return capabilityMatches(query)
  return JSON.parse(fs.readFileSync(STATIC_RESULT, 'utf-8'))
}
