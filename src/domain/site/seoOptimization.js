const SEO_KEYS = new Set(['seo', 'seoTitle', 'seoDescription', 'noindex', 'imageAlt'])
const normalize = (value) => String(value ?? '').replace(/\s+/g, ' ').trim()
const normalizedKey = (value) => normalize(value).toLocaleLowerCase('es')
const unique = (values) => [...new Map(values.map(normalize).filter(Boolean).map((value) => [normalizedKey(value), value])).values()]

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().filter((key) => !SEO_KEYS.has(key)).map((key) => [key, stableValue(value[key])]))
  }
  return value
}

export function seoSourceFingerprint(entity = {}, categoryPath = '') {
  if (categoryPath) entity = { ...entity, __seoCategoryPath: categoryPath }
  return JSON.stringify(stableValue(entity))
}

export function hasSeoSourceChanged(entity = {}, draft = {}, categoryPath = '') {
  return Boolean(draft.analysedAt && (!draft.sourceFingerprint || draft.sourceFingerprint !== seoSourceFingerprint(entity, categoryPath)))
}

export function categoryHierarchyLabel(category, getBreadcrumb = () => []) {
  const trail = getBreadcrumb(category?.slug) || []
  return trail.map((item) => normalize(item.name)).filter(Boolean).join(' › ') || normalize(category?.name)
}

export function productTechnicalEvidence(product = {}) {
  const specs = Array.isArray(product.specs) ? product.specs : []
  const applications = Array.isArray(product.applications) ? product.applications : []
  const features = Array.isArray(product.features) ? product.features : [product.features]
  const advantages = Array.isArray(product.advantages) ? product.advantages : []
  const rows = specs.map((spec) => {
    const value = [spec.value, spec.unit].filter(Boolean).join(' ')
    return normalize([spec.label && value ? `${spec.label}: ${value}` : spec.label || value].filter(Boolean).join(' '))
  }).filter(Boolean)
  const featureRows = features.map(normalize).filter(Boolean)
  const useCases = applications.map((item) => normalize(typeof item === 'string' ? item : [item?.title, item?.description].filter(Boolean).join(': '))).filter(Boolean)
  const benefits = advantages.map((item) => normalize(typeof item === 'string' ? item : [item?.title, item?.description].filter(Boolean).join(': '))).filter(Boolean)
  return { specs: unique([...rows, ...featureRows]), applications: unique(useCases), advantages: unique(benefits) }
}

export function findSeoDuplicates(items = []) {
  const values = new Map()
  for (const item of items) {
    for (const field of ['title', 'description']) {
      const proposal = item?.proposals?.find((candidate) => candidate.key === field)
      const value = normalizedKey(proposal?.recommended || item?.fields?.[field] || item?.entity?.seo?.[field])
      if (!value) continue
      const key = `${field}:${value}`
      values.set(key, [...(values.get(key) || []), item.id])
    }
  }
  return [...values.entries()].filter(([, ids]) => ids.length > 1).map(([key, ids]) => ({
    field: key.slice(0, key.indexOf(':')),
    value: key.slice(key.indexOf(':') + 1),
    ids,
  }))
}

function decodeHtml(value) {
  return String(value || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/gi, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
}

export function verifySeoHtml(html = '', fields = {}) {
  const title = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/<[^>]+>/g, '') || ''
  const descriptionTag = [...html.matchAll(/<meta\b[^>]*>/gi)].map(([tag]) => tag).find((tag) => /\bname\s*=\s*["']description["']/i.test(tag)) || ''
  const description = descriptionTag.match(/\bcontent\s*=\s*["']([^"']*)["']/i)?.[1] || ''
  const titleVerified = !fields.title || decodeHtml(title).includes(fields.title)
  const descriptionVerified = !fields.description || decodeHtml(description).includes(fields.description)
  return {
    verified: Boolean(fields.title || fields.description) && titleVerified && descriptionVerified,
    titleVerified,
    descriptionVerified,
  }
}

function compactPath(value) {
  const seen = new Set()
  return normalize(value).split(/[ ›|]+/).flatMap((part) => part.split(/\s+/)).filter((word) => {
    const normalized = normalizedKey(word)
    const key = normalized.length > 4 && normalized.endsWith('s') ? normalized.slice(0, -1) : normalized
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  }).join(' ')
}

function titleWithBrand(value) {
  const suffix = ' | Boralba Lighting'
  const maximum = 60 - suffix.length
  const words = normalize(value).split(/\s+/)
  let title = ''
  for (const word of words) {
    const candidate = title ? `${title} ${word}` : word
    if (candidate.length > maximum) break
    title = candidate
  }
  return `${title || normalize(value).slice(0, maximum).trim()}${suffix}`
}

const firstSentence = (value) => normalize(value).split(/(?<=[.!?])\s+/)[0].replace(/[.!?]+$/, '')

export function buildSeoProposals({ type, entity = {}, fields = {}, categoryLabel = '', categoryProducts = [] }) {
  const name = normalize(entity.name || entity.title)
  if (!name || !['product', 'category'].includes(type)) return []
  const category = normalize(categoryLabel || entity.categoryName || entity.category || name)
  const evidenceSources = type === 'category' ? [entity, ...categoryProducts] : [entity]
  const sourceEvidence = evidenceSources.map(productTechnicalEvidence)
  const technical = {
    specs: unique(sourceEvidence.flatMap((item) => item.specs)).slice(0, 3),
    applications: unique(sourceEvidence.flatMap((item) => item.applications)).slice(0, 2),
    advantages: unique(sourceEvidence.flatMap((item) => item.advantages)).slice(0, 2),
  }
  const proposal = []

  if (!fields.title) {
    const hierarchy = type === 'category' ? compactPath(category) : compactPath(`${name} ${category}`)
    const title = titleWithBrand(hierarchy)
    proposal.push({
      key: 'title',
      label: 'Título SEO',
      current: '(sin título específico)',
      recommended: title,
      reason: type === 'category'
        ? 'Incluye la jerarquía completa de familias y subfamilias y atributos confirmados en los productos de la categoría.'
        : 'Combina el nombre del producto, su familia completa y características documentadas, sin inventar prestaciones.',
      benefit: 'Ayuda a instaladores, almacenes eléctricos y prescriptores a reconocer si esta página responde a su búsqueda.',
    })
  }

  if (!fields.description) {
    const editorial = firstSentence(entity.description || entity.tagline)
    const subject = type === 'category' ? compactPath(category) : name
    const subjectKey = normalizedKey(subject)
    const facts = unique([...technical.specs, ...technical.applications, ...technical.advantages])
      .filter((fact) => {
        const value = fact.includes(':') ? fact.slice(fact.indexOf(':') + 1).trim() : fact
        return value && !subjectKey.includes(normalizedKey(value))
      })
      .slice(0, 3)
    const detail = [editorial, ...facts].filter(Boolean).join('. ')
    const text = `${subject}${detail ? `: ${detail}` : ': consulta productos y soluciones para proyectos profesionales'}. Soluciones para instaladores y profesionales de iluminación.`
    const description = text.length <= 160 ? text : `${text.slice(0, 157).replace(/\s+\S*$/, '')}…`
    proposal.push({
      key: 'description',
      label: 'Metadescripción',
      current: '(sin descripción específica)',
      recommended: description,
      reason: 'Resume descripción, especificaciones, aplicaciones y ventajas que constan en el catálogo, sin usar datos de búsqueda no confirmados.',
      benefit: 'Aclara la utilidad de la página y su orientación profesional antes de que el cliente potencial la visite.',
    })
  }
  return proposal
}
