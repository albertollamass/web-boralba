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
      const current = item?.fields?.[field] || item?.entity?.seo?.[field]
      for (const [source, candidate] of [['actual', current], ['propuesta', proposal?.recommended]]) {
        const value = normalizedKey(candidate)
        if (!value) continue
        const key = `${field}:${value}`
        const group = values.get(key) || { field, value, ids: [], sources: [] }
        if (!group.ids.includes(item.id)) group.ids.push(item.id)
        group.sources.push({ id: item.id, source })
        values.set(key, group)
      }
    }
  }
  return [...values.values()].filter((group) => group.ids.length > 1)
}

export function markDuplicateProposals(items = []) {
  const duplicates = findSeoDuplicates(items)
  return items.map((item) => ({
    ...item,
    proposals: (item.proposals || []).map((proposal) => {
      const conflict = duplicates.find((group) => group.field === proposal.key
        && group.ids.includes(item.id)
        && group.sources.some((source) => source.id === item.id && source.source === 'propuesta')
        && group.ids.some((id) => id !== item.id))
      return conflict
        ? { ...proposal, reviewRequired: true, reason: 'La propuesta coincide con otro texto SEO actual o propuesto del catálogo; diferénciala con información verificable antes de aprobarla.' }
        : proposal
    }),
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

const BRAND_SUFFIX = ' | Boralba Lighting'
const TITLE_LIMIT = 60

function tidyTechnicalText(value) {
  return normalize(value)
    .replace(/\bCRI\s*(80|90)\b/gi, 'CRI $1')
    .replace(/(\d+(?:[.,]\d+)?)\s*W\s*\/\s*m\b/gi, '$1 W/m')
    .replace(/(\d+(?:[.,]\d+)?)\s*V\b/gi, '$1 V')
    .replace(/\bIP\s*(\d{2})\b/gi, 'IP$1')
    .replace(/(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)/gi, '$1 × $2')
}

function naturalLower(value) {
  return firstSentence(value).toLocaleLowerCase('es')
    .replace(/\bled\b/gi, 'LED')
    .replace(/\bcob\b/gi, 'COB')
    .replace(/\brgb\b/gi, 'RGB')
    .replace(/\bcct\b/gi, 'CCT')
    .replace(/\bcri\s*(80|90)\b/gi, 'CRI $1')
    .replace(/\bip\s*(\d{2})\b/gi, 'IP$1')
    .replace(/(\d+(?:[.,]\d+)?)\s*w\s*\/\s*m\b/gi, '$1 W/m')
    .replace(/(\d+(?:[.,]\d+)?)\s*v\b/gi, '$1 V')
}

function productName(entity) {
  return tidyTechnicalText(entity.name || entity.title)
    .replace(/\bperfil(es)?\s+LED\s+empotrar\b/gi, (_, plural) => `Perfil${plural ? 'es' : ''} LED ${plural ? 'empotrables' : 'empotrable'}`)
    .replace(/\bperfil(es)?\s+LED\s+superficie\b/gi, (_, plural) => `Perfil${plural ? 'es' : ''} LED de superficie`)
    .replace(/\bperfil(es)?\s+LED\s+esquina\b/gi, (_, plural) => `Perfil${plural ? 'es' : ''} LED de esquina`)
    .replace(/\bperfil(es)?\s+superficie\b/gi, (_, plural) => `Perfil${plural ? 'es' : ''} de superficie`)
    .replace(/^tira\s+(?!LED\b)/i, 'Tira LED ')
}

function productSubject(name) {
  const value = name.trim()
  const lower = value.charAt(0).toLocaleLowerCase('es') + value.slice(1)
  if (/^tira\b/i.test(value)) return `la ${lower}`
  if (/^(perfil|panel|driver|ne[oó]n)\b/i.test(value)) return `el ${lower}`
  if (/^(fuente|luminaria|l[aá]mpara)\b/i.test(value)) return `la ${lower}`
  return `el ${lower}`
}

function categoryParts(value) {
  return normalize(value).split(/\s*(?:›|\/|\|)\s*/).filter(Boolean)
}

function commonText(valuesByProduct) {
  if (!valuesByProduct.length) return []
  const [first, ...rest] = valuesByProduct
  const restKeys = rest.map((values) => new Set(values.map(normalizedKey)))
  return unique(first).filter((value) => restKeys.every((keys) => keys.has(normalizedKey(value))))
}

function textFacts(entity, field) {
  const raw = Array.isArray(entity?.[field]) ? entity[field] : entity?.[field] ? [entity[field]] : []
  return raw.map((item) => typeof item === 'string'
    ? normalize(item)
    : normalize([item?.title, item?.description].filter(Boolean).join(': '))).filter(Boolean)
}

function meaningfulTerms(value) {
  return normalizedKey(value).normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((term) => term.length > 2)
    .map((term) => term.replace(/s$/, ''))
}

function applicationRepeatsSubject(subject, application) {
  const subjectTerms = meaningfulTerms(subject)
  const applicationTerms = meaningfulTerms(application)
  const overlap = applicationTerms.filter((term) => subjectTerms.includes(term)).length
  return overlap >= Math.min(2, subjectTerms.length)
}

function commonMaterial(categoryProducts) {
  if (!categoryProducts.length) return ''
  const materials = categoryProducts.map((product) => {
    const explicit = [product.material, product.materialName, product.specs]
      .flat()
      .filter(Boolean)
      .map((item) => typeof item === 'string'
        ? item
        : /material/i.test(item?.label || item?.name || '')
          ? [item.value, item.unit].filter(Boolean).join(' ')
          : '')
      .find((value) => /alumin(?:io|ium)/i.test(value))
    return explicit ? 'aluminio' : ''
  })
  return materials.every(Boolean) ? 'aluminio' : ''
}

function profileDescriptor(parts) {
  const value = normalizedKey(parts.at(-1) || '')
  if (/colgante/.test(value)) return 'colgantes'
  if (/empotrar|empotrable/.test(value)) return 'empotrables'
  if (/superficie/.test(value)) return 'de superficie'
  if (/esquina|angular/.test(value)) return 'de esquina'
  if (/tecnico|técnico/.test(value)) return 'técnicos'
  if (/flexible/.test(value)) return 'flexibles'
  if (/sencillo/.test(value)) return 'sencillos'
  if (/neon|neón/.test(value)) return 'para neón LED'
  return ''
}

function categoryTitlePhrase(categoryLabel, entity, categoryProducts) {
  const parts = categoryParts(categoryLabel || entity.name || entity.title)
  const all = normalizedKey(parts.join(' '))
  if (/perfil/.test(all)) {
    const material = /aluminio/.test(all) || commonMaterial(categoryProducts) ? ' de aluminio' : ''
    const descriptor = profileDescriptor(parts)
    return `Perfiles${material}${descriptor ? ` ${descriptor}` : ''}${descriptor === 'colgantes' ? ' para LED' : ' para LED'}`
  }
  if (/panel/.test(all) && /flexible/.test(all)) return 'Paneles LED flexibles'
  if (/tira|neon|neón/.test(all)) {
    const voltage = all.match(/\b(12|24|48|220)\s*v\b/)?.[1]
    const hasCob = /\bcob\b/.test(all)
    const hasRgb = /\brgb\b/.test(all)
    const hasCct = /\bcct\b/.test(all)
    const cri = all.match(/\bcri\s*(80|90)\b/)?.[1]
    const neon = /neon|neón|flex/.test(all)
    const details = [
      hasCob ? 'COB' : '',
      hasRgb ? 'RGB' : '',
      hasCct ? 'CCT' : '',
      cri ? `CRI ${cri}` : '',
      neon ? 'de neón' : '',
      voltage ? `de ${voltage} V` : '',
    ].filter(Boolean)
    return `Tiras LED${details.length ? ` ${details.join(' ')}` : ''}`
  }
  return tidyTechnicalText(parts.at(-1) || entity.name || entity.title)
}

function titleWithBrand(value) {
  const suffix = BRAND_SUFFIX
  const maximum = TITLE_LIMIT - suffix.length
  const words = normalize(value).split(/\s+/)
  while (words.join(' ').length > maximum && words.length > 1) words.pop()
  while (/^(?:de|del|para|con|y|e|o|CRI|IP)$/i.test(words.at(-1) || '') && words.length > 1) words.pop()
  if (words.join(' ').length > maximum) words.splice(0, words.length, 'Iluminación', 'LED')
  return `${words.join(' ') || 'Iluminación LED'}${suffix}`
}

function firstSentence(value) {
  const first = normalize(value).split(/(?<=[.!?])\s+/)[0] || ''
  return first.replace(/[.!?…]+$/, '').trim()
}

function specEntries(entity) {
  const entries = (Array.isArray(entity.specs) ? entity.specs : []).map((spec) => ({
    label: normalize(spec?.label || spec?.name),
    value: normalize([spec?.value, spec?.unit].filter(Boolean).join(' ')),
  })).filter((spec) => spec.label && spec.value)
  const name = tidyTechnicalText(entity.name || entity.title)
  const named = []
  for (const [pattern, label] of [
    [/(\d+(?:[.,]\d+)?\s*[x×]\s*\d+(?:[.,]\d+)?\s*(?:mm|cm|m)\b)/i, 'Dimensiones'],
    [/(\d+(?:[.,]\d+)?\s*w\s*\/\s*m\b)/i, 'Potencia'],
    [/(\d+(?:[.,]\d+)?\s*w\b)/i, 'Potencia'],
    [/(\d+(?:[.,]\d+)?\s*v\b)/i, 'Tensión'],
    [/\b(ip\s*\d{2})\b/i, 'Protección IP'],
    [/\b(cri\s*\d{2})\b/i, 'CRI'],
  ]) {
    const value = name.match(pattern)?.[1]
    if (value) named.push({ label, value: tidyTechnicalText(value) })
  }
  const seen = new Set()
  return [...entries, ...named].filter((entry) => {
    const key = `${normalizedKey(entry.label)}:${normalizedKey(entry.value)}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function productTitlePhrase(entity, comparisonEntities = []) {
  const name = productName(entity)
  let phrase = name
  const comparableFacts = new Set(comparisonEntities.flatMap((other) => specEntries(other)
    .map(({ label, value }) => `${normalizedKey(label)}:${normalizedKey(value)}`)))
  for (const { label, value } of specEntries(entity)) {
    if (comparisonEntities.length && comparableFacts.has(`${normalizedKey(label)}:${normalizedKey(value)}`)) continue
    let detail = ''
    if (/potencia/i.test(label)) detail = tidyTechnicalText(value)
    else if (/tensi[oó]n|voltaje/i.test(label)) detail = tidyTechnicalText(value)
    else if (/\bcri\b|reproducci[oó]n crom[aá]tica/i.test(label)) detail = `CRI ${value.replace(/\D/g, '')}`
    else if (/\bip\b|protecci[oó]n/i.test(label)) detail = `IP${value.replace(/\D/g, '')}`
    else if (/material/i.test(label) && /alumin(?:io|ium)/i.test(value)) detail = 'de aluminio'
    if (!detail || normalizedKey(name).includes(normalizedKey(detail.replace(/^de\s+/i, '')))) continue
    const candidate = `${phrase} ${detail}`
    if (candidate.length <= TITLE_LIMIT - BRAND_SUFFIX.length) phrase = candidate
  }
  return phrase
}

function specificationPhrase(entity, name) {
  const nameKey = normalizedKey(name)
  const candidates = specEntries(entity).map(({ label, value }) => {
    const cleanValue = tidyTechnicalText(value)
    if (nameKey.includes(normalizedKey(cleanValue))) return ''
    if (/material/i.test(label)) return `de ${cleanValue.toLocaleLowerCase('es')}`
    if (/potencia/i.test(label)) return `con potencia de ${cleanValue}`
    if (/tensi[oó]n|voltaje/i.test(label)) return `con alimentación a ${cleanValue}`
    if (/\bcri\b|reproducci[oó]n crom[aá]tica/i.test(label)) return `con ${cleanValue.match(/\bCRI/i) ? cleanValue : `CRI ${cleanValue}`}`
    if (/\bip\b|protecci[oó]n/i.test(label)) return `con protección ${tidyTechnicalText(cleanValue)}`
    if (/dimensi[oó]n|medida/i.test(label)) return `con dimensiones de ${cleanValue}`
    return `con ${label.toLocaleLowerCase('es')} ${cleanValue}`
  }).filter(Boolean)
  return unique(candidates).slice(0, 2)
}

function unsupportedTechnicalClaim(value, entity) {
  const trusted = normalizedKey([
    entity.name,
    entity.title,
    ...specEntries(entity).map(({ value: specValue }) => specValue),
  ].filter(Boolean).join(' '))
  const claims = normalize(value).match(/\b\d+(?:[.,]\d+)?\s*(?:w\s*\/\s*m|w|v|mm|cm|m|ip\s*\d{2}|cri\s*\d{2})\b/gi) || []
  return claims.some((claim) => !trusted.includes(normalizedKey(claim)))
}

function categoryApplication(parts, commonApplications) {
  if (commonApplications.length) return firstSentence(commonApplications[0]).toLocaleLowerCase('es')
  const value = normalizedKey(parts.join(' '))
  if (/perfil/.test(value) && /colgante/.test(value)) return 'iluminación suspendida con tiras LED'
  if (/perfil/.test(value) && /empotrar/.test(value)) return 'iluminación integrada'
  if (/perfil/.test(value) && /superficie/.test(value)) return 'instalaciones sin empotrar'
  if (/perfil/.test(value) && /esquina|angular/.test(value)) return 'remates y esquinas de iluminación'
  if (/panel/.test(value) && /flexible/.test(value)) return 'proyectos de iluminación profesional'
  if (/neon|neón/.test(value)) return 'proyectos de iluminación'
  if (/tira/.test(value)) return 'proyectos de iluminación'
  return 'proyectos de iluminación profesional'
}

function boundedDescription(primary) {
  return normalize(primary)
}

function productDescription(entity, name, existing = '', comparisonEntities = []) {
  const rawApplication = textFacts(entity, 'applications')[0]
  const application = rawApplication
  const feature = [...textFacts(entity, 'features'), ...textFacts(entity, 'advantages')]
    .find((value) => !normalizedKey(name).includes(normalizedKey(value)))
  const details = specificationPhrase(entity, name)
  const subject = name || 'Solución de iluminación LED'
  const makePrimary = (specCount, useApplication, useFeature) => {
    const selectedDetails = details.slice(0, specCount)
    const detailText = selectedDetails.length === 2
      ? ` ${selectedDetails[0]} y ${selectedDetails[1].replace(/^con\s+/i, '')}`
      : selectedDetails.length === 1 ? ` ${selectedDetails[0]}` : ''
    const use = useApplication && application ? ` para ${naturalLower(application)}` : ''
    const featureText = useFeature && feature ? `, con ${naturalLower(feature)}` : ''
    return `Descubre ${productSubject(subject)}${detailText}${use}${featureText}.`
  }
  if (existing) {
    if (unsupportedTechnicalClaim(existing, entity)) return null
    const base = normalize(existing)
      .replace(/\s*(?:consulta|descubre|conoce)\s+(?:sus|nuestras|nuestros)?\s*(?:características|aplicaciones|documentación)[\s\S]*$/i, '')
      .replace(/[.!?…]+$/, '')
    const comparableFacts = new Set(comparisonEntities.flatMap((other) => specEntries(other)
      .map(({ label, value }) => `${normalizedKey(label)}:${normalizedKey(value)}`)))
    const facts = specEntries(entity)
      .filter(({ value }) => !normalizedKey(base).includes(normalizedKey(value)))
      .filter(({ value }) => !normalizedKey(name).includes(normalizedKey(value)))
      .filter(({ label, value }) => !comparisonEntities.length || !comparableFacts.has(`${normalizedKey(label)}:${normalizedKey(value)}`))
      .filter(({ value }) => !/,\s+[A-ZÁÉÍÓÚÑ]/.test(value))
      .slice(0, 1)
      .map(({ label, value }) => `${label.replace(/:$/, '')}: ${tidyTechnicalText(value)}`)
    if (!facts.length) return null
    return `${base}. Datos técnicos: ${facts.join('; ')}.`
  }
  for (const [specCount, useApplication, useFeature] of [[2, true, true], [2, true, false], [1, true, false], [0, true, false], [1, false, false], [0, false, false]]) {
    const primary = makePrimary(specCount, useApplication, useFeature)
    if (details.length || specEntries(entity).length || application || feature) return boundedDescription(primary)
  }
  return null
}

export function buildSeoProposals({ type, entity = {}, fields = {}, categoryLabel = '', categoryProducts = [], duplicateFields = [], comparisonEntities = [] }) {
  const name = normalize(entity.name || entity.title)
  if (!name || !['product', 'category'].includes(type)) return []
  const category = normalize(categoryLabel || entity.categoryName || entity.category || name)
  const sharedApplications = commonText([
    ...categoryProducts.map((product) => textFacts(product, 'applications')),
  ])
  const sharedFeatures = commonText([
    ...categoryProducts.map((product) => [...textFacts(product, 'features'), ...textFacts(product, 'advantages')]),
  ])
  const proposal = []

  const manualFields = new Set(entity.seo?.manualFields || entity.seoManualFields || [])
  const genericTitle = fields.title && (/^(producto|luminaria|iluminación led|perfil led|tira led)(?:\s*[|·-]\s*boralba lighting)?$/i.test(normalize(fields.title)) || normalize(fields.title).length < 18)
  const hasUsefulEvidence = specEntries(entity).length > 0 || textFacts(entity, 'applications').length > 0 || textFacts(entity, 'features').length > 0 || textFacts(entity, 'advantages').length > 0
  const weakDescription = fields.description && ((normalize(fields.description).length < 70 && hasUsefulEvidence) || /^(descubre|conoce|consulta)\s+(nuestros|nuestras|el|la)\b/i.test(normalize(fields.description)))
  const titleNeedsWork = genericTitle || duplicateFields.includes('title')
  const descriptionNeedsWork = weakDescription || duplicateFields.includes('description')
  if ((!fields.title || titleNeedsWork) && !manualFields.has('title')) {
    const title = titleWithBrand(type === 'category'
      ? categoryTitlePhrase(category, entity, categoryProducts)
       : productTitlePhrase(entity, comparisonEntities))
    const titleReviewRequired = type === 'product' && duplicateFields.includes('title')
      && comparisonEntities.length > 0
      && productTitlePhrase(entity, comparisonEntities) === productName(entity)
    proposal.push({
      key: 'title',
      label: 'Título SEO',
      current: fields.title || '(sin título específico)',
      recommended: title,
      ...(titleReviewRequired ? { reviewRequired: true } : {}),
      reason: type === 'category'
        ? 'Redacta la familia con una denominación natural y solo incorpora materiales verificados como comunes a la categoría.'
        : duplicateFields.includes('title') ? 'El título coincide con el de otra ficha; se propone una variante basada solo en especificaciones reales.' : genericTitle ? 'El título es demasiado genérico para identificar esta ficha; se añaden datos diferenciadores documentados.' : 'Conserva el nombre del producto y mejora su lectura sin añadir características no documentadas.',
      benefit: 'Ayuda a instaladores, almacenes eléctricos y prescriptores a reconocer si esta página responde a su búsqueda.',
    })
  }

  if ((!fields.description || descriptionNeedsWork) && !manualFields.has('description')) {
    let description
    if (type === 'category') {
      const parts = categoryParts(category)
      const subject = categoryTitlePhrase(category, entity, categoryProducts)
        .replace(/\s+para LED$/i, '')
      const naturalSubject = naturalLower(subject)
      const application = categoryApplication(parts, [
        ...textFacts(entity, 'applications'),
        ...sharedApplications,
      ])
      const selectedApplication = applicationRepeatsSubject(subject, application)
        ? 'proyectos de iluminación profesional'
        : application
      const feature = [...textFacts(entity, 'features'), ...sharedFeatures]
        .find((value) => !/\d|mm\b|w\/m\b|\b\d+\s*v\b/i.test(value))
      if (fields.description) {
        const sharedEvidence = unique([
          ...textFacts(entity, 'applications'),
          ...sharedApplications,
          ...textFacts(entity, 'features'),
          ...sharedFeatures,
          commonMaterial(categoryProducts),
        ]).filter(Boolean)
        const additions = sharedEvidence.filter((fact) => {
          const factTerms = meaningfulTerms(fact)
          const currentTerms = meaningfulTerms(fields.description)
          return factTerms.length && !factTerms.every((term) => currentTerms.includes(term))
        }).slice(0, 3)
        const sharedPhrases = additions.map((fact) => {
          if (normalizedKey(fact) === 'aluminio') return 'material de aluminio'
          if (sharedApplications.includes(fact) || textFacts(entity, 'applications').includes(fact)) return `aplicaciones como ${naturalLower(fact)}`
          return `características como ${naturalLower(fact)}`
        })
        description = additions.length
          ? `${normalize(fields.description).replace(/[.!?…]+$/, '')}. En esta categoría, los productos comparten ${sharedPhrases.join(' y ')}.`
          : null
      } else {
        const primary = `Descubre ${naturalSubject} para ${naturalLower(selectedApplication)}${feature ? `, con ${naturalLower(feature)}` : ''}.`
        const categoryHasEvidence = selectedApplication !== 'proyectos de iluminación profesional'
          || Boolean(feature)
          || Boolean(commonMaterial(categoryProducts))
        description = categoryHasEvidence ? boundedDescription(primary) : null
      }
    } else {
      description = productDescription(entity, productName(entity), fields.description, comparisonEntities)
    }
    const reviewRequired = !description
    if (reviewRequired) description = fields.description || '(sin descripción específica)'
    proposal.push({
      key: 'description',
      label: 'Metadescripción',
      current: fields.description || '(sin descripción específica)',
      recommended: description,
      reviewRequired,
      reason: type === 'category'
        ? 'Usa el propósito de la familia y solo características expresamente compartidas por sus productos, sin mezclar especificaciones individuales.'
        : reviewRequired ? 'No hay datos verificables suficientes para mejorar la descripción sin inventar información; conservar el texto y revisar manualmente.' : duplicateFields.includes('description') ? 'La metadescripción está duplicada; se conserva su contenido útil y se añaden características verificadas.' : weakDescription ? 'El texto actual es poco informativo; se amplía con datos verificados del producto.' : 'Convierte especificaciones reales del producto en una frase comercial completa y las relaciona con sus aplicaciones documentadas.',
      benefit: 'Aclara la utilidad de la página y su orientación profesional antes de que el cliente potencial la visite.',
    })
  }
  return proposal
}
