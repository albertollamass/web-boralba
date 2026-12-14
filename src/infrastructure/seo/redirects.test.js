import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyHttpCheckResults,
  checkDestinationForRow,
} from './redirectCheckState.js'
import {
  buildAdditionalRedirectRules,
  countUnique301Rules,
  EXISTING_ACTIVE_RULES,
  parseRewriteRules,
} from './redirectExport.js'
import { destinationKey, isFilteredCatalogDestination } from './redirectTargets.js'

test('conserva exactamente las 27 redirecciones activas con sus destinos', () => {
  const active = parseRewriteRules(EXISTING_ACTIVE_RULES).filter((rule) => rule.status === 301)
  assert.equal(active.length, 27)
  assert.equal(countUnique301Rules(EXISTING_ACTIVE_RULES), 27)
  assert.equal(new Set(active.map((rule) => rule.source)).size, 27)
  assert.equal(active.find((rule) => rule.source === '/perfiles').destination, 'https://boralba.es/productos/?g=perfiles')
  assert.equal(active.find((rule) => rule.source === '/perfiles').status, 301)
  assert.match(EXISTING_ACTIVE_RULES, /RewriteRule \^perfiles\/\?\$ https:\/\/boralba\.es\/productos\/\?g=perfiles \[R=301,L,QSA\]/)
  assert.match(EXISTING_ACTIVE_RULES, /RewriteRule \^etiqueta-producto\/perfil-microprismatico\/\?\$ https:\/\/boralba\.es\/productos\/\?g=perfiles \[R=301,L,QSA\]/)
  assert.equal(active.find((rule) => rule.source === '/contacto').destination, 'https://boralba.es/contacto/')
  assert.equal(
    active.find((rule) => rule.source === '/producto/tecnico-80mm-x-16-1mm').destination,
    'https://boralba.es/producto/p-1793182931245-4aeuj/perfil-tecnico-80-16-1-mm/',
  )
})

test('normaliza barras finales, descarta fuentes duplicadas y conserva rutas activas', () => {
  const destination = '/productos/?g=perfiles'
  const rows = [
    { oldUrl: 'https://led-iluminacion.es/perfiles/', destination, status: 'approved', httpCheck: { status: 200, result: 'ok' } },
    { oldUrl: 'https://led-iluminacion.es/nueva-ruta/', destination, status: 'approved', httpCheck: { status: 200, result: 'ok' } },
    { oldUrl: 'https://led-iluminacion.es/nueva-ruta', destination: '/productos/?g=perfiles&c=tecnico', status: 'approved', httpCheck: { status: 200, result: 'ok' } },
    { oldUrl: 'https://led-iluminacion.es/otra/', destination: '/productos/?g=perfiles&c=tecnico', status: 'approved', httpCheck: { status: 200, result: 'ok' } },
  ]
  const rules = buildAdditionalRedirectRules({
    rows,
    activeRules: EXISTING_ACTIVE_RULES,
    pathOf: (url) => new URL(url).pathname.replace(/\/+$/, '') || '/',
    isKnownDestination: isFilteredCatalogDestination,
    isSameHostLoop: () => false,
    destinationKey,
    escapeRewritePath: (path) => path,
  })

  assert.deepEqual(rules, [
    'RewriteRule ^nueva-ruta/?$ https://boralba.es/productos/?g=perfiles&c=tecnico [R=301,L]',
  ])
  assert.equal(countUnique301Rules(EXISTING_ACTIVE_RULES, rules.join('\n')), 28)
})

test('la comprobación en lote usa la propuesta y actualiza HTTP sin aprobar', () => {
  const rows = [
    { oldUrl: 'https://led-iluminacion.es/a/', destination: '', proposedDestination: '/productos/?g=perfiles' },
    { oldUrl: 'https://led-iluminacion.es/b/', destination: '/productos/?g=perfiles&c=tecnico', proposedDestination: '/productos/?g=perfiles&c=tecnico' },
  ]
  const url = 'https://boralba.es/productos/?g=perfiles'
  const result = { url, status: 200, result: 'ok' }
  const selected = rows.map((row) => row.oldUrl)
  const updated = applyHttpCheckResults(rows, selected, [result], (row) => {
    const destination = checkDestinationForRow(row, true)
    return `https://boralba.es${destination}`
  }, destinationKey)

  assert.deepEqual(updated[0].httpCheck, result)
  assert.equal(updated[0].status, undefined)
  assert.equal(updated[0].proposedDestination, '/productos/?g=perfiles')
  assert.equal(updated[1].httpCheck, undefined)
})
