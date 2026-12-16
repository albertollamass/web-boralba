import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { initializeApp, deleteApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { productPath } from '../../src/domain/catalog/slug.js'
import { parseRewriteRules } from '../../src/infrastructure/seo/redirectExport.js'
import { destinationKey } from '../../src/infrastructure/seo/redirectTargets.js'

const PROJECT_ID = 'demo-boralba-seo-optimization'
const BASE_URL = 'http://127.0.0.1:5174'
const FIXTURE_LOGIN = { email: 'seo-admin@example.test', password: 'LocalTestOnly-2026' }
const root = process.cwd()
const toolsRoot = join(process.env.LOCALAPPDATA || '', 'Temp', 'opencode', 'boralba-seo-emulator', 'node_modules', 'playwright')

if (process.env.GCLOUD_PROJECT !== PROJECT_ID ||
  process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:18085' ||
  process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:19099') {
  throw new Error('E2E de redirecciones detenido: requiere ambos emuladores locales del proyecto demo.')
}
process.env.VITE_FIREBASE_PROJECT_ID = PROJECT_ID
await import('./require-emulators.mjs')
await import('../../scripts/seed-seo-emulator.mjs')

const browserTools = await import(pathToFileURL(join(toolsRoot, 'index.mjs')).href)
const { chromium } = browserTools
const app = initializeApp({ projectId: PROJECT_ID }, 'redirects-e2e-assertions')
const db = getFirestore(app)
const redirectDoc = db.doc('seo_redirects/migration')
const productRef = (id) => db.doc(`products/${id}`)
async function invalidateProductCache(page) {
  await page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase('boralba-cache')
    request.onsuccess = resolve
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('No se pudo invalidar la caché local del catálogo.'))
  }))
}
await productRef('test-cob-12w').set({
  id: 'test-cob-12w',
  name: 'Tira COB 12 W/m 24 V CRI90',
  ref: 'TEST-COB-12',
  category: 'cob-cri90',
  published: true,
  description: 'Fixture ficticio incompatible por potencia para E2E.',
  specs: [
    { label: 'Potencia', value: '12', unit: 'W/m' },
    { label: 'Tensión', value: '24', unit: 'V' },
    { label: 'CRI', value: '90' },
  ],
  variants: [{ code: 'TEST-COB-12-4K', cct: '4000K', cri: 'CRI90' }],
})
const approvedBefore = (await redirectDoc.get()).data().rows
assert.equal(approvedBefore.length, 43, 'El fixture simula 43 decisiones manuales previas.')
const microprismaticBefore = approvedBefore.find((row) => row.oldUrl.endsWith('/etiqueta-producto/perfil-microprismatico/'))
assert.ok(microprismaticBefore, 'Debe existir la aprobación histórica microprismática.')
assert.match(microprismaticBefore.decisionNote, /pendiente de verificar/i)

const csvCell = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
const header = [
  'urlAntigua', 'clasificacion', 'productoAntiguo', 'referenciaAntigua',
  'caracteristicasHistoricas', 'variantesAntiguas', 'grupoInvestigacionPrevia',
  'destinoPropuesto', 'productoDestinoPropuestoNombre', 'referenciaDestinoPropuesto',
  'httpDestinoPropuesto', 'destinoPropuestoFinal', 'hallazgoEspecifico',
  'decisionRecomendada', 'bulkApprovalEligible',
]
const equivalentPath = productPath({
  id: 'test-cob-8w',
  name: 'Tira COB 8 W/m 24 V CRI90',
})
const mismatchPowerPath = productPath({
  id: 'test-cob-12w',
  name: 'Tira COB 12 W/m 24 V CRI90',
})
const technicalRow = (slug, destination, targetName, targetRef, variant) => [
  `https://old.example/producto/${slug}/`,
  'Equivalencia técnica justificada',
  'Tira COB 8 W/m 24 V CRI90',
  'OLD-COB-8',
  'Tira COB 8 W/m 24 V CRI90 IP20; potencia 8 W/m; 24 V; CRI90; IP20',
  JSON.stringify([{ code: 'OLD-VAR', cct: variant, cri: 'CRI90' }]),
  'Fixture E2E de equivalencia técnica',
  destination,
  targetName,
  targetRef,
  '200',
  `https://boralba.es${destination}`,
  'La ficha histórica aporta atributos técnicos y variante.',
  'Revisión individual obligatoria',
  'false',
]
const proposalRows = [
  technicalRow('cob-8w-equivalente', equivalentPath, 'Tira COB 8 W/m 24 V CRI90', 'TEST-COB-8', '4000K'),
  technicalRow('cob-8w-variante-diferente', equivalentPath, 'Tira COB 8 W/m 24 V CRI90', 'TEST-COB-8', '3000K'),
  technicalRow('cob-8w-potencia-incompatible', mismatchPowerPath, 'Tira COB 12 W/m 24 V CRI90', 'TEST-COB-12', '4000K'),
]
for (let index = 3; index < 46; index += 1) {
  proposalRows.push([
    `https://old.example/categoria/propuesta-${index + 1}/`,
    'Categoría o subcategoría relevante',
    '', '', '', '', 'Fixture E2E de categoría',
    '/productos/?g=perfiles', 'Perfiles', '', '200',
    'https://boralba.es/productos/?g=perfiles',
    'Propuesta de categoría para revisión individual.',
    'Revisar manualmente', 'false',
  ])
}
const proposalCsv = [header, ...proposalRows].map((row) => row.map(csvCell).join(',')).join('\r\n')
assert.equal(proposalRows.length, 46)

let server
let browser
try {
  server = spawn(process.execPath, [
    'node_modules/vite/bin/vite.js', '--mode', 'test', '--host', '127.0.0.1',
    '--port', '5174', '--strictPort',
  ], {
    cwd: root,
    env: {
      ...process.env,
      VITE_FIREBASE_PROJECT_ID: PROJECT_ID,
      VITE_USE_FIREBASE_EMULATORS: 'true',
    },
    stdio: 'ignore',
  })
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      if ((await fetch(`${BASE_URL}/admin/login`)).ok) break
    } catch { /* Vite todavía está arrancando. */ }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  const response = await fetch(`${BASE_URL}/admin/login`)
  assert.equal(response.status, 200, 'Vite debe iniciar el panel local.')

  browser = await chromium.launch({ headless: true })
  const context = await browser.newContext()
  const productionFirebaseRequests = []
  context.on('request', (request) => {
    const url = new URL(request.url())
    if (['firestore.googleapis.com', 'identitytoolkit.googleapis.com', 'securetoken.googleapis.com'].includes(url.hostname)) {
      productionFirebaseRequests.push(request.url())
    }
  })
  const page = await context.newPage()
  page.on('pageerror', (error) => console.error(`[redirects-e2e pageerror] ${error.stack || error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') console.error(`[redirects-e2e console] ${message.text()}`)
  })
  await page.goto(`${BASE_URL}/admin/login`, { waitUntil: 'domcontentloaded' })
  await page.locator('input[type="email"]').fill(FIXTURE_LOGIN.email)
  await page.locator('input[type="password"]').fill(FIXTURE_LOGIN.password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await page.getByRole('button', { name: 'Productos', exact: true }).waitFor()
  await page.goto(`${BASE_URL}/admin?vista=redirects`, { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Redirecciones 301' }).waitFor()
  await page.getByRole('button', { name: /Propuestas investigadas/ }).waitFor()

  await page.locator('input[type="file"]').first().setInputFiles({
    name: 'propuestas-e2e-privado.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(proposalCsv),
  })
  try {
    await page.getByRole('status').filter({ hasText: '46 propuestas investigadas importadas' }).waitFor({ timeout: 10000 })
  } catch (error) {
    console.error('Estado visible del panel:', await page.locator('.redirects301-status').allTextContents())
    console.error('Filas en emulador tras importar:', (await redirectDoc.get()).data().rows.length)
    throw error
  }
  await page.getByRole('button', { name: /Propuestas investigadas 46/ }).click()

  let savedRows = (await redirectDoc.get()).data().rows
  assert.equal(savedRows.length, 89, 'Las 46 propuestas se agregan sin perder las 43 decisiones previas.')
  assert.equal(savedRows.filter((row) => row.investigation).length, 46)
  assert.equal(savedRows.filter((row) => row.status === 'approved').length, 43)
  assert.deepEqual(
    savedRows.filter((row) => approvedBefore.some((previous) => previous.oldUrl === row.oldUrl))
      .map(({ oldUrl, destination, status, approvedAt, decisionNote }) => ({ oldUrl, destination, status, approvedAt, decisionNote })),
    approvedBefore.map(({ oldUrl, destination, status, approvedAt, decisionNote }) => ({ oldUrl, destination, status, approvedAt, decisionNote })),
  )

  const equivalentUrl = 'https://old.example/producto/cob-8w-equivalente/'
  const equivalentCard = page.locator('.redirects301-row').filter({ hasText: equivalentUrl })
  await equivalentCard.getByRole('button', { name: 'Revisar propuesta' }).click()
  await equivalentCard.locator('.redirects301-diff.match').filter({ hasText: /variants:.*coincide/i }).waitFor()

  const variantUrl = 'https://old.example/producto/cob-8w-variante-diferente/'
  const variantCard = page.locator('.redirects301-row').filter({ hasText: variantUrl })
  await variantCard.getByRole('button', { name: 'Revisar propuesta' }).click()
  await variantCard.locator('.redirects301-diff.conflict').filter({ hasText: /variants:.*diferencia/i }).waitFor()
  assert.equal(await variantCard.getByRole('button', { name: 'Aprobar' }).isDisabled(), true)

  const incompatibleUrl = 'https://old.example/producto/cob-8w-potencia-incompatible/'
  const incompatibleCard = page.locator('.redirects301-row').filter({ hasText: incompatibleUrl })
  await incompatibleCard.getByRole('button', { name: 'Revisar propuesta' }).click()
  await incompatibleCard.locator('.redirects301-diff.conflict').filter({ hasText: /power:.*diferencia/i }).waitFor()
  assert.equal(await incompatibleCard.getByRole('button', { name: 'Aprobar' }).isDisabled(), true)

  await productRef('test-cob-8w').update({
    specs: [
      { label: 'Potencia', value: '10', unit: 'W/m' },
      { label: 'Tensión', value: '24', unit: 'V' },
      { label: 'CRI', value: '90' },
      { label: 'IP', value: '20' },
    ],
  })
  assert.equal((await productRef('test-cob-8w').get()).data().specs[0].value, '10', 'La edición de producto debe persistir en el emulador.')
  await invalidateProductCache(page)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Redirecciones 301' }).waitFor()
  await page.getByRole('button', { name: /Propuestas investigadas 46/ }).click()
  await page.waitForTimeout(1500)
  const updatedComparison = await equivalentCard.locator('.redirects301-diff').allTextContents()
  assert.ok(updatedComparison.some((text) => /power:.*diferencia/i.test(text)), `La tabla debe reflejar potencia editada: ${updatedComparison.join(' | ')}`)

  await productRef('test-cob-new-equivalent').set({
    id: 'test-cob-new-equivalent',
    name: 'Tira COB 8 W/m 24 V CRI90 nueva',
    ref: 'TEST-COB-8-NEW',
    category: 'cob-cri90',
    published: true,
    specs: [
      { label: 'Potencia', value: '8', unit: 'W/m' },
      { label: 'Tensión', value: '24', unit: 'V' },
      { label: 'CRI', value: '90' },
      { label: 'IP', value: '20' },
    ],
    variants: [{ code: 'NEW-VAR', cct: '4000K', cri: 'CRI90' }],
  })
  await invalidateProductCache(page)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'Redirecciones 301' }).waitFor()
  await page.getByRole('button', { name: /Propuestas investigadas 46/ }).click()
  await equivalentCard.getByRole('button', { name: /TEST-COB-8-NEW/ }).waitFor()
  await equivalentCard.getByRole('button', { name: /TEST-COB-8-NEW/ }).click()
  await equivalentCard.locator('.redirects301-diff.match').filter({ hasText: /power:.*coincide/i }).waitFor()

  await equivalentCard.locator('.redirects301-select input').check()
  await page.getByRole('button', { name: 'Comprobar seleccionadas' }).click()
  await page.getByRole('status').filter({ hasText: /Comprobación HTTP completada/ }).waitFor()
  const relevanceCheckbox = equivalentCard.getByLabel('Confirmo manualmente que este destino es pertinente')
  assert.equal(await relevanceCheckbox.isEnabled(), true, 'La comparación técnica sin conflictos debe permitir la confirmación humana.')
  await relevanceCheckbox.click()
  try {
    await page.waitForFunction((url) => [...document.querySelectorAll('.redirects301-row')]
      .find((element) => element.textContent.includes(url))
      ?.querySelector('.redirects301-relevance input')?.checked === true, equivalentUrl, { timeout: 10000 })
  } catch (error) {
    console.error('Estado tras confirmar pertinencia:', await page.locator('.redirects301-status').allTextContents())
    console.error('Registro tras confirmar pertinencia:', (await redirectDoc.get()).data().rows.find((row) => row.oldUrl === equivalentUrl))
    throw error
  }
  await equivalentCard.getByRole('button', { name: 'Aprobar' }).click()
  await page.getByRole('status').filter({ hasText: /1 coincidencia aprobada/ }).waitFor()
  savedRows = (await redirectDoc.get()).data().rows
  assert.equal(savedRows.filter((row) => row.status === 'approved').length, 44)
  assert.equal(savedRows.find((row) => row.oldUrl === equivalentUrl).status, 'approved')

  const afterApproval = savedRows.filter((row) => approvedBefore.some((previous) => previous.oldUrl === row.oldUrl))
  assert.deepEqual(
    afterApproval.map(({ oldUrl, destination, status, approvedAt, decisionNote }) => ({ oldUrl, destination, status, approvedAt, decisionNote })),
    approvedBefore.map(({ oldUrl, destination, status, approvedAt, decisionNote }) => ({ oldUrl, destination, status, approvedAt, decisionNote })),
    'Las 43 decisiones preexistentes, incluida la microprismática, deben seguir intactas.',
  )
  const microprismaticAfter = savedRows.find((row) => row.oldUrl.endsWith('/etiqueta-producto/perfil-microprismatico/'))
  assert.deepEqual(microprismaticAfter, microprismaticBefore)

  await page.getByRole('button', { name: /Preparar \.htaccess/ }).click()
  const generated = await page.getByLabel('Código completo htaccess').inputValue()
  assert.equal(parseRewriteRules(generated).filter((rule) => rule.status === 301).length, 44)
  assert.match(generated, /RewriteRule \^contacto/)
  assert.match(generated, /RewriteRule \^producto\/cob-8w-equivalente\/\?\$/)
  assert.match(generated, /RewriteRule \^ https:\/\/boralba\.es\/ \[R=302,L\]/)

  assert.deepEqual(productionFirebaseRequests, [], 'El panel E2E no debe llamar Firebase de producción.')
  assert.equal(destinationKey('https://boralba.es/producto/test-cob-8w/'), '/producto/test-cob-8w')
  console.log('E2E redirecciones aprobado: importación 46, comparación técnica/variantes, alta y edición de catálogo, aprobación humana, conservación de 43 decisiones y exportación .htaccess.')
} finally {
  await browser?.close()
  server?.kill()
  await deleteApp(app)
}
