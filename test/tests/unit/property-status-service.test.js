const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, pdf, OP, PID } = require('../helpers/lifecycle-fakes');

const request = { propertyId: PID, operationId: OP };
function ready() {
  const s = setup();
  s.folders.ensure(PID, OP);
  return s;
}

test('suspender y reactivar cambian el estatus sin mover carpetas', () => {
  const s = ready();
  const before = JSON.stringify(Array.from(s.drive.folders.values()));
  assert.equal(s.status.suspend(request).estatus, 'Suspendida');
  assert.equal(s.status.suspend(request).alreadyApplied, true);
  assert.equal(s.status.reactivate(request).estatus, 'Activa');
  assert.equal(JSON.stringify(Array.from(s.drive.folders.values())), before);
  assert.deepEqual(s.registry.audit.slice(-2).map((e) => e.evento), ['PROPIEDAD_SUSPENDIDA', 'PROPIEDAD_REACTIVADA']);
});

test('finalizar mueve ambos expedientes a Finalizadas/[CLAVE] y deja la propiedad en solo lectura', () => {
  const s = ready();
  const ids = { ...s.property.folderIds.folders };
  s.status.finalize({ ...request, tipo: 'VENTA' });
  const container = s.drive.byRole('FINAL_CONTAINER')[0];
  assert.equal(container.name, 'PR-LV-CASA-CHL');
  assert.equal(container.parentId, s.drive.byRole('ROOT_FINALIZADAS')[0].id);
  assert.deepEqual([ids.EXP_COMERCIAL, ids.EXP_JURIDICO].map((id) => [s.drive.folders.get(id).name, s.drive.folders.get(id).parentId]),
    [['COMERCIAL', container.id], ['JURÍDICO', container.id]]);
  assert.equal(s.property.estatus, 'Finalizada');
  const event = s.registry.audit.at(-1);
  assert.equal(event.evento, 'PROPIEDAD_FINALIZADA');
  assert.equal(event.detalle.tipo, 'VENTA');
  assert.equal(event.idInterno, PID);
  assert.throws(() => s.documents.receiveDocument({ ...request, tipo: 'Predial', file: pdf() }), { code: 'PROPERTY_FINALIZED' });
  assert.throws(() => s.status.suspend(request), { code: 'INVALID_STATUS_TRANSITION' });
  assert.equal(s.status.finalize({ ...request, tipo: 'VENTA' }).alreadyApplied, true);
});

test('una finalización interrumpida a la mitad se completa al reintentar', () => {
  const s = ready();
  s.drive.failOn = 'move:JURÍDICO';
  assert.throws(() => s.status.finalize({ ...request, tipo: 'RENTA' }), { code: 'DRIVE_DOWN' });
  assert.equal(s.property.estatus, 'Activa');
  assert.equal(s.registry.audit.at(-1).resultado, 'ERROR');
  s.status.finalize({ ...request, tipo: 'RENTA' });
  assert.equal(s.property.estatus, 'Finalizada');
  assert.equal(s.drive.byRole('FINAL_CONTAINER').length, 1);
});

test('finalizar exige propiedad Activa, estructura completa y tipo válido', () => {
  assert.throws(() => setup().status.finalize({ ...request, tipo: 'VENTA' }), { code: 'PROPERTY_STRUCTURE_NOT_READY' });
  const s = ready();
  assert.throws(() => s.status.finalize({ ...request, tipo: 'OTRA' }), { code: 'FINALIZATION_TYPE_INVALID' });
  s.status.suspend(request);
  assert.throws(() => s.status.finalize({ ...request, tipo: 'VENTA' }), { code: 'INVALID_STATUS_TRANSITION' });
});
