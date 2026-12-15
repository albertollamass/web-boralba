import { initializeApp, getApps } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'

// Punto de entrada al backend Firebase (adaptador de infraestructura).
// Configuración vía variables VITE_FIREBASE_* (Firebase Console > Project settings > Your apps > Web).
// Ninguna de estas claves es secreta: están pensadas para ir en el cliente.
// La seguridad real la ponen las Firestore Rules + Firebase Auth.
const USE_LOCAL_FIREBASE_EMULATORS = import.meta.env.DEV
  && import.meta.env.MODE === 'test'
  && import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true'
const DEMO_PROJECT_ID = 'demo-boralba-seo-optimization'
const firebaseConfig = USE_LOCAL_FIREBASE_EMULATORS ? {
  apiKey: 'demo-api-key',
  authDomain: `${DEMO_PROJECT_ID}.firebaseapp.com`,
  projectId: DEMO_PROJECT_ID,
  appId: 'demo-app-id',
} : {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_GA_MEASUREMENT_ID,
}

export const isFirebaseConfigured = Boolean(
  USE_LOCAL_FIREBASE_EMULATORS || (firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId),
)

const existingApp = getApps().find((candidate) => candidate.name === '[DEFAULT]') || null
if (USE_LOCAL_FIREBASE_EMULATORS && existingApp && existingApp.options.projectId !== DEMO_PROJECT_ID) {
  throw new Error('Modo emulador bloqueado: ya existe una aplicación Firebase que no es el proyecto demo.')
}

let app = null
if (isFirebaseConfigured && !existingApp) {
  app = initializeApp(firebaseConfig)
} else if (existingApp) {
  app = existingApp
}

export const auth = app ? getAuth(app) : null
export const db = app ? getFirestore(app) : null
export const isUsingFirebaseEmulators = USE_LOCAL_FIREBASE_EMULATORS

if (USE_LOCAL_FIREBASE_EMULATORS) {
  if (!app || app.options.projectId !== DEMO_PROJECT_ID) {
    throw new Error('Modo emulador bloqueado: la aplicación activa no es el proyecto demo local.')
  }
  // Solo loopback y puertos fijos: si los emuladores no están activos, las
  // solicitudes fallan localmente; nunca se reintenta contra Firebase real.
  connectAuthEmulator(auth, 'http://127.0.0.1:19099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 18085)
}

// Nombres de colecciones en Firestore.
export const COLLECTIONS = {
  PRODUCTS: 'products',
  CATEGORIES: 'categories',
  SITE_SETTINGS: 'site_settings',
  ADMINS: 'admins', // id = uid de Firebase Auth, { role }
  LOGS: 'logs',
  USAGE: 'usage', // un documento por día: `usage/YYYY-MM-DD`
  SEO_DRAFTS: 'seo_drafts', // borradores SEO privados del panel de administración
  SEO_INSPECTIONS: 'seo_inspections', // último resultado de inspección por URL canónica
  SEO_INSPECTION_HISTORY: 'seo_inspection_history', // evolución de cada respuesta válida
}
