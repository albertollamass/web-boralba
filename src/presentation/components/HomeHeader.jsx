import { Fragment, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCategories } from '../../application/catalog/CategoriesContext'
import { useQuote } from '../../application/quote/QuoteContext'
import ArrowIcon from './ArrowIcon'

const NAV_ITEMS = [
  { label: 'Productos', to: '/productos', submenuFromCatalog: true },
  { label: 'Proyectos', to: '/proyectos' },
  { label: 'Servicios', to: '/servicios' },
  { label: 'Diseña tu luminaria', to: '/disena-tu-luminaria' },
  { label: 'Empresa', to: '/empresa' },
  { label: 'Contacto', to: '/contacto' },
]

function buildCategoryTree(getChildren, category) {
  return {
    ...category,
    children: getChildren(category.slug)
      .slice()
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'es'))
      .map((child) => buildCategoryTree(getChildren, child)),
  }
}

function categoryHref(slug) {
  return `/categoria/${encodeURIComponent(slug)}/`
}

function MobileCategory({ node, depth = 0, onNavigate }) {
  const [open, setOpen] = useState(false)
  const hasChildren = node.children.length > 0

  return (
    <div className={`bh-mobile-category${hasChildren ? ' has-children' : ''}`}>
      <div className="bh-mobile-category-row">
        <Link
          to={categoryHref(node.slug)}
          className="bh-mobile-sub-link"
          style={{ paddingLeft: 18 + depth * 16 }}
          onClick={onNavigate}
        >
          {node.name}
        </Link>
        {hasChildren && (
          <button
            type="button"
            className="bh-mobile-category-toggle"
            aria-label={`${open ? 'Ocultar' : 'Mostrar'} subcategorías de ${node.name}`}
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            <svg className={open ? 'is-open' : ''} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        )}
      </div>
      {hasChildren && (
        <div className={`bh-mobile-category-children${open ? ' is-open' : ''}`}>
          <div className="bh-mobile-category-children-inner">
            {node.children.map((child) => (
              <MobileCategory key={child.slug} node={child} depth={depth + 1} onNavigate={onNavigate} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function SearchIcon({ onClick }) {
  return (
    <button type="button" className="bh-search-btn" onClick={onClick} aria-label="Buscar productos">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="11" cy="11" r="8" />
        <path d="m21 21-4.3-4.3" />
      </svg>
    </button>
  )
}

export default function HomeHeader({ home = false, menuOpen, onMenuToggle, onNavigate, onSearchOpen, analytics }) {
  const [scrolled, setScrolled] = useState(false)
  const [productsOpen, setProductsOpen] = useState(false)
  const closeTimer = useRef(null)
  const productsTrigger = useRef(null)
  const mobileProductsTrigger = useRef(null)

  useEffect(() => {
    const handler = () => setScrolled(window.scrollY > 24)
    handler()
    window.addEventListener('scroll', handler, { passive: true })
    return () => window.removeEventListener('scroll', handler)
  }, [])

  useEffect(() => {
    if (!menuOpen) setProductsOpen(false)
  }, [menuOpen])

  useEffect(() => () => window.clearTimeout(closeTimer.current), [])

  useEffect(() => {
    if (!productsOpen) return undefined
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return
      setProductsOpen(false)
      const target = window.matchMedia('(max-width: 860px)').matches
        ? mobileProductsTrigger.current
        : productsTrigger.current
      target?.focus()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [productsOpen])

  /* El menú reutiliza las familias y jerarquías reales del catálogo. */
  const { getChildren, ROOT } = useCategories()
  const { count } = useQuote()
  const navItems = NAV_ITEMS.map((item) =>
    item.submenuFromCatalog
      ? {
          ...item,
          submenu: getChildren(ROOT.slug)
            .slice()
            .sort(
              (a, b) =>
                (a.homeOrder ?? 999) - (b.homeOrder ?? 999) ||
                String(a.name || '').localeCompare(String(b.name || ''), 'es'),
            )
            .map((category) => buildCategoryTree(getChildren, category)),
        }
      : item,
  )

  return (
    <>
      <header className={`bh ${scrolled ? 'bh--scrolled' : ''}${home ? ' bh--home' : ''}`}>
        <div className="bh-inner">
          <Link to="/" className="bh-logo" onClick={onNavigate}>
            <img src="images/logo.png" alt="Boralba Lighting" />
          </Link>

          <nav className="bh-nav" aria-label="Navegación principal">
            {navItems.map((item) =>
              item.submenu ? (
                <div
                  className={`bh-drop${productsOpen ? ' is-open' : ''}`}
                  key={item.label}
                  onMouseEnter={() => {
                    window.clearTimeout(closeTimer.current)
                    setProductsOpen(true)
                  }}
                  onMouseLeave={() => {
                    window.clearTimeout(closeTimer.current)
                    closeTimer.current = window.setTimeout(() => setProductsOpen(false), 180)
                  }}
                  onFocus={() => {
                    window.clearTimeout(closeTimer.current)
                    setProductsOpen(true)
                  }}
                  onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) setProductsOpen(false)
                  }}
                >
                  <Link
                    ref={productsTrigger}
                    to={item.to}
                    className="bh-nav-link"
                    onClick={() => {
                      setProductsOpen(false)
                      onNavigate?.()
                    }}
                    aria-expanded={productsOpen}
                    aria-controls="bh-products-megamenu"
                  >
                    {item.label}
                  </Link>
                  <div
                    id="bh-products-megamenu"
                    className="bh-drop-panel"
                    aria-hidden={!productsOpen}
                    inert={!productsOpen}
                  >
                    <div className="bh-megamenu-inner">
                      <div className="bh-megamenu-grid">
                        {item.submenu.map((family) => (
                          <section className="bh-megamenu-family" key={family.slug} aria-labelledby={`bh-family-${family.slug}`}>
                            <Link
                              to={categoryHref(family.slug)}
                              className="bh-megamenu-image-link"
                              aria-label={`Ver familia ${family.name}`}
                              onClick={() => setProductsOpen(false)}
                            >
                              <img src={family.image || 'images/placeholder.svg'} alt="" loading="lazy" />
                            </Link>
                            <h2 id={`bh-family-${family.slug}`}>
                              <Link to={categoryHref(family.slug)} onClick={() => setProductsOpen(false)}>{family.name}</Link>
                            </h2>
                            {family.children.length > 0 && (
                              <ul>
                                {family.children.map((category) => (
                                  <li key={category.slug}>
                                    <Link to={categoryHref(category.slug)} onClick={() => setProductsOpen(false)}>{category.name}</Link>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </section>
                        ))}
                      </div>
                      <Link to="/productos" className="bh-megamenu-all" onClick={() => setProductsOpen(false)}>
                        Ver todos los productos <ArrowIcon direction="up-right" />
                      </Link>
                    </div>
                  </div>
                </div>
              ) : (
                <Link key={item.label} to={item.to} className="bh-nav-link" onClick={onNavigate}>
                  {item.label}
                </Link>
              ),
            )}
          </nav>

          <div className="bh-actions">
            <SearchIcon onClick={onSearchOpen} />
            <Link to="/presupuesto" className="bh-quote-link" onClick={onNavigate} aria-label={`Mi presupuesto, ${count} productos seleccionados`}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3h12l1 4H5l1-4Z" /><path d="M5 7v13h14V7M9 11h6M9 15h6" /></svg><span>Mi presupuesto</span>{count > 0 && <b>{count}</b>}
            </Link>
            <a href="tel:+34918707113" className="bh-phone" onClick={() => analytics?.track('click_phone', { location: 'header' })}>(34) 91 870 71 13</a>
            <Link to="/contacto" className="bh-cta" onClick={onNavigate}>
              Pide presupuesto <span className="bh-cta-arrow"><ArrowIcon /></span>
            </Link>
          </div>

          <button
            type="button"
            className="bh-burger"
            onClick={onMenuToggle}
            aria-label={menuOpen ? 'Cerrar menú' : 'Abrir menú'}
            aria-expanded={menuOpen}
          >
            {menuOpen ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="4" y1="7" x2="20" y2="7" />
                <line x1="4" y1="12" x2="20" y2="12" />
                <line x1="4" y1="17" x2="20" y2="17" />
              </svg>
            )}
          </button>
        </div>
      </header>

      <div className={`bh-mobile${home ? ' bh--home' : ''}${menuOpen ? ' bh-mobile--open' : ''}`}>
        <nav className="bh-mobile-nav">
          {navItems.map((item) =>
            item.submenu ? (
              <Fragment key={item.label}>
                <button
                  ref={mobileProductsTrigger}
                  type="button"
                  className="bh-mobile-link bh-mobile-toggle"
                  aria-expanded={productsOpen}
                  onClick={() => setProductsOpen((open) => !open)}
                >
                  {item.label}
                  <svg className="bh-mobile-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
                <div className={`bh-mobile-sub${productsOpen ? ' is-open' : ''}`}>
                  <div className="bh-mobile-sub-inner">
                    <Link to="/productos" className="bh-mobile-sub-link bh-mobile-all-products" onClick={onNavigate}>
                      Ver todos los productos <ArrowIcon direction="up-right" />
                    </Link>
                    {item.submenu.map((category) => (
                      <MobileCategory key={category.slug} node={category} onNavigate={onNavigate} />
                    ))}
                  </div>
                </div>
              </Fragment>
            ) : (
              <Link key={item.label} to={item.to} className="bh-mobile-link" onClick={onNavigate}>
                {item.label}
              </Link>
            ),
          )}
          <button type="button" className="bh-mobile-link" onClick={onSearchOpen}>
            Buscar productos
          </button>
          <Link to="/presupuesto" className="bh-mobile-link" onClick={onNavigate}>Mi presupuesto {count > 0 && `(${count})`}</Link>
           <a href="tel:+34918707113" className="bh-mobile-link" onClick={() => analytics?.track('click_phone', { location: 'mobile_header' })}>
            Llamar: (34) 91 870 71 13
          </a>
          <Link to="/contacto" className="bh-mobile-cta" onClick={onNavigate}>
            Pide presupuesto <ArrowIcon />
          </Link>
        </nav>
      </div>
    </>
  )
}
