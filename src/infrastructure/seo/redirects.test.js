import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyHttpCheckResults,
  approveCheckedRedirects,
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

test('normaliza barras finales y deduplica por origen, no por destino', () => {
  const destination = '/productos/?g=perfiles'
  const rows = [
    { oldUrl: 'https://led-iluminacion.es/perfiles/', destination, status: 'approved', httpCheck: { status: 200, result: 'ok' } },
    { oldUrl: 'https://led-iluminacion.es/nueva-ruta/', destination, status: 'approved', httpCheck: { status: 200, result: 'ok' } },
    { oldUrl: 'https://led-iluminacion.es/nueva-ruta', destination: '/productos/?g=perfiles&c=tecnico', status: 'approved', httpCheck: { status: 200, result: 'ok' } },
    { oldUrl: 'https://led-iluminacion.es/otra/', destination, status: 'approved', httpCheck: { status: 200, result: 'ok' } },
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
    'RewriteRule ^nueva-ruta/?$ https://boralba.es/productos/?g=perfiles [R=301,L]',
    'RewriteRule ^otra/?$ https://boralba.es/productos/?g=perfiles [R=301,L]',
  ])
  assert.equal(countUnique301Rules(EXISTING_ACTIVE_RULES, rules.join('\n')), 29)
})

test('el flujo de lote registra destinos compartidos, aprueba solo tras comprobación y exporta 43 reglas', () => {
  const destinations = [
    '/productos/?g=tira-led-24v&c=cri90',
    '/productos/?g=tira-led-24v&c=tira-cct',
    '/productos/?g=tira-led-24v&c=cri80',
    '/productos/?g=perfiles&c=esquina',
    '/productos/?g=perfiles&c=empotrar',
    '/productos/?g=perfiles&c=tecnico',
    '/productos/?g=perfiles',
  ]
  const rows = Array.from({ length: 16 }, (_, index) => ({
    oldUrl: `https://led-iluminacion.es/propuesta-${index + 1}/`,
    destination: '',
    proposedDestination: destinations[index % destinations.length],
    proposalReason: 'Destino de prueba semánticamente equivalente.',
    status: 'pending',
  }))
  const selected = rows.map((row) => row.oldUrl)
  const beforeCheck = approveCheckedRedirects(
    rows,
    selected,
    destinationKey,
    isFilteredCatalogDestination,
    '2026-12-14T12:00:00.000Z',
  )
  assert.equal(beforeCheck.approvedCount, 0)
  assert.ok(beforeCheck.rows.every((row) => row.status === 'pending'))
  const results = destinations.map((destination) => ({
    url: `https://boralba.es${destination}`,
    status: 200,
    result: 'ok',
  }))
  const checked = applyHttpCheckResults(
    rows,
    selected,
    results,
    (row) => `https://boralba.es${checkDestinationForRow(row, true)}`,
    destinationKey,
  )

  assert.equal(checked.filter((row) => row.httpCheck?.status === 200 && row.httpCheck?.result === 'ok').length, 16)
  assert.ok(checked.every((row) => row.status === 'pending' && row.proposedDestination))

  const { rows: approved, approvedCount } = approveCheckedRedirects(
    checked,
    selected,
    destinationKey,
    isFilteredCatalogDestination,
    '2026-12-14T12:00:00.000Z',
  )
  assert.equal(approvedCount, 16)
  assert.equal(approved.filter((row) => row.status === 'approved').length, 16)
  assert.ok(approved.every((row) => !row.proposedDestination && row.destination && row.httpCheck?.result === 'ok'))

  const addedRules = buildAdditionalRedirectRules({
    rows: approved,
    activeRules: EXISTING_ACTIVE_RULES,
    pathOf: (url) => new URL(url).pathname.replace(/\/+$/, '') || '/',
    isKnownDestination: isFilteredCatalogDestination,
    isSameHostLoop: () => false,
    escapeRewritePath: (path) => path,
  })
  assert.equal(addedRules.length, 16)
  assert.equal(countUnique301Rules(EXISTING_ACTIVE_RULES, addedRules.join('\n')), 43)
  assert.equal(
    parseRewriteRules(EXISTING_ACTIVE_RULES).filter((rule) => rule.status === 301).length,
    27,
  )
})
