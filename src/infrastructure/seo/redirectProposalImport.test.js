import test from 'node:test'
import assert from 'node:assert/strict'
import { importRedirectProposals } from './redirectProposalImport.js'

const csv = [
  'urlAntigua,clasificacion,estadoFirebase,productoAntiguo,referenciaAntigua,caracteristicasHistoricas,grupoInvestigacionPrevia,destinoPropuesto,productoDestinoPropuestoNombre,referenciaDestinoPropuesto,httpDestinoPropuesto,destinoPropuestoFinal,hallazgoEspecifico,decisionRecomendada,bulkApprovalEligible',
  '"https://old.example/producto/tira-cob-8w/","Equivalencia técnica justificada","Pendiente","Tira COB 8 W/m 24V CRI90","OLD-8","CRI90, IP20","tiras COB","/producto/new/","Tira COB 8 W/m 24V CRI90","NEW-8","200","https://boralba.es/producto/new/","Coincide la ficha","Revisión manual","false"',
].join('\n')

test('importa la evidencia privada como propuesta y no la aprueba', () => {
  const { rows, imported } = importRedirectProposals(csv)
  assert.equal(imported, 1)
  assert.equal(rows[0].status, 'pending')
  assert.equal(rows[0].destination, '')
  assert.equal(rows[0].proposedDestination, '/producto/new/')
  assert.equal(rows[0].investigation.oldReference, 'OLD-8')
  assert.equal(rows[0].investigation.currentReference, 'NEW-8')
  assert.equal(rows[0].investigation.httpStatus, 200)
  assert.equal(rows[0].investigation.sourceStatus, 'Pendiente')
  assert.equal(rows[0].investigation.bulkApprovalEligible, false)
})

test('la importación no altera destino ni decisión manual aprobada', () => {
  const existing = [{
    oldUrl: 'https://old.example/producto/tira-cob-8w/',
    destination: '/producto/approved/',
    status: 'approved',
    approvedAt: '2026-01-01T00:00:00.000Z',
    decisionNote: 'Aprobación manual previa',
  }]
  const { rows } = importRedirectProposals(csv, existing)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].destination, '/producto/approved/')
  assert.equal(rows[0].status, 'approved')
  assert.equal(rows[0].approvedAt, existing[0].approvedAt)
  assert.equal(rows[0].decisionNote, existing[0].decisionNote)
  assert.equal(rows[0].proposedDestination, undefined)
})
