import { doc, getDocFromServer, setDoc } from 'firebase/firestore'
import { db } from '../firebase/client.js'
import { isFilteredCatalogDestination } from './redirectTargets.js'
import { saveAndVerifyRedirectRows } from './redirectPersistence.js'

const COLLECTION = 'seo_redirects'
const singleton = doc(db, COLLECTION, 'migration')
export async function loadRedirects() {
  const snapshot = await getDocFromServer(singleton)
  return snapshot.exists() ? snapshot.data().rows || [] : []
}

export async function saveRedirects(rows) {
  const document = { rows, updatedAt: new Date().toISOString() }
  return saveAndVerifyRedirectRows(
    rows,
    () => setDoc(singleton, document),
    loadRedirects,
  )
}

export async function checkRedirectTargets(urls) {
  const emulatorMode = import.meta.env.VITE_FIREBASE_EMULATOR_MODE === 'true'
  const localHost = window.location.hostname
  const allowedHosts = new Set(['boralba.es', 'www.boralba.es'])
  if (emulatorMode ? !['localhost', '127.0.0.1'].includes(localHost) : !allowedHosts.has(localHost)) {
    return urls.map((url) => ({ url, status: null, result: 'unavailable', detail: 'La comprobación HTTP solo funciona desde boralba.es.' }))
  }
  const origin = window.location.origin
  const results = []
  for (let offset = 0; offset < urls.length; offset += 4) {
    results.push(...await Promise.all(urls.slice(offset, offset + 4).map(async (url) => {
    let target
    try { target = new URL(url) } catch { return { url, status: null, result: 'unavailable', detail: 'URL no válida.' } }
    const localEmulatorTarget = emulatorMode && target.protocol === 'http:' && target.origin === origin
    const productionTarget = !emulatorMode && target.protocol === 'https:' && target.origin === origin
    const queryAllowed = !target.search || isFilteredCatalogDestination(target.href, origin)
    if ((!localEmulatorTarget && !productionTarget) || target.username || target.password || target.hash || !queryAllowed) {
      return { url, status: null, result: 'unavailable', detail: 'Destino no autorizado: solo se admiten rutas del catálogo y filtros permitidos en boralba.es.' }
    }
    try {
      let response = await fetch(target.href, { method: 'HEAD', redirect: 'follow', cache: 'no-store', signal: AbortSignal.timeout(12000) })
      if (response.status === 405 || response.status === 501) {
        response = await fetch(target.href, { method: 'GET', headers: { Range: 'bytes=0-0' }, redirect: 'follow', cache: 'no-store', signal: AbortSignal.timeout(12000) })
      }
      const redirected = response.redirected
      const status = response.status
      response.body?.cancel().catch(() => {})
      return {
        url, status,
        result: redirected ? 'redirect' : status === 200 ? 'ok' : status === 404 ? 'not-found' : 'error',
        detail: redirected ? 'El navegador siguió una redirección (grupo 301/302); no expone el código inicial.' : '',
        finalUrl: response.url,
      }
    } catch (error) {
      return { url, status: null, result: 'unavailable', detail: error.name === 'TimeoutError' ? 'Tiempo de espera agotado.' : 'No se pudo completar la comprobación HTTP.' }
    }
    })))
  }
  return results
}
