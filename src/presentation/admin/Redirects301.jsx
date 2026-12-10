import { useEffect, useMemo, useState } from 'react'
import { productPath } from '../../domain/catalog/slug.js'
import { checkRedirectTargets, loadRedirects, saveRedirects } from '../../infrastructure/seo/redirectsRepository.js'
import '../styles/redirects-301.css'

const normalize = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const pathOf = (value) => {
  try { return new URL(value, 'https://led-iluminacion.es').pathname.replace(/\/+$/, '') || '/' } catch { return '' }
}
const parseCsv = (text) => {
  const rows = []
  let row = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char === '"' && quoted && text[i + 1] === '"') { cell += '"'; i++ }
    else if (char === '"') quoted = !quoted
    else if (char === ',' && !quoted) { row.push(cell); cell = '' }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i++
      row.push(cell); if (row.some((item) => item.trim())) rows.push(row)
      row = []; cell = ''
    } else cell += char
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows
}
const tokenize = (value) => normalize(value).split('-').filter((part) => part.length > 2)

function findMatches(oldUrl, products, categories, validPaths) {
  const oldPath = pathOf(oldUrl)
  const slug = normalize(oldPath.split('/').filter(Boolean).at(-1))
  const exactPath = validPaths.has(oldPath === '/' ? '/' : `${oldPath}/`)
  const candidates = [
    ...products.filter((item) => item.published !== false).map((item) => ({ type: 'producto', name: item.name, path: productPath(item), words: `${item.name} ${item.ref || ''} ${item.slug || ''}` })),
    ...categories.map((item) => ({ type: 'categoría', name: item.name, path: `/categoria/${item.slug}/`, words: `${item.name} ${item.slug}` })),
  ].map((candidate) => {
    const candidateSlug = normalize(candidate.words)
    const exact = candidateSlug === slug || normalize(candidate.path) === slug
    const left = new Set(tokenize(slug)), right = new Set(tokenize(candidateSlug))
    const score = exact ? 1 : left.size ? [...left].filter((word) => right.has(word)).length / left.size : 0
    return { ...candidate, score, exact, valid: validPaths.has(candidate.path) }
  }).filter((candidate) => candidate.score >= 0.35 && candidate.valid).sort((a, b) => b.score - a.score)
  return { exactPath, candidates: candidates.slice(0, 5) }
}

export default function Redirects301({ products, categories }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [checking, setChecking] = useState(false)
  const [sitemapUrls, setSitemapUrls] = useState([])
  const [message, setMessage] = useState('')
  const [filter, setFilter] = useState('')
  const validPaths = useMemo(() => new Set(sitemapUrls.map((url) => new URL(url).pathname)), [sitemapUrls])
  useEffect(() => {
    let active = true
    loadRedirects().then((saved) => { if (active) setRows(saved) }).catch((error) => { if (active) setMessage(error.message || 'No se pudieron cargar las redirecciones de Firebase.') }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  const save = (next) => {
    setRows(next)
    saveRedirects(next).then(() => setMessage('Cambios guardados en Firebase.')).catch((error) => setMessage(`No se guardó en Firebase: ${error.message}`))
  }
  const loadSitemap = async () => {
    try {
      const response = await fetch('/sitemap.xml')
      if (!response.ok) throw new Error('No se pudo leer el sitemap publicado.')
      const xml = new DOMParser().parseFromString(await response.text(), 'application/xml')
      const urls = [...xml.querySelectorAll('loc')].map((node) => node.textContent.trim()).filter((url) => url.startsWith('https://boralba.es/'))
      setSitemapUrls(urls); setMessage(`${urls.length} destinos cargados. Usa «Comprobar HTTP» para validar la respuesta real.`)
    } catch (error) { setMessage(error.message) }
  }
  const importFile = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    const parsed = parseCsv(await file.text())
    const headers = parsed.shift()?.map((header) => header.trim().toLowerCase().replace(/^"|"$/g, '')) || []
    const urlIndex = headers.findIndex((header) => /url_antigua|url antigua|url|pagina|page/.test(header))
    const imported = parsed.map((cells) => cells[urlIndex >= 0 ? urlIndex : 0]?.trim()).filter((url) => /^https?:\/\//i.test(url))
    const merged = [...new Set([...rows.map((row) => row.oldUrl), ...imported])]
    const next = merged.map((oldUrl) => rows.find((row) => row.oldUrl === oldUrl) || { oldUrl, destination: '', status: 'pending' })
    save(next); setMessage(`${imported.length} URLs importadas. ${next.length} URLs únicas en la lista.`); event.target.value = ''
  }
  const importHtaccess = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    const text = await file.text()
    const rules = [...text.matchAll(/^\s*Redirect(?:\s+301)?\s+(\S+)\s+(https:\/\/(?:www\.)?boralba\.es\S*)/gim)]
    const imported = rules.map(([, source, target]) => ({ oldUrl: `https://led-iluminacion.es${source.startsWith('/') ? source : `/${source}`}`, destination: new URL(target).pathname, status: 'pending', importedHtaccess: true }))
    const byUrl = new Map(rows.map((row) => [row.oldUrl, row]))
    imported.forEach((row) => {
      const current = byUrl.get(row.oldUrl)
      byUrl.set(row.oldUrl, current
        ? { ...current, previousDestination: row.destination, ...(current.destination === row.destination && current.status === 'approved' ? {} : { destination: row.destination, status: 'pending', httpCheck: null }) }
        : row)
    })
    const catchAll = /^\s*RedirectMatch\s+301\s+\^\(\.\*\)\$/im.test(text)
    save([...byUrl.values()])
    setMessage(`${imported.length} reglas explícitas comparadas. ${catchAll ? 'Se detectó una regla global a portada: no se importa como equivalencia válida.' : ''}`)
    event.target.value = ''
  }
  const checkHttp = async () => {
    const redirectOrigin = import.meta.env.VITE_FIREBASE_EMULATOR_MODE === 'true' ? window.location.origin : 'https://boralba.es'
    const targets = [...new Set(rows.filter((row) => row.destination && validPaths.has(row.destination)).map((row) => `${redirectOrigin}${row.destination}`))]
    if (!targets.length) { setMessage('Carga el sitemap y selecciona destinos antes de comprobar HTTP.'); return }
    setChecking(true)
    try {
      const results = []
      for (let offset = 0; offset < targets.length; offset += 20) {
        results.push(...await checkRedirectTargets(targets.slice(offset, offset + 20)))
      }
      const byUrl = new Map(results.map((result) => [new URL(result.url).pathname, result]))
      const next = rows.map((row) => {
        const httpCheck = byUrl.get(row.destination)
        return httpCheck ? { ...row, httpCheck } : row
      })
      setRows(next); await saveRedirects(next)
      setMessage(`Comprobación HTTP completada: ${results.length} destinos.`)
    } catch (error) { setMessage(error.message || 'No se pudo completar la comprobación HTTP.') } finally { setChecking(false) }
  }
  const update = (index, changes) => save(rows.map((row, i) => i === index ? { ...row, ...changes } : row))
  const downloadable = rows.filter((row) => row.status === 'approved' && validPaths.has(row.destination) && row.httpCheck?.status === 200 && row.httpCheck?.result === 'ok')
  const download = () => {
    const rules = downloadable.map((row) => `Redirect 301 ${pathOf(row.oldUrl)} https://boralba.es${row.destination}`).join('\n')
    const blob = new Blob([`# Revisar antes de aplicar manualmente. Destinos del sitemap; no modifica el hosting.\n${rules}\n`], { type: 'text/plain' })
    const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = 'redirecciones-301.htaccess'; link.click(); URL.revokeObjectURL(link.href)
  }
  const visible = rows.filter((row) => `${row.oldUrl} ${row.destination}`.toLowerCase().includes(filter.toLowerCase()))
  const pendingCatalog = rows.filter((row) => row.status === 'missing')
  const counts = { approved: rows.filter((row) => row.status === 'approved').length, pending: rows.filter((row) => row.status === 'pending').length, rejected: rows.filter((row) => row.status === 'rejected').length, errors: rows.filter((row) => ['error', 'not-found', 'redirect', 'unavailable'].includes(row.httpCheck?.result)).length }

  return <section className="redirects301">
    <header><div><h2>Redirecciones 301</h2><p>Relaciona las URLs de led-iluminacion.es con páginas realmente existentes en boralba.es.</p></div><button className="btn btn-ghost" onClick={loadSitemap}>Cargar sitemap actual</button></header>
    <div className="redirects301-warning"><strong>Revisión manual obligatoria</strong><span>Este apartado no cambia Plesk, hosting, DNS, Microsoft 365 ni correo. No se proponen redirecciones a portada por defecto.</span></div>
    <div className="redirects301-actions"><label className="btn btn-primary">Importar CSV<input type="file" accept=".csv,text/csv" onChange={importFile} hidden /></label><label className="btn btn-ghost">Comparar .htaccess<input type="file" accept=".htaccess,text/plain" onChange={importHtaccess} hidden /></label><button className="btn btn-ghost" onClick={checkHttp} disabled={checking || !sitemapUrls.length}>{checking ? 'Comprobando…' : 'Comprobar HTTP'}</button><button className="btn btn-ghost" disabled={!downloadable.length} onClick={download}>Revisar y descargar ({downloadable.length})</button><input aria-label="Buscar URLs" placeholder="Buscar URL…" value={filter} onChange={(event) => setFilter(event.target.value)} /></div>
    <div className="redirects301-summary"><span>URLs antiguas <b>{rows.length}</b></span><span>Aprobadas <b>{counts.approved}</b></span><span>Pendientes <b>{counts.pending}</b></span><span>Sin equivalencia <b>{counts.rejected}</b></span><span>Errores HTTP <b>{counts.errors}</b></span></div>
    <p className="redirects301-status" role="status">{loading ? 'Cargando desde Firebase…' : message || `${rows.length} URLs guardadas en Firebase · ${pendingCatalog.length} pendientes de catálogo`}</p>
    {!sitemapUrls.length && <p className="redirects301-empty">Carga el sitemap para contrastar destinos antes de aprobarlos y descargarlos.</p>}
    {pendingCatalog.length > 0 && <p className="redirects301-pending"><strong>{pendingCatalog.length} referencias pendientes de incorporar al catálogo</strong> — no se exportarán como redirecciones.</p>}
    <div className="redirects301-list">{visible.map((row) => {
      const index = rows.indexOf(row), match = findMatches(row.oldUrl, products, categories, validPaths)
      return <article className="redirects301-row" key={row.oldUrl}>
        <div className="redirects301-old"><strong>{row.oldUrl}</strong><small>{match.exactPath ? 'Ruta exacta en sitemap' : match.candidates.length ? 'Posibles equivalencias — revisar' : 'Sin equivalencia confirmada'}</small></div>
        <div className="redirects301-edit"><select aria-label={`Candidato para ${row.oldUrl}`} value={row.destination} onChange={(event) => update(index, { destination: event.target.value, status: 'pending' })}><option value="">Sin destino aprobado</option>{match.candidates.map((candidate) => <option key={candidate.path} value={candidate.path}>{candidate.type}: {candidate.name} · {Math.round(candidate.score * 100)}%</option>)}{sitemapUrls.map((url) => { const path = new URL(url).pathname; return <option key={path} value={path}>{path}</option> })}</select><small>{row.destination ? validPaths.has(row.destination) ? `Sitemap · HTTP ${row.httpCheck?.status || 'pendiente'}${row.httpCheck?.result === 'redirect' ? ' · redirección intermedia 301/302' : ''}${row.httpCheck?.detail ? ` · ${row.httpCheck.detail}` : ''}` : 'Destino no validado: fuera del sitemap' : 'Sin destino'}{row.previousDestination && ` · En archivo anterior: ${row.previousDestination}`}</small></div>
        <div className="redirects301-controls"><button className="btn btn-ghost btn-sm" onClick={() => update(index, { status: 'approved' })} disabled={!row.destination || !validPaths.has(row.destination) || row.httpCheck?.status !== 200 || row.httpCheck?.result !== 'ok'}>Aprobar</button><button className="btn btn-ghost btn-sm" onClick={() => update(index, { status: 'missing', destination: '' })}>Pendiente catálogo</button><button className="btn btn-ghost btn-sm" onClick={() => update(index, { status: 'rejected', destination: '' })}>Sin equivalencia</button><span className={`redirects301-state ${row.status}`}>{row.status === 'approved' ? 'Aprobada' : row.status === 'missing' ? 'Pendiente catálogo' : row.status === 'rejected' ? 'Sin equivalencia' : 'Pendiente'}</span></div>
      </article>
    })}{!visible.length && <p className="redirects301-empty">{rows.length ? 'No hay URLs que coincidan con la búsqueda.' : 'Importa el CSV de Search Console para empezar.'}</p>}</div>
  </section>
}
