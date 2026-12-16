const normalizeHeader = (value) => String(value || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '')

export function parseCsv(text) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    if (character === '"' && quoted && text[index + 1] === '"') {
      cell += '"'
      index += 1
    } else if (character === '"') {
      quoted = !quoted
    } else if (character === ',' && !quoted) {
      row.push(cell)
      cell = ''
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && text[index + 1] === '\n') index += 1
      row.push(cell)
      if (row.some((value) => value.trim())) rows.push(row)
      row = []
      cell = ''
    } else {
      cell += character
    }
  }
  if (cell || row.length) {
    row.push(cell)
    if (row.some((value) => value.trim())) rows.push(row)
  }
  return rows
}

const PATH_BASE = 'https://boralba.es'

function destinationPath(value) {
  try {
    const url = new URL(String(value || ''), PATH_BASE)
    if (!['boralba.es', 'www.boralba.es'].includes(url.hostname.toLowerCase())) return ''
    return `${url.pathname}${url.search}`
  } catch {
    return ''
  }
}

export function importRedirectProposals(csvText, existingRows = []) {
  const [headerRow = [], ...dataRows] = parseCsv(csvText)
  const headers = headerRow.map(normalizeHeader)
  const column = (...names) => headers.findIndex((header) => names.includes(header))
  const index = {
    url: column('urlantigua', 'url'),
    classification: column('clasificacion'),
    sourceStatus: column('estadofirebase'),
    oldProduct: column('productoantiguo'),
    oldReference: column('referenciaantigua'),
    historicEvidence: column('caracteristicashistoricas'),
    oldVariants: column('variantesantiguas'),
    group: column('grupoinvestigacionprevia'),
    proposedPath: column('destinopropuesto'),
    currentProduct: column('productodestinopropuestonombre'),
    currentReference: column('referenciadestinopropuesto'),
    httpStatus: column('httpdestinopropuesto'),
    finalUrl: column('destinopropuestofinal'),
    finding: column('hallazgoespecifico'),
    recommendation: column('decisionrecomendada'),
    bulkEligible: column('bulkapprovaleligible'),
  }
  if (index.url < 0 || index.classification < 0) {
    throw new Error('El CSV no contiene las columnas urlAntigua y clasificacion.')
  }

  const byUrl = new Map(existingRows.map((row) => [row.oldUrl, row]))
  let imported = 0
  for (const cells of dataRows) {
    const cell = (key) => index[key] < 0 ? '' : String(cells[index[key]] || '').trim()
    const oldUrl = cell('url')
    if (!/^https?:\/\//i.test(oldUrl)) continue
    const classification = cell('classification')
    const proposedPath = destinationPath(cell('finalUrl') || cell('proposedPath'))
    const oldProduct = {
      name: cell('oldProduct'),
      reference: cell('oldReference'),
      description: [cell('historicEvidence'), cell('finding')].filter(Boolean).join('. '),
    }
    if (cell('oldVariants')) {
      try { oldProduct.variants = JSON.parse(cell('oldVariants')) } catch {
        oldProduct.description = [oldProduct.description, cell('oldVariants')].filter(Boolean).join('. ')
      }
    }
    const proposal = {
      classification,
      sourceStatus: cell('sourceStatus'),
      oldProduct,
      oldReference: cell('oldReference'),
      currentProductName: cell('currentProduct'),
      currentReference: cell('currentReference'),
      destinationPath: proposedPath || destinationPath(cell('proposedPath')),
      proposedPath: destinationPath(cell('proposedPath')),
      httpStatus: Number(cell('httpStatus')) || null,
      evidence: cell('historicEvidence'),
      finding: cell('finding'),
      recommendation: cell('recommendation'),
      investigationGroup: cell('group'),
      bulkApprovalEligible: cell('bulkEligible').toLowerCase() === 'true',
    }
    const current = byUrl.get(oldUrl) || { oldUrl, destination: '', status: 'pending' }
    const approved = current.status === 'approved'
    byUrl.set(oldUrl, {
      ...current,
      investigation: proposal,
      ...(!approved && proposedPath && !current.destination && !current.proposedDestination
        ? { proposedDestination: proposedPath, proposalReason: proposal.finding || proposal.recommendation }
        : {}),
    })
    imported += 1
  }
  return { rows: [...byUrl.values()], imported }
}
