import net from 'node:net'

const projectId = process.env.VITE_FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT || ''
const expectedProject = 'demo-boralba-seo-optimization'

if (projectId !== expectedProject) {
  throw new Error(`Prueba detenida: el proyecto debe ser exactamente ${expectedProject}; no se conectará a otro proyecto.`)
}

for (const [service, port] of [['Firestore', 18085], ['Authentication', 19099]]) {
  await new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: '127.0.0.1', port })
    socket.setTimeout(1500)
    socket.once('connect', () => { socket.destroy(); resolve() })
    socket.once('timeout', () => { socket.destroy(); reject(new Error(`${service} Emulator no está disponible en 127.0.0.1:${port}.`)) })
    socket.once('error', () => reject(new Error(`${service} Emulator no está disponible en 127.0.0.1:${port}.`)))
  })
}

console.log(`Emuladores locales verificados para ${expectedProject}; Firebase real no es un destino posible de esta prueba.`)
