const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGas } = require('../helpers/gas-loader');
const { FakeLock } = require('../helpers/fakes');

const { DocumentLifecycleService } = loadGas(['04_services/DocumentLifecycleService.js']);
const OP = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PID = '11111111-1111-4111-8111-111111111111';
const OID = '22222222-2222-4222-8222-222222222222';

function setup(options = {}) {
  const property = {
    id: PID, key: 'PR-LV-CASA-CHL', titulo: 'Casa de prueba', expediente: 'Incompleto', updatedAt: '', folderIds: '',
    linkJuridico: '', linkComercial: '', expediente: 'Incompleto'
  };
  const owners = options.owners || [{ id: OID, estadoCivil: 'Soltero(a)' }];
  const records = options.documents || [];
  const rows = { [PID]: property };
  const properties = {
    findById: (id) => rows[id] || null,
    findByKey: (key) => Object.values(rows).filter((p) => p.key === key),
    updateById: (id, changes) => Object.assign(rows[id], changes),
    listOwners: () => owners,
    listDocuments: () => records
  };
  const folders = new Map();
  const accessible = new Set();
  const drive = {
    ensureFolder: ({ parentId, role, propertyId }) => {
      const key = `${propertyId}:${role}:${parentId}`;
      if (!folders.has(key)) folders.set(key, `drive-${folders.size + 1}`);
      const id = folders.get(key);
      accessible.add(id);
      return id;
    },
    getUrl: (id) => `https://drive.google.test/folders/${id}`,
    isAccessible: (id) => accessible.has(id)
  };
  (options.accessibleFiles || []).forEach((id) => accessible.add(id));
  const service = DocumentLifecycleService.create({
    properties, drive, lock: new FakeLock(), authorizedRootId: 'authorized-test-root',
    identity: { activeEmail: () => options.email || 'registrar@test.invalid' },
    policy: { canRegister: (email) => email === 'registrar@test.invalid' },
    clock: { now: () => '2026-12-22T10:00:00.000Z' }
  });
  return { service, property, rows, folders, drive, accessible };
}

test('ensure crea la estructura base idempotentemente y persiste folderIds y enlaces', () => {
  const s = setup();
  const first = s.service.ensure(PID, OP);
  const second = s.service.ensure(PID, OP);
  assert.equal(first.status, 'READY');
  assert.equal(s.folders.size, 3);
  assert.deepEqual(Array.from(s.folders.keys()).map((key) => key.split(':')[1]).sort(),
    ['INFORMACION_GENERAL', 'JURIDICO', 'PROPERTY_ROOT'].sort());
  assert.deepEqual(second.folderIds, first.folderIds);
  assert.equal(s.rows[PID].folderIds.version, 1);
  assert.equal(s.rows[PID].linkJuridico, `https://drive.google.test/folders/${first.folderIds.folders.JURIDICO}`);
  assert.equal(s.rows[PID].linkComercial, `https://drive.google.test/folders/${first.folderIds.folders.INFORMACION_GENERAL}`);
});

test('busca por clave institucional y devuelve solo datos necesarios para preparar el expediente', () => {
  const s = setup();
  const result = s.service.findPropertyByKey(' pr-lv-casa-chl ');
  assert.equal(result.found, true);
  assert.equal(result.property.id, PID);
  assert.equal(result.property.key, 'PR-LV-CASA-CHL');
  assert.equal(result.property.titulo, 'Casa de prueba');
  assert.equal(Object.hasOwn(result.property, 'direccion'), false);
  assert.equal(s.service.findPropertyByKey('PR-NO-EXISTE').found, false);
});

test('las subcarpetas de contenido solo se crean al solicitarlas y no se duplican', () => {
  const s = setup();
  s.service.ensure(PID, OP);
  assert.equal(s.folders.size, 3);
  const one = s.service.ensureOptionalFolder(PID, 'FOTOGRAFIAS', OP);
  const two = s.service.ensureOptionalFolder(PID, 'FOTOGRAFIAS', OP);
  assert.equal(one.folderId, two.folderId);
  assert.equal(s.folders.size, 4);
});

test('expediente queda Incompleto sin estructura/documentos verificados accesibles', () => {
  const s = setup();
  const result = s.service.expedienteStatus(PID);
  assert.equal(result.expediente, 'Incompleto');
  assert.equal(result.structureVerified, false);
  assert.equal(result.receivedCount, 0);
  assert.equal(s.rows[PID].expediente, 'Incompleto');
});

test('Completo requiere carpetas base y todos los documentos obligatorios recibidos, verificados y accesibles', () => {
  const docs = [
    'Identificación oficial', 'Comprobante de domicilio', 'CURP',
    'Contrato de servicio', 'Predial', 'Recibo de luz', 'Escrituras', 'Plano'
  ].map((tipo, index) => ({
    id: `doc-${index}`, ownerId: index < 3 ? OID : '', propertyId: PID,
    scope: index < 3 ? 'PROPIETARIO' : 'PROPIEDAD', tipo, estado: 'Recibido',
    driveFileId: `file-${index}`, verified: true
  }));
  const s = setup({ documents: docs, accessibleFiles: docs.map((d) => d.driveFileId) });
  s.service.ensure(PID, OP);
  const result = s.service.expedienteStatus(PID);
  assert.equal(result.expediente, 'Completo');
  assert.equal(result.requiredCount, 8);
  assert.equal(result.receivedCount, 8);
});

test('documento opcional no es requisito y un archivo histórico sin driveFileId no se considera verificado', () => {
  const docs = [
    'Identificación oficial', 'Comprobante de domicilio', 'CURP',
    'Contrato de servicio', 'Predial', 'Recibo de luz', 'Escrituras', 'Plano'
  ].map((tipo, index) => ({
    id: `doc-${index}`, ownerId: index < 3 ? OID : '', propertyId: PID,
    scope: index < 3 ? 'PROPIETARIO' : 'PROPIEDAD', tipo, estado: 'Recibido',
    archivo: `https://legacy.test/file/${index}`, driveFileId: index === 0 ? '' : `file-${index}`,
    verified: true
  }));
  const s = setup({ documents: docs, accessibleFiles: docs.map((d) => d.driveFileId).filter(Boolean) });
  s.service.ensure(PID, OP);
  s.service.ensureOptionalFolder(PID, 'VIDEOS', OP);
  const result = s.service.expedienteStatus(PID);
  assert.equal(result.expediente, 'Incompleto');
  assert.equal(result.receivedCount, 7);
  assert.equal(result.optionalPropertyDocuments.includes('Factura complemento'), true);
});

test('rechaza operación inválida, rol opcional desconocido y usuario sin permiso', () => {
  const s = setup();
  assert.throws(() => s.service.ensure(PID, 'bad-op'), { code: 'INVALID_OPERATION_ID' });
  assert.throws(() => s.service.ensureOptionalFolder(PID, 'NO_EXISTE', OP), { code: 'OPTIONAL_FOLDER_ROLE_INVALID' });
  const denied = setup({ email: 'otro@test.invalid' });
  assert.throws(() => denied.service.ensure(PID, OP), { code: 'PERMISO_DENEGADO' });
});
