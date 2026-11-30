import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db, COLLECTIONS } from '../firebase/client.js'
import { readCache, readCacheEntry, writeCache } from '../cache/indexedDbCache.js'

// Adaptador Firestore del puerto SettingsRepository (documento único:
// site_settings/general). Mantiene la copia local inmediata en localStorage.

const STORAGE_KEY = 'boralba-settings'
const DOC_ID = 'general'
const CACHE_KEY = 'site-settings'
const CACHE_TTL_MS = 30 * 60 * 1000
let settingsRequest = null

export const firestoreSettingsRepository = {
  getCachedSync(defaults) {
    try {
      return { ...defaults, ...(JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')) }
    } catch {
      return { ...defaults }
    }
  },

  async loadSettings() {
    if (!db) return null
    const cached = await readCache(CACHE_KEY, CACHE_TTL_MS)
    if (cached) return cached
    if (settingsRequest) return settingsRequest
    settingsRequest = getDoc(doc(db, COLLECTIONS.SITE_SETTINGS, DOC_ID))
      .then(async (snap) => {
        const value = snap.exists() ? snap.data() : null
        if (value) await writeCache(CACHE_KEY, value)
        return value
      })
      .catch(async (error) => {
        const stale = await readCacheEntry(CACHE_KEY)
        if (stale?.items) return stale.items
        throw error
      })
      .finally(() => { settingsRequest = null })
    return settingsRequest
  },

  async saveSettings(next) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Sin almacenamiento local se sigue guardando en la nube.
    }
    if (!db) return
    const { ...fields } = next
    await setDoc(doc(db, COLLECTIONS.SITE_SETTINGS, DOC_ID), { ...fields, updatedAt: serverTimestamp() }, { merge: true })
    await writeCache(CACHE_KEY, next)
  },
}
