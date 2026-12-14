// Base acumulativa de las reglas activas: no reconstruirla desde Firebase.
export const EXISTING_ACTIVE_RULES = `RewriteEngine On

# Categorias y paginas
RewriteRule ^etiqueta-producto/perfil-microprismatico/?$ https://boralba.es/productos/?g=perfiles [R=301,L,QSA]
RewriteRule ^perfiles/?$ https://boralba.es/productos/?g=perfiles [R=301,L,QSA]
RewriteRule ^contacto/?$ https://boralba.es/contacto/ [R=301,L]

# Productos aprobados
RewriteRule ^producto/tira-rgb-blanco-24v-19-2w-metro/?$ https://boralba.es/producto/p-1786362256217-rzfy8/tira-rgb-blanco-19-2w-m-24v/ [R=301,L]
RewriteRule ^etiqueta-producto/tira-led-corte-libre/?$ https://boralba.es/producto/p-1786091003671-762f5/tira-cob-12w-m-24v-cri90-corte-libre/ [R=301,L]
RewriteRule ^producto/tira-cob-cct-16w-m-24v-cri80/?$ https://boralba.es/producto/p-1786435675535-t117b/tira-cob-cct-16w-m-24v-cri80/ [R=301,L]
RewriteRule ^producto/superficie-14-5mm-x-14-4mm/?$ https://boralba.es/producto/p-1788433279943-lsdzp/superficie-14-5mm-x-14-4mm/ [R=301,L]
RewriteRule ^producto/superficie-20mm-x-19-7mm/?$ https://boralba.es/producto/p-1788851864371-vq7qd/superficie-20mm-x-19-7mm/ [R=301,L]
RewriteRule ^producto/superficie-56mm-x-9-34mm/?$ https://boralba.es/producto/p-1791887184623-v7c69/perfil-led-superficie-56-9-34-mm/ [R=301,L]
RewriteRule ^producto/superficie-17mm-x-7-8mm/?$ https://boralba.es/producto/p-1788770444629-nepex/superficie-17mm-x-7-8mm/ [R=301,L]
RewriteRule ^producto/superficie-8mm-x-7-51mm/?$ https://boralba.es/producto/p-1788419288142-p2uza/superficie-8mm-x-7-51mm/ [R=301,L]
RewriteRule ^producto/empotrar-15mm-x-10-4mm/?$ https://boralba.es/producto/p-1792056229215-mdlsl/perfil-led-empotrar-15-10-4-mm/ [R=301,L]
RewriteRule ^producto/empotrar-69-6mm-x-32mm/?$ https://boralba.es/producto/p-1792566192975-4dxee/perfil-led-empotrar-69-6-32-mm/ [R=301,L]
RewriteRule ^producto/superficie-20mm-x-15mm/?$ https://boralba.es/producto/p-1788851032594-8veop/superficie-20mm-x-15mm/ [R=301,L]
RewriteRule ^producto/superficie-30mm-x-10mm/?$ https://boralba.es/producto/p-1790935878594-345jk/perfil-led-de-superficie-30mm-x-10mm/ [R=301,L]
RewriteRule ^producto/tecnico-80mm-x-16-1mm/?$ https://boralba.es/producto/p-1793182931245-4aeuj/perfil-tecnico-80-16-1-mm/ [R=301,L]
RewriteRule ^producto/tira-rgb-9w-m-24v-5mm/?$ https://boralba.es/producto/p-1786357844792-498wo/tira-rgb-9w-m-24v-5mm/ [R=301,L]
RewriteRule ^producto/empotrar-50mm-x-35mm/?$ https://boralba.es/producto/p-1792490002564-rrw55/perfil-led-empotrar-50-35-mm/ [R=301,L]
RewriteRule ^producto/esquina-8mm-x-8mm-2/?$ https://boralba.es/producto/p-1793091493200-vcc05/perfil-led-esquina-8-8-mm/ [R=301,L]
RewriteRule ^producto/superficie-15x6-6mm/?$ https://boralba.es/producto/p-1791539940103-halxv/perfil-led-superficie-15-6-6-mm/ [R=301,L]
RewriteRule ^producto/tira-rgb-7-2w-m-24v/?$ https://boralba.es/producto/p-1786102847837-02nsu/tira-rgb-7-2w-m-24v/ [R=301,L]
RewriteRule ^producto/superficie-10x13mm/?$ https://boralba.es/producto/p-1788432198706-9efts/superficie-10mm-x-13mm/ [R=301,L]
RewriteRule ^producto/superficie-13x12mm/?$ https://boralba.es/producto/p-1788433003352-53r8c/superficie-13mm-x-12mm/ [R=301,L]
RewriteRule ^producto/esquina-8mm-x-8mm/?$ https://boralba.es/producto/p-1793091166677-hqru0/perfil-led-esquina-8-8-mm/ [R=301,L]
RewriteRule ^producto/superficie-6x19mm/?$ https://boralba.es/producto/p-1788421001021-hyb50/superficie-6mm-x-19mm/ [R=301,L]
RewriteRule ^producto/empotrar-13x12mm/?$ https://boralba.es/producto/p-1792052026195-bm8kt/perfil-led-empotrar-13-12-mm/ [R=301,L]

# Portada
RewriteCond %{QUERY_STRING} !(^|&)attachment_id(?:=|&|$) [NC]
RewriteRule ^$ https://boralba.es/ [R=301,L]`

export const TEMPORARY_REMAINING_RULE = 'RewriteRule ^ https://boralba.es/ [R=302,L]'

export function normalizeRewriteSourcePath(path) {
  const source = String(path || '').replace(/^\/+|\/+$/g, '')
  return source ? `/${source}` : '/'
}

export function parseRewriteRules(rulesText) {
  const rules = []
  const pattern = /^RewriteRule \^(\S+) (https?:\/\/\S+) \[R=(\d{3}),[^\]]+\]$/gm
  for (const match of rulesText.matchAll(pattern)) {
    rules.push({
      source: normalizeRewriteSourcePath(match[1].replace(/(?:\/\?)?\$$/, '')),
      destination: match[2],
      status: Number(match[3]),
    })
  }
  return rules
}

export function countUnique301Rules(activeRules, additionalRules = '') {
  return new Set(
    [...parseRewriteRules(activeRules), ...parseRewriteRules(additionalRules)]
      .filter((rule) => rule.status === 301)
      .map((rule) => rule.source),
  ).size
}

export function buildAdditionalRedirectRules({
  rows,
  activeRules,
  pathOf,
  isKnownDestination,
  isSameHostLoop,
  destinationKey,
  escapeRewritePath,
}) {
  const existingSources = new Set(
    parseRewriteRules(activeRules)
      .filter((rule) => rule.status === 301)
      .map((rule) => rule.source),
  )
  const existingDestinations = new Set(
    parseRewriteRules(activeRules)
      .filter((rule) => rule.status === 301)
      .map((rule) => destinationKey(rule.destination)),
  )
  const seenDestinations = new Set()
  const rules = []

  rows.forEach((row) => {
    if (
      row.status !== 'approved' ||
      !row.destination ||
      !isKnownDestination(row.destination) ||
      row.httpCheck?.status !== 200 ||
      row.httpCheck?.result !== 'ok' ||
      isSameHostLoop(row)
    ) return

    const source = normalizeRewriteSourcePath(pathOf(row.oldUrl))
    const targetKey = destinationKey(row.destination)
    if (!source || existingSources.has(source) || existingDestinations.has(targetKey) || seenDestinations.has(targetKey)) return

    existingSources.add(source)
    seenDestinations.add(targetKey)
    const escapedSource = escapeRewritePath(source.replace(/^\/|\/$/g, ''))
    rules.push(`RewriteRule ^${escapedSource}/?$ https://boralba.es${row.destination} [R=301,L]`)
  })

  return rules
}
