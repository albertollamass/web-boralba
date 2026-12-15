import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildSeoProposals,
  findSeoDuplicates,
  hasSeoSourceChanged,
  seoSourceFingerprint,
  verifySeoHtml,
} from './seoOptimization.js'

test('genera propuestas por tipo usando únicamente información disponible', () => {
  const product = {
    name: 'Tira LED COB',
    category: 'tiras-led',
    description: 'Tira flexible para iluminación indirecta.',
    specs: [{ label: 'Potencia', value: '8', unit: 'W/m' }],
    applications: [{ title: 'Iluminación de perfiles', description: '' }],
  }
  const [title, description] = buildSeoProposals({ type: 'product', entity: product, fields: {}, categoryLabel: 'Tiras LED › COB' })
  assert.match(title.recommended, /Tira LED COB/)
  assert.ok(title.recommended.length <= 60)
  assert.match(description.recommended, /8 W\/m/)
  assert.match(description.recommended, /Iluminación de perfiles/)
  assert.equal((description.recommended.match(/8 W\/m/g) || []).length, 1)
  assert.doesNotMatch(title.recommended, /Potencia/)
  assert.ok(description.recommended.length <= 160)
  assert.doesNotMatch(description.recommended, /certificad|lúmenes|CRI90/i)

  const [categoryTitle, categoryDescription] = buildSeoProposals({
    type: 'category',
    entity: { name: 'COB CRI90' },
    categoryLabel: 'Tira LED › Tira LED 24V › COB CRI90',
    categoryProducts: [{ specs: [{ label: 'Tensión', value: '24', unit: 'V' }], features: ['Luz continua'], applications: ['Perfiles de iluminación'] }],
  })
  assert.match(categoryTitle.recommended, /Tira LED 24V COB CRI90/)
  assert.match(categoryDescription.recommended, /Luz continua/)
  assert.match(categoryDescription.recommended, /Perfiles de iluminación/)
  assert.ok(categoryDescription.recommended.length <= 160)
  assert.match(categoryTitle.recommended, /Boralba Lighting/)
})

test('no propone sustituir título ni descripción SEO existentes', () => {
  const proposals = buildSeoProposals({
    type: 'product',
    entity: { name: 'Producto nuevo', description: 'Descripción real' },
    fields: { title: 'Optimización manual', description: 'Texto manual aprobado' },
  })
  assert.deepEqual(proposals, [])
})

test('marca cambios de catálogo sin considerar ediciones SEO', () => {
  const entity = { name: 'Producto', description: 'Texto', seo: { title: 'Manual' } }
  const draft = { analysedAt: '2026-01-01T00:00:00.000Z', sourceFingerprint: seoSourceFingerprint(entity) }
  assert.equal(hasSeoSourceChanged({ ...entity, seo: { title: 'Otro' } }, draft), false)
  assert.equal(hasSeoSourceChanged({ ...entity, description: 'Texto cambiado' }, draft), true)
  assert.equal(hasSeoSourceChanged(entity, { analysedAt: draft.analysedAt }), true)
})

test('detecta duplicados exactos sin distinguir mayúsculas o espacios', () => {
  const duplicates = findSeoDuplicates([
    { id: 'a', fields: { title: 'Perfil LED | Boralba' } },
    { id: 'b', fields: { title: '  perfil LED | Boralba  ' } },
    { id: 'c', fields: { title: 'Otro título' } },
  ])
  assert.equal(duplicates.length, 1)
  assert.equal(duplicates[0].field, 'title')
  assert.deepEqual(duplicates[0].ids, ['a', 'b'])
})

test('verifica título y metadescripción en el HTML generado, no solo el estado guardado', () => {
  const fields = { title: 'Perfil LED & profesional', description: 'Soluciones para instaladores.' }
  const html = '<html><head><title>Perfil LED &amp; profesional</title><meta content="Soluciones para instaladores." name="description"></head></html>'
  assert.deepEqual(verifySeoHtml(html, fields), { verified: true, titleVerified: true, descriptionVerified: true })
  assert.equal(verifySeoHtml('<html><title>Otro título</title></html>', fields).verified, false)
})
