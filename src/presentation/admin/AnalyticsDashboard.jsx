import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../application/identity/AuthContext'
import { analyticsDataConfig, canResumeAnalytics, connectAnalytics, disconnectAnalytics, fetchAnalyticsReport, isAnalyticsConnected } from '../../infrastructure/analytics/googleAnalyticsDataClient.js'
import { optimizationHistoryRepository } from '../../infrastructure/optimization/optimizationHistoryRepository.js'

const fmt = (value) => value == null ? '—' : Number(value).toLocaleString('es-ES', { maximumFractionDigits: 1 })
const date = (offset) => { const value = new Date(); value.setDate(value.getDate() - offset); return value.toISOString().slice(0, 10) }
const csv = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
const eventLabels = { add_to_quote: 'Productos añadidos al presupuesto', quote_request_start: 'Solicitudes iniciadas', quote_request_success: 'Solicitudes enviadas', contact_form_success: 'Formularios de contacto enviados', remove_from_quote: 'Productos retirados', file_download: 'Descargas de fichas', search: 'Búsquedas internas', view_item: 'Visitas a productos', click_phone: 'Clics en teléfono', click_email: 'Clics en correo' }

export default function AnalyticsDashboard({ products = [], categoryLabel = (value) => value }) {
  const { user } = useAuth()
  const [range, setRange] = useState({ startDate: date(27), endDate: date(0) })
  const [report, setReport] = useState(null)
  const [status, setStatus] = useState(analyticsDataConfig.isConfigured ? (isAnalyticsConnected() ? 'connected' : 'disconnected') : 'not-configured')
  const [error, setError] = useState('')
  const [sort, setSort] = useState('views')
  const [recommendationHistory, setRecommendationHistory] = useState([])
  const resumeTried = useRef(false)

  const load = useCallback(async () => {
    setStatus('loading'); setError('')
    try { const result = await fetchAnalyticsReport(range); setReport(result.data); setStatus('connected') } catch (loadError) { setStatus('error'); setError(loadError.message) }
  }, [range])
  useEffect(() => {
    if (resumeTried.current || status !== 'disconnected' || !canResumeAnalytics()) return
    resumeTried.current = true
    connectAnalytics({ loginHint: user?.email }).then(load).catch((loadError) => { setStatus(loadError.code === 'consent_required' || loadError.code === 'interaction_required' ? 'requires-consent' : 'disconnected'); setError(loadError.message) })
  }, [load, status, user?.email])
  useEffect(() => { optimizationHistoryRepository.list().then(setRecommendationHistory).catch(() => {}) }, [])
  const connect = async (forceConsent = false) => {
    setStatus('authorizing'); setError('')
    try { await connectAnalytics({ loginHint: user?.email, forceConsent }); await load() } catch (connectError) { setStatus(connectError.code === 'consent_required' || connectError.code === 'interaction_required' ? 'requires-consent' : 'error'); setError(connectError.message) }
  }
  const sortedProducts = useMemo(() => [...(report?.products || [])].sort((a, b) => Number(b[sort] || 0) - Number(a[sort] || 0)), [report, sort])
  const productById = useMemo(() => new Map(products.map((product) => [String(product.id), product])), [products])
  const productRows = useMemo(() => {
    const measured = new Map((report?.products || []).map((row) => [String(row.id), row]))
    return products.map((product) => ({ product, views: measured.get(String(product.id))?.views || 0 }))
  }, [products, report])
  const exportCsv = () => {
    const rows = [['Producto', 'Visualizaciones'], ...sortedProducts.map((row) => [row.name, row.views])]
    const blob = new Blob([rows.map((row) => row.map(csv).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' }); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'boralba-analitica-productos.csv'; link.click(); URL.revokeObjectURL(url)
  }
  if (status === 'not-configured') return <AnalyticsShell><State title="Analytics no configurado" text="Falta la configuración de conexión. No se muestran datos simulados." /></AnalyticsShell>
  return <AnalyticsShell>
     <header className="analytics-heading"><div><span className="admin-kicker">Medición consentida · GA4</span><h2>Analítica web</h2><p className="muted">Datos reales de la propiedad {analyticsDataConfig.propertyId} y el flujo {analyticsDataConfig.streamId}. El panel de administración no se mide.</p></div><div className="analytics-actions"><label>Desde<input type="date" value={range.startDate} onChange={(e) => setRange({ ...range, startDate: e.target.value })} /></label><label>Hasta<input type="date" value={range.endDate} onChange={(e) => setRange({ ...range, endDate: e.target.value })} /></label><button className="btn btn-primary btn-sm" onClick={load} disabled={['loading', 'authorizing'].includes(status)}>Actualizar</button><button className="btn btn-outline btn-sm" onClick={exportCsv} disabled={!report}>CSV</button></div></header>
    <div className={`analytics-connection analytics-connection--${status}`}><strong>{({ connected: 'Conectado con Google Analytics', disconnected: 'Cuenta de Google no conectada', loading: 'Consultando datos reales…', authorizing: 'Esperando autorización de Google…', 'requires-consent': 'Es necesaria una autorización', error: 'No se pudo consultar Analytics' })[status]}</strong>{error && <span>{error}</span>}{['disconnected', 'error', 'requires-consent'].includes(status) && <button className="btn btn-primary btn-sm" onClick={() => connect(status === 'requires-consent')}>{status === 'requires-consent' ? 'Autorizar Analytics' : 'Conectar Analytics'}</button>}{status === 'connected' && <button className="btn btn-ghost btn-sm" onClick={() => { disconnectAnalytics(); setStatus('disconnected'); setReport(null) }}>Desconectar</button>}</div>
    {status !== 'connected' || !report ? <State title={status === 'loading' ? 'Cargando datos' : 'Conecta Google Analytics'} text={status === 'loading' ? 'Estamos consultando la API de solo lectura.' : 'Autoriza el acceso para consultar estadísticas reales, sin datos ficticios.'} /> : <>
      <Section number="1" title="Resumen general"><Summary report={report} /></Section>
      <Section number="2" title="Procedencia de los visitantes"><Panel title="Canales de entrada" error={report.errors?.sources} state={report.states?.sources}><MiniTable headers={['Canal', 'Visitantes', 'Sesiones']} rows={(report.sources || []).map((r) => [r.name, fmt(r.users), fmt(r.sessions)])} /></Panel></Section>
      <Section number="3" title="Rendimiento de productos y categorías"><div className="analytics-grid"><Panel title="Productos: visitas, usuarios y acciones" error={report.errors?.products || report.errors?.productActions} state={report.states?.products}><div className="analytics-table-tools"><label>Ordenar <select value={sort} onChange={(e) => setSort(e.target.value)}><option value="views">Visualizaciones</option><option value="users">Usuarios únicos</option></select></label><button className="btn btn-outline btn-sm" onClick={exportCsv}>Exportar CSV</button></div><MiniTable headers={['Producto', 'Vistas', 'Usuarios', 'Añadidos', 'Solicitudes', 'Conversión*']} rows={sortedProducts.slice(0, 10).map((r) => { const add = Number(r.add_to_quote || 0); return [r.id && productById.has(String(r.id)) ? <Link key={r.id} to={`/admin?editar=${encodeURIComponent(r.id)}&volver=analytics`}>{productById.get(String(r.id)).name}</Link> : r.name, fmt(r.views), fmt(r.users), fmt(add), fmt(r.quote_request_success || 0), r.views >= 30 ? `${fmt((add / r.views) * 100)}%` : 'Datos insuficientes'] })} /></Panel><Panel title="Productos publicados sin visitas" error={report.errors?.products} state={report.states?.products}><MiniTable headers={['Producto', 'Categoría', 'Acción']} rows={productRows.filter((row) => row.views === 0).slice(0, 10).map(({ product }) => [product.name, categoryLabel(product.category), <Link key={product.id} to={`/admin?editar=${encodeURIComponent(product.id)}&volver=analytics`}>Revisar ficha →</Link>])} /></Panel><Panel title="Categorías más consultadas" error={report.errors?.categories} state={report.states?.categories}><MiniTable headers={['Categoría', 'Visualizaciones']} rows={(report.categories || []).slice(0, 10).map((r) => [r.name, fmt(r.views)])} /></Panel><Panel title="Páginas de categoría" error={report.errors?.categoryPages} state={report.states?.categoryPages}><MiniTable headers={['Página', 'Visualizaciones']} rows={(report.categoryPages || []).slice(0, 10).map((r) => [r.page, fmt(r.views)])} /></Panel><Panel title="Páginas de entrada" error={report.errors?.landing} state={report.states?.landing}><MiniTable headers={['Página', 'Sesiones', 'Visitantes']} rows={(report.landing || []).slice(0, 10).map((r) => [r.page, fmt(r.sessions), fmt(r.users)])} /></Panel><Panel title="Búsquedas internas" error={report.errors?.searches} state={report.states?.searches}><MiniTable headers={['Búsqueda', 'Veces']} rows={(report.searches || []).slice(0, 10).map((r) => [r.term, fmt(r.searches)])} /></Panel></div><p className="analytics-note">* Añadidos al presupuesto ÷ visualizaciones; se oculta con menos de 30 vistas. Sin datos fiables no se estima conversión.</p></Section>
        <Section number="4" title="Evolución y acciones comerciales"><div className="analytics-grid"><Panel title="Evolución diaria" error={report.errors?.timeline} state={report.states?.timeline}><MiniTable headers={['Fecha', 'Visualizaciones', 'Visitantes', 'Sesiones']} rows={(report.timeline || []).slice(-14).map((r) => [r.date, fmt(r.views), fmt(r.activeUsers), fmt(r.sessions)])} /></Panel><Panel title="Acciones comerciales" error={report.errors?.events} state={report.states?.events}><EventList events={report.events} /></Panel><Panel title="Eventos clave configurados en GA4" error={report.errors?.keyEvents} state={report.states?.keyEvents}><KeyEventList events={report.keyEvents} /></Panel></div></Section>
      <Section number="5" title="Ubicación geográfica y dispositivos"><div className="analytics-grid"><Panel title="Ubicación" error={report.errors?.geography} state={report.states?.geography}><MiniTable headers={['País / ciudad', 'Visitantes', 'Sesiones']} rows={(report.geography || []).slice(0, 10).map((r) => [`${r.country} · ${r.city}`, fmt(r.users), fmt(r.sessions)])} /></Panel><Panel title="Dispositivos" error={report.errors?.devices} state={report.states?.devices}><MiniTable headers={['Dispositivo', 'Visitantes', 'Sesiones']} rows={(report.devices || []).map((r) => [r.name, fmt(r.users), fmt(r.sessions)])} /></Panel></div></Section>
        <Section number="6" title="Qué producto mejorar primero"><ProductAdvice rows={productRows} /></Section>
        <Section number="7" title="Otras recomendaciones"><Recommendations report={report} history={recommendationHistory} onSave={async (item, status = 'open') => { const entry = await optimizationHistoryRepository.saveRecommendation({ ...item, status }); setRecommendationHistory((current) => [entry, ...current]); return entry }} /></Section>
    </>}
  </AnalyticsShell>
}

function ProductAdvice({ rows }) {
  const candidates = [...rows].sort((a, b) => {
    const score = (row) => row.views === 0 ? 3 : row.views >= 30 && Number(row.add_to_quote || 0) === 0 ? 2 : row.views >= 30 && Number(row.add_to_quote || 0) / row.views < 0.02 ? 1 : 0
    return score(b) - score(a) || b.views - a.views
  }).filter((row) => row.views === 0 || row.views >= 30 && Number(row.add_to_quote || 0) / row.views < 0.02).slice(0, 8)
  if (!candidates.length) return <p className="analytics-empty">No hay señales de producto concluyentes en este periodo. Para valorar conversión, cada ficha necesita al menos 30 visualizaciones.</p>
  return <div className="analytics-recommendation-grid">{candidates.map(({ product, views, users, add_to_quote: adds = 0 }) => {
    const noViews = views === 0
    const enough = views >= 30
    return <article className={`analytics-recommendation-card ${noViews ? 'analytics-recommendation-card--medium' : 'analytics-recommendation-card--low'}`} key={product.id}>
      <header><span>{noViews ? 'Sin tráfico medido' : enough ? 'Señal observada' : 'Muestra limitada'}</span><span>{noViews || enough ? 'Revisar' : 'No concluyente'}</span></header>
      <h4>{product.name}</h4>
      <p><strong>Por qué:</strong> {noViews ? 'No registra visualizaciones de producto en GA4 durante el periodo seleccionado.' : enough ? `Recibió ${fmt(views)} visualizaciones y ${fmt(adds)} clics para añadir al presupuesto (${fmt((adds / views) * 100)}%).` : `Solo tiene ${fmt(views)} visualizaciones; no hay muestra suficiente para valorar su conversión.`}</p>
      <p><strong>Qué revisar:</strong> {noViews ? 'Comprueba que la ficha está publicada, que su URL aparece en el catálogo y que recibe enlaces desde su categoría.' : enough ? 'Revisa la claridad de la propuesta, imágenes, especificaciones y visibilidad del botón de presupuesto; contrasta también consultas e impresiones orgánicas antes de cambiar el SEO.' : `Acumula al menos 30 visualizaciones y vuelve a comparar; ahora mismo ${fmt(users || 0)} usuarios no permiten inferir un patrón fiable.`}</p>
      <p>Datos del periodo: {fmt(views)} vistas · {fmt(users || 0)} usuarios · {fmt(adds)} añadidos. Sin cambios automáticos.</p>
      <div className="analytics-recommendation-actions"><Link className="btn btn-primary btn-sm" to={`/admin?editar=${encodeURIComponent(product.id)}&volver=analytics`}>Editar ficha</Link></div>
    </article>
  })}</div>
}

function Summary({ report }) {
  const total = report.total
  const previous = report.previous
  const cards = [['Visitantes', total?.activeUsers, 'Personas que visitaron la web.'], ['Nuevos', total?.newUsers, 'Visitantes nuevos.'], ['Recurrentes', total?.recurringUsers, 'Visitantes que ya habían vuelto.'], ['Sesiones', total?.sessions, 'Visitas realizadas.'], ['Interacción media', total ? `${fmt(total.averageSessionDuration)} s` : null, 'Tiempo medio de interacción.'], ['Páginas vistas', total?.views, 'Páginas consultadas.']]
  return <><div className="analytics-kpis">{cards.map(([title, value, help]) => { const numericValue = typeof value === 'number'; const delta = numericValue && previous ? change(value, previousMetric(previous, title)) : null; return <div className="analytics-kpi" key={title}><span>{title}</span><strong>{value == null ? '—' : typeof value === 'string' ? value : fmt(value)}</strong><small>{help}</small>{delta != null && <em className={delta >= 0 ? 'is-up' : 'is-down'}>{formatChange(delta)} frente al periodo anterior</em>}</div> })}</div><Panel title="Tendencia del periodo" error={report.errors?.totals} state={report.states?.totals}><MiniTable headers={['Fecha', 'Visitantes', 'Sesiones']} rows={(report.timeline || []).slice(-14).map((r) => [r.date, fmt(r.activeUsers), fmt(r.sessions)])} /></Panel></>
}
function previousMetric(previous, title) { return ({ Visitantes: previous.activeUsers, Nuevos: previous.newUsers, Recurrentes: previous.recurringUsers, Sesiones: previous.sessions, 'Interacción media': previous.averageSessionDuration, 'Páginas vistas': previous.views })[title] }
function change(current, previous) { return previous ? ((current - previous) / previous) * 100 : 0 }
function formatChange(value) { return `${value >= 0 ? '+' : ''}${fmt(value)}%` }
function EventList({ events = {} }) { return <div className="analytics-funnel">{Object.entries(eventLabels).map(([name, label]) => <div key={name}><span>{label}</span><strong>{Object.prototype.hasOwnProperty.call(events, name) ? fmt(events[name]) : 'No observado'}</strong></div>)}</div> }
function KeyEventList({ events = {} }) { return <div className="analytics-funnel">{[['quote_request_success', 'Solicitudes de presupuesto enviadas'], ['contact_form_success', 'Formularios de contacto enviados']].map(([name, label]) => <div key={name}><span>{label}</span><strong>{Object.prototype.hasOwnProperty.call(events, name) ? fmt(events[name]) : 'No marcado o no observado'}</strong></div>)}</div> }
function Recommendations({ report, history, onSave }) {
  const recommendations = buildAnalyticsRecommendations(report)
  const solved = new Set(history.filter((item) => item.kind === 'analytics-recommendation' && ['resolved', 'rejected'].includes(item.status)).map((item) => item.recommendationId))
  const visible = recommendations.filter((item) => !solved.has(item.id))
  const period = report.range ? `${report.range.startDate} a ${report.range.endDate}` : 'Periodo seleccionado'
  const resolve = async (item) => onSave(item, 'resolved')
  return <div className="analytics-advisor"><div className="analytics-advisor-heading"><div><strong>Solo señales verificables</strong><p className="analytics-note">Se excluyen valores vacíos, «sin datos» y eventos ausentes que no permiten distinguir entre falta de actividad y fallo de medición.</p></div><span>Periodo: {period}</span></div>{visible.length ? <div className="analytics-recommendation-grid">{visible.map((item) => <RecommendationCard key={item.id} item={item} period={period} onSave={onSave} onResolve={resolve} />)}</div> : <p className="analytics-empty">Todavía no hay datos suficientes para una recomendación fiable, o las incidencias detectadas ya están resueltas.</p>}</div>
}
function buildAnalyticsRecommendations(report) {
  if (!report) return []
  const result = []
  const sessions = Number(report.total?.sessions || 0)
  const searches = (report.searches || []).filter((row) => typeof row.term === 'string' && row.term.trim() && !['sin datos', 'not set', 'unknown', '(sin datos)', '(not set)', '(unknown)', 'undefined', 'null'].includes(row.term.trim().toLowerCase()) && Number(row.searches) >= 3)
  const topSearch = [...searches].sort((a, b) => b.searches - a.searches)[0]
  if (topSearch) result.push({ id: `analytics-search-${topSearch.term.toLowerCase()}`, recommendationId: `analytics-search-${topSearch.term.toLowerCase()}`, type: 'opportunity', confidence: topSearch.searches >= 10 ? 'high' : 'medium', priority: topSearch.searches >= 10 ? 'medium' : 'low', title: `Revisar la demanda de «${topSearch.term}»`, problem: 'El buscador interno recibe este término varias veces. Es una señal de interés, no una prueba de que falte contenido.', data: `${fmt(topSearch.searches)} búsquedas válidas del término «${topSearch.term}».`, period: report.range, reliability: topSearch.searches >= 10 ? 'Alta' : 'Media', explanation: 'El dato procede del evento search confirmado y se han descartado valores sin término. Antes de cambiar el catálogo conviene comprobar si los resultados satisfacen la búsqueda.', action: 'Analizar los resultados reales para este término y decidir si conviene mejorar el buscador, una categoría o una ficha.', benefit: 'Ayuda a que las personas encuentren antes productos que ya están intentando localizar.', metricType: 'analytics.searches', assistant: `/admin?vista=optimization&recomendacion=${encodeURIComponent(`analytics-search-${topSearch.term}`)}` })
  if (sessions >= 30 && !report.errors?.events && !Object.prototype.hasOwnProperty.call(report.events || {}, 'quote_request_success')) result.push({ id: 'analytics-measurement-quote', recommendationId: 'analytics-measurement-quote', type: 'measurement', confidence: 'needs-review', priority: 'medium', title: 'Comprobar la medición del envío de presupuestos', problem: 'Hay actividad suficiente para comprobar el recorrido, pero no se ha observado quote_request_success.', data: `${fmt(sessions)} sesiones en el periodo y 0 eventos quote_request_success observados.`, period: report.range, reliability: 'Media', explanation: 'Esto puede significar que no hubo envíos o que el evento no llegó a GA4. No se interpreta como un problema comercial.', action: 'Realizar un envío de prueba con consentimiento y revisar DebugView antes de cambiar contenidos.', benefit: 'Separar una falta real de solicitudes de un fallo de medición.', codeInstructions: 'Revisar SolicitarPresupuesto.jsx: confirmar que quote_request_success se envía una sola vez tras respuesta correcta; probar con consentimiento en DebugView y comparar el evento recibido con este periodo.', metricType: 'analytics.sessions', assistant: '/admin?vista=optimization&recomendacion=analytics-measurement-quote' })
  return result
}
function RecommendationCard({ item, period, onSave, onResolve }) { const [saved, setSaved] = useState(false); const save = async (status = 'open') => { await onSave(item, status); setSaved(true) }; return <article className={`analytics-recommendation-card analytics-recommendation-card--${item.priority}`}><header><span className={`analytics-recommendation-badge analytics-recommendation-badge--${item.confidence}`}>{item.confidence === 'high' ? 'Fiabilidad alta' : item.confidence === 'medium' ? 'Fiabilidad media' : 'Revisar medición'}</span><span>Prioridad {item.priority === 'medium' ? 'media' : 'baja'}</span></header><h4>{item.title}</h4><p><strong>Qué se ha detectado:</strong> {item.problem}</p><p><strong>Datos exactos:</strong> {item.data}</p><p><strong>Periodo:</strong> {period} · <strong>Fiabilidad:</strong> {item.reliability}</p><p>{item.explanation}</p><p><strong>Qué cambiar:</strong> {item.action}</p><p><strong>Cómo ayuda la herramienta:</strong> {item.benefit}</p>{item.codeInstructions && <details><summary>Instrucciones para OpenCode</summary><pre>{item.codeInstructions}</pre></details>}<div className="analytics-recommendation-actions"><Link className="btn btn-primary btn-sm" to={item.assistant}>Analizar y preparar solución</Link><button className="btn btn-outline btn-sm" onClick={() => save()} disabled={saved}>{saved ? 'Guardada en seguimiento' : 'Guardar recomendación'}</button><button className="btn btn-ghost btn-sm" onClick={() => onResolve(item)}>Marcar como resuelta</button></div></article> }
function AnalyticsShell({ children }) { return <section id="admin-analytics-panel" data-analytics-version="ga4" className="analytics-dashboard">{children}</section> }
function Section({ number, title, children }) { return <section className="analytics-section"><div className="analytics-section-heading"><span>{number}</span><h3>{title}</h3></div>{children}</section> }
function State({ title, text }) { return <div className="analytics-state"><strong>{title}</strong><span>{text}</span></div> }
function BlockTitle({ title }) { return <div className="analytics-block-title"><h4>{title}</h4></div> }
function ErrorNote({ error }) { return <div className="analytics-error"><strong>No se pudo consultar este apartado.</strong><details><summary>Detalles técnicos</summary><code>{error.message || String(error)}{error.technical ? `\n${error.technical}` : ''}</code></details></div> }
function Panel({ title, error, state, children }) { return <article className="analytics-panel"><BlockTitle title={title} />{error ? <ErrorNote error={error} /> : state === 'empty' ? <p className="analytics-empty">No hay datos en este periodo.</p> : children}</article> }
function MiniTable({ headers, rows }) { return rows.length ? <div className="analytics-table-wrap"><table className="admin-table"><thead><tr>{headers.map((header) => <th key={header}>{header}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={`${String(row[0])}-${index}`}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>)}</tbody></table></div> : <p className="analytics-empty">No hay datos en este periodo.</p> }
