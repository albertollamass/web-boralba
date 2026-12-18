import test from 'node:test'
import assert from 'node:assert/strict'
import {
  availableCatalogFilterValues,
  buildCatalogFilterGroups,
  catalogFilterDiagnostics,
  filterCatalogProducts,
  normalizeCatalogFilterState,
} from './productFilters.js'

const group = (groups, key) => groups.find((item) => item.key === key)

test('las tiras LED solo exponen filtros permitidos y agrupan potencias/CCT', () => {
  const products = [
    {
      id: 'strip-variants',
      specs: [
        { label: 'Tensión', value: '24', unit: 'V' },
        { label: 'Tipo de LED', value: 'COB' },
        { label: 'Anchura de la tira', value: '8', unit: 'mm' },
        { label: 'Flujo luminoso', value: '900', unit: 'lm/m' },
      ],
      technicalInfo: {
        codes: [
          { code: 'A', power: '8', temperature: '2700K', cri: '90', ip: '20' },
          { code: 'B', power: '18', temperature: '4000K', cri: '90', ip: '65' },
        ],
      },
    },
    {
      id: 'strip-5w',
      specs: [
        { label: 'Tensión', value: '24 V' },
        { label: 'Tipo de LED', value: 'SMD' },
        { label: 'Potencia', value: '5 W/m' },
        { label: 'Temperatura de color', value: '3000 K' },
        { label: 'CRI', value: '80' },
        { label: 'Protección IP', value: 'IP20' },
      ],
    },
  ]
  const groups = buildCatalogFilterGroups(products, { slug: 'tiras-led', name: 'Tiras LED' })
  assert.deepEqual(groups.map(({ key }) => key), ['technology', 'power', 'cct', 'cri', 'ip'])
  assert.deepEqual(group(groups, 'power').values.map(({ label }) => label), [
    'Hasta 5 W/m', 'Más de 5 hasta 10 W/m', 'Más de 15 hasta 20 W/m',
  ])
  assert.deepEqual(group(groups, 'cct').values.map(({ label }) => label), [
    'Cálida · hasta 3000 K', 'Neutra · más de 3000 hasta 4500 K',
  ])
  assert.equal(groups.some(({ key }) => key === 'luminousFlux'), false)
})

test('no combina atributos de referencias incompatibles de una misma tira', () => {
  const product = {
    id: 'strip-variants',
    technicalInfo: {
      codes: [
        { code: 'WARM-LOW', power: '8', temperature: '2700K' },
        { code: 'NEUTRAL-HIGH', power: '18', temperature: '4000K' },
      ],
    },
  }
  const groups = buildCatalogFilterGroups([product], { slug: 'tiras-led', name: 'Tiras LED' })
  const power = group(groups, 'power').values.find(({ label }) => label === 'Más de 15 hasta 20 W/m')
  const warm = group(groups, 'cct').values.find(({ label }) => label.startsWith('Cálida'))
  assert.deepEqual(filterCatalogProducts([product], groups, {
    power: [power.id],
    cct: [warm.id],
  }), [])
})

test('los valores facetados dependen de otras selecciones activas', () => {
  const products = [
    { id: 'a', specs: [{ label: 'Tipo de LED', value: 'COB' }, { label: 'Potencia', value: '8', unit: 'W/m' }] },
    { id: 'b', specs: [{ label: 'Tipo de LED', value: 'SMD' }, { label: 'Potencia', value: '18', unit: 'W/m' }] },
  ]
  const groups = buildCatalogFilterGroups(products, { slug: 'tiras-led', name: 'Tiras LED' })
  const cob = group(groups, 'technology').values.find(({ label }) => label === 'COB')
  const powerValues = availableCatalogFilterValues(products, groups, { technology: [cob.id] }, 'power')
  assert.deepEqual(powerValues.map(({ label, count }) => [label, count]), [['Más de 5 hasta 10 W/m', 1]])
})

test('fuentes distinguen tensión constante de corriente constante y agrupan potencia', () => {
  const products = [
    { id: 'cv', technicalInfo: { codes: [
      { code: 'CV-12', voltage: '12', power: '24' },
      { code: 'CV-24', voltage: '24', power: '24' },
    ] } },
    { id: 'cc', technicalInfo: { codes: [
      { code: 'CC-350', current: '350', power: '40' },
      { code: 'CC-700', current: '700', power: '40' },
    ] } },
  ]
  const groups = buildCatalogFilterGroups(products, { slug: 'controladores-y-fuentes', name: 'Drivers y fuentes de alimentación' })
  assert.deepEqual(group(groups, 'output').values.map(({ label }) => label), ['Corriente constante', 'Tensión constante'])
  assert.deepEqual(group(groups, 'voltage').values.map(({ label }) => label), ['12 V', '24 V'])
  assert.deepEqual(group(groups, 'current').values.map(({ label }) => label), ['350 mA', '700 mA'])
  assert.deepEqual(group(groups, 'power').values.map(({ label }) => label), ['Hasta 30 W', 'Más de 30 hasta 60 W'])
  const current = group(groups, 'output').values.find(({ id }) => id === 'constant-current')
  assert.deepEqual(filterCatalogProducts(products, groups, { output: [current.id] }).map(({ id }) => id), ['cc'])
})

test('perfiles usan únicamente criterios geométricos y de compatibilidad realmente disponibles', () => {
  const products = [
    { id: 'profile-a', specs: [
      { label: 'Montaje', value: 'Colgable / Suspendido' },
      { label: 'Tipo de instalación', value: 'En obra' },
      { label: 'Tipo de instalación', value: 'Pared' },
      { label: 'Geometría', value: 'Rectangular' },
      { label: 'Dimensiones', value: '50 × 20', unit: 'mm' },
      { label: 'Ancho máximo de tira LED compatible', value: '12', unit: 'mm' },
      { label: 'Acabado', value: 'Aluminio / Blanco / Negro' },
      { label: 'Difusor', value: 'Opal' },
      { label: 'Difusor', value: '120º' },
      { label: 'Difusor', value: '1 unidad' },
      { label: 'Longitud', value: '2 / 3 m' },
      { label: 'Longitud', value: '2000 mm' },
      { label: 'Material', value: 'Aluminio' },
    ] },
    { id: 'profile-b', specs: [
      { label: 'Montaje', value: 'Empotrable' },
      { label: 'Geometría', value: 'Angular' },
      { label: 'Dimensiones', value: '30 x 15 mm' },
      { label: 'Ancho máximo de tira LED compatible', value: '8 mm' },
      { label: 'Acabado', value: 'Blanco' },
      { label: 'Difusor', value: 'Transparente' },
      { label: 'Longitud', value: '1 m' },
      { label: 'Material', value: 'Aluminio' },
    ] },
  ]
  const groups = buildCatalogFilterGroups(products, { slug: 'perfiles', name: 'Perfiles' })
  assert.deepEqual(groups.map(({ key }) => key), ['mounting', 'geometry', 'stripWidth', 'finish', 'diffuser', 'length'])
  assert.deepEqual(group(groups, 'mounting').values.map(({ label }) => label), ['Empotrar', 'Suspensión'])
  assert.deepEqual(group(groups, 'finish').values.map(({ label }) => label), ['Aluminio', 'Blanco', 'Negro'])
  assert.deepEqual(group(groups, 'length').values.map(({ label }) => label), ['1 m', '2 m', '3 m'])
  const lengthOptions = group(groups, 'length').values
  assert.equal(lengthOptions.filter(({ id }) => id === '2000 mm').length, 1)
  assert.deepEqual(group(groups, 'diffuser').values.map(({ label }) => label), ['Opal', 'Transparente'])
  assert.ok(catalogFilterDiagnostics(products, { slug: 'perfiles', name: 'Perfiles' })
    .some(({ rawValue, reason }) => rawValue === 'En obra' && reason.includes('ambiguous-installation')))
  const restored = normalizeCatalogFilterState(groups, {
    mounting: ['colgante'],
    finish: ['aluminio blanco negro'],
    diffuser: ['Opal PVC'],
    length: ['2000 mm'],
  })
  assert.deepEqual(restored, {
    mounting: ['suspension'],
    finish: ['aluminio', 'blanco', 'negro'],
    diffuser: ['opal'],
    length: ['2000 mm'],
  })
})

test('descompone instalaciones compuestas sin inferir techo o pared', () => {
  const products = [
    { id: 'profile-a', specs: [{ label: 'Montaje', value: 'Empotrable y en superficie' }] },
    { id: 'profile-b', specs: [{ label: 'Montaje', value: 'Superficie o colgante' }] },
    { id: 'profile-c', specs: [{ label: 'Montaje', value: 'Techo' }] },
  ]
  const family = { slug: 'perfiles', name: 'Perfiles' }
  const groups = buildCatalogFilterGroups(products, family)
  assert.deepEqual(group(groups, 'mounting').values.map(({ label }) => label), ['Empotrar', 'Superficie', 'Suspensión'])
  const filtered = filterCatalogProducts(products, groups, { mounting: ['suspension'] })
  assert.deepEqual(filtered.map(({ id }) => id), ['profile-b'])
  assert.deepEqual(filterCatalogProducts(products, groups, { mounting: ['surface'] }).map(({ id }) => id), ['profile-a', 'profile-b'])
  assert.ok(catalogFilterDiagnostics(products, family).some(({ rawValue, reason }) => rawValue === 'Techo' && reason.includes('ambiguous-installation')))
})

test('equivalencias de luz y tecnología se centralizan sin perder el dato original', () => {
  const products = [
    { id: 'a', specs: [
      { label: 'Tipo de luz', value: 'RGB + Blanco' },
      { label: 'Tecnología LED', value: 'SMD 2835' },
    ] },
    { id: 'b', specs: [
      { label: 'Tipo de luz', value: 'RGBW' },
      { label: 'Tecnología LED', value: 'Surface mounted device' },
    ] },
    { id: 'c', specs: [
      { label: 'Tipo de luz', value: 'Monocolor' },
      { label: 'Tecnología LED', value: 'COB 320 chips/m' },
    ] },
  ]
  const original = structuredClone(products)
  const groups = buildCatalogFilterGroups(products, { slug: 'tiras-led', name: 'Tiras LED' })
  assert.deepEqual(group(groups, 'light').values.map(({ label }) => label), ['Monocolor', 'RGBW'])
  assert.deepEqual(group(groups, 'technology').values.map(({ label }) => label), ['COB', 'SMD'])
  assert.deepEqual(products, original)
})

test('registra valores dudosos para revisión sin transformarlos en opciones ni alterar el producto', () => {
  const product = {
    id: 'profile-review',
    name: 'Perfil de revisión',
    specs: [
      { label: 'Montaje', value: 'Pared' },
      { label: 'Acabado', value: 'Aluminio / Verde' },
      { label: 'Longitud', value: 'corte a medida' },
    ],
  }
  const original = structuredClone(product)
  const family = { slug: 'perfiles', name: 'Perfiles' }
  const diagnostics = catalogFilterDiagnostics([product], family)
  assert.ok(diagnostics.some(({ reason }) => reason.includes('ambiguous-installation')))
  assert.ok(diagnostics.some(({ reason }) => reason.includes('unclassified-finish-fragment')))
  assert.ok(diagnostics.some(({ reason }) => reason === 'unparseable-length'))
  assert.deepEqual(product, original)
})

test('perfiles de neón filtran por sección sin volver a mostrar dimensiones generales de perfiles', () => {
  const products = [
    { id: 'neon-6x12', specs: [
      { label: 'Tipo de montaje', value: 'Superficie' },
      { label: 'Acabado', value: 'Aluminio' },
      { label: 'Dimensiones', value: '6 × 12', unit: 'mm' },
      { label: 'Longitud', value: '2', unit: 'm' },
    ] },
    { id: 'neon-10x13', specs: [
      { label: 'Tipo de montaje', value: 'Superficie' },
      { label: 'Acabado', value: 'Aluminio' },
      { label: 'Dimensiones', value: '10 × 13,5', unit: 'm' },
      { label: 'Longitud', value: '2', unit: 'm' },
    ] },
    { id: 'neon-12x13', specs: [
      { label: 'Tipo de montaje', value: 'Superficie' },
      { label: 'Acabado', value: 'Aluminio' },
      { label: 'Dimensiones', value: '12 × 13', unit: 'mm' },
      { label: 'Longitud', value: '2', unit: 'm' },
    ] },
    { id: 'neon-12x20', specs: [
      { label: 'Tipo de montaje', value: 'Superficie' },
      { label: 'Acabado', value: 'Aluminio' },
      { label: 'Dimensiones', value: '12 × 20', unit: 'mm' },
      { label: 'Longitud', value: '2', unit: 'm' },
    ] },
  ]
  const family = { slug: 'perfiles', name: 'Perfiles' }
  const rootTrail = [{ slug: 'perfiles', name: 'Perfiles' }]
  const neonTrail = [...rootTrail, { slug: 'neon', name: 'Neón' }]
  assert.deepEqual(buildCatalogFilterGroups(products, family, rootTrail), [])
  const groups = buildCatalogFilterGroups(products, family, neonTrail)
  assert.deepEqual(groups.map(({ key, label }) => [key, label]), [['section', 'Sección del perfil']])
  assert.equal(group(groups, 'section').primary, true)
  assert.deepEqual(group(groups, 'section').values.map(({ label }) => label), [
    '6 x 12 mm', '12 x 13 mm', '12 x 20 mm',
  ])
  assert.ok(catalogFilterDiagnostics(products, family, neonTrail)
    .some(({ productId, reason }) => productId === 'neon-10x13' && reason === 'unparseable-dimensions'))
})

test('neones normalizan unidades repetidas y descartan referencias como dimensiones', () => {
  const products = [
    { id: 'neon-a', specs: [
      { label: 'Potencia', value: '12 W/m', unit: 'W/m' },
      { label: 'Dimensiones', value: '2NF1465RGB73' },
      { label: 'Dimensiones', value: '6 × 12', unit: 'mm' },
      { label: 'Temperatura de color', value: '3000K, 4000K y 6000K' },
      { label: 'Protección IP', value: 'IP65' },
    ] },
    { id: 'neon-b', technicalInfo: { codes: [
      { code: 'B', power: '14', dimensions: '10 x 20 mm', temperature: '3000K, 4000K y 6000K', ip: '67' },
    ] } },
  ]
  const groups = buildCatalogFilterGroups(products, { slug: 'tiras-neon', name: 'Tiras Neón' })
  assert.deepEqual(group(groups, 'power').values.map(({ label }) => label), ['12 W/m', '14 W/m'])
  assert.deepEqual(group(groups, 'dimensions').values.map(({ label }) => label), ['6 x 12 mm', '10 x 20 mm'])
  assert.deepEqual(group(groups, 'cct').values.map(({ label }) => label), [
    'Cálida · hasta 3000 K', 'Neutra · más de 3000 hasta 4500 K', 'Fría · más de 4500 hasta 6000 K',
  ])
})

test('paneles flexibles solo muestran atributos válidos y agrupan temperaturas', () => {
  const products = [
    { id: 'panel-a', specs: [
      { label: 'Dimensiones', value: '25 × 50', unit: 'cm' },
      { label: 'Potencia', value: '10 W' },
      { label: 'Temperatura de color', value: '3000 K' },
      { label: 'CRI', value: '>90' },
    ] },
    { id: 'panel-b', specs: [
      { label: 'Dimensiones', value: '24 × 48', unit: 'cm' },
      { label: 'Potencia', value: '18 W' },
      { label: 'Temperatura de color', value: '4000 K' },
      { label: 'CRI', value: '>95' },
    ] },
  ]
  const groups = buildCatalogFilterGroups(products, { slug: 'panel-led-flexible', name: 'Panel LED flexible' })
  assert.deepEqual(groups.map(({ key }) => key), ['cct', 'dimensions', 'power', 'cri'])
  assert.deepEqual(group(groups, 'cct').values.map(({ label }) => label), [
    'Cálida · hasta 3000 K', 'Neutra · más de 3000 hasta 4500 K',
  ])
  assert.deepEqual(group(groups, 'dimensions').values.map(({ label }) => label), ['240 x 480 mm', '250 x 500 mm'])
})
