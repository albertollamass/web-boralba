import { spawnSync } from 'node:child_process'

const projectId = 'demo-boralba-seo-optimization'
if (process.env.GCLOUD_PROJECT !== projectId ||
  process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:18085' ||
  process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:19099') {
  throw new Error('Build E2E detenido: requiere ambos emuladores locales del proyecto demo.')
}

process.env.VITE_FIREBASE_PROJECT_ID = projectId
process.env.VITE_FIREBASE_API_KEY = 'demo-api-key'
process.env.VITE_USE_FIREBASE_EMULATORS = 'true'
process.env.SITEMAP_SYNC_CATALOG = 'true'
process.env.SITE_URL = 'http://127.0.0.1:5173'

await import('../e2e/firebase-emulator/require-emulators.mjs')
await import('./seed-seo-emulator.mjs')

function runNode(script, args = [], env = process.env) {
  const result = spawnSync(process.execPath, [script, ...args], { stdio: 'inherit', env })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`Falló ${script} (código ${result.status ?? 'desconocido'}).`)
}

runNode('scripts/generate-sitemap.mjs')
runNode('scripts/generate-deployment-status.mjs')

// Build the actual production-mode client without emulator IDs or credentials.
const bundleEnv = { ...process.env }
for (const key of Object.keys(bundleEnv)) {
  if (key.startsWith('VITE_FIREBASE_') || key === 'VITE_USE_FIREBASE_EMULATORS' || key === 'VITE_GA_MEASUREMENT_ID') {
    delete bundleEnv[key]
  }
}
runNode('node_modules/vite/bin/vite.js', ['build'], bundleEnv)

// The static route generator separately uses the guarded local REST emulator.
runNode('scripts/generate-static-routes.mjs')
await import('../e2e/firebase-emulator/verify-production-bundle.mjs')
