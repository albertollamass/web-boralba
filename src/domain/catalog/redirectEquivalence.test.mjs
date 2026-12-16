import test from 'node:test'
import assert from 'node:assert/strict'
import { compareRedirectProducts, isVerifiedRedirectProposal, rankRedirectCandidates } from './redirectEquivalence.js'

const examples = {
  'led-strip': { name: 'Tira LED SMD 17W/m 24V CRI80', category: 'Tiras LED', technology: 'SMD 2835', power: '17W/m', voltage: '24V', cri: 'CRI80', cct: '4000K', ip: 'IP20', variants: [{ cct: '4000K', ip: 'IP20' }] },
  'neon-flex': { name: 'Neón Flex 12W/m 24V IP65', category: 'Neón', technology: 'SMD', power: '12W/m', voltage: '24V', cri: 'CRI80', cct: '4000K', ip: 'IP65', variants: [{ cct: '4000K', ip: 'IP65' }] },
  profile: { name: 'Perfil LED empotrar 16x6mm', category: 'Perfiles', dimensions: '16x6mm', installation: 'Empotrable', material: 'Aluminio', variants: [{ finish: 'Blanco', diffuser: 'Opal' }] },
  driver: { name: 'Driver LED 100W 24V IP20', category: 'Drivers', power: '100W', voltage: '24V', ip: 'IP20', control: 'DALI', variants: [{ control: 'DALI', voltage: '24V' }] },
  controller: { name: 'Controlador LED 24V Casambi', category: 'Controladores', voltage: '24V', control: 'Casambi', variants: [{ control: 'Casambi', voltage: '24V' }] },
  panel: { name: 'Panel LED 40W 220V 60x60cm CRI80', category: 'Panel LED', power: '40W', voltage: '220V', dimensions: '60x60cm', cri: 'CRI80', cct: '4000K', ip: 'IP20', variants: [{ cct: '4000K', ip: 'IP20' }] },
  downlight: { name: 'Downlight LED 12W 220V 17cm CRI90 60 grados', category: 'Downlights', power: '12W', voltage: '220V', dimensions: '17cm', cri: 'CRI90', cct: '4000K', ip: 'IP44', optics: '60 grados', variants: [{ cct: '4000K', ip: 'IP44' }] },
  projector: { name: 'Proyector LED 50W 220V CRI80 IP65 5000lm', category: 'Proyectores', power: '50W', voltage: '220V', cri: 'CRI80', cct: '4000K', ip: 'IP65', flux: '5000lm', optics: '90 grados', variants: [{ cct: '4000K', ip: 'IP65' }] },
  watertight: { name: 'Luminaria estanca LED 40W 220V 120cm IP65', category: 'Estancas', power: '40W', voltage: '220V', dimensions: '120cm', cri: 'CRI80', cct: '4000K', ip: 'IP65', variants: [{ cct: '4000K', ip: 'IP65' }] },
}

for (const [family, oldProduct] of Object.entries(examples)) {
  test(`familia ${family}: datos técnicos idénticos pueden verificarse`, () => {
    const result = compareRedirectProducts(oldProduct, { ...oldProduct, reference: 'NEW-001' })
    assert.equal(result.family, family)
    assert.equal(result.classification, 'technical-candidate')
    assert.equal(result.equivalent, true)
  })
}

test('ficha de catálogo Boralba: extrae especificaciones etiquetadas y códigos de variante', () => {
  const oldProduct = { name: 'Tira COB 12W/m 24V CRI90', category: 'Tiras LED', technology: 'COB', power: '12W/m', voltage: '24V', cri: 'CRI90', cct: '4000K', ip: 'IP20', variants: [{ power: '12W/m', voltage: '24V', cri: 'CRI90', cct: '4000K', ip: 'IP20' }] }
  const current = {
    name: 'Tira COB 12W/m 24V CRI90', category: 'Tiras LED',
    technicalInfo: {
      general: [{ label: 'Tipo', value: 'COB' }],
      codes: [{ code: 'SKU-12', power: '12W/m', voltage: '24V', cri: 'CRI90', temperature: '4000K', ip: 'IP20' }],
    },
    specs: [{ label: 'Potencia', value: '12W/m' }, { label: 'Tensión', value: '24V' }, { label: 'CRI', value: 'CRI90' }, { label: 'IP', value: 'IP20' }],
  }
  const result = compareRedirectProducts(oldProduct, current)
  assert.equal(result.equivalent, true)
  assert.deepEqual(result.conflicts, [])
})

test('combina el valor y la unidad en filas de especificaciones del catálogo', () => {
  const oldProduct = { name: 'Tira COB 8 W/m 24V CRI90 IP20', category: 'Tiras LED', variants: [{ cct: '4000K', cri: 'CRI90' }] }
  const currentProduct = {
    name: 'Tira COB', category: 'Tiras LED',
    specs: [
      { label: 'Potencia', value: '8', unit: 'W/m' },
      { label: 'Tensión', value: '24', unit: 'V' },
      { label: 'CRI', value: '90' },
      { label: 'Temperatura de color', value: '4000', unit: 'K' },
      { label: 'IP', value: '20' },
    ],
    variants: [{ cct: '4000K', cri: 'CRI90' }],
  }
  assert.equal(compareRedirectProducts(oldProduct, currentProduct).equivalent, true)
})

test('conflictos de potencia, tensión, CRI, IP, óptica y dimensiones bloquean equivalencia', () => {
  const cases = [
    ['led-strip', 'power', '8W/m'],
    ['led-strip', 'voltage', '12V'],
    ['led-strip', 'cri', 'CRI90'],
    ['neon-flex', 'ip', 'IP20'],
    ['projector', 'optics', '30 grados'],
    ['profile', 'dimensions', '20x10mm'],
  ]
  for (const [family, field, value] of cases) {
    const source = examples[family]
    const result = compareRedirectProducts(source, { ...source, [field]: value })
    assert.equal(result.equivalent, false, `${family}.${field}`)
    assert.ok(result.conflicts.some((conflict) => conflict.field === field), `${family}.${field}`)
  }
})

test('una diferencia en las variantes/códigos de producto bloquea la equivalencia', () => {
  const source = examples['led-strip']
  const target = { ...source, variants: [{ cct: '3000K', ip: 'IP20' }] }
  const result = compareRedirectProducts(source, target)
  assert.equal(result.equivalent, false)
  assert.ok(result.conflicts.some((conflict) => conflict.field === 'variants'))
})

test('referencia coincidente no prevalece sobre un conflicto técnico', () => {
  const result = compareRedirectProducts(
    { ...examples.driver, reference: 'D-100' },
    { ...examples.driver, reference: 'D-100', voltage: '12V' },
  )
  assert.equal(result.exactReference, true)
  assert.equal(result.equivalent, false)
  assert.ok(result.conflicts.some((field) => field.field === 'voltage'))
})

test('campos críticos ausentes exigen revisión individual', () => {
  const result = compareRedirectProducts(
    { name: 'Panel LED 40W 220V 60x60cm', category: 'Panel LED' },
    { name: 'Panel LED 40W 220V 60x60cm', category: 'Panel LED' },
  )
  assert.equal(result.classification, 'review-insufficient-evidence')
  assert.equal(result.equivalent, false)
  assert.ok(result.unknown.length > 0)
})

test('una familia incompatible se rechaza aunque haya similitud textual', () => {
  const result = compareRedirectProducts(examples['led-strip'], examples.driver)
  assert.equal(result.classification, 'conflict')
  assert.ok(result.conflicts.some((field) => field.field === 'family'))
})

test('ranking expone razones y sitúa los conflictos detrás de las coincidencias verificables', () => {
  const ranked = rankRedirectCandidates(examples['led-strip'], [
    { ...examples['led-strip'], reference: 'OTHER' },
    { ...examples['led-strip'], technology: 'COB' },
  ])
  assert.equal(ranked[0].comparison.equivalent, true)
  assert.equal(ranked[1].comparison.classification, 'conflict')
  assert.ok(ranked[0].comparison.reasons.length > 0)
})

test('ni la coincidencia técnica ni HTTP 200 aprueban una redirección', () => {
  const comparison = compareRedirectProducts(examples.profile, { ...examples.profile, reference: 'NEW' })
  assert.equal(isVerifiedRedirectProposal({ comparison, destinationAvailable: true, targetRelevant: false }), false)
  assert.equal(isVerifiedRedirectProposal({ comparison, destinationAvailable: false, targetRelevant: true }), false)
  assert.equal(isVerifiedRedirectProposal({ comparison, destinationAvailable: true, targetRelevant: true }), true)
  assert.equal(isVerifiedRedirectProposal({ comparison: null, destinationAvailable: true, targetRelevant: true }), false)
})
