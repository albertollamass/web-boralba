import { productPath } from '../catalog/slug.js'

export const SITE = {
  name: 'Boralba Lighting',
  legalName: 'BORALBA LIGHTING, S.L.',
  url: 'https://boralba.es',
  locale: 'es_ES',
  language: 'es',
  phone: '(34) 91 870 71 13',
  phoneHref: 'tel:+34918707113',
  email: 'boralba@boralba.es',
  address: 'Calle Destreza, 3. Nave D10, Polígono Los Olivos, 28906 Getafe (Madrid)',
  description:
    'Boralba Lighting: soluciones profesionales de iluminación LED para arquitectura, interiorismo, retail y espacios públicos. Asesoramiento, diseño, suministro Tridonic, marca propia HALOPACK y puesta en marcha.',
}

export function canonicalFor(path = '/') {
  const clean = path.startsWith('/') ? path : `/${path}`
  const url = new URL(clean, SITE.url)
  url.pathname = url.pathname.replace(/\/+$/, '') || '/'
  if (url.pathname !== '/') url.pathname += '/'
  return url.toString()
}

export function pageTitle(title) {
  if (!title) return `${SITE.name} | Iluminación LED profesional`
  if (title.includes(SITE.name)) return title
  return `${title} | ${SITE.name}`
}

export function organizationJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SITE.legalName,
    url: SITE.url,
    logo: `${SITE.url}/images/logo.png`,
    contactPoint: [
      {
        '@type': 'ContactPoint',
        telephone: '+34-918707113',
        email: SITE.email,
        contactType: 'sales',
        areaServed: 'ES',
        availableLanguage: ['es'],
      },
    ],
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'Calle Destreza, 3. Nave D10, Polígono Los Olivos',
      postalCode: '28906',
      addressLocality: 'Getafe',
      addressRegion: 'Madrid',
      addressCountry: 'ES',
    },
    sameAs: [
      'https://www.facebook.com/profile.php?id=100063786154063',
      'https://www.instagram.com/boralbalighting/',
    ],
  }
}

export function websiteJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE.name,
    url: SITE.url,
    inLanguage: SITE.language,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${SITE.url}/buscar?q={query}`,
      'query-input': 'required name=query',
    },
  }
}

function absoluteAssetUrl(value) {
  if (!value) return undefined
  if (/^https?:\/\//i.test(String(value))) return String(value)
  return `${SITE.url}/${String(value).replace(/^\//, '')}`
}

function productProperties(product) {
  const specs = Array.isArray(product.specs) ? product.specs : []
  const variants = [...(Array.isArray(product.variants) ? product.variants : []), ...(Array.isArray(product.technicalInfo?.codes) ? product.technicalInfo.codes : [])]
  const seenReferences = new Set()
  const references = variants
    .map((variant) => variant?.sku || variant?.ref || variant?.reference || variant?.code)
    .filter(Boolean)
    .filter((reference) => {
      const key = String(reference).replace(/\s+/g, '').toLocaleLowerCase('es')
      if (seenReferences.has(key)) return false
      seenReferences.add(key)
      return true
    })
  return [
    ...specs
      .filter((spec) => spec?.label && spec?.value !== undefined && spec?.value !== null && String(spec.value).trim())
      .map((spec) => ({ name: String(spec.label), value: `${spec.value}${spec.unit ? ` ${spec.unit}` : ''}` })),
    ...references.map((reference) => ({ name: 'Referencia de variante', value: String(reference) })),
  ].map((property) => ({ '@type': 'PropertyValue', ...property }))
}

// Boralba es un catálogo B2B: no se publica precio, oferta ni valoración.
// WebPage/Thing conserva contexto descriptivo sin activar requisitos de
// resultados enriquecidos comerciales de Product que no podemos cumplir.
export function productPageJsonLd(product) {
  const url = canonicalFor(productPath(product))
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${url}#webpage`,
    url,
    name: `${product.name} — Boralba Lighting`,
    description: product.description || undefined,
    inLanguage: SITE.language,
    primaryImageOfPage: product.image ? { '@type': 'ImageObject', url: absoluteAssetUrl(product.image) } : undefined,
    about: {
      '@type': 'Thing',
      name: product.name,
      description: product.description || undefined,
      identifier: product.ref || product.id || undefined,
      image: product.image ? absoluteAssetUrl(product.image) : undefined,
    },
    mentions: productProperties(product),
  }
}

export function breadcrumbJsonLd(items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: item.url,
    })),
  }
}
