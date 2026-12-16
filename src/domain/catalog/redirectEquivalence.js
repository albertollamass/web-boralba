const normalize = (value) => String(value ?? '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/(\d)\s*[x×]\s*(\d)/g, '$1x$2')
  .replace(/[^a-z0-9.]+/g, ' ').trim()

const FIELD_ALIASES = {
  reference: ['reference', 'ref', 'sku', 'code', 'codigo', 'código'],
  type: ['type', 'tipo', 'family', 'familia', 'category'],
  technology: ['technology', 'tecnologia', 'tecnología', 'ledtype', 'tipo led', 'chip'],
  power: ['power', 'potencia', 'watt'],
  voltage: ['voltage', 'tension', 'tensión', 'voltaje'],
  cri: ['cri', 'ra'],
  cct: ['cct', 'temperature', 'temperatura de color', 'kelvin'],
  dimensions: ['dimensions', 'dimensiones', 'size', 'medidas'],
  ip: ['ip', 'protection', 'proteccion', 'protección', 'proteccion ip', 'protección ip', 'grado de proteccion', 'grado de protección'],
  ik: ['ik'],
  installation: ['installation', 'instalacion', 'instalación', 'mounting', 'montaje', 'tipo de montaje'],
  control: ['control', 'dimming', 'regulacion', 'regulación', 'dali'],
  optics: ['optics', 'optica', 'óptica', 'beamangle', 'angulo', 'ángulo'],
  flux: ['flux', 'flujo', 'luminousflux', 'lumens', 'lumen'],
  material: ['material'],
  variants: ['variants', 'variantes', 'codes', 'temperature variants'],
}

const FAMILY_FIELDS = {
  'led-strip': ['type', 'technology', 'power', 'voltage', 'cri', 'cct', 'ip', 'variants'],
  'neon-flex': ['type', 'technology', 'power', 'voltage', 'cri', 'cct', 'ip', 'variants'],
  profile: ['type', 'dimensions', 'installation', 'material', 'variants'],
  driver: ['type', 'power', 'voltage', 'ip', 'control', 'variants'],
  controller: ['type', 'voltage', 'control', 'variants'],
  panel: ['type', 'power', 'voltage', 'dimensions', 'cri', 'cct', 'ip', 'variants'],
  downlight: ['type', 'power', 'voltage', 'dimensions', 'cri', 'cct', 'ip', 'optics', 'variants'],
  projector: ['type', 'power', 'voltage', 'cri', 'cct', 'ip', 'optics', 'flux', 'variants'],
  watertight: ['type', 'power', 'voltage', 'dimensions', 'cri', 'cct', 'ip', 'variants'],
  default: ['type', 'variants'],
}

const FAMILY_LABELS = {
  'led-strip': 'Tira LED', 'neon-flex': 'Neón flexible', profile: 'Perfil',
  driver: 'Driver / fuente', controller: 'Controlador', panel: 'Panel LED',
  downlight: 'Downlight / aplique', projector: 'Proyector',
  watertight: 'Luminaria estanca', default: 'Familia no identificada',
}

function familyOf(product = {}) {
  const text = normalize([
    product.family, product.category, product.categoryName, product.name,
    product.type, product.technicalInfo?.type,
  ].join(' '))
  if (/neon|neon flex/.test(text)) return 'neon-flex'
  if (/perfil|alumin/.test(text)) return 'profile'
  if (/tira|strip/.test(text)) return 'led-strip'
  if (/driver|fuente|alimentador/.test(text)) return 'driver'
  if (/controlador|dimmer|regulador/.test(text)) return 'controller'
  if (/panel/.test(text)) return 'panel'
  if (/downlight|aplique/.test(text)) return 'downlight'
  if (/proyector|projector/.test(text)) return 'projector'
  if (/estanca|watertight/.test(text)) return 'watertight'
  return 'default'
}

function entriesFor(product = {}) {
  const entries = []
  const add = (key, value) => {
    if (value == null || value === '' || Array.isArray(value) || typeof value === 'object') return
    entries.push([normalize(key), String(value).trim()])
  }
  const addRows = (rows = []) => {
    if (!Array.isArray(rows)) return
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue
      const value = row.value ?? row.text
      const unit = row.unit || row.units
      add(
        row.technicalKey || row.featureType || row.label || row.name || row.key,
        unit && value != null && !String(value).toLowerCase().includes(String(unit).toLowerCase())
          ? `${value} ${unit}`
          : value,
      )
    }
  }

  for (const [key, value] of Object.entries(product)) add(key, value)
  const info = product.technicalInfo || {}
  for (const [key, value] of Object.entries(info)) {
    if (Array.isArray(value)) addRows(value)
    else if (value && typeof value === 'object') addRows(value.rows || value.features)
    else add(key, value)
  }
  addRows(product.specs)
  addRows(product.features)
  for (const code of [...(info.codes || []), ...(product.variants || [])]) {
    if (!code || typeof code !== 'object') continue
    for (const [key, value] of Object.entries(code)) {
      if (key === 'attributes' || key === 'specs') addRows(value)
      else if (!Array.isArray(value) && typeof value !== 'object') add(key, value)
    }
  }
  return entries
}

function extract(product, field) {
  if (field === 'type') return familyOf(product)
  const aliases = (FIELD_ALIASES[field] || [field]).map(normalize)
  const entry = entriesFor(product).find(([key]) => aliases.includes(key))
  if (entry) return normalize(entry[1])

  const text = [
    product.name, product.description, product.technicalInfo?.type,
    ...(Array.isArray(product.specs) ? product.specs.map((row) => `${row.label || ''} ${row.value || ''}`) : []),
    ...(Array.isArray(product.features) ? product.features.map((row) => typeof row === 'string' ? row : `${row.label || ''} ${row.value || ''}`) : []),
  ].join(' ')
  const patterns = {
    power: /(\d+(?:[.,]\d+)?)\s*w(?:\s*\/\s*m)?/i,
    voltage: /(\d+(?:[.,]\d+)?)\s*v(?:\s*dc)?/i,
    cri: /cri\s*([0-9]{2})/i,
    cct: /(\d{3,5})\s*k\b/i,
    ip: /\bip\s*([0-9]{2})\b/i,
    ik: /\bik\s*([0-9]{1,2})\b/i,
    dimensions: /(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)/i,
    technology: /\b(cob|smd(?:\s*\d{3,4})?)\b/i,
  }
  const match = text.match(patterns[field] || /$^/)
  if (!match) return null
  if (field === 'dimensions') return `${normalize(match[1])}x${normalize(match[2])}`
  if (field === 'power' || field === 'voltage') return normalize(match[0]).replace(/\s/g, '')
  return normalize(match[1])
}

function compareField(field, oldValue, currentValue) {
  if (oldValue == null || currentValue == null || oldValue === '' || currentValue === '') return 'unknown'
  const a = normalize(oldValue), b = normalize(currentValue)
  if (a === b) return 'match'
  const compact = (value) => normalize(value).replace(/\s+/g, '')
  if (compact(oldValue) === compact(currentValue)) return 'match'
  if (['cri', 'cct', 'ip', 'ik'].includes(field)) {
    const number = (value) => compact(value).match(/\d+(?:\.\d+)?/)?.[0]
    if (number(oldValue) && number(oldValue) === number(currentValue)) return 'match'
  }
  if (['power', 'voltage'].includes(field)) {
    const number = (value) => Number(compact(value).match(/\d+(?:\.\d+)?/)?.[0])
    const unit = (value) => compact(value).replace(/^\d+(?:\.\d+)?/, '')
    if (number(a) === number(b) && unit(a) === unit(b)) return 'match'
  }
  return 'conflict'
}

function variantSignature(product = {}) {
  const rows = product.variants?.length ? product.variants : product.technicalInfo?.codes
  if (!Array.isArray(rows) || !rows.length) return null
  const values = rows.map((row) => {
    if (typeof row === 'string') return normalize(row)
    if (!row || typeof row !== 'object') return ''
    const pairs = []
    const canonicalKey = (key) => {
      const normalized = normalize(key)
      return Object.entries(FIELD_ALIASES).find(([, aliases]) => aliases.map(normalize).includes(normalized))?.[0] || normalized
    }
    for (const [key, value] of Object.entries(row)) {
      if (['code', 'reference', 'ref', 'id', 'label', 'name'].includes(normalize(key))) continue
      if (value != null && typeof value !== 'object' && String(value).trim()) pairs.push(`${canonicalKey(key)}=${normalize(value)}`)
    }
    for (const property of ['attributes', 'specs']) {
      for (const item of row[property] || []) {
        const key = canonicalKey(item?.technicalKey || item?.featureType || item?.label || item?.name || '')
        const value = normalize(item?.value ?? item?.text ?? '')
        if (key && value) pairs.push(`${key}=${value}`)
      }
    }
    return pairs.sort().join(';')
  }).filter(Boolean).sort()
  return values.length ? values.join('|') : null
}

export function compareRedirectProducts(oldProduct, currentProduct) {
  const oldFamily = familyOf(oldProduct), currentFamily = familyOf(currentProduct)
  const criticalFields = [...new Set([...(FAMILY_FIELDS[oldFamily] || FAMILY_FIELDS.default), ...(FAMILY_FIELDS[currentFamily] || FAMILY_FIELDS.default)])]
  const oldReference = extract(oldProduct, 'reference')
  const currentReference = extract(currentProduct, 'reference')
  const exactReference = Boolean(oldReference && currentReference && normalize(oldReference).replace(/\s/g, '') === normalize(currentReference).replace(/\s/g, ''))
  const fields = criticalFields.map((field) => {
    if (field === 'variants') {
      const oldValue = variantSignature(oldProduct)
      const currentValue = variantSignature(currentProduct)
      return { field, oldValue, currentValue, result: compareField(field, oldValue, currentValue) }
    }
    const oldValue = extract(oldProduct, field)
    const currentValue = extract(currentProduct, field)
    return { field, oldValue, currentValue, result: compareField(field, oldValue, currentValue) }
  })
  const conflicts = fields.filter((field) => field.result === 'conflict')
  const unknown = fields.filter((field) => field.result === 'unknown')
  const matches = fields.filter((field) => field.result === 'match')
  const familyConflict = oldFamily !== currentFamily && oldFamily !== 'default' && currentFamily !== 'default'
  if (familyConflict) conflicts.unshift({ field: 'family', oldValue: oldFamily, currentValue: currentFamily, result: 'conflict' })
  const exactTechnicalMatch = !familyConflict && conflicts.length === 0 && unknown.length === 0
    && matches.length === criticalFields.length
  const equivalent = conflicts.length === 0 && unknown.length === 0 && (exactReference || exactTechnicalMatch)
  const reasons = [
    `Familia antigua: ${FAMILY_LABELS[oldFamily]}; actual: ${FAMILY_LABELS[currentFamily]}.`,
    exactReference ? `Referencia exacta: ${oldReference}.` : 'No hay referencia exacta coincidente.',
    ...matches.map(({ field, oldValue }) => `${field}: coincide (${oldValue}).`),
    ...conflicts.map(({ field, oldValue, currentValue }) => `${field}: incompatible (${oldValue ?? 'sin dato'} ≠ ${currentValue ?? 'sin dato'}).`),
    ...unknown.map(({ field }) => `${field}: falta en una o ambas fichas; requiere revisión.`),
  ]
  return {
    classification: conflicts.length ? 'conflict' : equivalent ? exactReference ? 'exact-reference' : 'technical-candidate' : 'review-insufficient-evidence',
    equivalent,
    exactReference,
    family: oldFamily,
    criticalFields,
    fields,
    matches,
    conflicts,
    unknown,
    reasons,
  }
}

export function rankRedirectCandidates(oldProduct, products) {
  return products.map((product) => ({ product, comparison: compareRedirectProducts(oldProduct, product) }))
    .sort((a, b) => Number(b.comparison.equivalent) - Number(a.comparison.equivalent)
      || a.comparison.conflicts.length - b.comparison.conflicts.length
      || a.comparison.unknown.length - b.comparison.unknown.length)
}

export function isVerifiedRedirectProposal({
  comparison,
  destinationAvailable = false,
  targetRelevant = false,
  requiresTechnicalEvidence = true,
} = {}) {
  return Boolean(destinationAvailable && targetRelevant
    && (!requiresTechnicalEvidence || comparison?.equivalent === true))
}
