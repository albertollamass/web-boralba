import { normalizeText } from '../search/search.js'

const labelKey = (value) => normalizeText(value).replace(/[^a-z0-9]+/g, ' ').trim()
const clean = (value) => String(value ?? '').trim()
const scalar = (value) => value && typeof value === 'object'
  ? value.name ?? value.label ?? value.value ?? value.option ?? ''
  : value
const withUnit = (item) => {
  const value = clean(scalar(item.value))
  const unit = clean(item.unit)
  return unit && !labelKey(value).endsWith(labelKey(unit)) ? `${value} ${unit}`.trim() : value
}
const row = (label, value, unit = '') => ({ label: clean(scalar(label)), value: scalar(value), unit: clean(scalar(unit)) })
const rowsFrom = (value) => Array.isArray(value)
  ? value.map((item) => row(item?.label || item?.name, item?.value ?? item?.option, item?.unit))
    .filter((item) => item.label && item.value)
  : Object.entries(value && typeof value === 'object' ? value : {})
    .map(([label, item]) => row(label, item))
    .filter((item) => item.label && item.value)

const filterDefinition = (key, label, aliases, options = {}) => ({
  key, label, aliases, ...options,
})

const SEMANTIC_RULES = {
  mounting: {
    options: [
      { id: 'suspension', label: 'Suspensión', terms: ['colgable', 'colgante', 'suspendido', 'suspendida', 'suspension'] },
      { id: 'empotrar', label: 'Empotrar', terms: ['empotrable', 'empotrar', 'empotrado', 'empotrada'] },
      { id: 'surface', label: 'Superficie', terms: ['superficie', 'superficial'] },
    ],
    ambiguous: ['obra', 'pared', 'techo', 'rodapie'],
  },
  technology: {
    options: [
      { id: 'smd', label: 'SMD', terms: ['smd', 'surface mounted device'] },
      { id: 'cob', label: 'COB', terms: ['cob', 'chip on board'] },
      { id: 'csp', label: 'CSP', terms: ['csp', 'chip scale package'] },
    ],
  },
  light: {
    options: [
      { id: 'monocolor', label: 'Monocolor', terms: ['monocolor', 'mono color', 'monochrome', 'single color', 'single colour'] },
      { id: 'rgb', label: 'RGB', terms: ['rgb'] },
      { id: 'rgbw', label: 'RGBW', terms: ['rgbw', 'rgb w', 'rgb blanco', 'rgb white'] },
      { id: 'cct', label: 'CCT', terms: ['cct', 'tunable white'] },
    ],
  },
  finish: {
    options: [
      { id: 'aluminio', label: 'Aluminio', terms: ['aluminio', 'aluminum', 'aluminium'] },
      { id: 'blanco', label: 'Blanco', terms: ['blanco', 'blanca', 'white'] },
      { id: 'negro', label: 'Negro', terms: ['negro', 'negra', 'black'] },
      { id: 'gris', label: 'Gris', terms: ['gris', 'gray', 'grey'] },
      { id: 'anodizado', label: 'Anodizado', terms: ['anodizado', 'anodizada', 'anodised', 'anodized'] },
      { id: 'plata', label: 'Plata', terms: ['plata', 'plateado', 'plateada', 'silver'] },
      { id: 'dorado', label: 'Dorado', terms: ['dorado', 'dorada', 'gold'] },
      { id: 'bronce', label: 'Bronce', terms: ['bronce', 'bronze'] },
      { id: 'marron', label: 'Marrón', terms: ['marron', 'marrón', 'brown'] },
    ],
    separators: /(?:\s*[/;,|+]\s*|\s+(?:y|and)\s+)/i,
  },
  diffuser: {
    options: [
      { id: 'opal', label: 'Opal', terms: ['opal', 'opalino', 'opalina'] },
      { id: 'transparent', label: 'Transparente', terms: ['transparente', 'transparent', 'clear'] },
      { id: 'mate', label: 'Mate', terms: ['mate', 'frost', 'frosted'] },
      { id: 'translucido', label: 'Translúcido', terms: ['translucido', 'translucida', 'translucent'] },
    ],
  },
}

const FAMILIES = [
  {
    match: (slug, name) => /tira/.test(`${slug} ${name}`) && !/neon|ne[oó]n/.test(`${slug} ${name}`),
    filters: [
      filterDefinition('voltage', 'Tensión', ['tensión', 'voltaje', 'voltage'], { primary: true }),
      filterDefinition('technology', 'Tecnología LED', ['tipo de led', 'tecnología led', 'tecnologia led', 'tecnología', 'tecnologia']),
      filterDefinition('power', 'Potencia por metro', ['potencia', 'power'], { range: 'strip-power', primary: true }),
      filterDefinition('light', 'Tipo de luz', ['tipo de luz', 'color de luz', 'modo de color', 'color']),
      filterDefinition('cct', 'Temperatura de color', ['temperatura de color', 'temperaturas de color', 'temperatura', 'cct'], { range: 'cct' }),
      filterDefinition('cri', 'CRI', ['cri', 'reproducción cromática', 'reproduccion cromatica', 'índice de reproducción cromática', 'indice de reproduccion cromatica']),
      filterDefinition('ip', 'Protección IP', ['protección ip', 'proteccion ip', 'grado de protección', 'grado de proteccion', 'ip']),
      filterDefinition('stripWidth', 'Anchura de la tira', ['anchura de la tira', 'ancho de la tira', 'anchura', 'ancho', 'width']),
    ],
  },
  {
    match: (slug, name) => /neon|ne[oó]n/.test(`${slug} ${name}`),
    filters: [
      filterDefinition('power', 'Potencia por metro', ['potencia', 'power'], { primary: true }),
      filterDefinition('dimensions', 'Dimensiones', ['dimensiones', 'dimensión', 'dimension', 'medidas', 'sección', 'seccion'], { primary: true }),
      filterDefinition('light', 'Tipo de luz', ['tipo de luz', 'color de luz', 'modo de color', 'color']),
      filterDefinition('cct', 'Temperatura de color', ['temperatura de color', 'temperaturas de color', 'temperatura', 'cct'], { range: 'cct' }),
      filterDefinition('ip', 'Protección IP', ['protección ip', 'proteccion ip', 'grado de protección', 'grado de proteccion', 'ip']),
      filterDefinition('bend', 'Dirección de flexión', ['dirección de flexión', 'direccion de flexion', 'dirección de curvado', 'direccion de curvado', 'eje de curvatura']),
    ],
  },
  {
    match: (slug, name) => /perfil/.test(`${slug} ${name}`),
    filters: [
      filterDefinition('mounting', 'Tipo de instalación', ['tipo de instalación', 'tipo de instalacion', 'instalación', 'instalacion', 'tipo de montaje', 'montaje'], { primary: true }),
      filterDefinition('geometry', 'Geometría', ['geometría', 'geometria', 'forma', 'sección del perfil', 'seccion del perfil']),
      filterDefinition('stripWidth', 'Ancho máximo de tira LED compatible', ['ancho máximo de tira led compatible', 'ancho maximo de tira led compatible', 'ancho de tira compatible', 'maximum led strip width', 'compatible strip width']),
      filterDefinition('finish', 'Acabado', ['acabado', 'finish', 'color', 'color del perfil']),
      filterDefinition('diffuser', 'Tipo de difusor', ['tipo de difusor', 'difusor']),
      filterDefinition('length', 'Longitud', ['longitud', 'largo', 'length']),
    ],
  },
  {
    match: (slug, name) => /panel/.test(`${slug} ${name}`),
    filters: [
      filterDefinition('light', 'Tipo de luz', ['tipo de luz', 'color de luz', 'modo de color', 'color'], { primary: true }),
      filterDefinition('cct', 'Temperatura de color', ['temperatura de color', 'temperaturas de color', 'cct'], { range: 'cct' }),
      filterDefinition('dimensions', 'Dimensiones', ['dimensiones', 'dimensión', 'dimension', 'medidas']),
      filterDefinition('power', 'Potencia', ['potencia', 'power']),
      filterDefinition('cri', 'CRI', ['cri', 'reproducción cromática', 'reproduccion cromatica', 'índice de reproducción cromática', 'indice de reproduccion cromatica']),
    ],
  },
  {
    match: (slug, name) => /driver|fuente|alimentaci[oó]n/.test(`${slug} ${name}`),
    filters: [
      filterDefinition('output', 'Tipo de salida', ['tipo de salida', 'tipo de corriente', 'tipo de driver', 'tipo de alimentación', 'tipo de alimentacion', 'modo de salida', 'tensión constante', 'tension constante', 'corriente constante'], { primary: true }),
      filterDefinition('voltage', 'Tensión de salida', ['tensión de salida', 'tension de salida', 'voltaje de salida']),
      filterDefinition('current', 'Corriente de salida', ['corriente de salida', 'intensidad de salida']),
      filterDefinition('power', 'Potencia nominal', ['potencia nominal', 'potencia', 'power'], { range: 'driver-power', primary: true }),
      filterDefinition('dimming', 'Regulación y protocolo', ['regulación', 'regulacion', 'regulable', 'dimming', 'protocolo de control', 'protocolo de regulación', 'protocolo de regulacion']),
      filterDefinition('ip', 'Protección IP', ['protección ip', 'proteccion ip', 'grado de protección', 'grado de proteccion', 'ip']),
      filterDefinition('format', 'Formato físico', ['formato físico', 'formato fisico', 'formato']),
    ],
  },
]

const CODE_FIELDS = [
  ['temperature', 'Temperatura de color'],
  ['cct', 'Temperatura de color'],
  ['power', 'Potencia'],
  ['voltage', 'Tensión de salida'],
  ['current', 'Corriente de salida'],
  ['cri', 'CRI'],
  ['ip', 'Protección IP'],
  ['dimensions', 'Dimensiones'],
  ['width', 'Anchura de la tira'],
  ['ledWidth', 'Anchura de la tira'],
  ['stripWidth', 'Ancho máximo de tira LED compatible'],
  ['maxStripWidth', 'Ancho máximo de tira LED compatible'],
  ['compatibleStripWidth', 'Ancho máximo de tira LED compatible'],
  ['geometry', 'Geometría'],
  ['mounting', 'Tipo de instalación'],
  ['finish', 'Acabado'],
  ['diffuser', 'Tipo de difusor'],
  ['length', 'Longitud'],
  ['outputType', 'Tipo de salida'],
  ['output', 'Tipo de salida'],
  ['dimming', 'Regulación'],
  ['controlProtocol', 'Protocolo de control'],
  ['format', 'Formato físico'],
  ['lightType', 'Tipo de luz'],
  ['technology', 'Tecnología LED'],
  ['technologyLed', 'Tecnología LED'],
  ['bendDirection', 'Dirección de flexión'],
  ['flexDirection', 'Dirección de flexión'],
  ['protocol', 'Protocolo de control'],
]

const rowsFromCode = (code, familyKey) => CODE_FIELDS.flatMap(([field, label]) => {
  const value = code?.[field]
  if (value == null || String(value).trim() === '') return []
  if (field === 'width' && familyKey !== 'tiras') return []
  const unit = field === 'power' ? (familyKey === 'tiras' || familyKey === 'neon' ? 'W/m' : 'W')
    : field === 'voltage' ? 'V'
      : field === 'current' ? (/ma/i.test(String(value)) ? '' : 'mA')
        : ''
  return [row(label, value, unit)]
})

const variantRows = (variant) => [
  ...rowsFrom(variant?.attributes),
  ...rowsFrom(variant?.specs),
]

const recordRows = (product, familyKey) => {
  const baseRows = rowsFrom(product.specs)
  const info = product.technicalInfo || {}
  const commonRows = [
    ...rowsFrom(info.general),
    ...rowsFrom(info.ledBasic),
    ...(!info.codes?.length && !product.variants?.length ? rowsFrom(info.ledDimensions) : []).map((item) => ({
      ...item,
      label: /ancho|anchura/i.test(item.label) ? 'Anchura de la tira' : item.label,
    })),
    ...(!info.codes?.length && !product.variants?.length ? rowsFrom(info.profileDimensions) : []).map((item) => ({
      ...item,
      label: /longitud|largo/i.test(item.label) ? 'Longitud' : item.label === 'Dimensiones' ? 'Dimensiones exteriores' : item.label,
    })),
    ...(!info.codes?.length && !product.variants?.length ? (info.profileFinishes || []).map((finish) => row('Acabado', finish?.name)) : []),
    ...(!info.codes?.length && !product.variants?.length ? (info.temperatures || []).map((value) => row('Temperatura de color', typeof value === 'object' ? value.name || value.label || value.value : value)) : []),
    ...(!info.codes?.length && !product.variants?.length ? (info.protections || []).map((value) => row('Protección IP', typeof value === 'object' ? value.name || value.label || value.value : value)) : []),
  ].filter((item) => item.label && item.value)
  const codes = Array.isArray(info.codes) ? info.codes : []
  const variants = Array.isArray(product.variants) ? product.variants : []
  if (!codes.length && !variants.length) return [{ rows: [...baseRows, ...commonRows], reference: '' }]

  const records = []
  const usedVariants = new Set()
  codes.forEach((code) => {
    const reference = clean(code.code || code.ref || code.reference)
    const variantIndex = variants.findIndex((variant, index) => !usedVariants.has(index)
      && reference && clean(variant.reference || variant.ref || variant.code) === reference)
    const matchedVariant = variantIndex >= 0 ? variants[variantIndex] : null
    if (variantIndex >= 0) usedVariants.add(variantIndex)
    const codeRows = rowsFromCode(code, familyKey)
    if (familyKey === 'driver') {
      if (code.current && !code.voltage) codeRows.push(row('Tipo de salida', 'Corriente constante'))
      else if (code.voltage && !code.current) codeRows.push(row('Tipo de salida', 'Tensión constante'))
    }
    records.push({
      reference,
      rows: [...baseRows, ...commonRows, ...codeRows, ...variantRows(matchedVariant)],
    })
  })
  variants.forEach((variant, index) => {
    if (usedVariants.has(index)) return
    const reference = clean(variant.reference || variant.ref || variant.code)
    const rows = variantRows(variant)
    if (familyKey === 'driver') {
      const hasCurrent = rows.some((item) => /corriente|intensidad/i.test(item.label))
      const hasVoltage = rows.some((item) => /tensión|tension|voltaje/i.test(item.label) && !/entrada/i.test(item.label))
      if (hasCurrent && !hasVoltage) rows.push(row('Tipo de salida', 'Corriente constante'))
      else if (hasVoltage && !hasCurrent) rows.push(row('Tipo de salida', 'Tensión constante'))
    }
    records.push({ reference, rows: [...baseRows, ...commonRows, ...rows] })
  })
  return records.length ? records : [{ rows: [...baseRows, ...commonRows], reference: '' }]
}

const normalizedValue = (value) => labelKey(value)
const containsTerm = (source, term) => {
  const text = ` ${labelKey(source)} `
  const candidate = ` ${labelKey(term)} `
  return text.includes(candidate)
}

const semanticValues = (value, feature) => {
  const rules = SEMANTIC_RULES[feature]
  if (!rules) return []
  const source = clean(scalar(value))
  const parts = rules.separators ? source.split(rules.separators) : [source]
  const matched = new Set()
  parts.forEach((part) => {
    rules.options.forEach((option) => {
      if (option.terms.some((term) => containsTerm(part, term))) matched.add(option.id)
    })
  })
  if (feature === 'light' && matched.has('rgbw')) matched.delete('rgb')
  return rules.options.filter((option) => matched.has(option.id))
}

const unknownFinishParts = (value) => SEMANTIC_RULES.finish.separators
  ? clean(scalar(value)).split(SEMANTIC_RULES.finish.separators)
    .map((part) => part.trim())
    .filter((part) => part && !SEMANTIC_RULES.finish.options.some((option) => option.terms.some((term) => containsTerm(part, term))))
  : []

const parseLengthValues = (item) => {
  const source = withUnit(item)
  const numericValues = source.match(/\d+(?:[.,]\d+)?/g) || []
  if (!numericValues.length) return []
  const units = [...source.matchAll(/\b(mm|millimet(?:er|re)s?|cm|centimet(?:er|re)s?|m|metros?|meters?)\b/gi)]
    .map((match) => match[1].toLowerCase())
    .map((unit) => unit.startsWith('mm') || unit.startsWith('millimet') ? 'mm'
      : unit.startsWith('cm') || unit.startsWith('centimet') ? 'cm' : 'm')
  const rowUnit = clean(item.unit).toLowerCase()
  const normalizedRowUnit = /^(mm|millimet)/.test(rowUnit) ? 'mm'
    : /^(cm|centimet)/.test(rowUnit) ? 'cm'
      : /^(m|metro|meter)/.test(rowUnit) ? 'm' : ''
  let resolvedUnits = []
  if (units.length === numericValues.length) {
    if (normalizedRowUnit && units.some((unit) => unit !== normalizedRowUnit)) return []
    resolvedUnits = units
  } else if (units.length === 1 && numericValues.length > 1) {
    resolvedUnits = numericValues.map(() => units[0])
  } else if (units.length === 0 && normalizedRowUnit) {
    resolvedUnits = numericValues.map(() => normalizedRowUnit)
  } else if (units.length === 1 && numericValues.length === 1) {
    if (normalizedRowUnit && normalizedRowUnit !== units[0]) return []
    resolvedUnits = units
  } else return []
  return numericValues.flatMap((raw, index) => {
    const unit = resolvedUnits[index]
    if (!unit) return []
    let amount = Number(raw.replace(',', '.'))
    if (unit === 'm') amount *= 1000
    else if (unit === 'cm') amount *= 10
    const normalized = Number.isInteger(amount) ? String(amount) : String(amount).replace('.', ',')
    const millimeters = `${normalized} mm`
    const meters = amount % 1000 === 0
      ? `${amount / 1000} m`
      : `${normalized} mm`
    return [{ id: normalizedValue(millimeters), label: meters }]
  })
}

const valueForRow = (item, filter) => {
  if (labelKey(item.value) === labelKey(item.label)) return null
  if (filter.key === 'power' && filter.label === 'Potencia por metro') {
    const unit = labelKey(item.unit)
    const label = labelKey(item.label)
    const rawValue = labelKey(item.value)
    if (!/w m|metro/.test(`${unit} ${label} ${rawValue}`) && !/potencia por metro/.test(label)) return null
  }
  if (filter.key === 'ip' && /(^|\s)ik\d?/i.test(`${item.label} ${item.value}`)) return null
  if (filter.key === 'output') {
    const explicit = clean(item.value)
    const normalized = labelKey(explicit)
    if (/tensi[oó]n constante|voltaje constante/i.test(explicit) || /^(voltaje|tensi[oó]n|constant voltage|cv)$/i.test(explicit)) return { id: 'constant-voltage', label: 'Tensión constante' }
    if (/corriente constante/i.test(explicit) || /^(corriente|intensidad|constant current|cc)$/i.test(explicit)) return { id: 'constant-current', label: 'Corriente constante' }
    if (normalized.includes('constante') || normalized.includes('current')) return null
    return null
  }
  let value = withUnit(item).replace(/\s+/g, ' ')
  if (filter.key === 'ip') {
    const level = `${item.value} ${item.unit}`.match(/(?:ip\s*)?(\d{2})/i)?.[1]
    return level ? { id: `ip${level}`, label: `IP${level}` } : null
  }
  if (filter.key === 'cri') {
    const level = `${item.value} ${item.unit}`.match(/(?:cri\s*)?(\d{2,3})/i)?.[1]
    return level ? { id: level, label: level } : null
  }
  if (filter.key === 'voltage') {
    const rawVoltage = `${item.value} ${item.unit}`.trim()
    const numbers = rawVoltage.match(/\d+(?:[.,]\d+)?/g) || []
    if (numbers.length && (item.unit || /v|volt/i.test(rawVoltage) || numbers.length === 1)) {
      const amounts = numbers.map((number) => Number(number.replace(',', '.')))
      const formatted = amounts.map((amount) => Number.isInteger(amount) ? String(amount) : String(amount).replace('.', ','))
      const voltage = formatted.length > 1 ? `${formatted[0]}–${formatted.at(-1)} V` : `${formatted[0]} V`
      return { id: normalizedValue(voltage), label: voltage }
    }
  }
  if (filter.key === 'dimensions' || filter.key === 'section') {
    const dimensions = value.match(/^\s*(\d+(?:[.,]\d+)?)\s*(mm|cm)?\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*(mm|cm)?\s*$/i)
    if (!dimensions) return null
    const format = (number, unit) => {
      let amount = Number(number.replace(',', '.'))
      if (unit?.toLowerCase() === 'cm') amount *= 10
      return Number.isInteger(amount) ? String(amount) : String(amount).replace('.', ',')
    }
    const firstUnit = dimensions[2] || dimensions[4]
    const secondUnit = dimensions[4] || dimensions[2]
    value = `${format(dimensions[1], firstUnit)} x ${format(dimensions[3], secondUnit)} mm`
  } else if (filter.key === 'power' && filter.label === 'Potencia por metro') {
    const amount = `${clean(item.value)} ${clean(item.unit)}`.match(/^\s*(\d+(?:[.,]\d+)?)/)?.[1]
    if (!amount) return null
    const normalizedAmount = Number(amount.replace(',', '.'))
    value = `${Number.isInteger(normalizedAmount) ? normalizedAmount : String(normalizedAmount).replace('.', ',')} W/m`
  } else if (filter.key === 'stripWidth' || filter.key === 'length') {
    const measurement = value.match(/^(\d+(?:[.,]\d+)?)\s*(mm|cm|m)?$/i)
    if (measurement) {
      let amount = Number(measurement[1].replace(',', '.'))
      const unit = (measurement[2] || item.unit || '').toLowerCase()
      if (unit === 'cm') amount *= 10
      else if (unit === 'm') amount *= 1000
      value = `${Number.isInteger(amount) ? amount : String(amount).replace('.', ',')} mm`
    }
  } else {
    if (filter.key === 'voltage' && !/salida/i.test(item.label) && /driver|fuente/i.test(item.label)) return null
    if (filter.key === 'current' && !/salida/i.test(item.label) && /driver|fuente/i.test(item.label)) return null
    const numeric = value.match(/^(\d+(?:[.,]\d+)?)\s*(mA|A|V|W|mW)\s*(\/\s*m)?$/i)
    if (numeric && filter.key === 'current') {
      let amount = Number(numeric[1].replace(',', '.'))
      if (numeric[2].toLowerCase() === 'a') amount *= 1000
      value = `${amount} mA`
    } else if (numeric && filter.key === 'power') {
      let amount = Number(numeric[1].replace(',', '.'))
      if (numeric[2].toLowerCase() === 'mw') amount /= 1000
      value = `${amount} W${numeric[3] ? '/m' : ''}`
    } else if (numeric && filter.key === 'voltage') {
      value = `${Number(numeric[1].replace(',', '.'))} V`
    } else {
      value = value
        .replace(/\bvolts?\b/gi, 'V')
        .replace(/\bwatts?\b/gi, 'W')
        .replace(/\bkelvin\b/gi, 'K')
        .replace(/(\d)\s*(mA|V|W|A|K|mm|cm)\b/gi, '$1 $2')
    }
    if (filter.key === 'cct') {
      const temperatures = value.match(/\d{3,5}/g) || []
      if (temperatures.length) value = `${temperatures.join('–')} K`
    }
  }
  return { id: normalizedValue(value), label: value }
}

const valuesForRow = (item, filter) => {
  if (SEMANTIC_RULES[filter.key]) {
    const equivalents = semanticValues(item.value, filter.key).map(({ id, label }) => ({ id, label }))
    if (equivalents.length || ['mounting', 'finish', 'diffuser'].includes(filter.key)) return equivalents
  }
  if (filter.key === 'length') return parseLengthValues(item)
  const value = valueForRow(item, filter)
  return value ? [value] : []
}

const rowMatches = (item, filter) => {
  const label = labelKey(item.label)
  if (SEMANTIC_RULES[filter.key]) {
    return filter.aliases.some((alias) => label === labelKey(alias))
  }
  if (filter.key === 'stripWidth') {
    return filter.aliases.some((alias) => {
      const candidate = labelKey(alias)
      return label === candidate || label.startsWith(`${candidate} `)
    })
  }
  if (filter.key === 'output') return valueForRow(item, filter) !== null
  if (filter.key === 'ip') {
    if (/(^|\s)ik\d?/i.test(`${label} ${item.value}`)) return false
    if (!/\bip\b/.test(label) && !/grado de proteccion|proteccion/.test(label)) return false
  }
  if (filter.key === 'light' && /temperatura|cct/.test(label)) return false
  if (filter.key === 'power' && filter.label === 'Potencia por metro') {
    const unit = labelKey(item.unit)
    const rawValue = labelKey(item.value)
    if (!/w m|metro/.test(`${label} ${unit} ${rawValue}`)) return false
  }
  if (filter.key === 'voltage' && /driver|fuente/i.test(filter.familyName || '') && !/salida/.test(label)) return false
  if (filter.key === 'current' && /driver|fuente/i.test(filter.familyName || '') && !/salida/.test(label)) return false
  return filter.aliases.some((alias) => {
    const candidate = labelKey(alias)
    return label === candidate || label.includes(candidate)
  })
}

const numericValue = (value) => {
  const match = clean(value).match(/\d+(?:[.,]\d+)?/)
  return match ? Number(match[0].replace(',', '.')) : null
}

const BUCKETS = {
  'strip-power': [
    { max: 5, label: 'Hasta 5 W/m', test: (number) => number <= 5 },
    { min: 5, max: 10, label: 'Más de 5 hasta 10 W/m', test: (number) => number > 5 && number <= 10 },
    { min: 10, max: 15, label: 'Más de 10 hasta 15 W/m', test: (number) => number > 10 && number <= 15 },
    { min: 15, max: 20, label: 'Más de 15 hasta 20 W/m', test: (number) => number > 15 && number <= 20 },
    { min: 20, label: 'Más de 20 W/m', test: (number) => number > 20 },
  ],
  'driver-power': [
    { max: 30, label: 'Hasta 30 W', test: (number) => number <= 30 },
    { min: 30, max: 60, label: 'Más de 30 hasta 60 W', test: (number) => number > 30 && number <= 60 },
    { min: 60, max: 100, label: 'Más de 60 hasta 100 W', test: (number) => number > 60 && number <= 100 },
    { min: 100, max: 150, label: 'Más de 100 hasta 150 W', test: (number) => number > 100 && number <= 150 },
    { min: 150, label: 'Más de 150 W', test: (number) => number > 150 },
  ],
  cct: [
    { max: 3000, label: 'Cálida · hasta 3000 K', test: (number) => number <= 3000 },
    { min: 3000, max: 4500, label: 'Neutra · más de 3000 hasta 4500 K', test: (number) => number > 3000 && number <= 4500 },
    { min: 4500, max: 6000, label: 'Fría · más de 4500 hasta 6000 K', test: (number) => number > 4500 && number <= 6000 },
    { min: 6000, label: 'Más de 6000 K', test: (number) => number > 6000 },
  ],
}

const valuesFor = (record, filter) => record.rows.flatMap((item) => {
  if (!rowMatches(item, filter)) return []
  const rowValues = valuesForRow(item, filter)
  if (!filter.range) return rowValues
  const buckets = BUCKETS[filter.range] || []
  if (filter.range === 'cct') {
    const temperatures = clean(scalar(item.value)).match(/\d{3,5}/g)?.map(Number) || []
    const lower = Math.min(...temperatures)
    const upper = Math.max(...temperatures)
    return buckets.filter((bucket) => temperatures.length > 1
      ? upper > (bucket.min ?? -Infinity) && lower <= (bucket.max ?? Infinity)
      : temperatures.length === 1 && bucket.test(temperatures[0]))
      .map((bucket) => ({ id: bucket.label, label: bucket.label }))
  }
  const numeric = numericValue(item.value)
  if (numeric == null) return []
  return buckets.filter((bucket) => bucket.test(numeric)).map((bucket) => ({ id: bucket.label, label: bucket.label }))
})

const hasCategoryValue = (text, value) => {
  const compactText = text.replace(/[^a-z0-9]/g, '')
  const compact = (value || '').replace(/[^a-z0-9]/g, '').replace(/^dimensiones(exteriores)?/, '')
  return compact.length > 2 && compactText.includes(compact)
}

const sortValues = (values) => values.sort((a, b) => {
  const aNumber = numericValue(a.label)
  const bNumber = numericValue(b.label)
  if (aNumber != null && bNumber != null && aNumber !== bNumber) return aNumber - bNumber
  if (aNumber != null && bNumber == null) return -1
  if (aNumber == null && bNumber != null) return 1
  return a.label.localeCompare(b.label, 'es', { numeric: true })
})

const filtersForContext = (familyKey, config, trail = []) => {
  const isNeonProfile = familyKey === 'profile'
    && trail.some((category) => /neon|ne[oó]n/.test(labelKey(`${category.slug || ''} ${category.name || ''}`)))
  if (!isNeonProfile) return config.filters
  return [
    ...config.filters,
    filterDefinition('section', 'Sección del perfil', ['dimensiones exteriores', 'dimensiones', 'dimensión', 'dimension', 'medidas', 'sección', 'seccion'], { primary: true }),
  ]
}

export function catalogFilterFamily(family) {
  const slug = labelKey(family?.slug).replace(/\s/g, '-')
  const name = normalizeText(family?.name || '')
  const config = FAMILIES.find((item) => item.match(slug, name))
  if (!config) return null
  if (/neon|ne[oó]n/.test(`${slug} ${name}`)) return 'neon'
  if (/perfil/.test(`${slug} ${name}`)) return 'profile'
  if (/panel/.test(`${slug} ${name}`)) return 'panel'
  if (/driver|fuente|alimentaci[oó]n/.test(`${slug} ${name}`)) return 'driver'
  return 'tiras'
}

export function buildCatalogFilterGroups(products, family, trail = []) {
  const familyKey = catalogFilterFamily(family)
  if (!familyKey) return []
  const name = normalizeText(family?.name || '')
  const config = FAMILIES.find((item) => item.match(labelKey(family?.slug).replace(/\s/g, '-'), name))
  const allRecords = products.flatMap((product) => recordRows(product, familyKey).map((record) => ({ ...record, product })))
  const categoryText = normalizeText(trail.map((item) => `${item.name || ''} ${item.slug || ''}`).join(' '))
  return filtersForContext(familyKey, config, trail).map((definition) => {
    const filter = { ...definition, familyName: familyKey }
    const values = new Map()
    allRecords.forEach((record) => valuesFor(record, filter).forEach((value) => {
      if (!values.has(value.id)) values.set(value.id, value.label)
    }))
    let options = [...values].map(([id, label]) => ({ id, label }))
    if (filter.range) {
      const present = new Set(allRecords.flatMap((record) => valuesFor(record, filter).map((value) => value.id)))
      options = options.filter((option) => present.has(option.id))
    }
    const categoryDefines = options.some((option) => hasCategoryValue(categoryText, option.id))
      || (filter.key === 'cct' && /\b\d{3,5}\s*k\b/i.test(categoryText))
      || (filter.key === 'power' && filter.range && /\d+(?:[,.]\d+)?\s*w\s*\/?\s*m/i.test(categoryText))
    if (options.length < 2 || categoryDefines) return null
    return { ...filter, values: sortValues(options) }
  }).filter(Boolean)
}

export function catalogFilterDiagnostics(products, family, trail = []) {
  const familyKey = catalogFilterFamily(family)
  if (!familyKey) return []
  const config = FAMILIES.find((item) => item.match(labelKey(family?.slug).replace(/\s/g, '-'), normalizeText(family?.name || '')))
  const filters = filtersForContext(familyKey, config, trail)
  const diagnostics = new Map()
  products.forEach((product) => {
    recordRows(product, familyKey).forEach((record) => {
      filters.forEach((filter) => {
        record.rows.forEach((item) => {
          if (!rowMatches(item, { ...filter, familyName: familyKey })) return
          const rawValue = clean(scalar(item.value))
          if (!rawValue) return
          const semantic = ['mounting', 'finish', 'diffuser'].includes(filter.key)
          let reason = ''
          if (filter.key === 'mounting') {
            const ambiguous = SEMANTIC_RULES.mounting.ambiguous.filter((term) => containsTerm(rawValue, term))
            if (ambiguous.length) reason = `ambiguous-installation:${ambiguous.join(',')}`
            else if (!semanticValues(rawValue, 'mounting').length) reason = 'unclassified-installation'
          } else if (semantic && !semanticValues(rawValue, filter.key).length) {
            reason = `unclassified-${filter.key}`
          } else if (filter.key === 'finish' && unknownFinishParts(rawValue).length) {
            reason = `unclassified-finish-fragment:${unknownFinishParts(rawValue).join(',')}`
          } else if (filter.key === 'length' && !parseLengthValues(item).length) {
            reason = 'unparseable-length'
          } else if ((filter.key === 'dimensions' || filter.key === 'section') && !valueForRow(item, filter)) {
            reason = 'unparseable-dimensions'
          }
          if (!reason) return
          const diagnostic = {
            productId: clean(product.id || product.productId || product.slug),
            productName: clean(product.name || product.title),
            reference: record.reference,
            characteristic: filter.label,
            sourceLabel: clean(item.label),
            rawValue,
            reason,
          }
          const key = JSON.stringify(diagnostic)
          diagnostics.set(key, diagnostic)
        })
      })
    })
  })
  return [...diagnostics.values()]
}

const compatibleChoices = (group, choices) => choices.flatMap((choice) => {
  const direct = group.values.find((option) => option.id === choice || labelKey(option.label) === labelKey(choice))
  if (direct) return [direct.id]
  if (SEMANTIC_RULES[group.key]) return semanticValues(choice, group.key).map((option) => option.id)
  if (group.key === 'length') return parseLengthValues({ value: choice }).map((option) => option.id)
  return []
})

export function normalizeCatalogFilterState(groups, selected) {
  return Object.entries(selected || {}).reduce((normalized, [key, choices]) => {
    const group = groups.find((item) => item.key === key)
    if (!group || !Array.isArray(choices)) return normalized
    const values = [...new Set(compatibleChoices(group, choices))]
      .filter((id) => group.values.some((option) => option.id === id))
    if (values.length) normalized[key] = values
    return normalized
  }, {})
}

const recordPasses = (record, groups, selected, omitGroup = '') => Object.entries(selected).every(([key, choices]) => {
  if (key === omitGroup || !Array.isArray(choices) || !choices.length) return true
  const group = groups.find((item) => item.key === key)
  if (!group) return true
  const normalizedChoices = compatibleChoices(group, choices)
  return valuesFor(record, group).some((value) => normalizedChoices.includes(value.id))
})

export function filterCatalogProducts(products, groups, selected) {
  return products.filter((product) => recordRows(product, groups[0]?.familyName || catalogFilterFamily({ slug: product.category })).some((record) => recordPasses(record, groups, selected)))
}

export function availableCatalogFilterValues(products, groups, selected, key) {
  const group = groups.find((item) => item.key === key)
  if (!group) return []
  const counts = new Map()
  products.forEach((product) => {
    const matchingValues = new Set()
    recordRows(product, group.familyName).forEach((record) => {
      if (!recordPasses(record, groups, selected, key)) return
      valuesFor(record, group).forEach((value) => matchingValues.add(value.id))
    })
    matchingValues.forEach((value) => counts.set(value, (counts.get(value) || 0) + 1))
  })
  return group.values
    .filter((value) => counts.has(value.id) || selected[key]?.includes(value.id))
    .map((value) => ({ ...value, count: counts.get(value.id) || 0 }))
}

export function selectedCatalogFilterChips(groups, selected) {
  return Object.entries(selected).flatMap(([key, values]) => {
    const group = groups.find((item) => item.key === key)
    if (!group || !Array.isArray(values)) return []
    return compatibleChoices(group, values).map((value) => ({
      key,
      value,
      label: `${group.label}: ${group.values.find((item) => item.id === value)?.label || value}`,
    }))
  })
}
