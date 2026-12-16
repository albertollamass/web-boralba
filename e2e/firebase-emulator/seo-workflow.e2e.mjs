import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { initializeApp, deleteApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { verifySeoHtml } from '../../src/domain/site/seoOptimization.js'
import { buildCategoryIndex, productsForCategory } from '../../src/domain/catalog/categoryTree.js'
import { productPath } from '../../src/domain/catalog/slug.js'

const PROJECT_ID = 'demo-boralba-seo-optimization'
const BASE_URL = 'http://127.0.0.1:5173'
const FIXTURE_LOGIN = { email: 'seo-admin@example.test', password: 'LocalTestOnly-2026' }
const root = process.cwd()
const toolsRoot = join(process.env.LOCALAPPDATA || '', 'Temp', 'opencode', 'boralba-seo-emulator', 'node_modules', 'playwright')

if (process.env.GCLOUD_PROJECT !== PROJECT_ID) throw new Error('E2E detenido: GCLOUD_PROJECT no es el proyecto demo esperado.')
if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:18085' || process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:19099') {
  throw new Error('E2E detenido: los dos emuladores deben estar conectados en loopback.')
}
process.env.VITE_FIREBASE_PROJECT_ID = PROJECT_ID
await import('./require-emulators.mjs')
await import('../../scripts/seed-seo-emulator.mjs')

const playwright = await import(pathToFileURL(join(toolsRoot, 'index.mjs')).href)
const { chromium } = playwright
const app = initializeApp({ projectId: PROJECT_ID }, 'seo-e2e-assertions')
const db = getFirestore(app)
const assertEmulatorOnly = (requestUrls) => {
  const firebaseProductionHosts = new Set(['firestore.googleapis.com', 'identitytoolkit.googleapis.com', 'securetoken.googleapis.com'])
  const escaped = requestUrls.filter((url) => firebaseProductionHosts.has(new URL(url).hostname))
  assert.deepEqual(escaped, [], `Se detectaron llamadas Firebase fuera del emulador: ${escaped.join(', ')}`)
}
const draftRef = (type, id) => db.doc(`seo_drafts/${encodeURIComponent(`${type}:${id}`)}`)
const loadDraft = async (type, id) => (await draftRef(type, id).get()).data()
const productRef = (id) => db.doc(`products/${id}`)
const categoryRef = (id) => db.doc(`categories/${id}`)
await productRef('test-strip-220v').update({ 'seo.title': 'TÍTULO MANUAL TEST · Boralba' })
await productRef('test-manual-seo').update({ 'seo.manualFields': ['title', 'description'] })
await categoryRef('tira-led-24v').update({ 'seo.manualFields': ['title', 'description'] })
async function waitForDraftDecisions(type, id, expected) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const draft = await loadDraft(type, id)
    if (Object.entries(expected).every(([key, decision]) => draft?.proposalDecisions?.[key]?.decision === decision)) return draft
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  return loadDraft(type, id)
}

let server
let browser
const requestUrls = []
const browserDiagnostics = []
const observePage = (page, session) => {
  page.on('console', (message) => {
    if (message.type() === 'warning' || message.type() === 'error') {
      browserDiagnostics.push({ session, kind: `console.${message.type()}`, text: message.text() })
    }
  })
  page.on('pageerror', (error) => browserDiagnostics.push({ session, kind: 'pageerror', text: error.message }))
  page.on('requestfailed', (request) => browserDiagnostics.push({
    session,
    kind: 'requestfailed',
    url: request.url(),
    error: request.failure()?.errorText || 'unknown',
  }))
}

async function waitForDevServer() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const response = await fetch(`${BASE_URL}/admin/login`)
      if (response.ok) return
    } catch { /* Vite todavía está arrancando. */ }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error('El servidor local Vite no respondió en el puerto 5173.')
}

async function login(page) {
  await page.goto(`${BASE_URL}/admin/login`, { waitUntil: 'domcontentloaded' })
  await page.locator('input[type="email"]').fill(FIXTURE_LOGIN.email)
  await page.locator('input[type="password"]').fill(FIXTURE_LOGIN.password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await page.getByRole('button', { name: 'Productos', exact: true }).waitFor()
  await page.goto(`${BASE_URL}/admin?vista=seo`, { waitUntil: 'domcontentloaded' })
  await page.locator('.seo-section-nav').getByRole('button', { name: 'Optimización SEO' }).click()
  await page.getByRole('heading', { name: '¿Qué quieres optimizar?' }).waitFor()
}

async function publishApprovedItems(page) {
  const publishButton = page.getByRole('button', { name: 'Aplicar cambios aprobados' })
  if (await publishButton.isDisabled()) throw new Error('No hay elementos aprobados seleccionados para la publicación de prueba.')
  page.once('dialog', (dialog) => dialog.accept())
  await publishButton.click()
  await page.getByText(/Proceso terminado para \d+ elemento/).waitFor({ timeout: 30000 })
}

async function assertAnalysisWasNotPublication() {
  const product = (await productRef('test-cob-8w').get()).data()
  const category = (await categoryRef('cob-cri90').get()).data()
  assert.equal(product.seo, undefined, 'Analizar/aceptar no debe escribir SEO en el producto.')
  assert.equal(category.seo, undefined, 'Analizar/aceptar no debe escribir SEO en la categoría.')

  const productDraft = await waitForDraftDecisions('product', 'test-cob-8w', { title: 'accepted', description: 'rejected' })
  assert.equal(productDraft.proposalDecisions.title.decision, 'accepted')
  assert.equal(productDraft.proposalDecisions.title.recommended, 'TEST SEO APROBADO COB')
  assert.equal(productDraft.proposalDecisions.description.decision, 'rejected')
  assert.equal(productDraft.proposals.find((proposal) => proposal.key === 'title').recommended, 'TEST SEO APROBADO COB')
}

async function assertPublishedDataAndStaticHtml() {
  const products = await db.collection('products').get()
  const categories = await db.collection('categories').get()
  assert.equal(products.size, 7, 'La base de pruebas contiene solo los siete productos ficticios sembrados.')
  assert.equal(categories.size, 24, 'El análisis masivo debe incluir las 24 categorías ficticias que conservan las URLs públicas.')

  const product = (await productRef('test-cob-8w').get()).data()
  assert.equal(product.seo.title, 'TEST SEO APROBADO COB')
  assert.equal(product.seo.description, undefined, 'La descripción rechazada no debe publicarse.')
  assert.equal(product.description, 'Fixture de tira COB para validar propuestas con atributos declarados.')

  const category = (await categoryRef('cob-cri90').get()).data()
  assert.equal(category.seo.title, 'TEST SEO CATEGORIA APROBADA')
  assert.equal(category.seo.description, undefined, 'La descripción de categoría rechazada no debe publicarse.')

  const manuallyOptimizedProduct = (await productRef('test-manual-seo').get()).data()
  assert.equal(manuallyOptimizedProduct.seo.title, 'TÍTULO MANUAL TEST · Boralba')
  assert.equal(manuallyOptimizedProduct.seo.description, 'DESCRIPCIÓN MANUAL TEST intacta.')
  const manuallyOptimizedCategory = (await categoryRef('tira-led-24v').get()).data()
  assert.equal(manuallyOptimizedCategory.seo.title, 'TÍTULO MANUAL CATEGORÍA TEST')
  assert.equal(manuallyOptimizedCategory.seo.description, 'DESCRIPCIÓN MANUAL CATEGORÍA intacta.')

  const cobDraft = await loadDraft('category', 'cob-cri90')
  assert.equal(cobDraft.status, 'pending-deployment', 'En el servidor local de pruebas todavía no se ha verificado el HTML público.')
  assert.deepEqual(cobDraft.fieldsUpdated, ['Título SEO'])
  assert.deepEqual(cobDraft.proposals, [])
  assert.deepEqual(cobDraft.proposalDecisions, {})

  const manualCategoryDraft = await loadDraft('category', 'tira-led-24v')
  assert.equal(manualCategoryDraft.status, 'no-improvements')
  assert.equal(manualCategoryDraft.proposals.length, 0)

  const buildEnv = {
    ...process.env,
    VITE_FIREBASE_PROJECT_ID: PROJECT_ID,
    VITE_FIREBASE_API_KEY: 'demo-api-key',
    VITE_USE_FIREBASE_EMULATORS: 'true',
    SITE_URL: BASE_URL,
    SITEMAP_SYNC_CATALOG: 'true',
  }
  await productRef('e2e-added-product').set({
    id: 'e2e-added-product',
    name: 'Producto ficticio añadido durante E2E',
    ref: 'E2E-ADD',
    category: 'cob-cri90',
    published: true,
    description: 'Producto de prueba aislado para validar la regeneración diaria.',
    seo: { title: 'HTML E2E PRODUCTO AÑADIDO', description: 'Metadescripción ficticia del producto añadido.' },
  })
  assert.equal((await db.collection('products').get()).size, 8)

  const generator = spawn(process.execPath, ['scripts/generate-static-routes.mjs'], { cwd: root, env: buildEnv, stdio: 'inherit' })
  const exitCode = await new Promise((resolve, reject) => {
    generator.once('error', reject)
    generator.once('exit', resolve)
  })
  assert.equal(exitCode, 0, 'El generador estático debe leer solo el proyecto demo local.')

  const productHtml = await readFile('dist/producto/test-cob-8w/tira-cob-8-w-m-24-v-cri90/index.html', 'utf8')
  const categoryHtml = await readFile('dist/categoria/cob-cri90/index.html', 'utf8')
  const familyHtml = await readFile('dist/categoria/tira-led/index.html', 'utf8')
  const addedProductHtml = await readFile('dist/producto/e2e-added-product/producto-ficticio-anadido-durante-e2e/index.html', 'utf8')
  assert.equal(verifySeoHtml(productHtml, {
    title: 'TEST SEO APROBADO COB',
    description: 'Fixture de tira COB para validar propuestas con atributos declarados.',
  }).verified, true, 'El HTML generado del producto debe incluir solo el título aprobado y la descripción original.')
  assert.equal(verifySeoHtml(categoryHtml, {
    title: 'TEST SEO CATEGORIA APROBADA',
    description: 'Fixture local de pruebas para Tiras COB CRI90. No representa una ficha comercial.',
  }).verified, true, 'El HTML generado de la categoría debe reflejar el título aprobado y conservar su descripción.')
  assert.ok(categoryHtml.includes(`<link rel="canonical" href="${BASE_URL}/categoria/cob-cri90/">`))
  assert.ok(categoryHtml.includes('/producto/test-cob-8w/tira-cob-8-w-m-24-v-cri90/'), 'La categoría debe enlazar a su producto directo.')
  assert.ok(productHtml.includes(`<link rel="canonical" href="${BASE_URL}/producto/test-cob-8w/`))
  assert.ok(familyHtml.includes('<a href="/categoria/tira-led-24v/">Tiras LED 24 V</a>'), 'El HTML de la categoría raíz debe enlazar a subcategorías.')
  assert.ok(familyHtml.includes('/producto/e2e-added-product/producto-ficticio-anadido-durante-e2e/'), 'La categoría raíz debe incluir enlaces a todos los productos descendientes, sin límite arbitrario.')
  const categoryCatalog = categories.docs.map((document) => ({ slug: document.id, ...document.data() }))
  const publicProducts = (await db.collection('products').get()).docs.map((document) => ({ id: document.id, ...document.data() }))
  const categoryIndex = buildCategoryIndex(categoryCatalog)
  for (const category of categoryCatalog) {
    const html = await readFile(`dist/categoria/${encodeURIComponent(category.slug)}/index.html`, 'utf8')
    const staticTitle = html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]
    const staticDescription = html.match(/<meta name="description" content="([^"]*)"/i)?.[1]
    const staticCanonical = html.match(/<link rel="canonical" href="([^"]+)"/i)?.[1]
    const expectedStaticTitle = category.seo?.title || category.seoTitle || `${category.name || 'Categoría'} — Iluminación LED`
    const expectedStaticDescription = category.seo?.description
      || category.seoDescription
      || category.tagline
      || category.description
      || `Productos LED de ${category.name || 'esta categoría'}: soluciones profesionales Boralba para tu proyecto de iluminación.`
    const expectedStaticCanonical = new URL(category.seo?.canonical || `/categoria/${category.slug}`, `${BASE_URL}/`)
    expectedStaticCanonical.pathname = `${expectedStaticCanonical.pathname.replace(/\/+$/, '')}/`
    assert.equal(staticTitle, expectedStaticTitle, `El HTML estático de ${category.slug} debe conservar el título SEO específico.`)
    assert.equal(staticDescription, expectedStaticDescription, `El HTML estático de ${category.slug} debe conservar la metadescripción específica.`)
    assert.equal(staticCanonical, expectedStaticCanonical.href, `El HTML estático de ${category.slug} debe conservar el canonical.`)
    const staticProductLinks = [...html.matchAll(/<a href="(\/producto\/[^"]+)">/g)]
      .map((match) => match[1])
      .sort()
    const expectedProductLinks = productsForCategory(publicProducts, category.slug, categoryIndex.getDescendantSlugs)
      .map(productPath)
      .sort()
    assert.deepEqual(staticProductLinks, expectedProductLinks, `El HTML estático de ${category.slug} debe enumerar los mismos productos descendientes que el catálogo interactivo.`)
  }
  assert.equal(verifySeoHtml(addedProductHtml, {
    title: 'HTML E2E PRODUCTO AÑADIDO',
    description: 'Metadescripción ficticia del producto añadido.',
  }).verified, true)

  const categoryBeforeFailure = categoryHtml
  const failedSync = spawn(process.execPath, ['scripts/generate-static-routes.mjs'], {
    cwd: root,
    env: {
      ...process.env,
      VITE_FIREBASE_PROJECT_ID: PROJECT_ID,
      VITE_FIREBASE_API_KEY: '',
      VITE_USE_FIREBASE_EMULATORS: 'false',
      SITE_URL: BASE_URL,
      SITEMAP_SYNC_CATALOG: 'true',
    },
    stdio: 'ignore',
  })
  const failedSyncCode = await new Promise((resolve, reject) => {
    failedSync.once('error', reject)
    failedSync.once('exit', resolve)
  })
  assert.notEqual(failedSyncCode, 0, 'Un fallo de sincronización debe detener el generador y la publicación.')
  assert.equal(await readFile('dist/categoria/cob-cri90/index.html', 'utf8'), categoryBeforeFailure, 'El fallo de sincronización no debe sobrescribir el HTML válido existente.')
}

try {
  const vitePath = join(root, 'node_modules', 'vite', 'bin', 'vite.js')
  server = spawn(process.execPath, [vitePath, '--mode', 'test', '--host', '127.0.0.1', '--port', '5173', '--strictPort'], {
    cwd: root,
    env: { ...process.env, VITE_USE_FIREBASE_EMULATORS: 'true', VITE_FIREBASE_PROJECT_ID: PROJECT_ID },
    stdio: 'inherit',
  })
  await waitForDevServer()
  browser = await chromium.launch({ headless: true })

  const catalogContext = await browser.newContext()
  const catalogPage = await catalogContext.newPage()
  observePage(catalogPage, 'catalogo')
  const sitemap = await readFile('public/sitemap.xml', 'utf8')
  const categoryPaths = [...sitemap.matchAll(/<loc>https?:\/\/[^<]+(\/categoria\/[^<]+)<\/loc>/g)]
    .map((match) => match[1])
  assert.equal(categoryPaths.length, 24, 'El sitemap debe conservar las 24 URLs públicas de categoría.')
  const categoryRecords = (await db.collection('categories').get()).docs.map((doc) => ({ slug: doc.id, ...doc.data() }))
  for (const path of categoryPaths) {
    await catalogPage.goto(`${BASE_URL}${path}`, { waitUntil: 'domcontentloaded' })
    try {
      await catalogPage.locator('.pc-drill').waitFor({ timeout: 20000 })
    } catch (error) {
      const pageState = await catalogPage.evaluate(() => ({
        title: document.title,
        text: document.body.innerText.slice(0, 1000),
        catalog: document.querySelector('.catalog-page')?.outerHTML.slice(0, 1000) || '',
      }))
      throw new Error(`La apertura directa de ${path} no renderizó la categoría; URL final: ${catalogPage.url()}; estado: ${JSON.stringify(pageState)}; consola: ${JSON.stringify(browserDiagnostics)}. ${error.message}`)
    }
    assert.equal(new URL(catalogPage.url()).pathname, path, `La apertura directa de ${path} no debe redirigir antes de hidratar el catálogo.`)
    const slug = decodeURIComponent(path.split('/').filter(Boolean).at(-1))
    const category = categoryRecords.find((item) => item.slug === slug)
    assert.ok(category, `El fixture del emulador debe incluir ${slug}.`)
    const expectedTitle = category.seo?.title || category.seoTitle || `${category.name} — Iluminación LED`
    const expectedDescription = category.seo?.description
      || category.seoDescription
      || category.description
      || category.tagline
      || `Productos LED de ${category.name}: soluciones profesionales Boralba para tu proyecto de iluminación.`
    const meta = await catalogPage.evaluate(() => ({
      title: document.title,
      description: document.querySelector('meta[name="description"]')?.content,
      canonical: document.querySelector('link[rel="canonical"]')?.href,
    }))
    assert.ok(meta.title.startsWith(expectedTitle), `La ruta ${path} debe conservar su título SEO específico.`)
    assert.equal(meta.description, expectedDescription, `La ruta ${path} debe conservar su metadescripción específica.`)
    assert.equal(new URL(meta.canonical).pathname, path, `La ruta ${path} debe canonicalizarse a sí misma.`)
  }
  const childSlugs = new Map()
  categoryRecords.forEach((category) => childSlugs.set(category.slug, categoryRecords.filter((item) => item.parent === category.slug).map((item) => item.slug)))
  const families = new Set(categoryRecords
    .filter((category) => category.parent === 'productos' || (categoryRecords.some((parent) => parent.slug === category.parent && parent.parent === 'productos' && childSlugs.get(category.slug)?.length)))
    .map((category) => category.slug))
  for (const slug of [...families]) {
    const children = childSlugs.get(slug) || []
    if (children.length && children.every((child) => families.has(child))) families.delete(slug)
  }
  for (const path of categoryPaths) {
    const slug = decodeURIComponent(path.split('/').filter(Boolean).at(-1))
    const ancestors = []
    let current = categoryRecords.find((category) => category.slug === slug)
    while (current) {
      ancestors.unshift(current)
      current = categoryRecords.find((category) => category.slug === current.parent)
    }
    const family = ancestors.find((item) => families.has(item.slug)) || ancestors[0]
    const query = new URLSearchParams({ g: family.slug })
    if (family.slug !== slug) query.set('c', slug)

    await catalogPage.goto(`${BASE_URL}${path}`, { waitUntil: 'domcontentloaded' })
    await catalogPage.locator('.pc-drill').waitFor()
    const canonicalSnapshot = await catalogPage.locator('.pc-drill').evaluate((node) => ({
      products: [...node.querySelectorAll('.pc-product-grid a[href^="/producto/"]')].map((anchor) => ({
        href: anchor.getAttribute('href'),
        image: anchor.querySelector('img')?.currentSrc || anchor.querySelector('img')?.getAttribute('src'),
      })).sort((a, b) => a.href.localeCompare(b.href)),
      activeFilters: [...node.querySelectorAll('.pc-chip.is-active')].map((chip) => chip.textContent.trim()).sort(),
      selected: node.querySelector('.pc-drill-crumb .is-current')?.textContent.trim() || '',
    }))
    await catalogPage.goto(`${BASE_URL}/productos?${query}`, { waitUntil: 'domcontentloaded' })
    await catalogPage.locator('.pc-drill').waitFor()
    const filterSnapshot = await catalogPage.locator('.pc-drill').evaluate((node) => ({
      products: [...node.querySelectorAll('.pc-product-grid a[href^="/producto/"]')].map((anchor) => ({
        href: anchor.getAttribute('href'),
        image: anchor.querySelector('img')?.currentSrc || anchor.querySelector('img')?.getAttribute('src'),
      })).sort((a, b) => a.href.localeCompare(b.href)),
      activeFilters: [...node.querySelectorAll('.pc-chip.is-active')].map((chip) => chip.textContent.trim()).sort(),
      selected: node.querySelector('.pc-drill-crumb .is-current')?.textContent.trim() || '',
    }))
    assert.deepEqual(canonicalSnapshot, filterSnapshot, `La ruta ${path} y su filtro equivalente deben compartir productos, imágenes y filtros activos.`)
    await catalogPage.waitForFunction((expected) => {
      const href = document.querySelector('link[rel="canonical"]')?.href
      return href && new URL(href).pathname === expected
    }, path)
  }

  await catalogPage.goto(`${BASE_URL}/productos`, { waitUntil: 'domcontentloaded' })
  await catalogPage.locator('.pc-family').first().waitFor()
  const familyLinks = await catalogPage.locator('.pc-family').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')))
  assert.ok(familyLinks.length > 0 && familyLinks.every((href) => /^\/categoria\/[^/]+\/$/.test(href)), 'Los accesos internos de familia deben usar solo URLs canónicas de categoría.')
  await catalogPage.goto(`${BASE_URL}/`, { waitUntil: 'domcontentloaded' })
  await catalogPage.locator('.home-family-card-link').first().waitFor()
  const homeFamilyLinks = await catalogPage.locator('.home-family-card-link').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')))
  assert.ok(homeFamilyLinks.length > 0 && homeFamilyLinks.every((href) => /^\/categoria\/[^/]+\/$/.test(href)), 'Las tarjetas de familias de la página de inicio deben apuntar a las categorías canónicas.')

  await catalogPage.goto(`${BASE_URL}/productos?g=tira-led`, { waitUntil: 'domcontentloaded' })
  await catalogPage.locator('.pc-products').waitFor()
  const queryBeforeReload = catalogPage.url()
  await catalogPage.reload({ waitUntil: 'domcontentloaded' })
  await catalogPage.locator('.pc-products').waitFor()
  assert.equal(catalogPage.url(), queryBeforeReload, 'Las URLs existentes con filtros deben seguir recargando sin cambios.')
  await catalogPage.goto(`${BASE_URL}/productos?g=tira-led&c=cob-cri90`, { waitUntil: 'domcontentloaded' })
  await catalogPage.locator('.pc-products').waitFor()
  const nestedQueryBeforeReload = catalogPage.url()
  await catalogPage.reload({ waitUntil: 'domcontentloaded' })
  await catalogPage.locator('.pc-products').waitFor()
  assert.equal(catalogPage.url(), nestedQueryBeforeReload, 'Las URLs existentes con g y c deben seguir recargando sin cambios.')
  await catalogPage.goto(`${BASE_URL}/categoria/tira-led/`, { waitUntil: 'domcontentloaded' })
  await catalogPage.locator('.pc-products').waitFor()
  await catalogPage.goto(`${BASE_URL}/categoria/cob-cri90/`, { waitUntil: 'domcontentloaded' })
  await catalogPage.locator('.pc-products').waitFor()
  await catalogPage.goBack()
  await catalogPage.locator('.pc-products').waitFor()
  assert.equal(new URL(catalogPage.url()).pathname, '/categoria/tira-led/', 'Atrás debe restaurar la ruta canónica previa.')
  await catalogPage.goForward()
  await catalogPage.locator('.pc-products').waitFor()
  assert.equal(new URL(catalogPage.url()).pathname, '/categoria/cob-cri90/', 'Adelante debe restaurar la ruta canónica siguiente.')

  for (const [name, viewport] of [['desktop', { width: 1440, height: 1000 }], ['mobile', { width: 390, height: 844 }]]) {
    await catalogPage.setViewportSize(viewport)
    await catalogPage.goto(`${BASE_URL}/categoria/tira-led/`, { waitUntil: 'domcontentloaded' })
    await catalogPage.locator('.pc-drill').waitFor()
    assert.equal(await catalogPage.locator('.pc-product-grid').isVisible(), true, `El catálogo debe ser visible en viewport ${viewport.width}px.`)
    await catalogPage.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    await catalogPage.waitForTimeout(100)
    const categoryScreenshot = await catalogPage.screenshot({ fullPage: true, animations: 'disabled' })
    const categoryVisualState = await catalogPage.locator('.catalog-page').evaluate((node) => ({
      text: node.innerText,
      grid: getComputedStyle(node.querySelector('.pc-product-grid')).gridTemplateColumns,
      products: [...node.querySelectorAll('.pc-product-grid a[href^="/producto/"]')].map((anchor) => ({
        href: anchor.getAttribute('href'),
        image: anchor.querySelector('img')?.currentSrc || anchor.querySelector('img')?.getAttribute('src'),
      })),
      activeFilters: [...node.querySelectorAll('.pc-chip.is-active')].map((chip) => chip.textContent.trim()),
    }))
    await catalogPage.goto(`${BASE_URL}/productos?g=tira-led`, { waitUntil: 'domcontentloaded' })
    await catalogPage.locator('.pc-drill').waitFor()
    await catalogPage.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    await catalogPage.waitForTimeout(100)
    const queryScreenshot = await catalogPage.screenshot({ fullPage: true, animations: 'disabled' })
    await mkdir('artifacts/catalog-compare/after', { recursive: true })
    await writeFile(`artifacts/catalog-compare/after/${name}-category.png`, categoryScreenshot)
    await writeFile(`artifacts/catalog-compare/after/${name}-query.png`, queryScreenshot)
    const queryVisualState = await catalogPage.locator('.catalog-page').evaluate((node) => ({
      text: node.innerText,
      grid: getComputedStyle(node.querySelector('.pc-product-grid')).gridTemplateColumns,
      products: [...node.querySelectorAll('.pc-product-grid a[href^="/producto/"]')].map((anchor) => ({
        href: anchor.getAttribute('href'),
        image: anchor.querySelector('img')?.currentSrc || anchor.querySelector('img')?.getAttribute('src'),
      })),
      activeFilters: [...node.querySelectorAll('.pc-chip.is-active')].map((chip) => chip.textContent.trim()),
    }))
    assert.deepEqual(categoryVisualState, queryVisualState, `La ruta canónica y el filtro equivalente deben conservar el mismo contenido y layout en ${name}.`)
  }

  await catalogPage.goto(`${BASE_URL}/productos?g=tira-led&q=COB`, { waitUntil: 'domcontentloaded' })
  await catalogPage.waitForFunction(() => {
    const href = document.querySelector('link[rel="canonical"]')?.href
    return href && new URL(href).pathname === '/productos/'
  })
  await catalogContext.close()

  let context = await browser.newContext()
  let page = await context.newPage()
  observePage(page, 'primera-sesion')
  page.on('request', (request) => requestUrls.push(request.url()))
  await login(page)
  await page.waitForFunction(() => document.querySelector('.seo-selection-count')?.textContent.includes('Catálogo: 7'))
  assert.equal(await page.getByRole('button', { name: /Analizar todas las categorías/ }).count(), 0, 'El botón de análisis masivo de categorías no debe aparecer en Productos.')
  const reasonFilter = page.getByLabel('Filtrar por motivo')
  await reasonFilter.selectOption('manual')
  await page.waitForFunction(() => document.querySelector('.seo-selection-count')?.textContent.includes('Coinciden con filtros: 1'))
  assert.equal(await page.locator('.seo-affected-products a').count(), 1)
  assert.match(await page.locator('.seo-affected-products a').getAttribute('href'), /^https:\/\/boralba\.es\/producto\//)
  await reasonFilter.selectOption('duplicate')
  await page.waitForFunction(() => document.querySelector('.seo-selection-count')?.textContent.includes('Coinciden con filtros: 2'))
  assert.equal(await page.locator('.seo-affected-products a').count(), 2, 'El filtro global debe incluir todas las fichas afectadas, aunque estén en familias distintas.')
  assert.ok((await page.locator('.seo-affected-products').innerText()).includes('TEST-220-8'))
  await page.getByRole('button', { name: 'Analizar pendientes y modificados' }).click()
  await page.getByText(/2 elemento\(s\) pendiente\(s\) analizado\(s\)/).waitFor({ timeout: 30000 })
  assert.equal(await page.locator('.seo-review-item').count(), 2, 'Se debe poder analizar solo los productos del motivo filtrado.')
  await reasonFilter.selectOption('all')
  const search = page.getByPlaceholder('Nombre o referencia')
  await search.fill('COB')
  await page.waitForFunction(() => document.querySelector('.seo-selection-count')?.textContent.includes('Coinciden con filtros: 1'))
  await search.fill('')
  const editorToolbar = page.locator('.seo-editor-toolbar').first()
  const familyFilter = editorToolbar.locator('select').nth(1)
  assert.ok(await familyFilter.locator('option').count() > 1, 'Debe haber opciones de familia además de “Todas las familias”.')
  await familyFilter.selectOption({ index: 1 })
  await page.waitForFunction(() => {
    const text = document.querySelector('.seo-selection-count')?.textContent || ''
    const count = Number(text.match(/Coinciden con filtros:\s*(\d+)/)?.[1] || 0)
    return count > 0 && count < 7
  })
  await familyFilter.selectOption('all')
  await editorToolbar.locator('select').nth(4).selectOption('100')
  await page.waitForFunction(() => document.querySelector('.seo-selection-count')?.textContent.includes('Bloque actual: 7'))

  await page.getByRole('button', { name: 'Analizar pendientes y modificados' }).click()
  await page.getByText(/5 elemento\(s\) pendiente\(s\) analizado\(s\)/).waitFor({ timeout: 30000 })
  assert.equal(await page.locator('.seo-review-item').count(), 7)
  const statusCounts = await page.locator('.seo-status-groups summary').allTextContents()
  const categorizedTargets = statusCounts.reduce((sum, label) => sum + Number(label.match(/\((\d+)\)/)?.[1] || 0), 0)
  assert.equal(categorizedTargets, 7, 'Los contadores de estado deben cubrir el catálogo completo sin perder elementos.')
  const manualSeoArticle = page.locator('.seo-review-item').filter({ hasText: 'Producto con optimización manual' })
  assert.equal(await manualSeoArticle.count(), 1)
  assert.equal(await manualSeoArticle.locator('.seo-proposal').count(), 0, 'Los textos SEO manuales existentes no deben proponerse ni sobrescribirse.')

  await page.getByRole('button', { name: 'Aceptar todas las propuestas (revisión, no publicación)' }).click()
  await page.getByText(/Nada se ha publicado\./).waitFor()
  const productArticle = page.locator('.seo-review-item').filter({ hasText: 'Tira COB 8 W/m 24 V CRI90' }).first()
  await productArticle.locator('details > summary').click()
  const productTitle = productArticle.locator('.seo-proposal').filter({ hasText: 'Título SEO' }).first()
  await productTitle.locator('textarea').fill('TEST SEO APROBADO COB')
  await productTitle.getByRole('button', { name: 'Aceptar', exact: true }).click()
  const productDescription = productArticle.locator('.seo-proposal').filter({ hasText: 'Metadescripción' }).first()
  await productDescription.getByRole('button', { name: 'Rechazar', exact: true }).click()
  await page.waitForFunction(() => document.querySelectorAll('.seo-proposal--rejected').length > 0, undefined, { timeout: 10000 })
  await assertAnalysisWasNotPublication()

  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.goto(`${BASE_URL}/admin?vista=seo`, { waitUntil: 'domcontentloaded' })
  await page.locator('.seo-section-nav').getByRole('button', { name: 'Optimización SEO' }).click()
  const restoredProductArticle = page.locator('.seo-review-item').filter({ hasText: 'Tira COB 8 W/m 24 V CRI90' }).first()
  await restoredProductArticle.waitFor()
  assert.equal(await restoredProductArticle.locator('.seo-proposal--accepted').count(), 1)
  assert.equal(await restoredProductArticle.locator('.seo-proposal--rejected').count(), 1)
  assert.equal(await restoredProductArticle.locator('textarea').first().inputValue(), 'TEST SEO APROBADO COB')

  // Cerrar el contexto termina la sesión local; el nuevo contexto vuelve a
  // autenticarse contra Authentication Emulator, sin tocar Search Console.
  await context.close()
  context = await browser.newContext()
  page = await context.newPage()
  observePage(page, 'reautenticacion')
  page.on('request', (request) => requestUrls.push(request.url()))
  await login(page)
  const afterLoginArticle = page.locator('.seo-review-item').filter({ hasText: 'Tira COB 8 W/m 24 V CRI90' }).first()
  await afterLoginArticle.waitFor()
  assert.equal(await afterLoginArticle.locator('.seo-proposal--accepted').count(), 1)
  assert.equal(await afterLoginArticle.locator('.seo-proposal--rejected').count(), 1)
  await afterLoginArticle.locator('input[type="checkbox"]').check()
  await assertAnalysisWasNotPublication()
  await publishApprovedItems(page)

  await page.locator('.seo-editor-toolbar').first().locator('select').first().selectOption('category')
  await page.getByRole('button', { name: /^Analizar todas las categorías \(24\)$/ }).click()
  await page.getByText(/24 elemento\(s\) pendiente\(s\) analizado\(s\)/).waitFor({ timeout: 30000 })
  assert.equal(await page.locator('.seo-review-item').count(), 24)
  await page.getByRole('button', { name: 'Rechazar todas', exact: true }).click()
  await page.getByText(/Nada se ha publicado\./).waitFor()
  const categoryArticle = page.locator('.seo-review-item').filter({ hasText: 'Tiras COB CRI90' }).first()
  await categoryArticle.locator('details > summary').click()
  const categoryTitle = categoryArticle.locator('.seo-proposal').filter({ hasText: 'Título SEO' }).first()
  await categoryTitle.locator('textarea').fill('TEST SEO CATEGORIA APROBADA')
  await categoryTitle.getByRole('button', { name: 'Aceptar', exact: true }).click()
  const categoryDocBefore = (await categoryRef('cob-cri90').get()).data()
  assert.equal(categoryDocBefore.seo, undefined, 'La aceptación de una propuesta no debe publicarla.')
  const categoryDraftBefore = await waitForDraftDecisions('category', 'cob-cri90', { title: 'accepted', description: 'rejected' })
  assert.equal(categoryDraftBefore.proposalDecisions.title.decision, 'accepted')
  assert.equal(categoryDraftBefore.proposalDecisions.description.decision, 'rejected')
  await publishApprovedItems(page)
  assertEmulatorOnly(requestUrls)
  await assertPublishedDataAndStaticHtml()
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.locator('.seo-section-nav').waitFor({ timeout: 20000 })
  await page.locator('.seo-section-nav').getByRole('button', { name: 'Publicaciones e historial' }).click()
  await page.getByRole('cell', { name: 'product · test-cob-8w' }).waitFor({ timeout: 10000 })
  await page.getByRole('cell', { name: 'category · cob-cri90' }).waitFor({ timeout: 10000 })
  assert.ok(await page.locator('.admin-table tbody tr').count() >= 2, 'El historial debe mostrar los elementos ficticios publicados.')
  console.log(`Diagnóstico del navegador local: ${JSON.stringify(browserDiagnostics)}`)
  console.log('E2E SEO Emulator aprobado: productos/categorías, 24 rutas, decisiones persistentes, publicación selectiva y HTML verificado.')

  await context.close()
} finally {
  if (browser) await browser.close()
  if (server && server.exitCode === null) {
    server.kill('SIGTERM')
    await new Promise((resolve) => server.once('exit', resolve))
  }
  await deleteApp(app)
}
