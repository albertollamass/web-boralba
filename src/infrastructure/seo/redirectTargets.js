const FILTERED_CATALOG_DESTINATIONS = [
  { path: '/productos/?g=tira-led-24v&c=cri90', name: 'Tira LED 24V · CRI90' },
  { path: '/productos/?g=tira-led-24v&c=cri80', name: 'Tira LED 24V · CRI80' },
  { path: '/productos/?g=tira-led-24v&c=tira-cct', name: 'Tira LED 24V · Tira CCT' },
  { path: '/productos/?g=perfiles&c=esquina', name: 'Perfiles · Esquina' },
  { path: '/productos/?g=perfiles&c=empotrar', name: 'Perfiles · Empotrar' },
  { path: '/productos/?g=perfiles&c=tecnico', name: 'Perfiles · Técnico' },
  { path: '/productos/?g=perfiles', name: 'Perfiles' },
]

const FILTERED_DESTINATIONS = new Set(
  FILTERED_CATALOG_DESTINATIONS.map(({ path }) => destinationKey(path)),
)

export function destinationKey(value, base = 'https://boralba.es') {
  try {
    const url = new URL(value, base)
    const query = [...url.searchParams]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${encodeURIComponent(key)}=${encodeURIComponent(item)}`)
      .join('&')
    return `${url.pathname.replace(/\/+$/, '') || '/'}${query ? `?${query}` : ''}`
  } catch {
    return ''
  }
}

export function isFilteredCatalogDestination(value, base = 'https://boralba.es') {
  try {
    const url = new URL(value, base)
    return url.origin === new URL(base).origin &&
      !url.username &&
      !url.password &&
      !url.hash &&
      FILTERED_DESTINATIONS.has(destinationKey(url.href))
  } catch {
    return false
  }
}

export function canonicalFilteredCatalogDestination(value, base = 'https://boralba.es') {
  try {
    const url = new URL(value, base)
    if (url.origin !== new URL(base).origin || url.username || url.password || url.hash) return ''
    return FILTERED_CATALOG_DESTINATIONS.find(
      ({ path }) => destinationKey(path, base) === destinationKey(url.href, base),
    )?.path || ''
  } catch {
    return ''
  }
}

export function importedDestination(value, base = 'https://boralba.es') {
  return canonicalFilteredCatalogDestination(value, base)
}

export function filteredCatalogCandidates() {
  return FILTERED_CATALOG_DESTINATIONS.map(({ path, name }) => ({
    type: 'Categoría',
    name,
    category: name,
    detail: name,
    path,
  }))
}

export { FILTERED_CATALOG_DESTINATIONS }
