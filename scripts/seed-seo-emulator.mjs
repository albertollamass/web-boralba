import { initializeApp, deleteApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { EXISTING_ACTIVE_RULES, parseRewriteRules } from '../src/infrastructure/seo/redirectExport.js'
import { FILTERED_CATALOG_DESTINATIONS } from '../src/infrastructure/seo/redirectTargets.js'

const projectId = 'demo-boralba-seo-optimization'

if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:18085') {
  throw new Error('Seed detenido: Firestore debe ser el emulador local en el puerto 18085.')
}
if (process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:19099') {
  throw new Error('Seed detenido: Authentication debe ser el emulador local en el puerto 19099.')
}
if (process.env.GCLOUD_PROJECT !== projectId) {
  throw new Error(`Seed detenido: GCLOUD_PROJECT debe ser ${projectId}.`)
}
await import('../e2e/firebase-emulator/require-emulators.mjs')

const app = initializeApp({ projectId }, 'seo-emulator-seed')
const auth = getAuth(app)
const db = getFirestore(app)

const categories = [
  ['tira-led', 'Tiras LED', 'productos'],
  ['tira-led-24v', 'Tiras LED 24 V', 'tira-led'],
  ['cob-cri90', 'Tiras COB CRI90', 'tira-led-24v'],
  ['tiras-220v', 'Tiras LED 220 V', 'tira-led'],
  ['rgb', 'Tiras RGB', 'tira-led'],
  ['tira-cct', 'Tiras CCT', 'tira-led'],
  ['tiras-neon', 'Tiras neón', 'tira-led'],
  ['neon', 'Neón flexible', 'tiras-neon'],
  ['panel-led-flexible', 'Panel LED flexible', 'productos'],
  ['perfiles', 'Perfiles LED', 'productos'],
  ['superficie', 'Perfiles de superficie', 'perfiles'],
  ['empotrar', 'Perfiles de empotrar', 'perfiles'],
  ['colgante', 'Perfiles colgantes', 'perfiles'],
  ['esquina', 'Perfiles de esquina', 'perfiles'],
  ['tecnico', 'Perfiles técnicos', 'perfiles'],
  ['sencillo', 'Perfiles sencillos', 'perfiles'],
  ['flex', 'Perfiles flexibles', 'perfiles'],
  ['flexible', 'Iluminación flexible', 'productos'],
  ['cri-80', 'Tiras CRI80', 'tira-led'],
  ['cri-90', 'Tiras CRI90', 'tira-led'],
  ['monocolor', 'Tiras monocolor', 'tira-led'],
  ['rgb-y-rgb-cob', 'Tiras RGB y RGB COB', 'tira-led'],
  ['cri80', 'Tiras CRI 80', 'tira-led'],
  ['cri90', 'Tiras CRI 90', 'tira-led'],
].map(([slug, name, parent]) => ({
  slug, name, parent, published: true,
  description: `Fixture local de pruebas para ${name}. No representa una ficha comercial.`,
  ...(slug === 'tira-led-24v' ? {
    seo: { title: 'TÍTULO MANUAL CATEGORÍA TEST', description: 'DESCRIPCIÓN MANUAL CATEGORÍA intacta.' },
  } : {}),
}))

const products = [
  {
    id: 'test-cob-8w', name: 'Tira COB 8 W/m 24 V CRI90', ref: 'TEST-COB-8',
    category: 'cob-cri90', published: true,
    description: 'Fixture de tira COB para validar propuestas con atributos declarados.',
    specs: [{ label: 'Potencia', value: '8', unit: 'W/m' }, { label: 'Tensión', value: '24', unit: 'V' }, { label: 'CRI', value: '90' }, { label: 'IP', value: '20' }],
    variants: [{ code: 'TEST-COB-8-4K', cct: '4000K', cri: 'CRI90' }],
    applications: [{ title: 'Iluminación lineal de prueba', description: 'Aplicación ficticia para el emulador.' }],
  },
  {
    id: 'test-strip-220v', name: 'Tira LED flexible 220 V 8 W/m', ref: 'TEST-220-8',
    category: 'tiras-220v', published: true,
    description: 'Fixture ficticio para ensayar la familia de tiras de tensión de red.',
    specs: [{ label: 'Potencia', value: '8', unit: 'W/m' }, { label: 'Tensión', value: '220', unit: 'V' }],
  },
  {
    id: 'test-neon-12w', name: 'Neón flexible LED 24 V 12 W/m 12x6 mm', ref: 'TEST-NEON-12',
    category: 'neon', published: true,
    specs: [{ label: 'Potencia', value: '12', unit: 'W/m' }, { label: 'Dimensiones', value: '12 x 6', unit: 'mm' }],
  },
  {
    id: 'test-panel-10w', name: 'Panel LED flexible 24 V 10 W', ref: 'TEST-PANEL-10',
    category: 'panel-led-flexible', published: true,
    specs: [{ label: 'Potencia', value: '10', unit: 'W' }, { label: 'Tensión', value: '24', unit: 'V' }],
  },
  {
    id: 'test-profile-suspended', name: 'Perfil LED colgante 50 x 75 mm', ref: 'TEST-PERFIL-C',
    category: 'colgante', published: true,
    specs: [{ label: 'Dimensiones', value: '50 x 75', unit: 'mm' }, { label: 'Montaje', value: 'Colgante' }, { label: 'Material', value: 'Aluminio' }],
  },
  {
    id: 'test-profile-recessed', name: 'Perfil LED de empotrar 30 x 20 mm', ref: 'TEST-PERFIL-E',
    category: 'empotrar', published: true,
    specs: [{ label: 'Dimensiones', value: '30 x 20', unit: 'mm' }, { label: 'Montaje', value: 'Empotrado' }, { label: 'Material', value: 'Aluminio' }],
  },
  {
    id: 'test-manual-seo', name: 'Producto con optimización manual', ref: 'TEST-MANUAL',
    category: 'tira-led-24v', published: true,
    description: 'Texto editorial que se conserva durante el análisis.',
    seo: { title: 'TÍTULO MANUAL TEST · Boralba', description: 'DESCRIPCIÓN MANUAL TEST intacta.' },
    specs: [{ label: 'Tensión', value: '24', unit: 'V' }],
  },
]

const activeRedirects = parseRewriteRules(EXISTING_ACTIVE_RULES)
  .filter((rule) => rule.status === 301)
  .map((rule) => ({
    oldUrl: `https://led-iluminacion.es${rule.source === '/' ? '/' : `${rule.source}/`}`,
    destination: `${new URL(rule.destination).pathname}${new URL(rule.destination).search}`,
    status: 'approved',
    approvedAt: '2026-01-01T00:00:00.000Z',
    decisionNote: rule.source === '/etiqueta-producto/perfil-microprismatico'
      ? 'Aprobación histórica; pendiente de verificar relevancia técnica.'
      : 'Fixture de decisión manual previa.',
    httpCheck: { url: rule.destination, status: 200, result: 'ok' },
  }))
const approvedRedirects = [
  ...activeRedirects,
  ...Array.from({ length: 16 }, (_, index) => {
    const target = FILTERED_CATALOG_DESTINATIONS[index % FILTERED_CATALOG_DESTINATIONS.length].path
    return {
      oldUrl: `https://led-iluminacion.es/fixture-aprobada-${index + 1}/`,
      destination: target,
      status: 'approved',
      approvedAt: '2026-01-01T00:00:00.000Z',
      decisionNote: 'Fixture de decisión manual previa.',
      httpCheck: { url: `https://boralba.es${target}`, status: 200, result: 'ok' },
    }
  }),
]

try {
  let user
  try {
    user = await auth.getUserByEmail('seo-admin@example.test')
  } catch {
    user = await auth.createUser({
      email: 'seo-admin@example.test',
      password: 'LocalTestOnly-2026',
      displayName: 'Administrador ficticio SEO',
    })
  }
  await auth.setCustomUserClaims(user.uid, { admin: true })
  await db.doc(`admins/${user.uid}`).set({ role: 'admin', testFixture: true })

  const batch = db.batch()
  for (const category of categories) batch.set(db.doc(`categories/${category.slug}`), category)
  for (const product of products) batch.set(db.doc(`products/${product.id}`), product)
  batch.set(db.doc('seo_redirects/migration'), { rows: approvedRedirects, updatedAt: new Date().toISOString() })
  await batch.commit()
  console.log(`Seed local creado: ${categories.length} categorías, ${products.length} productos ficticios y 1 usuario demo.`)
  console.log('Acceso demo: seo-admin@example.test / LocalTestOnly-2026')
} finally {
  await deleteApp(app)
}
