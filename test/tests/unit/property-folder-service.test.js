const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, OP, PID, ROOT } = require('../helpers/lifecycle-fakes');

const tree = (s, parentId) => Array.from(s.drive.folders.values()).filter((f) => f.parentId === parentId)
  .map((f) => [f.name, tree(s, f.id)]);

test('crea el árbol institucional con la misma clave en Comercial y Jurídico', () => {
  const s = setup();
  s.folders.ensure(PID, OP);
  assert.deepEqual(tree(s, ROOT), [
    ['PROPIEDADES COMERCIAL', [['PR-LV-CASA-CHL', [['01_MATERIAL_VISUAL', []], ['02_INFORMACIÓN DE LA PROPIEDAD', []]]]]],
    ['PROPIEDADES JURÍDICO', [['PR-LV-CASA-CHL', [['01_EXPEDIENTE_LEGAL', []], ['02_DOCUMENTOS_PROPIETARIOS', []], ['03_CONTRATOS', []]]]]],
    ['PROPIEDADES FINALIZADAS', []]
  ]);
  assert.equal(s.property.folderIds.version, 2);
  assert.equal(s.property.linkComercial, s.drive.getUrl(s.property.folderIds.folders.EXP_COMERCIAL));
  assert.equal(s.property.linkJuridico, s.drive.getUrl(s.property.folderIds.folders.EXP_JURIDICO));
});

test('reintentar no duplica carpetas ni eventos de inicialización', () => {
  const s = setup();
  s.folders.ensure(PID, OP);
  const count = s.drive.folders.size;
  s.folders.ensure(PID, OP);
  assert.equal(s.drive.folders.size, count);
  assert.equal(s.registry.audit.filter((e) => e.evento === 'EXPEDIENTE_INICIALIZADO').length, 1);
});

test('un fallo a la mitad guarda lo confirmado, se audita y el reintento completa', () => {
  const s = setup();
  s.drive.failOn = 'JUR_LEGAL';
  assert.throws(() => s.folders.ensure(PID, OP), { code: 'DRIVE_DOWN' });
  assert.ok(s.property.folderIds.folders.EXP_JURIDICO);
  assert.equal(s.registry.audit[0].resultado, 'ERROR');
  s.folders.ensure(PID, OP);
  assert.equal(s.drive.byRole('EXP_JURIDICO').length, 1);
  assert.equal(s.drive.byRole('JUR_LEGAL').length, 1);
});

test('una propiedad con estructura v1 conserva sus IDs anteriores', () => {
  const v1 = { version: 1, rootId: 'old-root-id', folders: { JURIDICO: 'old-juridico-id' } };
  const s = setup({ property: { folderIds: v1 } });
  s.folders.ensure(PID, OP);
  assert.deepEqual(s.property.folderIds.legacy, v1);
});

test('rechaza usuario sin permiso, operación inválida y propiedad finalizada', () => {
  assert.throws(() => setup({ email: 'otro@test.invalid' }).folders.ensure(PID, OP), { code: 'PERMISO_DENEGADO' });
  assert.throws(() => setup().folders.ensure(PID, 'mala'), { code: 'INVALID_OPERATION_ID' });
  assert.throws(() => setup({ property: { estatus: 'Finalizada' } }).folders.ensure(PID, OP), { code: 'PROPERTY_FINALIZED' });
});
