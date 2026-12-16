import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildSeoProposals,
  findSeoDuplicates,
  hasSeoSourceChanged,
  seoSourceFingerprint,
  verifySeoHtml,
} from './seoOptimization.js'

test('redacta datos de producto como prosa y conserva sus especificaciones verificadas', () => {
  const product = {
    name: 'Tira LED COB',
    category: 'tiras-led',
    description: 'Tira flexible para iluminación indirecta.',
    specs: [{ label: 'Potencia', value: '8', unit: 'W/m' }],
    applications: [{ title: 'Iluminación de perfiles', description: '' }],
    features: ['Luz continua'],
  }
  const [title, description] = buildSeoProposals({ type: 'product', entity: product, fields: {}, categoryLabel: 'Tiras LED › COB' })
  assert.match(title.recommended, /Tira LED COB/)
  assert.match(title.recommended, /8 W\/m/)
  assert.ok(title.recommended.length <= 60)
  assert.match(description.recommended, /8 W\/m/)
  assert.match(description.recommended, /para iluminación de perfiles/)
  assert.match(description.recommended, /luz continua/i)
  assert.equal((description.recommended.match(/8 W\/m/g) || []).length, 1)
  assert.doesNotMatch(title.recommended, /Potencia/)
  assert.ok(description.recommended.length <= 160)
  assert.doesNotMatch(description.recommended, /certificad|lúmenes|CRI90/i)
  assert.doesNotMatch(description.recommended, /…|\.\.\./)
  assert.match(description.recommended, /\.$/)
})

test('redacta categorías de perfiles con rasgos compartidos, no con datos de productos individuales', () => {
  const [categoryTitle, categoryDescription] = buildSeoProposals({
    type: 'category',
    entity: { name: 'Colgante' },
    categoryLabel: 'Perfiles › Colgante',
    categoryProducts: [
      {
        specs: [{ label: 'Material', value: 'Aluminio' }, { label: 'Potencia', value: '30', unit: 'W' }, { label: 'Protección IP', value: '65' }],
        applications: ['Tiras LED'],
        features: ['Montaje suspendido'],
      },
      {
        specs: [{ label: 'Material', value: 'Aluminio' }, { label: 'Potencia', value: '40', unit: 'W' }, { label: 'Protección IP', value: '20' }],
        applications: ['Tiras LED'],
        features: ['Montaje suspendido'],
      },
    ],
  })
  assert.match(categoryTitle.recommended, /^Perfiles de aluminio colgantes para LED \| Boralba Lighting$/)
  assert.match(categoryDescription.recommended, /perfiles de aluminio colgantes/i)
  assert.match(categoryDescription.recommended, /tiras LED/i)
  assert.match(categoryDescription.recommended, /montaje suspendido/i)
  assert.doesNotMatch(categoryDescription.recommended, /30 W|40 W|IP65|IP20/)
  assert.ok(categoryDescription.recommended.length <= 160)
  assert.doesNotMatch(categoryDescription.recommended, /…|\.\.\./)
})

test('adapta títulos de categorías a diferentes familias sin concatenar nombres en bruto', () => {
  const cases = [
    { path: 'Perfiles › Empotrar', name: 'Empotrar', expected: /Perfiles empotrables para LED/ },
    { path: 'Tira LED › Tira LED 24V › COB CRI90', name: 'COB CRI90', expected: /Tiras LED COB CRI 90 de 24 V/ },
    { path: 'Tira LED › Tiras 220V › CRI 80', name: 'CRI 80', expected: /Tiras LED CRI 80 de 220 V/ },
    { path: 'Panel LED flexible', name: 'Panel LED flexible', expected: /Paneles LED flexibles/ },
  ]
  for (const { path, name, expected } of cases) {
    const [title] = buildSeoProposals({ type: 'category', entity: { name }, categoryLabel: path })
    assert.match(title.recommended, expected)
    assert.ok(title.recommended.length <= 60)
    assert.doesNotMatch(title.recommended, /…|\.\.\./)
  }
})

test('mantiene completas las propuestas largas sin cortar palabras ni añadir puntos suspensivos', () => {
  const proposals = buildSeoProposals({
    type: 'product',
    entity: {
      name: 'Perfil LED técnico profesional de aluminio para instalaciones de iluminación de gran complejidad',
      description: 'Perfil diseñado para proyectos profesionales.',
      applications: ['Instalaciones profesionales con requisitos técnicos específicos y montaje especializado'],
    },
  })
  const title = proposals.find((proposal) => proposal.key === 'title').recommended
  const description = proposals.find((proposal) => proposal.key === 'description').recommended
  assert.ok(title.length <= 60)
  assert.ok(description.length <= 160)
  assert.match(title, / \| Boralba Lighting$/)
  assert.match(description, /\.$/)
  assert.doesNotMatch(`${title} ${description}`, /…|\.\.\./)
})

test('redacta varias especificaciones de producto en una frase completa y sin repetirlas', () => {
  const proposals = buildSeoProposals({
    type: 'product',
    entity: {
      name: 'Tira COB profesional',
      specs: [
        { label: 'Potencia', value: '12', unit: 'W/m' },
        { label: 'Tensión', value: '24', unit: 'V' },
        { label: 'CRI', value: '90' },
      ],
      applications: ['Iluminación de perfiles'],
    },
    categoryLabel: 'Tira LED › Tira LED 24V › COB CRI90',
  })
  const description = proposals.find((proposal) => proposal.key === 'description').recommended
  assert.match(description, /potencia de 12 W\/m y alimentación a 24 V/)
  assert.match(description, /para iluminación de perfiles/)
  assert.equal((description.match(/24 V/g) || []).length, 1)
  assert.ok(description.length <= 160)
  assert.match(description, /\.$/)
  assert.doesNotMatch(description, /…|\.\.\./)
})

test('no duplica especificaciones que ya forman parte del nombre del producto', () => {
  const [title] = buildSeoProposals({
    type: 'product',
    entity: {
      name: 'Tira LED COB 8W/m 24V',
      specs: [
        { label: 'Potencia', value: '8', unit: 'W/m' },
        { label: 'Tensión', value: '24', unit: 'V' },
      ],
    },
  })
  assert.equal((title.recommended.match(/8 W\/m/g) || []).length, 1)
  assert.equal((title.recommended.match(/24 V/g) || []).length, 1)
})

test('no propone sustituir título ni descripción SEO existentes', () => {
  const proposals = buildSeoProposals({
    type: 'product',
    entity: { name: 'Producto nuevo', description: 'Descripción real' },
    fields: { title: 'Optimización manual', description: 'Texto manual aprobado' },
  })
  assert.deepEqual(proposals, [])
})

test('solo propone mejorar un texto existente si tiene señal objetiva y hay datos técnicos', () => {
  const proposals = buildSeoProposals({
    type: 'product',
    entity: { name: 'Tira LED COB', specs: [{ label: 'Potencia', value: '8', unit: 'W/m' }] },
    fields: { title: 'Tira LED', description: 'Descubre nuestros productos.' },
  })
  assert.deepEqual(proposals.map(({ key }) => key), ['title', 'description'])
  assert.ok(proposals.every(({ current, recommended }) => current !== recommended))
  assert.match(proposals[0].recommended, /8 W\/m/)
})

test('protege explícitamente campos marcados como optimización manual', () => {
  const proposals = buildSeoProposals({
    type: 'product',
    entity: { name: 'Tira LED COB', seo: { manualFields: ['title', 'description'] }, specs: [{ label: 'Potencia', value: '8', unit: 'W/m' }] },
    fields: { title: 'Tira LED', description: 'Descubre nuestros productos.' },
    duplicateFields: ['title', 'description'],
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
