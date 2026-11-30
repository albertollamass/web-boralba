import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useSearchParams } from 'react-router-dom'
import { useProducts } from '../../application/catalog/ProductsContext'
import ProductCard from '../components/ProductCard'
import Seo from '../components/Seo'
import { searchProducts } from '../../domain/search/search'

export default function Buscar({ analytics }) {
  const { products } = useProducts()
  const [searchParams, setSearchParams] = useSearchParams()
  const [query, setQuery] = useState(searchParams.get('q') || '')

  const results = useMemo(() => searchProducts(products, query), [products, query])
  const trackSearch = (value, count) => {
    const term = value.trim().slice(0, 80)
    if (term.length > 1) analytics?.track('search', { search_term: term, results_count: count })
  }
  const hasQuery = query.trim().length > 0

  return (
    <>
      <Seo
        title="Buscador de productos LED"
        description="Busca luminarias y componentes LED por referencia, potencia o característica en el catálogo Boralba."
        path="/buscar"
        noindex
      />
      <div className="page-header">
        <div className="container">
          <div className="breadcrumb">
            <Link to="/">Home</Link>
            <span>/</span>
            <span>Buscar</span>
          </div>
          <h1>Buscador de productos</h1>
          <p>
            Busca por descripción, código de referencia o potencia (p. ej. <strong>50W</strong>).
          </p>
        </div>
      </div>

      <div className="container section" style={{ paddingTop: 0 }}>
        <div className="search-box">
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <input
            type="text"
            value={query}
              onChange={(e) => { const value = e.target.value; setQuery(value); setSearchParams(value ? { q: value } : {}) }}
              onKeyDown={(e) => { if (e.key === 'Enter') trackSearch(e.currentTarget.value, searchProducts(products, e.currentTarget.value).length) }}
            placeholder="Introduce descripción, código o potencia (ej: 50W, DL-15W, panel led…)"
            autoFocus
          />
          {query && (
            <button className="search-clear" onClick={() => { setQuery(''); setSearchParams({}) }} aria-label="Borrar búsqueda">
              ✕
            </button>
          )}
        </div>

        {hasQuery && (
          <p className="search-meta">
            {results.length === 0
              ? 'Sin resultados para tu búsqueda.'
              : `${results.length} producto${results.length === 1 ? '' : 's'} encontrado${results.length === 1 ? '' : 's'}`}
          </p>
        )}

        {hasQuery && results.length === 0 && (
          <div className="empty-state">
            <h3>No hemos encontrado nada</h3>
            <p>
              Prueba con otro término: una potencia como <strong>50W</strong>, un código como{' '}
              <strong>DL-15W</strong>, o una descripción como <strong>panel led</strong>.
            </p>
            <Link to="/productos" className="btn btn-primary">
              Ver todo el catálogo
            </Link>
          </div>
        )}

        {results.length > 0 && (
          <div className="grid grid-4">
            {results.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}

        {!hasQuery && (
          <div className="empty-state">
            <h3>¿Qué estás buscando?</h3>
            <p>
              Puedes buscar por <strong>descripción</strong> (ej. "tira led"), por{' '}
              <strong>código de referencia</strong> (ej. "DL-15W") o por{' '}
              <strong>potencia</strong> (ej. "50W").
            </p>
          </div>
        )}
      </div>
    </>
  )
}
