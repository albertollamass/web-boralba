import { useEffect, useMemo, useRef, useState } from 'react'
import { productPath } from '../../domain/catalog/slug.js'
import { compareRedirectProducts, rankRedirectCandidates } from '../../domain/catalog/redirectEquivalence.js'
import { checkRedirectTargets, loadRedirects, saveRedirects } from '../../infrastructure/seo/redirectsRepository.js'
import { applyHttpCheckResults, applyRedirectSuggestions, approveCheckedRedirects, checkDestinationForRow } from '../../infrastructure/seo/redirectCheckState.js'
import { createRedirectPersistenceQueue } from '../../infrastructure/seo/redirectPersistence.js'
import { buildAdditionalRedirectRules, countUnique301Rules, EXISTING_ACTIVE_RULES, TEMPORARY_REMAINING_RULE } from '../../infrastructure/seo/redirectExport.js'
import { canonicalFilteredCatalogDestination, destinationKey, filteredCatalogCandidates, importedDestination, isFilteredCatalogDestination } from '../../infrastructure/seo/redirectTargets.js'
import { importRedirectProposals } from '../../infrastructure/seo/redirectProposalImport.js'
import { isUsingFirebaseEmulators } from '../../infrastructure/firebase/client.js'
import '../styles/redirects-301.css'

const normalize = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/(\d)\s*[x×-]\s*(\d)/g, '$1x$2').replace(/[^a-z0-9]+/g, ' ').trim()
const pathOf = (value) => { try { return new URL(value, 'https://led-iluminacion.es').pathname.replace(/\/+$/, '') || '/' } catch { return '' } }
const isSameHostLoop = (row) => {
  try {
    const source = new URL(row.oldUrl)
    return ['boralba.es', 'www.boralba.es'].includes(source.hostname.toLowerCase()) && pathOf(source.href) === row.destination
  } catch { return true }
}
const parseCsv = (text) => {
  const rows = []; let row = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char === '"' && quoted && text[i + 1] === '"') { cell += '"'; i++ }
    else if (char === '"') quoted = !quoted
    else if (char === ',' && !quoted) { row.push(cell); cell = '' }
    else if ((char === '\n' || char === '\r') && !quoted) { if (char === '\r' && text[i + 1] === '\n') i++; row.push(cell); if (row.some((v) => v.trim())) rows.push(row); row = []; cell = '' }
    else cell += char
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows
}
const productText = (p) => [p.name, p.ref, p.slug, p.category, p.categoryName, p.description, p.features, p.tags, p.technicalInfo, p.variants].flat(Infinity).filter((v) => typeof v === 'string' || typeof v === 'number').join(' ')
const escapeRewritePath = (path) => path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
function findMatches(oldUrl, products, categories, validPaths) {
  const oldPath = pathOf(oldUrl), slug = oldPath.split('/').filter(Boolean).at(-1) || ''
  const source = normalize(slug)
  const candidates = [
    ...products.filter((p) => p.published !== false).map((p) => ({ type: 'Producto', name: p.name, image: p.image, ref: p.ref, category: p.categoryName || p.category, detail: productText(p), path: productPath(p) })),
    ...categories.map((c) => ({ type: 'Categoría', name: c.name, category: c.name, detail: c.name, path: `/categoria/${c.slug}/` })),
    ...[...validPaths].map((path) => ({ type: 'Página', name: path === '/' ? 'Inicio' : path.split('/').filter(Boolean).at(-1).replace(/[-_]/g, ' '), detail: path, path })),
    ...filteredCatalogCandidates(),
  ].filter((candidate) => validPaths.has(candidate.path) || candidate.type === 'Producto' || candidate.type === 'Categoría' || isFilteredCatalogDestination(candidate.path))
  const ranked = candidates.map((c) => {
    const text = normalize(`${c.name} ${c.ref || ''} ${c.detail || ''} ${c.path}`)
    const words = source.split(' ').filter((w) => w.length > 1)
    const hits = words.filter((w) => text.includes(w))
    const exactPath = pathOf(c.path) === oldPath
    const exactRef = c.ref && normalize(c.ref) === source
    const score = exactPath || exactRef ? 1 : words.length ? hits.length / words.length : 0
    const reason = exactPath ? `Ruta exacta del sitemap: ${c.path}` : exactRef ? `Referencia exacta: ${c.ref}` : `${hits.length}/${words.length} términos coinciden`
    return { ...c, score, reason }
  }).sort((a, b) => b.score - a.score)
    .filter((candidate, index, list) => list.findIndex((item) => item.path === candidate.path) === index)
  const possible = ranked.filter((candidate) => candidate.score >= .35)
  const best = possible[0], safe = best && best.score >= .85 && (possible[1] == null || best.score - possible[1].score >= .2)
  return { candidates: ranked, best, safe }
}

export default function Redirects301({ products = [], categories = [] }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [checking, setChecking] = useState(false)
  const [sitemapUrls, setSitemapUrls] = useState([])
  const [message, setMessage] = useState('')
  const [filter, setFilter] = useState('')
  const [group, setGroup] = useState('needs')
  const [searchText, setSearchText] = useState({})
  const [htaccessCode, setHtaccessCode] = useState('')
  const [selected, setSelected] = useState([])
  const checkingHttpRef = useRef(false)
  const rowsRef = useRef(rows)
  rowsRef.current = rows
  const persistQueueRef = useRef(null)
  if (!persistQueueRef.current) persistQueueRef.current = createRedirectPersistenceQueue()
  const validPaths = useMemo(() => new Set(sitemapUrls.map((url) => new URL(url).pathname)), [sitemapUrls])
  const catalogPaths = useMemo(() => new Set([
    ...products.filter((product) => product?.published !== false).map(productPath),
    ...categories.filter((category) => category?.slug && category.published !== false).map((category) => `/categoria/${category.slug}/`),
  ]), [products, categories])
  const isKnownDestination = (path) => validPaths.has(path) || catalogPaths.has(path) || isFilteredCatalogDestination(path)
  useEffect(() => { let active = true; loadRedirects().then((saved) => { if (active) setRows(saved) }).catch((e) => { if (active) setMessage(e.message || 'No se pudieron cargar las redirecciones.') }).finally(() => { if (active) setLoading(false) }); return () => { active = false } }, [])
  const persist = async (next, success = 'Cambios guardados en Firebase.', { expectedRows } = {}) => {
    try {
      const result = await persistQueueRef.current(
        () => saveRedirects(next),
        () => !expectedRows || rowsRef.current === expectedRows,
      )
      if (result.skipped) return false
      rowsRef.current = result.value
      setRows(result.value)
      setMessage(success)
      return true
    } catch (e) {
      setMessage(`No se guardó en Firebase: ${e.message}`)
      return false
    }
  }
  const loadSitemap = async () => {
    try { const r = await fetch('/sitemap.xml'); if (!r.ok) throw Error('No se pudo leer el sitemap publicado.'); const xml = new DOMParser().parseFromString(await r.text(), 'application/xml'); const urls = [...xml.querySelectorAll('loc')].map((n) => n.textContent.trim()).filter((u) => u.startsWith('https://boralba.es/')); setSitemapUrls(urls); setMessage(`${urls.length} destinos cargados. Comparando URLs antiguas…`) }
    catch (e) { setMessage(e.message) }
  }
  useEffect(() => {
    if (!products.length || !rows.length || checkingHttpRef.current) return
    const next = applyRedirectSuggestions(
      rows,
      (oldUrl) => findMatches(oldUrl, products, categories, validPaths),
    )
    if (next.some((row, index) => row !== rows[index])) {
      persist(
        next,
        'Nuevas equivalencias detectadas y guardadas como propuestas; no se han aprobado automáticamente.',
        { expectedRows: rows },
      )
    }
  // Deliberately rerun only when newly loaded catalog/sitemap changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sitemapUrls, products, categories, rows])
  const importFile = async (event) => {
    const file = event.target.files?.[0]; if (!file) return
    const text = await file.text()
    const parsed = parseCsv(text), headers = parsed[0]?.map((h) => h.trim().toLowerCase()) || []
    if (headers.some((header) => header.replace(/[^a-z]/g, '') === 'clasificacion')) {
      try {
        const { rows: merged, imported } = importRedirectProposals(text, rows)
        const enriched = merged.map((row) => {
          if (!row.investigation || row.status === 'approved') return row
          const targetPath = row.destination || row.proposedDestination || row.investigation.destinationPath
          const target = products.find((product) => productPath(product) === targetPath)
          return target && row.investigation.classification === 'Equivalencia técnica justificada'
            ? { ...row, technicalComparison: compareRedirectProducts(row.investigation.oldProduct, target) }
            : row
        })
        setGroup('investigated')
        await persist(enriched, `${imported} propuestas investigadas importadas; ninguna fue aprobada.`)
      } catch (error) {
        setMessage(`No se pudo importar el CSV privado: ${error.message}`)
      } finally {
        event.target.value = ''
      }
      return
    }
    const oldParsed = parsed.slice(1)
    const headersLegacy = parsed.shift()?.map((h) => h.trim().toLowerCase()) || []
    const urlColumn = headersLegacy.findIndex((h) => /url_antigua|url antigua|url|pagina|page/.test(h))
    const destinationColumn = headersLegacy.findIndex((h) => /destino|destination|destino_candidato/.test(h))
    const evidenceColumn = headersLegacy.findIndex((h) => /evidencia|reason|motivo/.test(h))
    const imported = oldParsed.map((r) => ({
      oldUrl: r[urlColumn >= 0 ? urlColumn : 0]?.trim(),
      destination: importedDestination(r[destinationColumn] || ''),
      evidence: r[evidenceColumn] || 'Equivalencia verificada; requiere aprobación manual.',
    })).filter((r) => /^https?:\/\//i.test(r.oldUrl))
    const byUrl = new Map(rows.map((r) => [r.oldUrl, r]))
    imported.forEach(({ oldUrl, destination, evidence }) => {
      const current = byUrl.get(oldUrl) || { oldUrl, destination: '', status: 'pending' }
      if (current.status !== 'approved' && destination && isKnownDestination(destination)) {
        byUrl.set(oldUrl, {
          ...current,
          proposedDestination: destination,
          proposalReason: evidence,
          httpCheck: current.proposedDestination === destination ? current.httpCheck : null,
          status: 'pending',
        })
      } else if (!byUrl.has(oldUrl)) byUrl.set(oldUrl, current)
    })
    await persist([...byUrl.values()], `${imported.length} URLs procesadas; propuestas pendientes añadidas sin aprobar ninguna.`); event.target.value = ''
  }
  const assign = (oldUrl, destination) => {
    const match = findMatches(oldUrl, products, categories, validPaths)
    const isSafe = match.safe && match.best.path === destination
    const next = rows.map((r) => {
      if (r.oldUrl !== oldUrl || r.status === 'approved') return r
      const checkMatches = r.httpCheck?.url && destinationKey(r.httpCheck.url) === destinationKey(destination)
      const currentProduct = products.find((product) => productPath(product) === destination)
      const technicalComparison = r.investigation?.oldProduct && currentProduct
        ? compareRedirectProducts(r.investigation.oldProduct, currentProduct)
        : r.technicalComparison
      return { ...r, destination, targetRelevant: r.destination === destination ? r.targetRelevant : false, technicalComparison, status: r.status === 'approved' ? 'approved' : isSafe ? 'safe' : 'pending', httpCheck: checkMatches ? r.httpCheck : null, matchReason: isSafe ? match.best.reason : '', matchScore: isSafe ? match.best.score : null, proposedDestination: '', proposalReason: '', proposalScore: null }
    })
    persist(next)
  }
  const checkHttp = async () => {
    const origin = isUsingFirebaseEmulators ? window.location.origin : 'https://boralba.es'
    const preferProposals = group === 'proposals'
    const checkRows = rows.filter((row) => selected.includes(row.oldUrl))
    const destinationForCheck = (row) => {
      const value = checkDestinationForRow(row, preferProposals)
      return canonicalFilteredCatalogDestination(value, origin) || value
    }
    const targets = [...new Set(checkRows
      .map((row) => destinationForCheck(row))
      .filter((destination) => destination && isKnownDestination(destination))
      .map((destination) => `${origin}${destination}`))]
    if (!targets.length) { setMessage('Selecciona filas con destino para comprobar.'); return }
    checkingHttpRef.current = true
    setChecking(true)
    try {
      const results = []; for (let i = 0; i < targets.length; i += 20) results.push(...await checkRedirectTargets(targets.slice(i, i + 20)))
      const next = applyHttpCheckResults(rows, selected, results, (row) => `${origin}${destinationForCheck(row)}`, destinationKey)
      await persist(next, `Comprobación HTTP completada: ${results.length} destinos. HTTP 200 no confirma equivalencia de producto.`)
    } catch (e) { setMessage(e.message || 'No se pudo completar la comprobación HTTP.') } finally { checkingHttpRef.current = false; setChecking(false) }
  }
  const approve = async (urls) => {
    const currentRows = rows.map((row) => {
      if (row.investigation?.classification !== 'Equivalencia técnica justificada') return row
      const target = products.find((product) => productPath(product) === row.destination)
      return target ? { ...row, technicalComparison: compareRedirectProducts(row.investigation.oldProduct, target) } : row
    })
    const { rows: next, approvedCount } = approveCheckedRedirects(
      currentRows,
      urls,
      destinationKey,
      isKnownDestination,
      new Date().toISOString(),
    )
    if (!approvedCount) {
      setMessage('No hay coincidencias verificadas para aprobar. Revisa el destino y vuelve a comprobarlo por HTTP.')
      return
    }
    const ok = await persist(next, `${approvedCount} coincidencia${approvedCount === 1 ? '' : 's'} aprobada${approvedCount === 1 ? '' : 's'} y guardada${approvedCount === 1 ? '' : 's'} en Firebase.`)
    if (ok) setSelected([])
  }
  const count = (status) => rows.filter((r) => status === 'errors' ? ['error', 'not-found', 'redirect', 'unavailable'].includes(r.httpCheck?.result) : r.status === status).length
  const buckets = [['investigated', 'Propuestas investigadas', rows.filter((r) => r.investigation)], ['proposals', 'Propuestas pendientes', rows.filter((r) => r.proposedDestination && !r.investigation)], ['needs', 'Requieren revisión', rows.filter((r) => ['safe', 'review', 'pending'].includes(r.status) && !r.proposedDestination && !r.investigation)], ['missing', 'Pendientes de catálogo', rows.filter((r) => r.status === 'missing' && !r.proposedDestination)], ['rejected', 'Sin equivalencia', rows.filter((r) => r.status === 'rejected')], ['approved', 'Aprobadas', rows.filter((r) => r.status === 'approved')], ['errors', 'Errores HTTP', rows.filter((r) => ['error', 'not-found', 'redirect', 'unavailable'].includes(r.httpCheck?.result))]]
  const current = buckets.find(([key]) => key === group)?.[2] || []
  const visible = current.filter((r) => `${r.oldUrl} ${r.destination} ${r.proposedDestination} ${r.matchReason} ${r.proposalReason} ${r.investigation?.currentProductName || ''} ${r.investigation?.oldProduct?.name || ''} ${r.investigation?.classification || ''}`.toLowerCase().includes(filter.toLowerCase()))
  const exportRules = useMemo(() => {
    return buildAdditionalRedirectRules({
      rows,
      activeRules: EXISTING_ACTIVE_RULES,
      pathOf,
      isKnownDestination,
      isSameHostLoop,
      escapeRewritePath,
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, validPaths, catalogPaths])
  const totalExported301Rules = countUnique301Rules(EXISTING_ACTIVE_RULES, exportRules.join('\n'))
  const download = () => {
    const active301Rules = countUnique301Rules(EXISTING_ACTIVE_RULES)
    const code = `# Exportación acumulativa para revisión manual. No modifica el hosting.\n# Conserva literalmente las ${active301Rules} reglas 301 activas y la regla temporal 302 del archivo de referencia.\n# Las propuestas no se incluyen; las nuevas reglas aprobadas preceden al comodín temporal.\n${EXISTING_ACTIVE_RULES}\n\n# Nuevas reglas aprobadas y comprobadas (${exportRules.length})\n${exportRules.join('\n')}\n\n# Redirección temporal para las rutas restantes\n${TEMPORARY_REMAINING_RULE}\n`
    setHtaccessCode(code); setGroup('approved'); setMessage('Código generado para revisión. No se aplica automáticamente.')
  }
  const counts = { proposals: rows.filter((r) => r.proposedDestination).length, safe: count('safe'), review: count('review'), missing: count('missing'), rejected: count('rejected'), approved: count('approved'), errors: count('errors') }
  const approvedSources = new Set(rows.filter((r) => r.status === 'approved').map((r) => pathOf(r.oldUrl)))
  const safeToApprove = rows.filter((r) => r.status === 'safe' && r.destination && isKnownDestination(r.destination) && r.httpCheck?.status === 200 && r.httpCheck?.result === 'ok' && r.httpCheck?.url && destinationKey(r.httpCheck.url) === destinationKey(r.destination) && !approvedSources.has(pathOf(r.oldUrl))).map((r) => r.oldUrl)
  const uniqueOldPaths = new Set(rows.map((row) => pathOf(row.oldUrl)))
  const duplicateOldPaths = rows.length - uniqueOldPaths.size
  const visibleUrls = visible.map((row) => row.oldUrl)
  const allVisibleSelected = visibleUrls.length > 0 && visibleUrls.every((url) => selected.includes(url))
  return <section className="redirects301">
    <header><div><h2>Redirecciones 301</h2><p>Asigna destinos con sugerencias automáticas; tú decides qué equivalencias aprobar.</p></div><button className="btn btn-ghost" onClick={loadSitemap}>Actualizar sitemap y buscar coincidencias</button></header>
    <div className="redirects301-warning"><strong>No se aplica ninguna redirección real</strong><span>Las aprobaciones se guardan en Firebase. El archivo se descarga para revisión y aplicación manual.</span></div>
    <div className="redirects301-actions"><label className="btn btn-primary">Importar CSV<input type="file" accept=".csv,text/csv" onChange={importFile} hidden /></label><button className="btn btn-ghost" onClick={loadSitemap}>Cargar sitemap</button><button className="btn btn-ghost" onClick={() => approve(selected)} disabled={!selected.length}>Aprobar seleccionadas</button><button className="btn btn-ghost" onClick={() => approve(safeToApprove)} disabled={!safeToApprove.length}>Aprobar coincidencias seguras ({safeToApprove.length})</button><button className="btn btn-ghost" onClick={checkHttp} disabled={checking || !selected.length}>{checking ? 'Comprobando…' : 'Comprobar seleccionadas'}</button><button className="btn btn-ghost" onClick={download}>Preparar .htaccess ({totalExported301Rules} únicas + 302)</button><input aria-label="Buscar URLs" placeholder="Buscar URL antigua o destino…" value={filter} onChange={(e) => setFilter(e.target.value)} /></div>
    <p className="redirects301-status">URLs guardadas: {rows.length} · Rutas únicas: {uniqueOldPaths.size} · Rutas repetidas: {duplicateOldPaths} · Seguras: {counts.safe} · Dudosas: {counts.review} · Pendientes: {count('pending')} · Aprobadas: {counts.approved}</p>
     <nav className="redirects301-tabs">{buckets.map(([key, title, bucketRows]) => <button key={key} className={group === key ? 'active' : ''} onClick={() => setGroup(key)}>{title} <b>{bucketRows.length}</b></button>)}</nav>
    <p className="redirects301-status" role="status">{loading ? 'Cargando desde Firebase…' : message || `${rows.length} URLs conservadas en Firebase.`}</p>
    {!sitemapUrls.length && <p className="redirects301-empty">Carga el sitemap actual para sugerir coincidencias y validar destinos.</p>}
      <div className="redirects301-list"><label className="redirects301-select-visible"><input type="checkbox" aria-label="Seleccionar todas las URLs visibles" checked={allVisibleSelected} onChange={(event) => setSelected((current) => event.target.checked ? [...new Set([...current, ...visibleUrls])] : current.filter((url) => !visibleUrls.includes(url)))} />Seleccionar todas las visibles</label>{visible.map((row) => {
       const match = findMatches(row.oldUrl, products, categories, validPaths), rawQuery = (searchText[row.oldUrl] || '').trim(), query = normalize(rawQuery), words = query.split(' ').filter(Boolean)
       const investigation = row.investigation
       const technicalCandidates = investigation?.oldProduct?.name
         ? rankRedirectCandidates(investigation.oldProduct, products.filter((product) => product.published !== false)).slice(0, 4)
         : []
       const selectedProduct = products.find((product) => productPath(product) === (row.destination || row.proposedDestination || investigation?.destinationPath))
       const comparison = investigation?.classification === 'Equivalencia técnica justificada' && selectedProduct
         ? compareRedirectProducts(investigation.oldProduct, selectedProduct)
         : row.technicalComparison
       const technicalEligible = investigation?.classification !== 'Equivalencia técnica justificada' || comparison?.equivalent === true
       const candidates = match.candidates.filter((candidate) => {
        if (!words.length) return rawQuery ? candidate.path.toLowerCase().includes(rawQuery.toLowerCase()) : candidate.score >= .35
        const searchable = normalize(`${candidate.name} ${candidate.ref || ''} ${candidate.category || ''} ${candidate.detail || ''} ${candidate.path}`)
        return words.every((word) => searchable.includes(word))
      }).sort((a, b) => (b.score - a.score)).slice(0, 30)
       return <article className="redirects301-row" key={row.oldUrl}>
        <label className="redirects301-select"><input type="checkbox" checked={selected.includes(row.oldUrl)} onChange={(e) => setSelected(e.target.checked ? [...selected, row.oldUrl] : selected.filter((u) => u !== row.oldUrl))} /></label>
        <div className="redirects301-old"><strong>{row.oldUrl}</strong><small>{row.proposedDestination ? `Propuesta pendiente: ${row.proposalReason}` : row.matchReason || (match.safe ? `Coincidencia segura posible: ${match.best.reason}` : match.best ? `Revisar sugerencia: ${match.best.reason}` : 'Sin coincidencia clara')}</small></div>
        {investigation && <div className="redirects301-investigation">
          <strong>Propuesta investigada · {investigation.classification}</strong>
          <p><b>Estado registrado en la investigación:</b> {investigation.sourceStatus || 'No disponible'}</p>
          <p><b>Producto/categoría propuesto:</b> {investigation.currentProductName || investigation.investigationGroup || 'No especificado'}</p>
          <p><b>Referencia antigua:</b> {investigation.oldReference || 'No disponible'} · <b>Referencia actual:</b> {investigation.currentReference || 'No disponible'}</p>
          <p><b>Destino:</b> {investigation.destinationPath || 'Sin destino propuesto'} · <b>HTTP documentado en la auditoría:</b> {investigation.httpStatus ?? 'sin dato'}</p>
          <p><b>Evidencia:</b> {investigation.evidence || 'No incluida'} </p>
          <p><b>Hallazgo:</b> {investigation.finding || 'Sin hallazgo documentado'} · <b>Recomendación:</b> {investigation.recommendation || 'Revisión individual'}</p>
          {comparison && <div className="redirects301-comparison">
            <b>Comparación técnica del destino seleccionado: {comparison.equivalent ? 'sin conflictos detectados' : 'no verificada / incompatible'}</b>
            <ul>{comparison.fields.map((field) => <li key={field.field} className={`redirects301-diff ${field.result}`}>
              <span>{field.field}</span>: {field.oldValue ?? 'sin dato'} → {field.currentValue ?? 'sin dato'} ({field.result === 'match' ? 'coincide' : field.result === 'conflict' ? 'diferencia' : 'dato ausente'})
            </li>)}</ul>
            {comparison.reasons.map((reason) => <small key={reason}>{reason} </small>)}
          </div>}
          {technicalCandidates.length > 0 && <div className="redirects301-technical-candidates"><b>Productos actuales comparados (se recalcula al cambiar el catálogo)</b>
            {technicalCandidates.map(({ product, comparison: candidateComparison }) => <button key={productPath(product)} className="redirects301-technical-candidate" onClick={() => assign(row.oldUrl, productPath(product))}>
              <span>{product.name} · {product.ref || 'sin referencia'}</span>
              <small>{candidateComparison.equivalent ? 'Sin conflictos técnicos' : candidateComparison.conflicts.map((item) => `${item.field}: ${item.oldValue ?? '—'} ≠ ${item.currentValue ?? '—'}`).join('; ') || 'Evidencia insuficiente'}</small>
            </button>)}
          </div>}
          <label className="redirects301-relevance"><input type="checkbox" checked={row.targetRelevant === true} disabled={row.status === 'approved' || !row.destination || !technicalEligible} onChange={(event) => persist(rows.map((item) => item.oldUrl === row.oldUrl ? { ...item, targetRelevant: event.target.checked } : item), 'Confirmación manual de pertinencia actualizada.')} /> Confirmo manualmente que este destino es pertinente</label>
        </div>}
        <div className="redirects301-edit"><input list={`dest-${encodeURIComponent(row.oldUrl)}`} aria-label={`Buscar destino para ${row.oldUrl}`} placeholder="Buscar por nombre, referencia, medida, potencia, CRI o URL…" value={searchText[row.oldUrl] ?? row.destination ?? row.suggestedDestination ?? ''} onChange={(e) => setSearchText({ ...searchText, [row.oldUrl]: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') { const value = e.currentTarget.value, normalizedValue = normalize(value); const candidate = candidates.find((c) => c.path === value) || (normalizedValue ? candidates.find((c) => normalize(`${c.name} ${c.ref || ''} ${c.category || ''} ${c.detail || ''} ${c.path}`).includes(normalizedValue)) : null); if (candidate) assign(row.oldUrl, candidate.path) } }} /><datalist id={`dest-${encodeURIComponent(row.oldUrl)}`}>{candidates.map((c) => <option key={c.path} value={c.path}>{c.name} · {c.ref || c.category || c.type}</option>)}</datalist><div className="redirects301-candidates">{candidates.slice(0, 4).map((c) => <button key={c.path} className="redirects301-candidate" onClick={() => { setSearchText({ ...searchText, [row.oldUrl]: c.path }); assign(row.oldUrl, c.path) }}>{c.image && <img src={c.image} alt="" loading="lazy" />}<span><b>{c.name}</b><small>{c.ref} {c.category} · {c.reason}</small><small className="redirects301-url">{c.path}</small></span></button>)}</div><small>{row.destination ? `HTTP ${row.httpCheck?.status || 'pendiente'}${row.httpCheck?.detail ? ` · ${row.httpCheck.detail}` : ''}` : row.proposedDestination ? 'Propuesta cargada, pendiente de revisar y comprobar.' : 'Elige una sugerencia o busca en el catálogo/sitemap.'}</small></div>
        <div className="redirects301-controls">{row.proposedDestination && <button className="btn btn-primary btn-sm" onClick={() => assign(row.oldUrl, row.proposedDestination)}>Revisar propuesta</button>}<button className="btn btn-ghost btn-sm" onClick={() => approve([row.oldUrl])} disabled={!row.destination || !isKnownDestination(row.destination) || row.httpCheck?.status !== 200 || row.httpCheck?.result !== 'ok' || (investigation && row.targetRelevant !== true) || !technicalEligible}>Aprobar</button><button className="btn btn-ghost btn-sm" onClick={() => persist(rows.map((r) => r.oldUrl === row.oldUrl ? { ...r, status: 'missing', destination: '' } : r))}>Pendiente catálogo</button><button className="btn btn-ghost btn-sm" onClick={() => persist(rows.map((r) => r.oldUrl === row.oldUrl ? { ...r, status: 'rejected', destination: '', proposedDestination: '' } : r))}>Sin equivalencia</button><button className="btn btn-ghost btn-sm" onClick={() => { const next = rows.map((r) => { if (r.oldUrl !== row.oldUrl || r.status === 'approved') return r; const m = findMatches(r.oldUrl, products, categories, validPaths); return r.status === 'missing' ? { ...r, proposedDestination: m.safe ? m.best.path : '', proposalReason: m.safe ? m.best.reason : '', proposalScore: m.safe ? m.best.score : null } : m.best ? { ...r, destination: m.safe ? m.best.path : '', suggestedDestination: m.best.path, status: m.safe ? 'safe' : 'review', matchReason: m.best.reason, matchScore: m.best.score } : { ...r, destination: '', status: 'pending' } }); persist(next, 'Se actualizaron las sugerencias sin cambiar aprobaciones existentes.') }}>Volver a buscar</button><span className={`redirects301-state ${row.status}`}>{row.status === 'approved' ? 'Aprobada' : row.proposedDestination ? 'Propuesta sin aprobar' : row.status === 'missing' ? 'Pendiente catálogo' : row.status === 'rejected' ? 'Sin equivalencia' : row.status === 'safe' ? 'Segura' : row.status === 'review' ? 'Dudosa' : 'Pendiente'}</span></div>
      </article>
    })}{!visible.length && <p className="redirects301-empty">{rows.length ? 'No hay URLs en este grupo.' : 'Importa las URLs antiguas para comenzar.'}</p>}</div>
    {htaccessCode && <div className="redirects301-code-actions"><button className="btn btn-primary" onClick={() => { const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([htaccessCode], { type: 'text/plain' })); link.download = 'redirecciones-301.htaccess'; link.click(); URL.revokeObjectURL(link.href) }}>Descargar .htaccess</button><textarea className="redirects301-code" aria-label="Código completo htaccess" readOnly value={htaccessCode} onFocus={(e) => e.target.select()} /></div>}
  </section>
}
