import { useEffect, useMemo, useState } from 'react'
import { productPath } from '../../domain/catalog/slug.js'
import { checkRedirectTargets, loadRedirects, saveRedirects } from '../../infrastructure/seo/redirectsRepository.js'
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
function findMatches(oldUrl, products, categories, validPaths) {
  const oldPath = pathOf(oldUrl), slug = oldPath.split('/').filter(Boolean).at(-1) || ''
  const source = normalize(slug)
  const candidates = [
    ...products.filter((p) => p.published !== false).map((p) => ({ type: 'Producto', name: p.name, image: p.image, ref: p.ref, category: p.categoryName || p.category, detail: productText(p), path: productPath(p) })),
    ...categories.map((c) => ({ type: 'Categoría', name: c.name, category: c.name, detail: c.name, path: `/categoria/${c.slug}/` })),
    ...[...validPaths].map((path) => ({ type: 'Página', name: path === '/' ? 'Inicio' : path.split('/').filter(Boolean).at(-1).replace(/[-_]/g, ' '), detail: path, path })),
  ].filter((c) => validPaths.has(c.path))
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
  const validPaths = useMemo(() => new Set(sitemapUrls.map((url) => new URL(url).pathname)), [sitemapUrls])
  useEffect(() => { let active = true; loadRedirects().then((saved) => { if (active) setRows(saved) }).catch((e) => { if (active) setMessage(e.message || 'No se pudieron cargar las redirecciones.') }).finally(() => { if (active) setLoading(false) }); return () => { active = false } }, [])
  const persist = async (next, success = 'Cambios guardados en Firebase.') => {
    try {
      await saveRedirects(next)
      setRows(next)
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
    if (!sitemapUrls.length || !rows.length) return
    const next = rows.map((row) => {
      if (row.status === 'approved' || row.status === 'rejected' || row.status === 'missing') return row
      const match = findMatches(row.oldUrl, products, categories, validPaths)
      if (row.destination) {
        return match.safe && row.destination === match.best.path && row.status !== 'safe'
          ? { ...row, status: 'safe', matchReason: match.best.reason, matchScore: match.best.score }
          : row
      }
      return match.safe ? { ...row, destination: match.best.path, matchReason: match.best.reason, matchScore: match.best.score, status: 'safe' } : match.best ? { ...row, suggestedDestination: match.best.path, matchReason: match.best.reason, matchScore: match.best.score, status: 'review' } : row
    })
    if (next.some((r, i) => r !== rows[i])) persist(next, 'Coincidencias sugeridas guardadas. Las seguras están listas para revisar y aprobar.')
  // Deliberately rerun only when newly loaded catalog/sitemap changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sitemapUrls, products, categories])
  const importFile = async (event) => {
    const file = event.target.files?.[0]; if (!file) return
    const parsed = parseCsv(await file.text()), headers = parsed.shift()?.map((h) => h.trim().toLowerCase()) || []
    const col = headers.findIndex((h) => /url_antigua|url antigua|url|pagina|page/.test(h))
    const imported = parsed.map((r) => r[col >= 0 ? col : 0]?.trim()).filter((u) => /^https?:\/\//i.test(u))
    const byUrl = new Map(rows.map((r) => [r.oldUrl, r])); imported.forEach((oldUrl) => { if (!byUrl.has(oldUrl)) byUrl.set(oldUrl, { oldUrl, destination: '', status: 'pending' }) })
    await persist([...byUrl.values()], `${imported.length} URLs procesadas; se conservaron las decisiones existentes.`); event.target.value = ''
  }
  const assign = (oldUrl, destination) => {
    const match = findMatches(oldUrl, products, categories, validPaths)
    const isSafe = match.safe && match.best.path === destination
    const next = rows.map((r) => r.oldUrl === oldUrl ? { ...r, destination, status: r.status === 'approved' ? 'approved' : isSafe ? 'safe' : 'pending', httpCheck: r.destination === destination ? r.httpCheck : null, matchReason: isSafe ? match.best.reason : '', matchScore: isSafe ? match.best.score : null } : r)
    persist(next)
  }
  const checkHttp = async () => {
    const origin = import.meta.env.VITE_FIREBASE_EMULATOR_MODE === 'true' ? window.location.origin : 'https://boralba.es'
    const targets = [...new Set(rows.filter((r) => selected.includes(r.oldUrl) && r.destination && validPaths.has(r.destination)).map((r) => `${origin}${r.destination}`))]
    if (!targets.length) { setMessage('Selecciona filas con destino para comprobar.'); return }
    setChecking(true)
    try {
      const results = []; for (let i = 0; i < targets.length; i += 20) results.push(...await checkRedirectTargets(targets.slice(i, i + 20)))
      const byPath = new Map(results.map((r) => [new URL(r.url).pathname, r]))
      const next = rows.map((r) => byPath.has(r.destination) ? { ...r, httpCheck: byPath.get(r.destination) } : r)
      await persist(next, `Comprobación HTTP completada: ${results.length} destinos. HTTP 200 no confirma equivalencia de producto.`)
    } catch (e) { setMessage(e.message || 'No se pudo completar la comprobación HTTP.') } finally { setChecking(false) }
  }
  const approve = async (urls) => {
    const eligible = rows.filter((r) => urls.includes(r.oldUrl) && r.status !== 'approved' && r.destination && validPaths.has(r.destination) && r.httpCheck?.status === 200 && r.httpCheck?.result === 'ok')
    if (!eligible.length) {
      setMessage('No hay coincidencias verificadas para aprobar. Revisa el destino y vuelve a comprobarlo por HTTP.')
      return
    }
    const eligibleUrls = new Set(eligible.map((r) => r.oldUrl))
    const next = rows.map((r) => eligibleUrls.has(r.oldUrl) ? { ...r, status: 'approved', approvedAt: new Date().toISOString() } : r)
    const ok = await persist(next, `${eligible.length} coincidencia${eligible.length === 1 ? '' : 's'} aprobada${eligible.length === 1 ? '' : 's'} y guardada${eligible.length === 1 ? '' : 's'} en Firebase.`)
    if (ok) setSelected([])
  }
  const count = (status) => rows.filter((r) => status === 'errors' ? ['error', 'not-found', 'redirect', 'unavailable'].includes(r.httpCheck?.result) : r.status === status).length
  const buckets = [['needs', 'Requieren revisión', rows.filter((r) => ['safe', 'review', 'pending'].includes(r.status))], ['missing', 'Pendientes de catálogo', rows.filter((r) => r.status === 'missing')], ['rejected', 'Sin equivalencia', rows.filter((r) => r.status === 'rejected')], ['approved', 'Aprobadas', rows.filter((r) => r.status === 'approved')], ['errors', 'Errores HTTP', rows.filter((r) => ['error', 'not-found', 'redirect', 'unavailable'].includes(r.httpCheck?.result))]]
  const current = buckets.find(([key]) => key === group)?.[2] || []
  const visible = current.filter((r) => `${r.oldUrl} ${r.destination} ${r.matchReason}`.toLowerCase().includes(filter.toLowerCase()))
  const exportRules = useMemo(() => {
    const sources = new Set()
    return rows.flatMap((row) => {
      if (row.status !== 'approved' || !row.destination || !validPaths.has(row.destination) || row.httpCheck?.status !== 200 || row.httpCheck?.result !== 'ok' || isSameHostLoop(row)) return []
      const source = pathOf(row.oldUrl)
      if (!source || sources.has(source)) return []
      sources.add(source)
      const rule = source === '/'
        ? `RedirectMatch 301 ^/$ https://boralba.es${row.destination}`
        : `Redirect 301 ${source} https://boralba.es${row.destination}`
      return [rule]
    })
  }, [rows, validPaths])
  const download = () => {
    const code = `# Revisar antes de aplicar manualmente. No modifica el hosting.\n# Comprueba reglas generales RedirectMatch/RewriteRule: pueden interceptar estas rutas.\n${exportRules.join('\n')}\n`
    setHtaccessCode(code); setGroup('approved'); setMessage('Código generado para revisión. No se aplica automáticamente.')
  }
  const counts = { safe: count('safe'), review: count('review'), missing: count('missing'), rejected: count('rejected'), approved: count('approved'), errors: count('errors') }
  const approvedSources = new Set(rows.filter((r) => r.status === 'approved').map((r) => pathOf(r.oldUrl)))
  const safeToApprove = rows.filter((r) => r.status === 'safe' && r.destination && validPaths.has(r.destination) && r.httpCheck?.status === 200 && r.httpCheck?.result === 'ok' && !approvedSources.has(pathOf(r.oldUrl))).map((r) => r.oldUrl)
  const uniqueOldPaths = new Set(rows.map((row) => pathOf(row.oldUrl)))
  const duplicateOldPaths = rows.length - uniqueOldPaths.size
  return <section className="redirects301">
    <header><div><h2>Redirecciones 301</h2><p>Asigna destinos con sugerencias automáticas; tú decides qué equivalencias aprobar.</p></div><button className="btn btn-ghost" onClick={loadSitemap}>Actualizar sitemap y buscar coincidencias</button></header>
    <div className="redirects301-warning"><strong>No se aplica ninguna redirección real</strong><span>Las aprobaciones se guardan en Firebase. El archivo se descarga para revisión y aplicación manual.</span></div>
    <div className="redirects301-actions"><label className="btn btn-primary">Importar CSV<input type="file" accept=".csv,text/csv" onChange={importFile} hidden /></label><button className="btn btn-ghost" onClick={loadSitemap}>Cargar sitemap</button><button className="btn btn-ghost" onClick={() => approve(selected)} disabled={!selected.length}>Aprobar seleccionadas</button><button className="btn btn-ghost" onClick={() => approve(safeToApprove)} disabled={!safeToApprove.length}>Aprobar coincidencias seguras ({safeToApprove.length})</button><button className="btn btn-ghost" onClick={checkHttp} disabled={checking || !selected.length}>{checking ? 'Comprobando…' : 'Comprobar seleccionadas'}</button><button className="btn btn-ghost" disabled={!exportRules.length} onClick={download}>Preparar .htaccess ({exportRules.length})</button><input aria-label="Buscar URLs" placeholder="Buscar URL antigua o destino…" value={filter} onChange={(e) => setFilter(e.target.value)} /></div>
    <p className="redirects301-status">URLs guardadas: {rows.length} · Rutas únicas: {uniqueOldPaths.size} · Rutas repetidas: {duplicateOldPaths} · Seguras: {counts.safe} · Dudosas: {counts.review} · Pendientes: {count('pending')} · Aprobadas: {counts.approved}</p>
    <nav className="redirects301-tabs">{buckets.map(([key, title, bucketRows]) => <button key={key} className={group === key ? 'active' : ''} onClick={() => setGroup(key)}>{title} <b>{bucketRows.length}</b></button>)}</nav>
    <p className="redirects301-status" role="status">{loading ? 'Cargando desde Firebase…' : message || `${rows.length} URLs conservadas en Firebase.`}</p>
    {!sitemapUrls.length && <p className="redirects301-empty">Carga el sitemap actual para sugerir coincidencias y validar destinos.</p>}
    <div className="redirects301-list">{visible.map((row) => {
      const match = findMatches(row.oldUrl, products, categories, validPaths), rawQuery = (searchText[row.oldUrl] || '').trim(), query = normalize(rawQuery), words = query.split(' ').filter(Boolean)
      const candidates = match.candidates.filter((candidate) => {
        if (!words.length) return rawQuery ? candidate.path.toLowerCase().includes(rawQuery.toLowerCase()) : candidate.score >= .35
        const searchable = normalize(`${candidate.name} ${candidate.ref || ''} ${candidate.category || ''} ${candidate.detail || ''} ${candidate.path}`)
        return words.every((word) => searchable.includes(word))
      }).sort((a, b) => (b.score - a.score)).slice(0, 30)
      return <article className="redirects301-row" key={row.oldUrl}>
        <label className="redirects301-select"><input type="checkbox" checked={selected.includes(row.oldUrl)} onChange={(e) => setSelected(e.target.checked ? [...selected, row.oldUrl] : selected.filter((u) => u !== row.oldUrl))} /></label>
        <div className="redirects301-old"><strong>{row.oldUrl}</strong><small>{row.matchReason || (match.safe ? `Coincidencia segura posible: ${match.best.reason}` : match.best ? `Revisar sugerencia: ${match.best.reason}` : 'Sin coincidencia clara')}</small></div>
        <div className="redirects301-edit"><input list={`dest-${encodeURIComponent(row.oldUrl)}`} aria-label={`Buscar destino para ${row.oldUrl}`} placeholder="Buscar por nombre, referencia, medida, potencia, CRI o URL…" value={searchText[row.oldUrl] ?? row.destination ?? row.suggestedDestination ?? ''} onChange={(e) => setSearchText({ ...searchText, [row.oldUrl]: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') { const value = e.currentTarget.value, normalizedValue = normalize(value); const candidate = candidates.find((c) => c.path === value) || (normalizedValue ? candidates.find((c) => normalize(`${c.name} ${c.ref} ${c.category || ''} ${c.detail || ''} ${c.path}`).includes(normalizedValue)) : null); if (candidate) assign(row.oldUrl, candidate.path) } }} /><datalist id={`dest-${encodeURIComponent(row.oldUrl)}`}>{candidates.map((c) => <option key={c.path} value={c.path}>{c.name} · {c.ref || c.category || c.type}</option>)}</datalist><div className="redirects301-candidates">{candidates.slice(0, 4).map((c) => <button key={c.path} className="redirects301-candidate" onClick={() => { setSearchText({ ...searchText, [row.oldUrl]: c.path }); assign(row.oldUrl, c.path) }}>{c.image && <img src={c.image} alt="" loading="lazy" />}<span><b>{c.name}</b><small>{c.ref} {c.category} · {c.reason}</small><small className="redirects301-url">{c.path}</small></span></button>)}</div><small>{row.destination ? `HTTP ${row.httpCheck?.status || 'pendiente'}${row.httpCheck?.detail ? ` · ${row.httpCheck.detail}` : ''}` : 'Elige una sugerencia o busca en el catálogo/sitemap.'}</small></div>
        <div className="redirects301-controls"><button className="btn btn-ghost btn-sm" onClick={() => approve([row.oldUrl])} disabled={!row.destination || !validPaths.has(row.destination) || row.httpCheck?.status !== 200 || row.httpCheck?.result !== 'ok'}>Aprobar</button><button className="btn btn-ghost btn-sm" onClick={() => persist(rows.map((r) => r.oldUrl === row.oldUrl ? { ...r, status: 'missing', destination: '' } : r))}>Pendiente catálogo</button><button className="btn btn-ghost btn-sm" onClick={() => persist(rows.map((r) => r.oldUrl === row.oldUrl ? { ...r, status: 'rejected', destination: '' } : r))}>Sin equivalencia</button><button className="btn btn-ghost btn-sm" onClick={() => { const next = rows.map((r) => { if (r.oldUrl !== row.oldUrl || r.status === 'approved') return r; const m = findMatches(r.oldUrl, products, categories, validPaths); return m.best ? { ...r, destination: m.safe ? m.best.path : '', suggestedDestination: m.best.path, status: m.safe ? 'safe' : 'review', matchReason: m.best.reason, matchScore: m.best.score } : { ...r, destination: '', status: 'pending' } }); persist(next, 'Se han actualizado las sugerencias; las aprobaciones existentes se conservaron.') }}>Volver a buscar</button><span className={`redirects301-state ${row.status}`}>{row.status === 'approved' ? 'Aprobada' : row.status === 'missing' ? 'Pendiente catálogo' : row.status === 'rejected' ? 'Sin equivalencia' : row.status === 'safe' ? 'Segura' : row.status === 'review' ? 'Dudosa' : 'Pendiente'}</span></div>
      </article>
    })}{!visible.length && <p className="redirects301-empty">{rows.length ? 'No hay URLs en este grupo.' : 'Importa las URLs antiguas para comenzar.'}</p>}</div>
    {htaccessCode && <div className="redirects301-code-actions"><button className="btn btn-primary" onClick={() => { const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([htaccessCode], { type: 'text/plain' })); link.download = 'redirecciones-301.htaccess'; link.click(); URL.revokeObjectURL(link.href) }}>Descargar .htaccess</button><textarea className="redirects301-code" aria-label="Código completo htaccess" readOnly value={htaccessCode} onFocus={(e) => e.target.select()} /></div>}
  </section>
}
