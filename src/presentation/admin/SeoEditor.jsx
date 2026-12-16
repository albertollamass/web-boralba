import { useEffect, useMemo, useState } from 'react'
import { PROJECTS } from '../../domain/showcase/proyectos.js'
import { seoDraftRepository } from '../../infrastructure/seo/seoDraftRepository.js'
import { useProducts } from '../../application/catalog/ProductsContext'
import { useCategories } from '../../application/catalog/CategoriesContext'
import { productPath } from '../../domain/catalog/slug'
import { buildSeoProposals, findSeoDuplicates, hasSeoSourceChanged, seoSourceFingerprint, verifySeoHtml } from '../../domain/site/seoOptimization.js'

const PAGES = [['home', '/', 'Página principal'], ['productos', '/productos', 'Catálogo de productos'], ['proyectos', '/proyectos', 'Listado de proyectos'], ['servicios', '/servicios', 'Servicios'], ['empresa', '/empresa', 'Empresa'], ['contacto', '/contacto', 'Contacto'], ['disena-tu-luminaria', '/disena-tu-luminaria', 'Diseña tu luminaria'], ['outlet', '/outlet', 'Outlet']]
export const emptyFields = (entity = {}) => ({ title: entity.seo?.title || entity.seoTitle || '', description: entity.seo?.description || entity.seoDescription || '', h1: entity.seo?.h1 || '', focusKeyword: entity.seo?.focusKeyword || '', secondaryKeywords: (entity.seo?.secondaryKeywords || []).join(', '), content: entity.seo?.content || '', canonical: entity.seo?.canonical || '', noindex: Boolean(entity.seo?.noindex ?? entity.noindex), imageAlt: entity.imageAlt || '' })
export const normalizeFields = (entity, draftFields = {}) => {
  const current = emptyFields(entity)
  const fields = { ...current, ...draftFields }
  for (const key of ['title', 'description', 'h1', 'focusKeyword', 'content', 'canonical', 'imageAlt']) {
    if (current[key]) fields[key] = current[key]
  }
  return { ...fields, secondaryKeywords: Array.isArray(fields.secondaryKeywords) ? fields.secondaryKeywords.join(', ') : String(fields.secondaryKeywords || '') }
}
const clean = (value) => String(value || '').replace(/\s+/g, ' ').trim()
const entityPath = (type, entity) => type === 'product' ? productPath(entity) : type === 'category' ? `/categoria/${entity.slug}` : entity.path || `/proyectos/${entity.category || ''}/${entity.slug || entity.id}`
const storedProposals = (draft) => Array.isArray(draft?.proposals)
  ? draft.proposals.map((proposal) => ({ ...proposal, decision: draft?.proposalDecisions?.[proposal.key]?.decision || 'pending' }))
  : []
const OPTIMIZED_STATUSES = ['no-improvements', 'published-web', 'published-verified', 'pending-google']
// Firestore no debe recibir cientos de transacciones a la vez: se procesan por tandas
// para que el análisis no se corte en catálogos grandes.
const runPool = async (items, limit, worker) => {
  const results = new Array(items.length)
  let index = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = index
      index += 1
      results[current] = await worker(items[current], current)
    }
  })
  await Promise.all(runners)
  return results
}
// Un borrador solo cuenta como analizado en este asistente si guarda la marca `analysedAt`.
// Los borradores creados desde Auditoría y mejoras no la tienen y deben poder analizarse.
// Los análisis antiguos sin propuestas guardadas también se consideran pendientes para no quedarse bloqueados.
const optimizationState = (draft) => {
  if (!draft?.analysedAt) return 'notAnalyzed'
  if (draft.status === 'proposal-pending' && !storedProposals(draft).length) return 'notAnalyzed'
  return OPTIMIZED_STATUSES.includes(draft.status) ? 'optimized' : 'needsWork'
}

export function analyseEntity(type, entity, fields = emptyFields(entity), searchRows = [], categoryLabel = '', categoryProducts = [], duplicateFields = [], comparisonEntities = []) {
  const resolvedCategory = categoryLabel || (type === 'product' ? clean(entity.categoryName || entity.categoryPath || entity.category) : '')
  if (!['product', 'category'].includes(type)) {
    const name = clean(entity.name || entity.title)
    if (!name) return []
    return [
      ...(!fields.title ? [{ key: 'title', label: 'Título SEO', current: '(sin título específico)', recommended: `${name} | Boralba Lighting`, reason: 'Utiliza el nombre editorial existente, sin añadir información técnica.', benefit: 'Identifica la página en los resultados de búsqueda.' }] : []),
      ...(!fields.description && clean(entity.description || entity.tagline) ? [{ key: 'description', label: 'Metadescripción', current: '(sin descripción específica)', recommended: clean(entity.description || entity.tagline).slice(0, 160), reason: 'Se basa en el contenido editorial guardado.', benefit: 'Resume el contenido para ayudar a valorar la visita.' }] : []),
    ]
  }
  return buildSeoProposals({ type, entity, fields, categoryLabel: resolvedCategory, categoryProducts, duplicateFields, comparisonEntities })
}

const STATUS_LABELS = { 'not-analyzed': 'Sin analizar', 'no-improvements': 'Sin cambios recomendados', 'proposal-pending': 'Propuesta pendiente de revisión', 'proposal-approved': 'Aprobada; pendiente de aplicación', rejected: 'Propuesta rechazada', 'draft-saved': 'Guardado como borrador', publishing: 'Guardando en Firebase', 'published-web': 'Reflejado en la web pública', 'pending-google': 'Web publicada; pendiente de Google', 'published-verified': 'Reflejado en la web pública', 'pending-deployment': 'Guardado en Firebase; web pendiente de despliegue', 'publish-error': 'Error al guardar' }
const statusText = (status) => STATUS_LABELS[status] || STATUS_LABELS['not-analyzed']
const publicCheck = async (type, entity, fields) => {
  if (type !== 'product' && type !== 'category') return { verified: false, reason: 'Este contenido necesita un despliegue editorial.' }
  try {
    const response = await fetch(`${entityPath(type, entity)}?seo_verification=${Date.now()}`, { cache: 'no-store' })
    const html = await response.text()
    const check = verifySeoHtml(html, fields)
    const verified = response.ok && check.verified
    const reason = verified ? 'Título y metadescripción aprobados aparecen en el HTML público generado.' : response.ok ? 'La respuesta existe, pero falta comprobar el título o la metadescripción aprobados en el HTML público.' : `La página respondió con ${response.status}.`
    return { ...check, verified, reason, httpStatus: response.status }
  } catch { return { verified: false, reason: 'No se pudo comprobar el HTML público desde este navegador.' } }
}

export default function SeoEditor({ initialType = 'product', initialId = '', searchRows = [] }) {
  const { products, updateProduct } = useProducts()
  const { categories, getCategoryPathLabel, updateCategory } = useCategories()
  const [type, setType] = useState(initialType)
  const [selectedId, setSelectedId] = useState(initialId)
  const [family, setFamily] = useState('all')
  const [search, setSearch] = useState('')
  const [analyses, setAnalyses] = useState([])
  const [selected, setSelected] = useState([])
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [persistedDrafts, setPersistedDrafts] = useState([])
  const [publicationResults, setPublicationResults] = useState([])
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [batchSize, setBatchSize] = useState(25)
  const [batchOffset, setBatchOffset] = useState(0)
  const [issueFilter, setIssueFilter] = useState('all')

  const targets = useMemo(() => type === 'product' ? products.map((item) => ({ id: item.id, label: `${item.name}${item.ref ? ` · Ref. ${item.ref}` : ''}`, entity: item, publicUrl: `https://boralba.es${productPath(item)}` })) : type === 'category' ? categories.map((item) => ({ id: item.slug, label: getCategoryPathLabel(item.slug), entity: item, publicUrl: `https://boralba.es/categoria/${item.slug}/` })) : type === 'page' ? PAGES.map(([id, path, label]) => ({ id, label: `${label} · ${path}`, entity: { name: label, path }, publicUrl: `https://boralba.es${path}` })) : PROJECTS.map((item) => ({ id: item.slug, label: `${item.name} · /proyectos/${item.category}/${item.slug}`, entity: item, publicUrl: `https://boralba.es/proyectos/${item.category}/${item.slug}/` })), [categories, getCategoryPathLabel, products, type])
  const families = useMemo(() => [...new Set(products.map((item) => (getCategoryPathLabel(item.category) || '').split(' › ')[0]).filter(Boolean))].sort(), [getCategoryPathLabel, products])
  const familySlugs = useMemo(() => {
    if (family === 'all' || type !== 'product') return null
    const rootSlug = categories.find((category) => getCategoryPathLabel(category.slug) === family)?.slug
    return rootSlug ? new Set([rootSlug, ...categories.filter((category) => getCategoryPathLabel(category.slug).startsWith(`${family} › `)).map((category) => category.slug)]) : new Set()
  }, [categories, family, getCategoryPathLabel, type])
  const duplicateIndex = useMemo(() => {
    const groups = findSeoDuplicates(targets.map((item) => ({ ...item, fields: normalizeFields(item.entity) })))
    const byId = new Map()
    groups.forEach((group) => group.ids.forEach((id) => byId.set(id, [...(byId.get(id) || []), group.field])))
    return { groups, byId }
  }, [targets])
  const issuesFor = (item) => {
    const fields = normalizeFields(item.entity)
    const manual = item.entity.seo?.manualFields || item.entity.seoManualFields || []
    const missing = !fields.title || !fields.description
    const duplicates = duplicateIndex.byId.get(item.id) || []
    const categoryLabel = type === 'product' ? getCategoryPathLabel(item.entity.category) : type === 'category' ? getCategoryPathLabel(item.entity.slug) : ''
    const peers = targets.filter((other) => other.id !== item.id && duplicates.some((field) => {
      const otherValue = normalizeFields(other.entity)[field]
      return otherValue && otherValue.trim().toLocaleLowerCase('es') === fields[field]?.trim().toLocaleLowerCase('es')
    })).map((other) => other.entity)
    const proposals = analyseEntity(type, item.entity, fields, [], categoryLabel, [], duplicates, peers)
    const quality = proposals.some((proposal) => proposal.current && !proposal.current.startsWith('(sin '))
    const issues = []
    if (missing) issues.push('empty')
    if (duplicates.length) issues.push('duplicate')
    if (quality) issues.push('improvable')
    if (manual.includes('title') || manual.includes('description')) issues.push('manual')
    if (!issues.length) issues.push('optimized')
    return issues
  }
  const searchedTargets = targets.filter((item) => item.label.toLowerCase().includes(search.toLowerCase()) && (!familySlugs || issueFilter !== 'all' || familySlugs.has(item.entity.category)))
  const filtered = searchedTargets.filter((item) => issueFilter === 'all' || issuesFor(item).includes(issueFilter))
  const selection = selectedId ? filtered.filter((item) => item.id === selectedId) : filtered.slice(batchOffset, batchOffset + batchSize)
  const analysedCount = analyses.length
  const needingWork = analyses.filter((item) => item.proposals.length).length
  const currentStatus = (item) => {
    const accepted = item.proposals.filter((proposal) => proposal.decision === 'accepted').length
    if (accepted) return 'proposal-approved'
    if (item.proposals.length && item.proposals.every((proposal) => proposal.decision === 'rejected')) return 'rejected'
    return item.draft?.status || (item.proposals.length ? 'proposal-pending' : 'no-improvements')
  }
  const draftById = useMemo(() => new Map(persistedDrafts.map((draft) => [draft.entityId, draft])), [persistedDrafts])
  const tally = (items) => items.reduce((counts, item) => {
    issuesFor(item).forEach((issue) => { counts[issue] += 1 })
    if (optimizationState(draftById.get(item.id)) === 'notAnalyzed') counts.notAnalyzed += 1
    return counts
  }, { optimized: 0, empty: 0, duplicate: 0, improvable: 0, manual: 0, notAnalyzed: 0 })
  const statusCounts = tally(targets)
  const selectionCounts = tally(selection)
  const sourcePath = (item) => type === 'category' ? getCategoryPathLabel(item.entity.slug) : type === 'product' ? getCategoryPathLabel(item.entity.category) : ''
  const pendingSelection = selection.filter((item) => optimizationState(draftById.get(item.id)) === 'notAnalyzed' || hasSeoSourceChanged(item.entity, draftById.get(item.id), sourcePath(item)))
  const duplicateWarnings = useMemo(() => {
    const reviewed = new Map(analyses.map((item) => [item.id, item]))
    return findSeoDuplicates(targets.map((item) => {
      const current = reviewed.get(item.id)
      const draft = draftById.get(item.id)
      return {
        ...item,
        fields: current?.fields || normalizeFields(item.entity, draft?.fields || {}),
        proposals: current?.proposals || storedProposals(draft),
      }
    }))
  }, [analyses, draftById, targets])

  useEffect(() => { let cancelled = false; seoDraftRepository.list().then((drafts) => { if (!cancelled) setPersistedDrafts(drafts.filter((draft) => draft.entityType === type)) }).catch((error) => { if (!cancelled) setMessage(`No se pudieron cargar los análisis guardados: ${error.message}`) }); return () => { cancelled = true } }, [type])

  // Recupera el paso 3 (propuestas ya analizadas) al recargar o al volver a la pestaña.
  useEffect(() => {
    const restored = targets.flatMap((item) => {
      const draft = draftById.get(item.id)
      const proposals = storedProposals(draft)
      if (!proposals.length) return []
      return [{ ...item, fields: normalizeFields(item.entity, draft.fields || {}), proposals, draft }]
    })
    setAnalyses((current) => {
      const known = new Set(current.map((item) => item.id))
      const additions = restored.filter((item) => !known.has(item.id))
      return additions.length ? [...current, ...additions] : current
    })
  }, [draftById, targets])

  const analyse = async (force = false, requestedSelection = selection, requestedType = type) => {
    if (!requestedSelection.length) return setMessage('No hay elementos que coincidan con la búsqueda o la familia seleccionada. Cambia los filtros y vuelve a intentarlo.')
    let activeDraftById = draftById
    if (requestedType !== type) {
      const allDrafts = await seoDraftRepository.list()
      const requestedDrafts = allDrafts.filter((draft) => draft.entityType === requestedType)
      activeDraftById = new Map(requestedDrafts.map((draft) => [draft.entityId, draft]))
      setPersistedDrafts(requestedDrafts)
    }
    const itemsToAnalyse = force ? requestedSelection : requestedSelection.filter((item) => optimizationState(activeDraftById.get(item.id)) === 'notAnalyzed' || hasSeoSourceChanged(item.entity, activeDraftById.get(item.id), requestedType === 'category' ? getCategoryPathLabel(item.entity.slug) : getCategoryPathLabel(item.entity.category)))
    if (!itemsToAnalyse.length) return setMessage('Los elementos seleccionados ya tienen un análisis guardado. Usa «Reanalizar selección» si quieres aplicar los criterios actuales.')
    setLoading(true); setProgress({ done: 0, total: itemsToAnalyse.length }); setMessage(`Analizando 0 de ${itemsToAnalyse.length}…`)
    let finished = 0
    try {
      const next = await runPool(itemsToAnalyse, 4, async (item) => {
        const draft = activeDraftById.get(item.id)
        const fields = normalizeFields(item.entity, draft?.fields || {})
        const path = entityPath(requestedType, item.entity)
        const rows = searchRows.filter((row) => row.url === `https://boralba.es${path}` || row.url === path)
        const categoryLabel = requestedType === 'product' ? getCategoryPathLabel(item.entity.category) : requestedType === 'category' ? getCategoryPathLabel(item.entity.slug) : ''
        const categoryProducts = requestedType === 'category' ? products.filter((product) => getCategoryPathLabel(product.category) === categoryLabel || getCategoryPathLabel(product.category)?.startsWith(`${categoryLabel} › `)) : []
        const duplicateFields = requestedType === 'product' ? ['title', 'description'].filter((field) => products.filter((product) => {
          const value = normalizeFields(product, activeDraftById.get(product.id)?.fields || {})[field]
          return value && value.trim().toLocaleLowerCase('es') === fields[field]?.trim().toLocaleLowerCase('es')
        }).length > 1) : []
        const comparisonEntities = targets.filter((other) => other.id !== item.id && duplicateFields.some((field) => {
          const otherValue = normalizeFields(other.entity, activeDraftById.get(other.id)?.fields || {})[field]
          return otherValue && otherValue.trim().toLocaleLowerCase('es') === fields[field]?.trim().toLocaleLowerCase('es')
        })).map((other) => other.entity)
        const proposals = analyseEntity(requestedType, item.entity, fields, rows, categoryLabel, categoryProducts, duplicateFields, comparisonEntities).map((proposal) => ({ ...proposal, decision: 'pending' }))
        const status = proposals.length ? 'proposal-pending' : 'no-improvements'
        const analysedAt = new Date().toISOString()
        const savedProposals = proposals.map(({ key, label, current, recommended, reason, benefit, reviewRequired }) => ({
          key, label, current, recommended, reason, benefit,
          ...(reviewRequired === undefined ? {} : { reviewRequired }),
        }))
        const sourceFingerprint = seoSourceFingerprint(item.entity, categoryLabel)
        await seoDraftRepository.saveAnalysis(requestedType, item.id, fields, status, { analysedAt, proposalCount: savedProposals.length, proposals: savedProposals, sourceFingerprint, proposalDecisions: {} })
        finished += 1
        setProgress({ done: finished, total: itemsToAnalyse.length })
        setMessage(`Analizando ${finished} de ${itemsToAnalyse.length}…`)
        return { ...item, fields, proposals, draft: { ...(draft || {}), entityType: requestedType, entityId: item.id, status, fields, analysedAt, proposals: savedProposals, sourceFingerprint } }
      })
      setPersistedDrafts((current) => [...current.filter((draft) => !next.some((item) => item.id === draft.entityId && draft.entityType === requestedType)), ...next.map((item) => ({ ...item.draft, entityId: item.id, entityType: requestedType }))])
      setAnalyses((current) => [...current.filter((entry) => !next.some((item) => item.id === entry.id)), ...next])
      setSelected(next.filter((item) => item.proposals.length).map((item) => item.id))
      setMessage(`${next.length} elemento(s) pendiente(s) analizado(s): ${next.filter((item) => item.proposals.length).length} necesitan mejoras y ${next.filter((item) => !item.proposals.length).length} ya están optimizados.`)
    } catch (error) { setMessage(`No se pudo guardar el análisis en Firebase: ${error.message}`) } finally { setLoading(false) }
  }

  const decideProposal = async (item, proposal, decision) => {
    if (decision === 'accepted' && hasDuplicateProposal(item, proposal)) {
      setMessage(`Aprobación bloqueada: el ${proposal.key} propuesto coincide con otro texto del catálogo. Diferéncialo con información comprobable o márcalo para revisión.`)
      return
    }
    try {
      await seoDraftRepository.recordProposalDecision(item.draft?.entityType || type, item.id, proposal.key, decision, proposal.recommended)
      setAnalyses((current) => current.map((entry) => entry.id === item.id ? { ...entry, proposals: entry.proposals.map((candidate) => candidate.key === proposal.key ? { ...candidate, decision } : candidate) } : entry))
      setPersistedDrafts((current) => current.map((draft) => draft.entityId === item.id && draft.entityType === (item.draft?.entityType || type) ? { ...draft, proposals: draft.proposals?.map((candidate) => candidate.key === proposal.key ? { ...candidate, recommended: proposal.recommended } : candidate), proposalDecisions: { ...(draft.proposalDecisions || {}), [proposal.key]: { decision, recommended: proposal.recommended } } } : draft))
    } catch (error) { setMessage(`No se pudo guardar esta decisión en Firebase: ${error.message}`) }
  }

  const hasDuplicateProposal = (item, proposal) => duplicateWarnings.some((group) => group.field === proposal.key
    && group.ids.includes(item.id)
    && group.sources.some((source) => source.id === item.id && source.source === 'propuesta')
    && group.ids.some((id) => id !== item.id))

  const editProposal = (itemId, proposalKey, recommended) => setAnalyses((current) => current.map((item) => item.id === itemId ? { ...item, proposals: item.proposals.map((proposal) => proposal.key === proposalKey ? { ...proposal, recommended, decision: 'pending' } : proposal) } : item))

  const decideAll = async (decision) => {
    const proposals = analyses.flatMap((item) => selected.includes(item.id) ? item.proposals.filter((proposal) => proposal.decision === 'pending' && !proposal.reviewRequired && !hasDuplicateProposal(item, proposal)).map((proposal) => ({ item, proposal })) : [])
    for (const { item, proposal } of proposals) await decideProposal(item, proposal, decision)
    if (decision === 'accepted') setSelected((current) => [...new Set([...current, ...proposals.map(({ item }) => item.id)])])
    setMessage(`${proposals.length} propuesta(s) ${decision === 'accepted' ? 'aceptada(s) para revisión' : 'rechazada(s)'}. Nada se ha publicado.`)
  }

  const publish = async () => {
    const items = analyses.filter((item) => selected.includes(item.id) && item.proposals.some((proposal) => proposal.decision === 'accepted'))
    if (!items.length || loading) return
    const unsafe = items.find((item) => item.proposals.some((proposal) => proposal.decision === 'accepted'
      && (proposal.reviewRequired || hasDuplicateProposal(item, proposal))))
    if (unsafe) {
      setMessage(`Publicación bloqueada: ${unsafe.label} contiene una propuesta duplicada o pendiente de revisión manual.`)
      return
    }
    const newDuplicate = duplicateWarnings.find((group) => group.sources?.some(({ id, source }) => source === 'propuesta'
      && analyses.find((item) => item.id === id)?.proposals.some((proposal) => proposal.key === group.field && proposal.decision === 'accepted')))
    if (newDuplicate) {
      setMessage(`Publicación bloqueada: la propuesta de ${newDuplicate.field} coincide con otra ficha. Diferénciala y vuelve a comprobar los duplicados.`)
      return
    }
    if (!window.confirm(`Se modificarán ${items.length} elemento(s) y se comprobará cada publicación. ¿Continuar?`)) return
    setLoading(true); setMessage(`Publicando ${items.length} elemento(s)...`)
    const results = []
    try {
      for (const item of items) {
        const accepted = item.proposals.filter((proposal) => proposal.decision === 'accepted')
        const latestEntity = type === 'product' ? products.find((product) => product.id === item.id) : categories.find((category) => category.slug === item.id)
        const latestFields = latestEntity ? normalizeFields(latestEntity) : item.fields
        const seoChangedSinceReview = ['title', 'description'].some((key) => latestFields[key] !== item.fields[key])
        if (seoChangedSinceReview || (latestEntity && hasSeoSourceChanged(latestEntity, item.draft, sourcePath(item)))) {
          await seoDraftRepository.setStatus(type, item.id, 'proposal-pending', { publishError: 'La ficha cambió desde el análisis; vuelve a analizar antes de publicar.', staleProposal: true })
          throw new Error(`«${item.label}» cambió desde el análisis. No se publicó; vuelve a analizarlo.`)
        }
        const approvedFields = Object.fromEntries(accepted.map((proposal) => [proposal.key, proposal.recommended]))
        const fields = { ...item.fields, ...approvedFields }
        try {
          await seoDraftRepository.save(type, item.id, approvedFields, 'publishing', { fieldsUpdated: accepted.map((proposal) => proposal.label), publishingStartedAt: new Date().toISOString() })
          const entity = { ...item.entity, ...(approvedFields.imageAlt ? { imageAlt: approvedFields.imageAlt } : {}), seo: { ...(item.entity.seo || {}), ...approvedFields, ...(approvedFields.secondaryKeywords ? { secondaryKeywords: approvedFields.secondaryKeywords.split(',').map((value) => value.trim()).filter(Boolean) } : {}) } }
          if (type === 'product') await updateProduct(item.id, entity)
          else if (type === 'category') await updateCategory(item.id, entity)
          else throw new Error('Este tipo de contenido requiere un despliegue editorial.')
          const verification = await publicCheck(type, entity, fields)
          const status = verification.verified ? 'pending-google' : 'pending-deployment'
          const publishedAt = new Date().toISOString()
          await seoDraftRepository.setStatus(type, item.id, status, { fieldsUpdated: accepted.map((proposal) => proposal.label), firebaseSavedAt: publishedAt, publicVerification: verification, publishedAt, proposals: [], proposalDecisions: {}, googleProcessing: { status: 'pending', explanation: 'Google todavía debe rastrear y procesar el cambio.' } })
          item.publication = { status, fieldsUpdated: accepted.map((proposal) => proposal.label), firebaseSavedAt: publishedAt, publicVerification: verification, publishedAt }
          item.publicationSummary = { id: item.id, label: item.label, firebase: 'Guardado', web: verification.verified ? 'Reflejado en la web pública' : `Pendiente de despliegue: ${verification.reason}`, google: 'Pendiente de procesamiento por Google' }
        } catch (error) {
          await seoDraftRepository.setStatus(type, item.id, 'publish-error', { publishError: error.message, failedAt: new Date().toISOString() }).catch(() => {})
          throw error
        }
        results.push({ ...item, fields, proposals: [], draft: { ...(item.publication || {}), status: item.publication?.status, proposals: [] }, publicationSummary: item.publicationSummary })
      }
      setAnalyses((current) => current.map((item) => results.find((result) => result.id === item.id) || item)); setPersistedDrafts((current) => current.map((draft) => { const result = results.find((item) => item.id === draft.entityId); return result?.draft ? { ...draft, ...result.draft } : draft })); setSelected([])
      setPublicationResults(results.map((item) => item.publicationSummary).filter(Boolean))
      setMessage(`Proceso terminado para ${results.length} elemento(s). Firebase, la web pública y Google tienen estados diferenciados abajo.`)
    } catch (error) { setMessage(`La publicación se detuvo: ${error.message}. El elemento afectado queda marcado para revisión.`) } finally { setLoading(false) }
  }

  return <div className="seo-editor seo-flow">
    <header className="seo-flow-intro"><div><span className="admin-kicker">Optimización guiada</span><h3>Mejora el catálogo en tres pasos</h3><p>Selecciona productos o una familia, revisa recomendaciones escritas con datos reales y publica solo lo que apruebes.</p></div><div className="seo-flow-legend"><span><b>1</b> Seleccionar</span><span><b>2</b> Analizar y preparar</span><span><b>3</b> Revisar y publicar</span></div></header>
      <section className="seo-editor-card seo-selection"><SectionTitle eyebrow="Paso 1 · Seleccionar" title="¿Qué quieres optimizar?" text="Analiza productos, familias y subfamilias por separado. Los textos SEO existentes nunca se sustituyen durante el análisis." /><div className="seo-editor-toolbar"><label>Tipo<select value={type} onChange={(event) => { setType(event.target.value); setSelectedId(''); setAnalyses([]); setBatchOffset(0); setIssueFilter('all') }}><option value="product">Productos</option><option value="category">Categorías</option><option value="project">Proyectos</option><option value="page">Páginas principales</option></select></label>{type === 'product' && <label>Familia<select value={family} onChange={(event) => { setFamily(event.target.value); setSelectedId(''); setBatchOffset(0) }}><option value="all">Todas las familias y subfamilias</option>{families.map((item) => <option key={item}>{item}</option>)}</select></label>}<label>{type === 'category' ? 'Categoría concreta (opcional)' : 'Elemento concreto (opcional)'}<select value={selectedId} onChange={(event) => setSelectedId(event.target.value)}><option value="">Bloque actual</option>{filtered.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label><label>Buscar<input value={search} onChange={(event) => { setSearch(event.target.value); setBatchOffset(0) }} placeholder="Nombre o referencia" /></label>{type === 'product' && <label>Filtrar por motivo<select value={issueFilter} onChange={(event) => { setIssueFilter(event.target.value); setBatchOffset(0); setSelectedId('') }}><option value="all">Todos los productos</option><option value="empty">Campos vacíos ({statusCounts.empty})</option><option value="duplicate">Duplicados ({statusCounts.duplicate})</option><option value="improvable">Contenido mejorable ({statusCounts.improvable})</option><option value="manual">Optimizaciones manuales protegidas ({statusCounts.manual})</option><option value="optimized">Correctamente optimizados ({statusCounts.optimized})</option></select></label>}<label>Tamaño del bloque<select value={batchSize} onChange={(event) => { setBatchSize(Number(event.target.value)); setBatchOffset(0) }}><option value="25">25</option><option value="50">50</option><option value="100">100</option></select></label></div><div className="seo-editor-toolbar">{type === 'category' && <button type="button" className="btn btn-primary" disabled={loading || !categories.length} onClick={() => analyse(false, categories.map((item) => ({ id: item.slug, label: getCategoryPathLabel(item.slug), entity: item, publicUrl: `https://boralba.es/categoria/${item.slug}/` })), 'category')}>Analizar todas las categorías ({categories.length})</button>}<button type="button" className="btn btn-outline btn-sm" disabled={!batchOffset || loading} onClick={() => setBatchOffset((offset) => Math.max(0, offset - batchSize))}>Bloque anterior</button><button type="button" className="btn btn-outline btn-sm" disabled={batchOffset + batchSize >= filtered.length || loading} onClick={() => setBatchOffset((offset) => offset + batchSize)}>Siguiente bloque</button></div><p className="seo-selection-count">Catálogo: <strong>{targets.length}</strong> · Coinciden con filtros: <strong>{filtered.length}</strong> · Bloque actual: <strong>{selection.length}</strong> · Pendientes/modificados en bloque: <strong>{pendingSelection.length}</strong>.</p><div className="seo-analysis-summary"><span>Catálogo: vacíos <b>{statusCounts.empty}</b> · duplicados <b>{statusCounts.duplicate}</b> · mejorables <b>{statusCounts.improvable}</b> · manuales protegidos <b>{statusCounts.manual}</b> · correctos <b>{statusCounts.optimized}</b> · sin analizar <b>{statusCounts.notAnalyzed}</b></span><span>Bloque: vacíos <b>{selectionCounts.empty}</b> · duplicados <b>{selectionCounts.duplicate}</b> · mejorables <b>{selectionCounts.improvable}</b> · manuales <b>{selectionCounts.manual}</b> · correctos <b>{selectionCounts.optimized}</b> · sin analizar <b>{selectionCounts.notAnalyzed}</b></span></div>{issueFilter !== 'all' && type === 'product' && <div className="seo-affected-products"><strong>{filtered.length} producto(s) afectados por este motivo (lista global del catálogo)</strong>{searchedTargets.filter((item) => issuesFor(item).includes(issueFilter)).map((item) => <a key={item.id} href={item.publicUrl} target="_blank" rel="noreferrer">{item.label} · {item.publicUrl} ↗</a>)}</div>}<div className="seo-status-groups">{[['optimized', 'Ya optimizados'], ['needsWork', 'Necesitan mejoras'], ['notAnalyzed', 'Sin analizar']].map(([key, label]) => { const items = targets.filter((item) => optimizationState(draftById.get(item.id)) === key); return <details key={key}><summary>{label} ({items.length})</summary><span>{items.length ? items.map((item) => item.label).join(' · ') : 'Ninguno'}</span></details>})}</div></section>
      <section className="seo-editor-card"><SectionTitle eyebrow="Paso 2 · Analizar y preparar" title="Obtén propuestas explicadas con datos reales" text="El análisis es distinto de aprobarlo. Se detectan cambios en productos/categorías y se puede reanalizar voluntariamente con los criterios actuales." /><div className="seo-editor-toolbar"><button type="button" className="btn btn-primary" onClick={() => analyse(false)} disabled={loading || !pendingSelection.length}>{loading ? `Analizando ${progress.done} de ${progress.total}…` : 'Analizar pendientes y modificados'}</button><button type="button" className="btn btn-outline" onClick={() => analyse(true)} disabled={loading || !selection.length}>{loading ? 'En curso…' : `Reanalizar selección voluntariamente (${selection.length})`}</button></div>{progress.total > 0 && <progress className="seo-analysis-progress" value={progress.done} max={progress.total} aria-label="Progreso del análisis" />}{!loading && selection.length > 0 && !pendingSelection.length && <p className="seo-editor-message">La selección ya está analizada. Puedes reanalizarla cuando quieras; las optimizaciones manuales existentes se conservan.</p>}{message && <p className="seo-editor-message" role="status">{message}</p>}{persistedDrafts.length > 0 && <p className="seo-persistence-note">Firebase conserva análisis y decisiones ({persistedDrafts.length} elemento(s)); guardar una propuesta no la publica.</p>}{analysedCount > 0 && <div className="seo-analysis-summary"><strong>{analysedCount} en esta revisión</strong><span>{needingWork} necesitan mejoras</span><span>{analysedCount - needingWork} sin propuestas pendientes</span></div>}</section>
      {analyses.length > 0 && <section className="seo-editor-card seo-review"><SectionTitle eyebrow="Paso 3 · Revisar, aprobar y publicar" title="Revisa los cambios antes de aplicarlos" text="Edita cada propuesta y acepta o rechaza cada una. Solo se publicarán las propuestas aceptadas." /><div className="seo-review-toolbar"><button type="button" className="btn btn-outline btn-sm" onClick={() => decideAll('accepted')} disabled={loading || !analyses.some((item) => selected.includes(item.id) && item.proposals.some((proposal) => proposal.decision === 'pending' && !proposal.reviewRequired))}>Aceptar todas las propuestas (revisión, no publicación)</button><button type="button" className="btn btn-ghost btn-sm" onClick={() => decideAll('rejected')} disabled={loading || !analyses.some((item) => selected.includes(item.id) && item.proposals.some((proposal) => proposal.decision === 'pending' && !proposal.reviewRequired))}>Rechazar todas</button></div>{duplicateWarnings.length > 0 && <aside className="seo-duplicate-warning" role="status"><strong>Posibles duplicados detectados</strong>{duplicateWarnings.map((duplicate) => <p key={duplicate.field + duplicate.value}>Mismo {duplicate.field} en: {duplicate.ids.map((id) => analyses.find((item) => item.id === id)?.label || id).join(' · ')}. Revisa antes de guardar decisiones.</p>)}</aside>}<div className="seo-review-list">{analyses.map((item) => <article key={item.id} className={`seo-review-item seo-review-item--${currentStatus(item)}`}><a className="seo-review-public-link" href={`https://boralba.es${entityPath(item.draft?.entityType || type, item.entity)}`} target="_blank" rel="noreferrer">Ver URL pública: {entityPath(type, item.entity)} ↗</a><label className="seo-review-check"><input type="checkbox" checked={selected.includes(item.id)} onChange={() => setSelected((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id])} disabled={loading} /><span><strong>{item.label}</strong><small>{statusText(currentStatus(item))}</small></span></label>{item.proposals.length ? <details open={analyses.length < 6}><summary>{item.proposals.length} propuesta(s) · {item.proposals.filter((proposal) => proposal.decision === 'accepted').length} aceptada(s)</summary><div className="seo-proposal-list">{item.proposals.map((proposal) => <div className={`seo-proposal seo-proposal--${proposal.decision}`} key={proposal.key}><strong>{proposal.label}</strong><span>Antes: {proposal.current}</span><label>Editar propuesta<textarea value={proposal.recommended} onChange={(event) => editProposal(item.id, proposal.key, event.target.value)} rows={2} /></label><small>{proposal.reason}</small>{proposal.reviewRequired && <strong role="status">Revisión manual necesaria; no se puede aprobar sin nueva información.</strong>}{proposal.benefit && <small><b>Beneficio posible:</b> {proposal.benefit}</small>}<div className="seo-proposal-actions"><button type="button" className={`btn btn-sm ${proposal.decision === 'accepted' ? 'btn-primary' : 'btn-outline'}`} onClick={() => decideProposal(item, proposal, 'accepted')} disabled={loading || proposal.reviewRequired || hasDuplicateProposal(item, proposal)}>Aceptar</button><button type="button" className={`btn btn-sm ${proposal.decision === 'rejected' ? 'btn-danger' : 'btn-ghost'}`} onClick={() => decideProposal(item, proposal, 'rejected')} disabled={loading || proposal.reviewRequired || hasDuplicateProposal(item, proposal)}>Rechazar</button></div></div>)}</div></details> : <p className="seo-no-improvement">No se han detectado campos pendientes con la información disponible.</p>}</article>)}</div>{publicationResults.length > 0 && <div className="seo-publication-results"><strong>Resultado detallado de la publicación</strong>{publicationResults.map((result) => <article key={result.id}><b>{result.label}</b><span>Firebase: {result.firebase}</span><span>Web pública: {result.web}</span><span>Google: {result.google}</span></article>)}</div>}<div className="seo-publish-bar"><span>{selected.filter((id) => analyses.some((item) => item.id === id && item.proposals.some((proposal) => proposal.decision === 'accepted'))).length} elemento(s) listo(s) para publicar</span><button type="button" className="btn btn-primary" onClick={publish} disabled={loading || !selected.some((id) => analyses.some((item) => item.id === id && item.proposals.some((proposal) => proposal.decision === 'accepted')))}>{loading ? 'Guardando…' : 'Aplicar cambios aprobados'}</button></div></section>}
  </div>
}

function SectionTitle({ eyebrow, title, text }) { return <div className="seo-editor-section-title"><span>{eyebrow}</span><h3>{title}</h3>{text && <p>{text}</p>}</div> }
