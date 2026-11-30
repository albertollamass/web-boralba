import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db, COLLECTIONS } from '../firebase/client.js'

// Adaptador Firestore del puerto UsageRepository (contador diario `usage/YYYY-MM-DD`).
export const firestoreUsageRepository = {
  async getDay(day) {
    if (!db) return null
    if (dayCache.has(day)) return dayCache.get(day)
    if (dayRequests.has(day)) return dayRequests.get(day)
    const request = getDoc(doc(db, COLLECTIONS.USAGE, day))
      .then((snap) => {
        const value = snap.exists() ? snap.data() : null
        dayCache.set(day, value)
        return value
      })
      .finally(() => dayRequests.delete(day))
    dayRequests.set(day, request)
    return request
  },

  async saveDay(day, data) {
    if (!db) return
    await setDoc(doc(db, COLLECTIONS.USAGE, day), { ...data, updatedAt: serverTimestamp() }, { merge: true })
    dayCache.set(day, data)
  },
}
const dayCache = new Map()
const dayRequests = new Map()
