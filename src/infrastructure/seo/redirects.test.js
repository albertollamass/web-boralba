import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyRedirectSuggestions,
  applyHttpCheckResults,
  approveCheckedRedirects,
  checkDestinationForRow,
} from './redirectCheckState.js'
import {
  createRedirectPersistenceQueue,
  saveAndVerifyRedirectRows,
} from './redirectPersistence.js'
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

test('las sugerencias automáticas son idempotentes y no cambian propuestas ni aprobaciones', () => {
  const rows = [
    { oldUrl: 'https://old.example/review/', status: 'pending', destination: '' },
    { oldUrl: 'https://old.example/proposal/', status: 'pending', destination: '', proposedDestination: '/productos/?g=perfiles' },
    { oldUrl: 'https://old.example/approved/', status: 'approved', destination: '/productos/?g=perfiles' },
  ]
  const suggest = () => ({
    safe: false,
    best: { path: '/productos/?g=perfiles', reason: 'sugerencia', score: 0.6 },
  })

  const suggested = applyRedirectSuggestions(rows, suggest)
  const repeated = applyRedirectSuggestions(suggested, suggest)
  assert.notEqual(suggested[0], rows[0])
  assert.equal(suggested[0].status, 'review')
  assert.equal(repeated[0], suggested[0])
  assert.equal(suggested[1], rows[1])
  assert.equal(suggested[2], rows[2])
})

test('la cola evita escrituras automáticas obsoletas y verifica la lectura posterior', async () => {
  const activeRows = parseRewriteRules(EXISTING_ACTIVE_RULES)
    .filter((rule) => rule.status === 301)
    .map((rule, index) => ({
      oldUrl: `https://led-iluminacion.es/activa-${index + 1}/`,
      destination: rule.destination,
      status: 'approved',
    }))
  const proposals = Array.from({ length: 16 }, (_, index) => ({
    oldUrl: `https://led-iluminacion.es/propuesta-${index + 1}/`,
    destination: '',
    proposedDestination: '/productos/?g=perfiles&c=tecnico',
    status: 'pending',
  }))
  const pendingRows = [...activeRows, ...proposals]
  const approvedRows = [...activeRows, ...proposals.map((row) => ({
    ...row,
    destination: row.proposedDestination,
    proposedDestination: '',
    status: 'approved',
  }))]
  let storedRows = pendingRows
  let currentRows = pendingRows
  const writeAndVerify = (rows) => saveAndVerifyRedirectRows(
    rows,
    async (next) => { storedRows = structuredClone(next) },
    async () => structuredClone(storedRows),
  )
  const queue = createRedirectPersistenceQueue()
  const staleSuggestion = queue(
    () => writeAndVerify(pendingRows),
    () => currentRows === pendingRows,
  )
  currentRows = approvedRows
  const approval = queue(() => writeAndVerify(approvedRows))
  const [staleResult, approvalResult] = await Promise.all([staleSuggestion, approval])

  assert.equal(staleResult.skipped, true)
  assert.equal(approvalResult.saved, true)
  const reloadedRows = structuredClone(storedRows)
  assert.equal(reloadedRows.filter((row) => row.status === 'approved').length, 43)
  assert.equal(reloadedRows.filter((row) => row.proposedDestination).length, 0)
})

test('el guardado falla si la lectura de servidor no confirma las filas escritas', async () => {
  await assert.rejects(
    saveAndVerifyRedirectRows(
      [{ oldUrl: '/a/', status: 'approved' }],
      async () => {},
      async () => [{ oldUrl: '/a/', status: 'pending' }],
    ),
    /Firebase no devolvió las redirecciones recién guardadas/,
  )
})

test('una propuesta investigada exige pertinencia humana y equivalencia técnica antes de aprobarse', () => {
  const row = {
    oldUrl: 'https://old.example/cob/',
    destination: '/producto/cob/',
    status: 'pending',
    investigation: { classification: 'Equivalencia técnica justificada' },
    technicalComparison: { equivalent: true },
    httpCheck: { url: 'https://boralba.es/producto/cob/', status: 200, result: 'ok' },
  }
  const reject = (candidate) => approveCheckedRedirects(
    [candidate], [row.oldUrl], destinationKey, () => true, '2026-12-16T00:00:00.000Z',
  )

  assert.equal(reject(row).approvedCount, 0)
  assert.equal(reject({ ...row, targetRelevant: true, technicalComparison: { equivalent: false } }).approvedCount, 0)
  assert.equal(reject({ ...row, targetRelevant: true }).approvedCount, 1)
})
