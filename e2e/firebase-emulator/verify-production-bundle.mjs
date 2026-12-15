import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const assets = await readdir('dist/assets')
const bundles = assets.filter((name) => name.endsWith('.js'))
assert.ok(bundles.length, 'No se encontró el bundle JS de producción.')
const source = (await Promise.all(bundles.map((name) => readFile(join('dist/assets', name), 'utf8'))).then((files) => files.join('\n')))
assert.equal(source.includes('demo-boralba-seo-optimization'), false, 'El proyecto ficticio no debe aparecer en el bundle de producción.')
assert.equal(source.includes('demo-api-key'), false, 'La clave ficticia no debe aparecer en el bundle de producción.')
assert.equal(source.includes('127.0.0.1:19099'), false, 'Authentication Emulator no debe activarse en producción.')
assert.equal(source.includes('127.0.0.1:18085'), false, 'Firestore Emulator no debe activarse en producción.')
console.log('Bundle de producción verificado: no contiene endpoints locales de emulador.')
