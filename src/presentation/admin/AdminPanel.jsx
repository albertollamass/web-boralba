import { Component, useEffect, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { DAILY_READ_LIMIT, READ_ALERT_AT, useDailyReads } from '../../application/telemetry/usage'
import { useProducts } from '../../application/catalog/ProductsContext'
import { useCategories } from '../../application/catalog/CategoriesContext'
import { useAuth } from '../../application/identity/AuthContext'
import { ROOT } from '../../domain/catalog/categoryTree'
import { generateSlug, productPath } from '../../domain/catalog/slug'
import { fileToDataUrl } from '../utils/images'
import ProductForm from './ProductForm'
import { useSiteSettings } from '../../application/catalog/SiteSettingsContext'
import SeoDashboard from './SeoDashboard'
import { disconnectSearchConsole } from '../../infrastructure/seo/searchConsoleClient.js'
import AnalyticsDashboard from './AnalyticsDashboard.jsx'
import OptimizationDashboard from './OptimizationDashboard.jsx'
import Redirects301 from './Redirects301.jsx'

const emptyProduct = () => ({
  name: '',
  ref: '',
  category: '',
  categories: [],
  price: '',
  unit: '',
  image: '',
  description: '',
  longDescription: '',
  features: '',
  applications: [],
  advantages: [],
  tags: '',
  showTags: false,
  gallery: [],
  icons: '',
  datasheet: '',
  technicalDrawing: '',
  showTechnicalDrawing: false,
  technicalNotice: '',
  technicalInfo: { type: 'generic', general: [], temperatures: [], protections: [], ledBasic: [], ledDimensions: [], profileFinishes: [], profileDimensions: [], codes: [] },
  variants: [],
  specs: [],
  includedItems: [],
  accessoriesCompatible: [],
  applicationExample: { image: '', title: '', description: '', spaceType: '', inspiration: false },
  compatibleProducts: [],
  similarProductIds: [],
  documents: [],
  featured: false,
  outlet: false,
})

function firstSeoIssueField(product) {
  if (!product) return ''
  if (product.image && !product.imageAlt) return 'imageAlt'
  const galleryIndex = (product.gallery || []).findIndex((image) => image?.src && !image.alt && !image.decorative && image.category !== 'Decorativa')
  if (galleryIndex >= 0) return `galleryAlt-${galleryIndex}`
  if (!product.seo?.title) return 'title'
  if (!product.seo?.description) return 'description'
  return ''
}

export default function AdminPanel({ telemetry, documentStorage }) {
  const { products, addProduct, updateProduct, deleteProduct, resetProducts, syncStatus, cloudEnabled } =
    useProducts()
  const categoriesCtx = useCategories()
  const { user, isAdmin, signOut } = useAuth()
  const { settings, updateSettings } = useSiteSettings()
  const [searchParams, setSearchParams] = useSearchParams()
  const [view, setView] = useState(() => searchParams.get('vista') || 'products')
  const [editing, setEditing] = useState(null)
  const [creating, setCreating] = useState(false)
  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState('')
  const [catForm, setCatForm] = useState({ open: false, editing: null })
  const requestedField = searchParams.get('campo') || ''
  const returnView = searchParams.get('volver') || 'products'
  const editProductId = searchParams.get('editar')
  const editProduct = products.find((item) => item.id === editProductId)
  const inferredField = requestedField || firstSeoIssueField(editProduct)
  const focusField = inferredField.startsWith('gallery-') ? `galleryAlt-${inferredField.slice(8)}` : inferredField
  const seoTargetId = searchParams.get('seoEditar')
  const automaticSeoTarget = editProductId && !requestedField && inferredField && ['title', 'description'].includes(inferredField) ? { id: editProductId, field: inferredField } : null
  const automaticSeoTargetId = automaticSeoTarget?.id || ''
  const seoTarget = seoTargetId ? { id: seoTargetId, field: searchParams.get('seoCampo') || 'title' } : automaticSeoTarget
  // Cuota diaria de la base de datos: muestra el consumo para anticiparse al corte.
  const dailyReads = useDailyReads(telemetry)
  const deployment = useDeploymentHealth()

  useEffect(() => {
    const requestedView = searchParams.get('vista')
    if (requestedView && ['products', 'categorias', 'configuracion', 'seo', 'redirects', 'analytics', 'optimization'].includes(requestedView) && !editProductId && !seoTargetId) setView(requestedView)
    if (seoTargetId || automaticSeoTargetId) {
      setView('seo')
      return
    }
    const productId = editProductId
    if (!productId || !products.length) return
    const product = products.find((item) => item.id === productId)
    if (!product) return
    setEditing(product)
    setCreating(false)
    setView('products')
  }, [products, searchParams, seoTargetId, automaticSeoTargetId, editProductId])

  if (!user) return <Navigate to="/admin/login" replace />
  if (!isAdmin) return <Navigate to="/" replace />

  const filtered = products.filter((p) => {
    const matchSearch =
      !search ||
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.ref || '').toLowerCase().includes(search.toLowerCase())
    const matchCat = !catFilter || p.category === catFilter
    return matchSearch && matchCat
  })

  const catName = (slug) =>
    categoriesCtx.getCategoryPathLabel ? categoriesCtx.getCategoryPathLabel(slug) : slug

  const handleSubmit = (data) => {
    if (editing) {
      updateProduct(editing.id, data)
    } else {
      addProduct(data)
    }
    setEditing(null)
    setCreating(false)
    setView(returnView)
    setSearchParams({}, { replace: true })
  }

  const openNewCategory = () => setCatForm({ open: true, editing: null })
  const openEditCategory = (cat) => setCatForm({ open: true, editing: cat })
  const closeCatForm = () => setCatForm({ open: false, editing: null })

  return (
    <div className="admin-layout">
      <div className="admin-bar">
        <div className="container">
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <Link to="/">
              <strong>◄ Boralba</strong>
            </Link>
            <span style={{ opacity: 0.8, fontSize: '0.85rem' }}>Panel de administración</span>
          </div>
          <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
             <button className="btn btn-ghost btn-sm" onClick={() => { disconnectSearchConsole(); signOut() }}>
              Salir
            </button>
          </div>
        </div>
      </div>

      <div className="container" style={{ padding: '28px 20px' }}>
        <DeploymentHealthBanner deployment={deployment} />
        <div className="admin-tabs">
          <button className={view === 'products' ? 'active' : ''} onClick={() => setView('products')}>
            Productos
          </button>
          <button
            className={view === 'categorias' ? 'active' : ''}
            onClick={() => setView('categorias')}
          >
            Categorías
          </button>
          <button className={view === 'configuracion' ? 'active' : ''} onClick={() => setView('configuracion')}>Configuración general</button>
          <button className={view === 'seo' ? 'active' : ''} onClick={() => setView('seo')}>SEO y posicionamiento</button>
          <button type="button" data-analytics-tab="ga4" className={view === 'analytics' ? 'active' : ''} onClick={() => setView('analytics')}>Analítica web</button>
          <button type="button" className={view === 'optimization' ? 'active' : ''} onClick={() => setView('optimization')}>Asistente de mejora web</button>
        </div>

          {view === 'seo' || view === 'redirects' ? <><div className="admin-tabs"><button className={view === 'seo' ? 'active' : ''} onClick={() => setView('seo')}>Resumen SEO</button><button className={view === 'redirects' ? 'active' : ''} onClick={() => setView('redirects')}>Redirecciones 301</button></div>{view === 'redirects' ? <Redirects301 products={products} categories={categoriesCtx.categories || []} /> : <SeoDashboardBoundary target={seoTarget} />}</> : view === 'analytics' ? <AnalyticsDashboard products={products} categoryLabel={catName} /> : view === 'optimization' ? <OptimizationDashboard /> : view === 'configuracion' ? <SettingsView settings={settings} onSave={updateSettings} /> : view === 'categorias' ? (
          catForm.open ? (
            <CategoryForm
              initial={catForm.editing}
              ctx={categoriesCtx}
              onCancel={closeCatForm}
              onSaved={closeCatForm}
            />
          ) : (
            <CategoriesView ctx={categoriesCtx} onNew={openNewCategory} onEdit={openEditCategory} />
          )
        ) : creating || editing ? (
          <div>
            <h2 style={{ marginBottom: 16 }}>{editing ? 'Editar producto' : 'Nuevo producto'}</h2>
              <ProductForm
              initial={editing || emptyProduct()}
              allProducts={products}
               documentStorage={documentStorage}
               focusField={focusField}
              onSubmit={handleSubmit}
              onCancel={() => {
                setEditing(null)
                 setCreating(false)
                 setView(returnView)
                 setSearchParams({}, { replace: true })
              }}
            />
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
              <div>
                <h2 style={{ margin: 0 }}>Productos</h2>
                <span className="muted" style={{ fontSize: '0.88rem' }}>
                  {products.length} en total · {filtered.length} mostrados
                  {dailyReads != null && (
                    <> · <span style={dailyReads >= READ_ALERT_AT ? { color: '#b00', fontWeight: 700 } : undefined}>
                      {dailyReads.toLocaleString('es')} / {DAILY_READ_LIMIT.toLocaleString('es')} lecturas hoy
                    </span></>
                  )}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                {cloudEnabled && (
                  <span
                    className={`sync-badge sync-${syncStatus === 'cache' ? 'cloud' : syncStatus}`}
                    title={
                      syncStatus === 'cloud'
                        ? 'Los productos se guardan en Firebase'
                        : syncStatus === 'cache'
                          ? 'Mostrando copia local (se actualiza sola cada 30 min)'
                          : syncStatus === 'error'
                            ? 'Error guardando en la nube'
                            : 'Cargando productos de la nube…'
                    }
                  >
                    {syncStatus === 'cloud'
                      ? '☁ En la nube'
                      : syncStatus === 'cache'
                        ? '◔ En caché local'
                        : syncStatus === 'error'
                          ? '⚠ Error de sincronización'
                          : '⏳ Cargando…'}
                  </span>
                )}
                <button
                  className="btn btn-outline btn-sm"
                  onClick={() => {
                    if (confirm('¿Vaciar el catálogo? Se eliminarán todos los productos de la nube.')) {
                      resetProducts()
                    }
                  }}
                >
                  Vaciar catálogo
                </button>
                <button className="btn btn-primary btn-sm" onClick={() => setCreating(true)}>
                  + Nuevo producto
                </button>
              </div>
            </div>

            <div className="filter-row">
              <input
                placeholder="Buscar por nombre o referencia..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
                <option value="">Todas las categorías</option>
                {[...new Set(products.map((p) => p.category))].map((slug) => (
                  <option key={slug} value={slug}>
                    {catName(slug)}
                  </option>
                ))}
              </select>
            </div>

            {filtered.length === 0 ? (
              <div className="empty-state">
                <h3>No hay productos que coincidan</h3>
                <p>Añade productos nuevos o cambia los filtros de búsqueda.</p>
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Imagen</th>
                      <th>Producto</th>
                      <th>Categoría</th>
                      <th>Precio</th>
                      <th>Etiquetas</th>
                      <th>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <img src={p.image || 'images/placeholder.svg'} alt={p.name} />
                        </td>
                        <td>
                          <strong>{p.name}</strong>
                          <small className="admin-table-subtext">{p.ref || 'Sin referencia'}</small>
                          {p.description && <div className="ref">{p.description.slice(0, 60)}...</div>}
                        </td>
                        <td>{catName(p.category)}</td>
                        <td>
                          {p.price != null ? `${p.price.toLocaleString('es-ES')} €` : '—'}
                        </td>
                        <td>
                          {p.outlet && <span className="badge badge-outlet">Outlet</span>}{' '}
                          {p.featured && <span className="badge badge-featured">Destacado</span>}
                        </td>
                        <td>
                          <div className="actions">
                            <button
                              className="btn-edit"
                              onClick={() => {
                                setEditing(p)
                                setCreating(false)
                              }}
                            >
                              Editar
                            </button>
                            <Link className="btn-edit" to={productPath(p)} target="_blank" rel="noreferrer">
                              Ver ficha
                            </Link>
                            <button
                              className="btn-del"
                              onClick={() => {
                                if (confirm(`¿Eliminar "${p.name}"?`)) deleteProduct(p.id)
                              }}
                            >
                              Eliminar
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

class SeoDashboardBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  render() {
    if (this.state.error) {
      return <section className="seo-section-placeholder"><h3>No se pudo cargar el panel SEO</h3><p className="seo-inline-error">{this.state.error.message || 'Error desconocido de la aplicación.'}</p><p>Recarga la página. Si el problema continúa, copia este mensaje para poder corregir la causa exacta.</p></section>
    }
    return <SeoDashboard target={this.props.target} />
  }
}

function useDeploymentHealth() {
  const [deployment, setDeployment] = useState({ status: 'loading', data: null })
  useEffect(() => {
    let cancelled = false
    fetch(`${import.meta.env.BASE_URL}deployment-status.json?ts=${Date.now()}`, { cache: 'no-store' })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json()
      })
      .then((data) => { if (!cancelled) setDeployment({ status: 'ok', data, checkedAt: Date.now() }) })
      .catch(() => { if (!cancelled) setDeployment({ status: 'error', data: null }) })
    return () => { cancelled = true }
  }, [])
  return deployment
}

function DeploymentHealthBanner({ deployment }) {
  if (deployment.status === 'loading') return null
  const lastUpdate = deployment.data?.lastSuccessfulDeployment ? new Date(deployment.data.lastSuccessfulDeployment) : null
  const stale = !lastUpdate || Number.isNaN(lastUpdate.getTime()) || deployment.checkedAt - lastUpdate.getTime() > 30 * 60 * 1000
  const failed = deployment.status === 'error' || stale
  return <div className={`admin-deployment-health${failed ? ' is-warning' : ''}`} role={failed ? 'alert' : 'status'}>
    <strong>{failed ? '⚠ Publicación automática pendiente o con problemas' : '✓ Publicación automática activa'}</strong>
    <span>{lastUpdate ? `Última actualización correcta: ${lastUpdate.toLocaleString('es-ES')}` : 'No se ha podido consultar la última actualización correcta.'}</span>
    {deployment.data?.commit && <small>Build: {deployment.data.commit.slice(0, 7)}</small>}
  </div>
}

function SettingsView({ settings, onSave }) {
  const [form, setForm] = useState(settings)
  const [synonyms, setSynonyms] = useState(() => (settings.searchSynonyms || []).map((synonym) => ({ ...synonym, terms: [...(synonym.terms || [])], values: [...(synonym.values || [])] })))
  const updateSynonym = (index, key, value) => setSynonyms((current) => current.map((synonym, i) => i === index ? { ...synonym, [key]: value } : synonym))
  const updateSynonymList = (index, key, value) => updateSynonym(index, key, value.split(',').map((item) => item.trim()).filter(Boolean))
  return <form className="form admin-form-section" onSubmit={(event) => { event.preventDefault(); onSave({ ...form, searchSynonyms: synonyms.filter((synonym) => synonym.terms.length && synonym.values.length) }); alert('Configuración guardada.') }}><h2>Configuración general</h2><p className="admin-help">Estos datos se reutilizan en el asesoramiento técnico y no se guardan por producto.</p><label>Teléfono<input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label><label>Correo electrónico<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label><label>Horario<input value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value })} /></label><div className="admin-synonyms"><h3>Sinónimos controlados del buscador</h3><p className="admin-help">Solo amplían la búsqueda cuando el producto contiene realmente los valores indicados. No añadas características que el producto no tenga.</p>{synonyms.map((synonym, index) => <div className="admin-synonym-row" key={index}><input value={synonym.terms.join(', ')} onChange={(e) => updateSynonymList(index, 'terms', e.target.value)} placeholder="Términos: cálida, cálido" /><select value={synonym.field || 'all'} onChange={(e) => updateSynonym(index, 'field', e.target.value)}><option value="all">Cualquier campo</option><option value="temperature">Temperatura</option><option value="ip">Protección IP</option><option value="application">Aplicación</option><option value="technical">Datos técnicos</option><option value="category">Categoría</option></select><input value={synonym.values.join(', ')} onChange={(e) => updateSynonymList(index, 'values', e.target.value)} placeholder="Valores reales: 2700K, 3000K" /><button type="button" className="btn btn-danger btn-sm" onClick={() => setSynonyms((current) => current.filter((_, i) => i !== index))}>Eliminar</button></div>)}<button type="button" className="btn btn-ghost btn-sm" onClick={() => setSynonyms((current) => [...current, { terms: [], field: 'all', values: [] }])}>+ Añadir sinónimo</button></div><button className="btn btn-primary" type="submit">Guardar configuración</button></form>
}

function CategoriesView({ ctx, onNew, onEdit }) {
  const { categories, getChildren, getCategoryPathLabel, deleteCategory } = ctx
  const { products } = useProducts()

  const countByCat = products.reduce((acc, p) => {
    acc[p.category] = (acc[p.category] || 0) + 1
    return acc
  }, {})

  const tree = getChildren(ROOT.slug)

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 18,
        }}
      >
        <div>
          <h2 style={{ margin: 0 }}>Categorías</h2>
          <span className="muted" style={{ fontSize: '0.88rem' }}>
            {categories.length} en total · se guardan en Supabase
          </span>
        </div>
        <button className="btn btn-primary btn-sm" onClick={onNew}>
          + Nueva categoría
        </button>
      </div>

      {tree.length === 0 ? (
        <div className="empty-state">
          <h3>Aún no hay categorías</h3>
          <p>
            Crea la primera categoría y después asigna productos a ella desde el formulario de
            producto.
          </p>
          <button className="btn btn-primary" onClick={onNew}>
            Crear categoría
          </button>
        </div>
      ) : (
        <CategoryList
          nodes={tree}
          getChildren={getChildren}
          getCategoryPathLabel={getCategoryPathLabel}
          countByCat={countByCat}
          onEdit={onEdit}
          onDelete={deleteCategory}
        />
      )}
    </div>
  )
}

function CategoryList({ nodes, getChildren, getCategoryPathLabel, countByCat, onEdit, onDelete }) {
  return (
    <div className="admin-table-scroll"><table className="admin-table">
      <thead>
        <tr>
          <th>Categoría</th>
          <th>Ruta</th>
          <th>Subcategorías</th>
          <th>Productos</th>
          <th>Inicio</th>
          <th>Acciones</th>
        </tr>
      </thead>
      <tbody>
        {nodes.map((node) => (
          <NodeRow
            key={node.slug}
            node={node}
            depth={0}
            getChildren={getChildren}
            getCategoryPathLabel={getCategoryPathLabel}
            countByCat={countByCat}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        ))}
      </tbody>
    </table></div>
  )
}

function NodeRow({ node, depth, getChildren, getCategoryPathLabel, countByCat, onEdit, onDelete }) {
  const children = getChildren(node.slug)
  const total = (countByCat[node.slug] || 0) + totalDescendants(children, countByCat, getChildren)

  return (
    <>
      <tr>
        <td style={depth > 0 ? { paddingLeft: 32 + depth * 24 } : undefined}>
          <strong>{node.name}</strong>
        </td>
        <td>
          <span className="muted" style={{ fontSize: '0.84rem' }}>
            {getCategoryPathLabel(node.slug)}
          </span>
        </td>
        <td>{children.length}</td>
        <td>{total || '—'}</td>
        <td>{node.showInHome ? `✓${node.homeOrder ?? ''}` : '—'}</td>
        <td>
          <div className="actions">
            <button className="btn-edit" onClick={() => onEdit(node)}>
              Editar
            </button>
            <button
              className="btn-del"
              onClick={() => {
                if (confirm(`¿Eliminar la categoría "${node.name}"?`)) onDelete(node.slug)
              }}
            >
              Eliminar
            </button>
          </div>
        </td>
      </tr>
      {children.map((child) => (
        <NodeRow
          key={child.slug}
          node={child}
          depth={depth + 1}
          getChildren={getChildren}
          getCategoryPathLabel={getCategoryPathLabel}
          countByCat={countByCat}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ))}
    </>
  )
}

const totalDescendants = (cats, countBy, getChildren) =>
  cats.reduce(
    (acc, c) =>
      acc + (countBy[c.slug] || 0) + totalDescendants(getChildren(c.slug), countBy, getChildren),
    0,
  )

function CategoryForm({ initial, ctx, onCancel, onSaved }) {
  const { addCategory, updateCategory, categories, getChildren, getDescendantSlugs } = ctx
  const [form, setForm] = useState(() => ({
    name: initial?.name || '',
    tagline: initial?.tagline || '',
    description: initial?.description || '',
    image: initial?.image || '',
    parent: initial && initial.parent !== ROOT.slug ? initial.parent : '',
    showInHome: Boolean(initial?.showInHome),
    homeOrder: initial?.homeOrder ?? '',
  }))
  const [fileKey, setFileKey] = useState(0)
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const isEdit = Boolean(initial)
  const originalSlug = initial?.slug

  const excluded = isEdit ? new Set(getDescendantSlugs(originalSlug)) : new Set()
  const catOptions = []
  const collectOptions = (slug, depth) => {
    getChildren(slug).forEach((child) => {
      if (!excluded.has(child.slug)) {
        catOptions.push({ slug: child.slug, name: child.name, depth })
      }
      collectOptions(child.slug, depth + 1)
    })
  }
  collectOptions(ROOT.slug, 0)

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const handleImage = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const dataUrl = await fileToDataUrl(file)
      setForm((f) => ({ ...f, image: dataUrl }))
    } catch {
      alert('No se pudo procesar la imagen.')
    } finally {
      setUploading(false)
      setFileKey((k) => k + 1)
    }
  }

  const submit = async (e) => {
    e.preventDefault()
    if (saving) return
    if (!form.name.trim()) {
      alert('El nombre es obligatorio.')
      return
    }
    const slug = (initial?.slug || generateSlug(form.name)).toLowerCase()
    if (!isEdit && categories.some((c) => c.slug === slug)) {
      alert('Ya existe una categoría con ese slug.')
      return
    }
    const payload = {
      slug,
      name: form.name.trim(),
      tagline: form.tagline.trim() || '',
      description: form.description.trim() || '',
      image: form.image || 'images/placeholder.svg',
      parent: form.parent || ROOT.slug,
      showInHome: Boolean(form.showInHome),
      homeOrder: form.homeOrder === '' || form.homeOrder == null ? null : Number(form.homeOrder),
    }
    setSaving(true)
    try {
      if (isEdit) {
        await updateCategory(originalSlug, payload)
      } else {
        await addCategory(payload)
      }
      onSaved()
    } catch {
      alert('No se pudo guardar en la nube. Revisa tu conexión o los permisos de Firebase.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="form" onSubmit={submit}>
      <h2 style={{ marginBottom: 16 }}>{isEdit ? 'Editar categoría' : 'Nueva categoría'}</h2>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <div>
          <label>Nombre *</label>
          <input value={form.name} onChange={set('name')} required />
        </div>
        <div>
          <label>Categoría padre</label>
          <select value={form.parent} onChange={set('parent')}>
            <option value="">{ROOT.name}</option>
            {catOptions.map((opt) => (
              <option key={opt.slug} value={opt.slug}>
                {'\u00A0'.repeat(opt.depth * 2)}
                {opt.name}
              </option>
            ))}
          </select>
          <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
            Mete la categoría dentro de otra si es una subcategoría.
          </span>
        </div>
      </div>

      <div>
        <label>Tagline (frase corta)</label>
        <input value={form.tagline} onChange={set('tagline')} />
      </div>

      <div>
        <label>Descripción</label>
        <textarea value={form.description} onChange={set('description')} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={Boolean(form.showInHome)}
              onChange={(e) => setForm((f) => ({ ...f, showInHome: e.target.checked }))}
              style={{ width: 'auto' }}
            />
            Mostrar en el carrusel de inicio
          </label>
          <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
            Si ninguna está marcada, se muestran las categorías principales.
          </span>
        </div>
        <div>
          <label>Orden en inicio</label>
          <input
            type="number"
            min="1"
            value={form.homeOrder}
            onChange={set('homeOrder')}
            placeholder="1, 2, 3…"
          />
        </div>
      </div>

      <div>
        <label>Imagen</label>
        <input
          type="file"
          accept="image/*"
          key={fileKey}
          onChange={handleImage}
          style={{ padding: 8 }}
        />
        <input
          value={form.image?.startsWith('data:') ? '' : form.image}
          onChange={set('image')}
          placeholder="o pega una URL: images/xxx.jpg o https://..."
          style={{ marginTop: 8 }}
        />
        {uploading && (
          <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>
            Procesando imagen...
          </span>
        )}
        {form.image && (
          <div style={{ marginTop: 8 }}>
            <img
              src={form.image}
              alt="Vista previa"
              style={{ width: 180, aspectRatio: '4/3', objectFit: 'cover', borderRadius: 8 }}
            />
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: 10 }}>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Crear categoría'}
        </button>
        <button type="button" className="btn btn-outline" onClick={onCancel} disabled={saving}>
          Cancelar
        </button>
      </div>
    </form>
  )
}


