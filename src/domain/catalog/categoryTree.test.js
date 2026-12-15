import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCategoryIndex, categoryForCatalogFilter, productsForCategory } from './categoryTree.js'

const categories = [
  { slug: 'productos', parent: null },
  { slug: 'tira-led', parent: 'productos' },
  { slug: 'tira-led-24v', parent: 'tira-led' },
  { slug: 'cob-cri90', parent: 'tira-led-24v' },
  { slug: 'perfiles', parent: 'productos' },
  { slug: 'colgante', parent: 'perfiles' },
]

const products = [
  { id: 'direct', category: 'tira-led-24v' },
  { id: 'nested', category: 'cob-cri90' },
  { id: 'multi', category: 'colgante', categories: ['cob-cri90'] },
  { id: 'unassigned', category: 'missing' },
]

test('selecciona los productos directos y descendientes de una categoría', () => {
  const index = buildCategoryIndex(categories)
  assert.deepEqual(
    productsForCategory(products, 'tira-led-24v', index.getDescendantSlugs).map(({ id }) => id),
    ['direct', 'nested', 'multi'],
  )
  assert.deepEqual(
    productsForCategory(products, 'colgante', index.getDescendantSlugs).map(({ id }) => id),
    ['multi'],
  )
})

test('mapea solo filtros válidos y sin búsqueda a una categoría', () => {
  assert.equal(categoryForCatalogFilter(categories, { familySlug: 'tira-led' }), 'tira-led')
  assert.equal(categoryForCatalogFilter(categories, { familySlug: 'tira-led', categorySlug: 'cob-cri90' }), 'cob-cri90')
  assert.equal(categoryForCatalogFilter(categories, { familySlug: 'tira-led-24v', categorySlug: 'tira-led-24v' }), 'tira-led-24v')
  assert.equal(categoryForCatalogFilter(categories, { familySlug: 'tira-led', categorySlug: 'colgante' }), null)
  assert.equal(categoryForCatalogFilter(categories, { familySlug: 'missing' }), null)
  assert.equal(categoryForCatalogFilter(categories, { familySlug: 'tira-led', query: 'COB' }), null)
})
