import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useCategories } from '../../application/catalog/CategoriesContext'
import { useProducts } from '../../application/catalog/ProductsContext'
import { useSiteSettings } from '../../application/catalog/SiteSettingsContext'
import { normalizeText, searchProducts } from '../../domain/search/search'
import Seo from '../components/Seo'
import { canonicalFor, breadcrumbJsonLd } from '../../domain/site/site'
import { categoryForCatalogFilter, productsForCategory } from '../../domain/catalog/categoryTree.js'
import { seoFields } from '../../domain/site/seo.js'
import '../styles/catalog.css'
import { productPath } from '../../domain/catalog/slug'
import ArrowIcon from '../components/ArrowIcon'
import {
  availableCatalogFilterValues,
  buildCatalogFilterGroups,
  filterCatalogProducts,
  normalizeCatalogFilterState,
  selectedCatalogFilterChips,
} from '../../domain/catalog/productFilters.js'

/* Primer nivel de navegación: todo lo que cuelga de la raíz en Firebase.
   Las categorías nuevas aparecen solas, sin tocar código. */

/* Nombres editoriales de las categorías principales (el resto sigue el nombre de la base de datos). */
const FAMILY_EDITORIAL_NAMES = {
  'tiras-220v': 'Tiras LED 220V',
  'tiras-led': 'Tiras LED 24V',
  'tiras-neon': 'Tiras Neón',
  perfiles: 'Perfiles',
  proyectores: 'Proyectores',
  'panel-led': 'Paneles LED',
  'downlight-led': 'Downlight LED',
  apliques: 'Apliques',
  'pantalla-estanca': 'Pantalla estanca',
}
const displayName = (category) => (category ? FAMILY_EDITORIAL_NAMES[category.slug] || category.name : '')
const PRODUCTS_PAGE_SIZE = 24

/* Assets editoriales únicos para las familias base del catálogo. Las categorías nuevas
   siguen usando siempre la imagen que se haya definido desde administración. */
const FAMILY_EDITORIAL_IMAGES = {
  'tiras-led': 'images/tiras-led.png',
  'tiras-220v': 'images/tira-28117-1.png',
  'tiras-neon': 'images/neon.png',
  perfiles: 'images/perfiles.png',
  'controladores-y-fuentes': 'images/fuentes-drivers.png',
  proyectores: 'images/proyectores.png',
  'downlight-led': 'images/downlight.png',
  'panel-led': 'images/panel-led.png',
  apliques: 'images/apliques.png',
  'pantalla-estanca': 'images/pantalla-estanca.png',
}

/* ---------- utilidades sobre datos reales ---------- */

const findSpec = (product, needles) =>
  (product.specs || []).find((spec) => needles.some((needle) => normalizeText(spec.label).includes(needle)))

const KEY_SPECS = [
  { needles: ['tipo de led'], label: 'LED' },
  { needles: ['potencia'], label: 'Potencia' },
  { needles: ['reproduccion cromatica', 'cri'], label: 'CRI' },
  { needles: ['temperaturas de color', 'temperatura de color', 'color de luz'], label: 'Temperatura' },
  { needles: ['proteccion', 'grado de proteccion'], label: 'Protección' },
  { needles: ['tension de alimentacion'], label: 'Tensión' },
]
const keySpecs = (product) => {
  const out = []
  for (const item of KEY_SPECS) {
    if (out.length >= 3) break
    const spec = findSpec(product, item.needles)
    if (spec) out.push({ label: item.label, value: `${spec.value || ''} ${spec.unit || ''}`.trim() })
  }
  return out
}

/* ---------- tarjeta de producto ---------- */

function ProductTile({ product, label }) {
  const specs = keySpecs(product)
  return (
    <Link className="pc-product" to={productPath(product)}>
      <span className="pc-product-media">
        <img src={product.image || 'images/placeholder.svg'} alt={product.name || 'Producto Boralba'} loading="lazy" />
      </span>
      <span className="pc-product-body">
        {label && <span className="pc-product-cat">{label}</span>}
        <h3 className="pc-product-name">{product.name || 'Producto'}</h3>
        {product.ref && <p className="pc-product-ref">{product.ref}</p>}
        {specs.length > 0 && (
          <dl className="pc-product-specs">
            {specs.map((spec) => (
              <Fragment key={spec.label}>
                <dt>{spec.label}</dt>
                <dd>{spec.value}</dd>
              </Fragment>
            ))}
          </dl>
        )}
        <span className="pc-product-cta">Ver producto <i><ArrowIcon /></i></span>
      </span>
    </Link>
  )
}

export default function Productos({ analytics }) {
  const { products, hydrated, syncStatus, retry } = useProducts()
  const { categories, ROOT, getCategory, getChildren, getBreadcrumb, getCategoryPathLabel, getDescendantSlugs, hydrated: categoriesHydrated } = useCategories()
  const { settings } = useSiteSettings()
  const location = useLocation()
  const navigate = useNavigate()
  const { slug: categoryRouteSlug } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()

  const q = searchParams.get('q') || ''
  const searchFamilySlug = searchParams.get('g') || ''
  const searchCategorySlug = searchParams.get('c') || ''
  const isCanonicalCategoryRoute = location.pathname.startsWith('/categoria/')
  const routeCategory = isCanonicalCategoryRoute ? getCategory(categoryRouteSlug) : null
  const [input, setInput] = useState(q)
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const [visibleProductCount, setVisibleProductCount] = useState(PRODUCTS_PAGE_SIZE)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [draftFilterState, setDraftFilterState] = useState({})
  const filterButtonRef = useRef(null)
  const inputRef = useRef(null)
  const searchWrapRef = useRef(null)
  const drillRef = useRef(null)
  const productsRef = useRef(null)
  const scrollPendingRef = useRef(false)

  /* Sincroniza el campo con la búsqueda "confirmada" de la URL. */
  useEffect(() => { setInput(q) }, [q])
  /* Cierra las sugerencias al pulsar fuera. */
  useEffect(() => {
    const handler = (event) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(event.target)) setSuggestionsOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  /* Productos enriquecidos con categorías asignadas para el buscador. */
  const productsWithCategory = useMemo(() => products.map((product) => {
    const assigned = [...new Set([product.category, ...(Array.isArray(product.categories) ? product.categories : [])].filter(Boolean))]
    return {
      ...product,
      assignedCategories: assigned,
      categoryName: getCategory(product.category)?.name || product.category || '',
      categorySearch: assigned.flatMap((category) => getBreadcrumb(category).map((item) => item.name)).join(' '),
    }
  }), [products, getCategory, getBreadcrumb])

  /* Conjuntos de descendientes por categoría. */
  const descendantSets = useMemo(() => Object.fromEntries(
    categories.map((category) => [category.slug, new Set(getDescendantSlugs(category.slug))]),
  ), [categories, getDescendantSlugs])

  const productsIn = useMemo(() => (slug) => {
    return productsForCategory(productsWithCategory, slug, getDescendantSlugs)
  }, [productsWithCategory, getDescendantSlugs])

  /* Familias reales de administración (data-driven, se autocompleta al añadir categorías). */
  const familySlugs = useMemo(() => {
    const set = new Set()
    categories.forEach((category) => {
      if (category.slug === ROOT.slug) return
      if (category.parent === ROOT.slug) set.add(category.slug)
      else {
        const parent = getCategory(category.parent)
        if (parent && parent.parent === ROOT.slug && getChildren(category.slug).length) set.add(category.slug)
      }
    })
    ;[...set].forEach((slug) => {
      const kids = getChildren(slug)
      if (kids.length && kids.every((kid) => set.has(kid.slug))) set.delete(slug)
    })
    return set
  }, [categories, ROOT.slug, getCategory, getChildren])

  const routeTrail = routeCategory ? getBreadcrumb(routeCategory.slug) : []
  const routeFamily = routeTrail.find((item) => familySlugs.has(item.slug))
    || (routeCategory && familySlugs.has(routeCategory.slug) ? routeCategory : null)
  const g = isCanonicalCategoryRoute ? routeFamily?.slug || '' : searchFamilySlug
  const c = isCanonicalCategoryRoute && routeCategory?.slug !== routeFamily?.slug
    ? routeCategory?.slug || ''
    : isCanonicalCategoryRoute ? '' : searchCategorySlug
  const setParams = (params) => {
    if (Object.hasOwn(params, 'q')) {
      const next = new URLSearchParams(params)
      navigate({ pathname: '/productos', search: next.toString() ? `?${next}` : '' })
      return
    }
    const categorySlug = categoryForCatalogFilter(categories, {
      familySlug: params.g || '',
      categorySlug: params.c || '',
    })
    const category = categorySlug ? getCategory(categorySlug) : null
    if (
      category
      && category.published !== false
      && category.noindex !== true
      && category.seo?.noindex !== true
    ) {
      navigate(`/categoria/${encodeURIComponent(category.slug)}/`)
      return
    }
    if (isCanonicalCategoryRoute) {
      const next = new URLSearchParams(params)
      navigate({ pathname: '/productos', search: next.toString() ? `?${next}` : '' })
      return
    }
    setSearchParams(params)
  }

  /* Familias: hijas directas de la raíz en Firebase, ordenadas por homeOrder
     (editable desde /admin) y luego por nombre. */
  const families = useMemo(() => (
    getChildren(ROOT.slug)
      .slice()
      .sort((a, b) => (a.homeOrder ?? 999) - (b.homeOrder ?? 999) || String(a.name || '').localeCompare(String(b.name || ''), 'es'))
  ), [getChildren, ROOT.slug])

  const imageFor = (category) => (
    category.image && category.image !== 'images/placeholder.svg' && category.image.trim()
      ? category.image
      : 'images/placeholder-family.svg'
  )
  const imageForFamily = (category) => FAMILY_EDITORIAL_IMAGES[category.slug] || imageFor(category)

  /* ---------- selección actual ---------- */

  const rawFamily = g ? getCategory(g) : null
  const rawDeep = c ? getCategory(c) : null

  const effectiveFamilySlug = useMemo(() => {
    if (rawFamily) return rawFamily.slug
    if (rawDeep) {
      const fam = getBreadcrumb(rawDeep.slug).find((item) => familySlugs.has(item.slug))
      if (fam) return fam.slug
      if (rawDeep.parent === ROOT.slug && getChildren(rawDeep.slug).length) return rawDeep.slug
    }
    return ''
  }, [rawFamily, rawDeep, getBreadcrumb, familySlugs, getChildren, ROOT.slug])

  const family = effectiveFamilySlug ? getCategory(effectiveFamilySlug) : null

  const deep = useMemo(() => {
    if (!family || !rawDeep || rawDeep.slug === family.slug) return null
    const set = descendantSets[family.slug]
    return set && set.has(rawDeep.slug) ? rawDeep : null
  }, [family, rawDeep, descendantSets])

  const active = deep || family
  useEffect(() => { setVisibleProductCount(PRODUCTS_PAGE_SIZE) }, [active?.slug, q])
  const canonicalCategorySlug = !normalizeText(q) && g
    ? categoryForCatalogFilter(categories, { familySlug: g, categorySlug: c })
    : null
  const matchedCanonicalCategory = canonicalCategorySlug ? getCategory(canonicalCategorySlug) : null
  const canonicalCategory = matchedCanonicalCategory
    && matchedCanonicalCategory.published !== false
    && matchedCanonicalCategory.noindex !== true
    && matchedCanonicalCategory.seo?.noindex !== true
    && (!c || deep?.slug === c || c === family?.slug)
    && (!c ? rawFamily?.slug === family?.slug : true)
    ? matchedCanonicalCategory
    : null
  const canonicalCategorySeo = canonicalCategory ? seoFields(canonicalCategory) : null
  const categoryCanonicalUrl = canonicalCategory
    ? canonicalCategorySeo.canonical || `/categoria/${canonicalCategory.slug}`
    : ''

  const isSearching = normalizeText(q).length > 0

  /* Ruta de niveles visibles desde la familia hasta la selección. */
  const drillRows = useMemo(() => {
    if (!family) return []
    const trail = active ? getBreadcrumb(active.slug) : [family]
    const start = Math.max(trail.findIndex((item) => item.slug === family.slug), 0)
    return trail.slice(start).map((level) => ({ level, children: getChildren(level.slug) }))
  }, [family, active, getBreadcrumb, getChildren])

  const isChipActive = (childSlug) => {
    if (!active) return false
    const set = descendantSets[childSlug]
    return !!set && set.has(active.slug)
  }

  /* Productos de la selección: incluye los de sus subcategorías, de modo que
     al entrar en una familia se ve el catálogo completo sin un clic extra. */
  const showProducts = useMemo(() => {
    if (!active) return { visible: false, list: [] }
    const list = productsIn(active.slug)
    return { visible: list.length > 0, list }
  }, [active, productsIn])
  const rawFilterState = useMemo(() => {
    try { return JSON.parse(searchParams.get('f') || '{}') } catch { return {} }
  }, [searchParams])
  const filterTrail = useMemo(() => active ? getBreadcrumb(active.slug) : [], [active, getBreadcrumb])
  const filterGroups = useMemo(
    () => buildCatalogFilterGroups(showProducts.list, family, filterTrail),
    [showProducts.list, family, filterTrail],
  )
  const filterState = useMemo(
    () => normalizeCatalogFilterState(filterGroups, rawFilterState),
    [filterGroups, rawFilterState],
  )
  useEffect(() => {
    if (!filtersOpen) return undefined
    setDraftFilterState(filterState)
    const scrollY = window.scrollY
    const bodyStyles = {
      position: document.body.style.position,
      top: document.body.style.top,
      left: document.body.style.left,
      right: document.body.style.right,
      width: document.body.style.width,
      overflow: document.body.style.overflow,
    }
    const filterTrigger = filterButtonRef.current
    document.body.style.position = 'fixed'
    document.body.style.top = `-${scrollY}px`
    document.body.style.left = '0'
    document.body.style.right = '0'
    document.body.style.width = '100%'
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setFiltersOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      Object.assign(document.body.style, bodyStyles)
      window.scrollTo(0, scrollY)
      document.removeEventListener('keydown', onKeyDown)
      filterTrigger?.focus({ preventScroll: true })
    }
  }, [filtersOpen, filterState])
  const filteredProducts = useMemo(
    () => filterCatalogProducts(showProducts.list, filterGroups, filterState),
    [showProducts.list, filterGroups, filterState],
  )
  const draftFilteredProducts = useMemo(
    () => filterCatalogProducts(showProducts.list, filterGroups, draftFilterState),
    [showProducts.list, filterGroups, draftFilterState],
  )
  const filterChips = useMemo(
    () => selectedCatalogFilterChips(filterGroups, filterState),
    [filterGroups, filterState],
  )
  const draftFilterChips = useMemo(
    () => selectedCatalogFilterChips(filterGroups, draftFilterState),
    [filterGroups, draftFilterState],
  )
  const availableFilterValues = useMemo(
    () => Object.fromEntries(filterGroups.map((group) => [
      group.key,
      availableCatalogFilterValues(showProducts.list, filterGroups, draftFilterState, group.key),
    ])),
    [showProducts.list, filterGroups, draftFilterState],
  )
  const updateDraftFilter = (key, value, checked) => {
    setDraftFilterState((current) => {
      const next = { ...current }
      const values = new Set(next[key] || [])
      if (checked) values.add(value)
      else values.delete(value)
      if (values.size) next[key] = [...values]
      else delete next[key]
      return next
    })
  }
  const applyDraftFilters = () => {
    const params = new URLSearchParams(searchParams)
    if (Object.keys(draftFilterState).length) params.set('f', JSON.stringify(draftFilterState))
    else params.delete('f')
    setSearchParams(params, { replace: true })
    setFiltersOpen(false)
  }
  const clearFilters = () => {
    const params = new URLSearchParams(searchParams)
    params.delete('f')
    setSearchParams(params, { replace: true })
  }

  /* Resultados de búsqueda en todo el catálogo. */
  const searchResults = useMemo(() => {
    const clean = normalizeText(q)
    if (!clean) return []
    return searchProducts(productsWithCategory, q, { synonyms: settings.searchSynonyms })
  }, [q, productsWithCategory, settings.searchSynonyms])

  /* ---------- navegación ---------- */

  const selectCategory = (slug) => {
    if (familySlugs.has(slug)) { setParams({ g: slug }); return }
    if (family) { setParams({ g: family.slug, c: slug }); return }
    const famSlug = getBreadcrumb(slug).find((item) => familySlugs.has(item.slug))?.slug
    setParams(famSlug && famSlug !== slug ? { g: famSlug, c: slug } : { g: slug })
  }
  const commitSearch = (event) => {
    if (event?.preventDefault) event.preventDefault()
    const clean = input.trim()
    if (!clean) return
    scrollPendingRef.current = true
    setInput(clean)
    setSuggestionsOpen(false)
    setParams({ q: clean })
    analytics?.track('search', { search_term: clean.slice(0, 80), results_count: searchProducts(productsWithCategory, clean, { synonyms: settings.searchSynonyms }).length })
  }

  /* Al navegar a una categoría, espera a que el bloque exista y compensa la cabecera fija. */
  useEffect(() => {
    if (!categoriesHydrated || !hydrated || isSearching || !active) return undefined

    const targetId = showProducts.visible ? `categoria-${active.slug}` : `categoria-bloque-${family.slug}`
    const frame = window.requestAnimationFrame(() => {
      const node = document.getElementById(targetId)
      if (!node) return
      const header = document.querySelector('.bh')
      const headerHeight = header?.getBoundingClientRect().height || 0
      const top = Math.max(0, node.getBoundingClientRect().top + window.scrollY - headerHeight - 16)
      window.scrollTo({ top, behavior: 'smooth' })
    })

    return () => window.cancelAnimationFrame(frame)
  }, [active, categoriesHydrated, family, hydrated, isSearching, showProducts.list.length, showProducts.visible])

  /* Las búsquedas siguen usando el anclaje del resultado, también al cambiar la URL. */
  useEffect(() => {
    if (!scrollPendingRef.current) return
    scrollPendingRef.current = false
    const node = productsRef.current || drillRef.current
    if (node) node.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [effectiveFamilySlug, c, q])

  /* ---------- sugerencias del buscador (datos reales en vivo) ---------- */
  const liveCategories = useMemo(() => {
    const clean = normalizeText(input)
    if (!clean) return []
    return categories
      .filter((category) => category.slug !== ROOT.slug)
      .filter((category) => {
        const name = normalizeText(category.name)
        const path = normalizeText(getCategoryPathLabel(category.slug))
        return name.includes(clean) || path.includes(clean)
      })
      .slice(0, 3)
  }, [input, categories, ROOT.slug, getCategoryPathLabel])

  const liveProducts = useMemo(() => {
    const clean = normalizeText(input)
    if (!clean) return { list: [], total: 0 }
    const results = searchProducts(productsWithCategory, input, { synonyms: settings.searchSynonyms })
    return { list: results.slice(0, 5), total: results.length }
  }, [input, productsWithCategory, settings.searchSynonyms])

  const suggestionsVisible = suggestionsOpen && normalizeText(input).length > 0
  const inputKind = (slug) => {
    const parts = getCategoryPathLabel(slug).split(' › ')
    return { name: parts[parts.length - 1] || '', path: parts.slice(1, -1).join(' › ') }
  }

  /* ---------- migas de la selección ---------- */
  const trail = active ? getBreadcrumb(active.slug) : []
  const crumbItems = trail.slice(trail.findIndex((item) => item.slug === family?.slug))
  const familyIndex = (
    <section className="pc-families" aria-labelledby="pc-families-title">
      <header className="pc-sec-head">
        <div>
          <h2 id="pc-families-title" className="pc-visually-hidden">Familias de productos</h2>
        </div>
        <Link className="pc-section-link" to="/productos">Ver todo el catálogo <i><ArrowIcon /></i></Link>
      </header>
      <div className="pc-family-grid">
        {families.map((category) => (
          <Link
            key={category.slug}
            className={`pc-family ${family?.slug === category.slug ? 'is-active' : ''}`}
            to={`/categoria/${encodeURIComponent(category.slug)}/`}
          >
            <span className="pc-family-media"><img src={imageForFamily(category)} alt={displayName(category)} loading="lazy" /></span>
            <span className="pc-family-copy">
              <strong>{displayName(category)}</strong>
              <span className="pc-family-cta">Ver gama <i><ArrowIcon /></i></span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  )

  const drill = family && (
    <section className="pc-drill" id={`categoria-bloque-${active?.slug || family.slug}`} ref={drillRef} aria-labelledby="pc-drill-title">
      <header className="pc-drill-head">
        <p className="home-eyebrow">Gama</p>
        <h2 id="pc-drill-title">{displayName(family)}</h2>
        {family.tagline && <p className="pc-drill-desc">{family.tagline}</p>}
      </header>

      {drillRows.map(({ level, children }) => (
        children.length > 0 && (
          <div className="pc-level" key={level.slug}>
            <p className="pc-level-label">{level.slug === family.slug ? 'Subcategorías' : level.name}</p>
            <div className="pc-chips">
              {level.slug === family.slug && (
                <button
                  type="button"
                  className={`pc-chip${active?.slug === family.slug ? ' is-active' : ''}`}
                  onClick={() => selectCategory(family.slug)}
                >
                  Todos
                </button>
              )}
              {children.map((child) => (
                <button
                  type="button"
                  key={child.slug}
                  className={`pc-chip${isChipActive(child.slug) ? ' is-active' : ''}`}
                  onClick={() => selectCategory(child.slug)}
                >
                  {child.name}
                </button>
              ))}
            </div>
          </div>
        )
      ))}

      {showProducts.visible && (
        <section className="pc-products" id={`categoria-${active.slug}`} ref={productsRef} aria-labelledby="pc-products-title">
          <div className="pc-products-head">
            <div>
              <p className="home-eyebrow">Productos</p>
              <h2 id="pc-products-title">{displayName(active)}</h2>
            </div>
          </div>
          {showProducts.list.length > 0 ? (
            <div className="pc-catalog-results">
              <div className="pc-catalog-toolbar">
                <p className="pc-result-count" aria-live="polite">{filteredProducts.length} {filteredProducts.length === 1 ? 'producto' : 'productos'}</p>
                {family && catalogSearch()}
                {filterGroups.length > 0 && <button ref={filterButtonRef} type="button" className="pc-filter-trigger" aria-haspopup="dialog" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(true)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9m4 0h3M4 17h3m4 0h9M13 4v6M7 14v6" /></svg>
                  <span>Filtrar</span>{filterChips.length > 0 && <span className="pc-filter-count">{filterChips.length}</span>}
                </button>}
              </div>
              {filteredProducts.length > 0
                ? <div className="pc-product-grid">{filteredProducts.slice(0, visibleProductCount).map((product) => <ProductTile key={product.id} product={product} label={displayName(active)} />)}</div>
                : <div className="catalog-empty"><h3>No hay productos con estos filtros.</h3><button type="button" className="catalog-reset" onClick={clearFilters}>Limpiar filtros</button></div>}
              {filteredProducts.length > visibleProductCount && <button type="button" className="btn btn-outline pc-load-more" onClick={() => setVisibleProductCount((count) => count + PRODUCTS_PAGE_SIZE)}>Cargar más productos</button>}
              {filtersOpen && createPortal(<>
                <button type="button" className="pc-filter-backdrop" aria-label="Cerrar filtros" onClick={() => setFiltersOpen(false)} />
                <aside className="pc-filter-drawer" role="dialog" aria-modal="true" aria-labelledby="pc-filter-title">
                  <header className="pc-filter-drawer-head">
                    <div><p className="home-eyebrow">Catálogo</p><h2 id="pc-filter-title">Filtros</h2></div>
                    <button type="button" className="pc-filter-close" aria-label="Cerrar filtros" onClick={() => setFiltersOpen(false)}>×</button>
                  </header>
                  <div className="pc-filter-drawer-body">
                    {draftFilterChips.length > 0 && <div className="pc-filter-active">{draftFilterChips.map((chip) => <span className="pc-filter-chip" key={`${chip.key}-${chip.value}`}>{chip.label}</span>)}</div>}
                    {filterGroups.filter(({ key }) => (availableFilterValues[key] || []).length > 0 || (draftFilterState[key] || []).length > 0).map(({ key, label, primary }) => <details className="pc-filter-group" key={key} open={primary}>
                      <summary>{label}</summary>
                      <div className="pc-filter-options">{(availableFilterValues[key] || []).map(({ id, label: valueLabel, count }) => {
                        const selected = (draftFilterState[key] || []).includes(id)
                        return <label key={id}><input type="checkbox" checked={selected} onChange={(event) => updateDraftFilter(key, id, event.target.checked)} /><span>{valueLabel}</span><small>{count}</small></label>
                      })}</div>
                    </details>)}
                  </div>
                  <footer className="pc-filter-drawer-foot">
                    <button type="button" className="pc-filter-clear" onClick={() => setDraftFilterState({})}>Borrar filtros</button>
                    <button type="button" className="pc-filter-apply" onClick={applyDraftFilters}>Aplicar <span>({draftFilteredProducts.length})</span></button>
                  </footer>
                </aside>
              </>, document.body)}
            </div>
          ) : (
            <div className="catalog-empty"><span>⌕</span><h3>Actualmente no hay productos disponibles en esta subcategoría.</h3><p>Puedes consultar otra opción o explorar el resto del catálogo.</p></div>
          )}
        </section>
      )}
    </section>
  )

  const searchView = (
    <section className="pc-search-view" ref={productsRef} aria-labelledby="pc-search-title">
      <header className="pc-sec-head">
        <div>
          <p className="home-eyebrow">Búsqueda</p>
          <h2 id="pc-search-title">Resultados para «{q}»</h2>
        </div>
        <Link className="pc-section-link" to="/productos">Explorar familias <i><ArrowIcon /></i></Link>
      </header>
      {searchResults.length > 0 ? (
        <>
          <div className="pc-product-grid">{searchResults.slice(0, visibleProductCount).map((product) => <ProductTile key={product.id} product={product} label={product.categoryName} />)}</div>
          {searchResults.length > visibleProductCount && <button type="button" className="btn btn-outline" onClick={() => setVisibleProductCount((count) => count + PRODUCTS_PAGE_SIZE)}>Cargar más productos</button>}
        </>
      ) : (
        <div className="catalog-empty"><span>⌕</span><h3>No hemos encontrado resultados para «{q}».</h3><p>Revisa la ortografía o prueba con un término más general.</p><Link to="/productos" className="pc-button">Ver todas las familias</Link></div>
      )}
    </section>
  )

  function catalogSearch() {
    return (
    <div className="pc-search pc-search-inline" ref={searchWrapRef}>
      <form className="pc-search-bar" onSubmit={commitSearch} role="search" aria-label="Buscar en el catálogo">
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(event) => { setInput(event.target.value); setSuggestionsOpen(true) }}
          onFocus={() => input.trim() && setSuggestionsOpen(true)}
          onKeyDown={(event) => { if (event.key === 'Escape') setSuggestionsOpen(false) }}
          placeholder="Buscar productos, referencias o categorías…"
          aria-label="Buscar productos, referencias o categorías"
        />
        {input && <button type="button" className="pc-search-clear" onClick={() => { setInput(''); inputRef.current?.focus() }} aria-label="Borrar búsqueda">×</button>}
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
      </form>
      {suggestionsVisible && (
        <div className="pc-search-dd">
          {liveCategories.length > 0 && (
            <div className="pc-search-dd-group">
              <span className="pc-search-dd-label">Categorías</span>
              {liveCategories.map((category) => {
                const info = inputKind(category.slug)
                return (
                  <button type="button" key={category.slug} className="pc-search-dd-item" onClick={() => { setSuggestionsOpen(false); selectCategory(category.slug) }}>
                    <span className="pc-search-dd-figure" aria-hidden="true">▣</span>
                    <span className="pc-search-dd-info">
                      <strong>{info.name}</strong>
                      {info.path && <small>{info.path}</small>}
                    </span>
                    <i className="pc-search-dd-arrow"><ArrowIcon /></i>
                  </button>
                )
              })}
            </div>
          )}
          {liveProducts.list.length > 0 && (
            <div className="pc-search-dd-group">
              <span className="pc-search-dd-label">Productos</span>
              {liveProducts.list.map((product) => (
                <Link key={product.id} className="pc-search-dd-item" to={productPath(product)} onClick={() => setSuggestionsOpen(false)}>
                  <img src={product.image || 'images/placeholder.svg'} alt="" />
                  <span className="pc-search-dd-info">
                    <strong>{product.name}</strong>
                    {product.ref && <small>{product.ref}</small>}
                  </span>
                  <i className="pc-search-dd-arrow"><ArrowIcon /></i>
                </Link>
              ))}
            </div>
          )}
          {liveCategories.length === 0 && liveProducts.total === 0 && (
            <div className="pc-search-dd-empty">
              Sin coincidencias para «<strong>{input}</strong>». <Link to="/productos" onClick={() => setSuggestionsOpen(false)}>Ver todo el catálogo <ArrowIcon /></Link>
            </div>
          )}
          {liveProducts.total > 0 && (
            <button type="button" className="pc-search-dd-more" onClick={() => { scrollPendingRef.current = true; setParams({ q: input.trim() }) }}>
              Ver todos los resultados ({liveProducts.total}) <i><ArrowIcon /></i>
            </button>
          )}
        </div>
      )}
    </div>
    )
  }

  if (isCanonicalCategoryRoute && categoriesHydrated && !routeCategory) {
    return <Navigate to="/productos" replace />
  }

  return (
    <main className={`catalog-page pc-page${active ? ' is-category' : ''}`}>
      <Seo
        title={canonicalCategory ? `${canonicalCategory.name} — Iluminación LED` : 'Productos — Iluminación LED profesional Boralba'}
        description={canonicalCategory
          ? canonicalCategory.tagline || canonicalCategory.description || `Productos LED de ${canonicalCategory.name}: soluciones profesionales Boralba para tu proyecto de iluminación.`
          : 'Catálogo de iluminación LED Boralba: tiras LED 24V y 220V, neón flex, perfiles de aluminio y paneles LED flexibles. Explora por familia o busca por referencia, tecnología o aplicación.'}
        path={canonicalCategory ? `/categoria/${canonicalCategory.slug}` : '/productos'}
        jsonLd={breadcrumbJsonLd([
          { name: 'Home', url: canonicalFor('/') },
          { name: 'Productos', url: canonicalFor('/productos') },
          ...(canonicalCategory
            ? [{
              name: canonicalCategory.name,
              url: categoryCanonicalUrl.startsWith('http') ? categoryCanonicalUrl : canonicalFor(categoryCanonicalUrl),
            }]
            : family ? [{ name: displayName(family), url: canonicalFor(`/productos?g=${family.slug}`) }] : []),
        ])}
        seo={canonicalCategorySeo ? { ...canonicalCategorySeo, canonical: categoryCanonicalUrl } : null}
      />

      {/* ============ HERO ============ */}
      <section className="pc-hero">
        <div className="container">
          {family && (
            <nav className="pc-drill-crumb" aria-label="Ruta de navegación">
              <Link to="/">Inicio</Link><span>/</span>
              <Link to="/productos">Productos</Link>
              {crumbItems.map((item, index) => (
                <Fragment key={item.slug}>
                  <span>/</span>
                  {index === crumbItems.length - 1 ? (
                    <span className="is-current">{displayName(item)}</span>
                  ) : (
                    <Link to={`/categoria/${encodeURIComponent(item.slug)}/`} onClick={() => { scrollPendingRef.current = true }}>{displayName(item)}</Link>
                  )}
                </Fragment>
              ))}
            </nav>
          )}
          <div className="pc-hero-grid">
            <div className="pc-hero-copy">
              <p className="home-eyebrow">Productos</p>
              <h1>{active ? displayName(active) : 'Productos'}</h1>
              <p className="pc-hero-sub">
                Explora nuestras familias de producto y encuentra la solución adecuada por aplicación, formato o tecnología.
              </p>
              {!family && <div className="pc-search" ref={searchWrapRef}>
                <form className="pc-search-bar" onSubmit={commitSearch} role="search" aria-label="Buscar en el catálogo">
                  <input
                    ref={inputRef}
                    type="text"
                    value={input}
                    onChange={(event) => { setInput(event.target.value); setSuggestionsOpen(true) }}
                    onFocus={() => input.trim() && setSuggestionsOpen(true)}
                    onKeyDown={(event) => { if (event.key === 'Escape') setSuggestionsOpen(false) }}
                    placeholder="Buscar productos, referencias o categorías…"
                    aria-label="Buscar productos, referencias o categorías"
                  />
                  {input && <button type="button" className="pc-search-clear" onClick={() => { setInput(''); inputRef.current?.focus() }} aria-label="Borrar búsqueda">×</button>}
                  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
                </form>

                {suggestionsVisible && (
                  <div className="pc-search-dd">
                    {liveCategories.length > 0 && (
                      <div className="pc-search-dd-group">
                        <span className="pc-search-dd-label">Categorías</span>
                        {liveCategories.map((category) => {
                          const info = inputKind(category.slug)
                          return (
                            <button type="button" key={category.slug} className="pc-search-dd-item" onClick={() => { setSuggestionsOpen(false); selectCategory(category.slug) }}>
                              <span className="pc-search-dd-figure" aria-hidden="true">▣</span>
                              <span className="pc-search-dd-info">
                                <strong>{info.name}</strong>
                                {info.path && <small>{info.path}</small>}
                              </span>
                              <i className="pc-search-dd-arrow"><ArrowIcon /></i>
                            </button>
                          )
                        })}
                      </div>
                    )}
                    {liveProducts.list.length > 0 && (
                      <div className="pc-search-dd-group">
                        <span className="pc-search-dd-label">Productos</span>
                        {liveProducts.list.map((product) => (
                          <Link key={product.id} className="pc-search-dd-item" to={productPath(product)} onClick={() => setSuggestionsOpen(false)}>
                            <img src={product.image || 'images/placeholder.svg'} alt="" />
                            <span className="pc-search-dd-info">
                              <strong>{product.name}</strong>
                              {product.ref && <small>{product.ref}</small>}
                            </span>
                            <i className="pc-search-dd-arrow"><ArrowIcon /></i>
                          </Link>
                        ))}
                      </div>
                    )}
                    {liveCategories.length === 0 && liveProducts.total === 0 && (
                      <div className="pc-search-dd-empty">
                        Sin coincidencias para «<strong>{input}</strong>». <Link to="/productos" onClick={() => setSuggestionsOpen(false)}>Ver todo el catálogo <ArrowIcon /></Link>
                      </div>
                    )}
                    {liveProducts.total > 0 && (
                      <button type="button" className="pc-search-dd-more" onClick={() => { scrollPendingRef.current = true; setParams({ q: input.trim() }) }}>
                        Ver todos los resultados ({liveProducts.total}) <i><ArrowIcon /></i>
                      </button>
                    )}
                  </div>
                )}
              </div>}
            </div>
          </div>
        </div>
      </section>

      {/* ============ CUERPO ============ */}
      <div className="container pc-body">
        {syncStatus === 'error' ? (
          <div className="empty-state" role="alert"><h2>No se ha podido cargar el catálogo</h2><p>Comprueba tu conexión e inténtalo de nuevo.</p><button type="button" className="btn btn-primary" onClick={retry}>Reintentar</button></div>
        ) : !hydrated ? (
          <div className="pc-loading" aria-live="polite">Cargando catálogo…</div>
        ) : isSearching ? (
          searchView
        ) : (
          <>
            {!active && familyIndex}
            {drill}
          </>
        )}
      </div>
    </main>
  )
}
