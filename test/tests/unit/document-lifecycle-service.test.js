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
  property.folderIds = options.folderIds || '';
  const owners = options.owners || [{ id: OID, estadoCivil: 'Soltero(a)' }];
  const records = options.documents || [];
  const auditEvents = [];
  const rows = { [PID]: property };
  const properties = {
    findById: (id) => rows[id] || null,
    findByKey: (key) => Object.values(rows).filter((p) => p.key === key),
    updateById: (id, changes) => Object.assign(rows[id], changes),
    updateDocumentById: (id, changes) => {
      if (failDocumentWrite) { failDocumentWrite = false; throw new Error('sheet update failed'); }
      const document = records.find((item) => item.id === id);
      if (!document) return null;
      Object.assign(document, changes);
      return document;
    },
    updateDocumentAndAppendAudit: (id, changes, event) => {
      if (failDocumentWrite) { failDocumentWrite = false; throw new Error('sheet update failed'); }
      const document = records.find((item) => item.id === id);
      if (!document) return null;
      Object.assign(document, changes);
      auditEvents.push(event);
      return document;
    },
    appendDocument: (document) => { records.push(document); return document; },
    listOwners: () => owners,
    listDocuments: () => records
  };
  const folders = new Map();
  const accessible = new Set();
  const files = new Map();
  let failDocumentWrite = !!options.failDocumentWrite;
  const drive = {
    ensureFolder: ({ parentId, role, propertyId }) => {
      const key = `${propertyId}:${role}:${parentId}`;
      if (!folders.has(key)) folders.set(key, `drive-${folders.size + 1}`);
      const id = folders.get(key);
      accessible.add(id);
      return id;
    },
    getUrl: (id) => `https://drive.google.test/folders/${id}`,
    getFileUrl: (id) => `https://drive.google.test/file/${id}`,
    isAccessible: (id) => accessible.has(id),
    findPropertyDocument: (propertyId, documentId, parentId, operationId) => {
      if (operationId) return files.get(`${propertyId}:${documentId}:${parentId}:${operationId}`) || null;
      const prefix = `${propertyId}:${documentId}:${parentId}:`;
      const matches = Array.from(files.entries()).filter(([key]) => key.indexOf(prefix) === 0);
      if (matches.length > 1) throw Object.assign(new Error('duplicate test file'), { code: 'DUPLICATE_DOCUMENT_FILE_MATCH' });
      return matches.length ? matches[0][1] : null;
    },
    createPropertyDocument: (spec) => {
      const file = { id: `uploaded-${files.size + 1}`, webViewLink: `https://drive.google.test/file/uploaded-${files.size + 1}` };
      files.set(`${spec.propertyId}:${spec.documentId}:${spec.parentId}:${spec.operationId}`, file);
      accessible.add(file.id);
      return file;
    }
  };
  (options.accessibleFiles || []).forEach((id) => accessible.add(id));
  const service = DocumentLifecycleService.create({
    properties, drive, lock: new FakeLock(), authorizedRootId: 'authorized-test-root',
    identity: { activeEmail: () => options.email || 'registrar@test.invalid' },
    policy: { canRegister: (email) => email === 'registrar@test.invalid' },
    idGenerator: options.idGenerator || (() => 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'),
    clock: { now: () => '2026-12-22T10:00:00.000Z' }
  });
  return { service, property, rows, folders, drive, accessible, files, records, auditEvents };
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
  assert.equal(result.property.folderIds, null);
  assert.equal(Object.hasOwn(result.property, 'direccion'), false);
  assert.deepEqual(Array.from(result.property.documentos), []);
  assert.equal(s.service.findPropertyByKey('PR-NO-EXISTE').found, false);
});

test('la búsqueda resume el estado de documentos de propiedad sin exponer datos de propietario', () => {
  const doc = { id: '99999999-9999-4999-8999-999999999999', ownerId: '', propertyId: PID,
    scope: 'PROPIEDAD', tipo: 'Predial', estado: 'En revisión', driveFileId: 'file-predial', verified: false };
  const ownerDoc = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', ownerId: OID, propertyId: PID,
    scope: 'PROPIETARIO', tipo: 'CURP', estado: 'Pendiente', driveFileId: '', verified: false };
  const s = setup({ documents: [doc, ownerDoc], accessibleFiles: ['file-predial'] });
  const result = s.service.findPropertyByKey('PR-LV-CASA-CHL');
  assert.equal(result.property.documentos.length, 1);
  assert.equal(result.property.documentos[0].tipo, 'Predial');
  assert.equal(result.property.documentos[0].url, 'https://drive.google.test/file/file-predial');
  assert.equal(Object.hasOwn(result.property.documentos[0], 'ownerId'), false);
});

test('las subcarpetas de contenido solo se crean al solicitarlas y no se duplican', () => {
  const s = setup();
  const prepared = s.service.ensure(PID, OP);
  assert.equal(s.folders.size, 3);
  const one = s.service.ensureOptionalFolder(PID, 'FOTOGRAFIAS', OP);
  const two = s.service.ensureOptionalFolder(PID, 'FOTOGRAFIAS', OP);
  assert.equal(one.folderId, two.folderId);
  assert.equal(s.folders.size, 4);
  assert.equal(Array.from(s.folders.keys()).some((key) =>
    key === `${PID}:FOTOGRAFIAS:${prepared.folderIds.folders.INFORMACION_GENERAL}`), true);
});

test('la búsqueda devuelve los folderIds versionados para reabrir la carga documental', () => {
  const s = setup();
  s.service.ensure(PID, OP);
  const result = s.service.findPropertyByKey('PR-LV-CASA-CHL');
  assert.deepEqual(result.property.folderIds, s.property.folderIds);
  assert.equal(result.property.propietarios[0].id, OID);
  assert.equal(result.property.propietarios[0].label, 'Propietario 1');
});

test('recibe el documento de propiedad en Jurídico y lo deja En revisión sin verificarlo', () => {
  const doc = { id: '33333333-3333-4333-8333-333333333333', ownerId: '', propertyId: PID,
    scope: 'PROPIEDAD', tipo: 'Predial', estado: 'Pendiente', archivo: '', driveFileId: '', verified: false };
  const s = setup({ documents: [doc], folderIds: { version: 1, rootId: 'root-folder-id', folders: { JURIDICO: 'juridico-folder-id' } },
    accessibleFiles: ['juridico-folder-id'] });
  const blob = { getName: () => 'predial.pdf', getContentType: () => 'application/pdf', getBytes: () => [1, 2, 3] };
  const result = s.service.receivePropertyDocument({ propertyId: PID, tipo: 'Predial', operationId: OP, file: blob });
  assert.equal(result.status, 'RECEIVED');
  assert.equal(result.verified, false);
  assert.equal(doc.estado, 'En revisión');
  assert.equal(doc.driveFileId, result.driveFileId);
  assert.equal(doc.receivedBy, 'registrar@test.invalid');
  assert.equal(doc.receivedAt, '2026-12-22T10:00:00.000Z');
  assert.equal(s.auditEvents[0].evento, 'DOCUMENTO_RECIBIDO');
  assert.equal(s.auditEvents[0].detalle.driveFileId, result.driveFileId);
  const retry = s.service.receivePropertyDocument({ propertyId: PID, tipo: 'Predial',
    operationId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    file: { getName: () => 'otro.pdf', getContentType: () => 'application/pdf', getBytes: () => [9] } });
  assert.equal(retry.driveFileId, result.driveFileId);
  assert.equal(retry.reused, true);
  assert.equal(s.files.size, 1);
  assert.equal(s.auditEvents.length, 1);
});

test('guarda Datos generales de la propiedad en Comercial/Información General', () => {
  const doc = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', ownerId: '', propertyId: PID,
    scope: 'PROPIEDAD', tipo: 'Datos generales de la propiedad', estado: 'Pendiente', archivo: '', driveFileId: '', verified: false };
  const s = setup({ documents: [doc], folderIds: { version: 1, rootId: 'root-folder-id',
    folders: { JURIDICO: 'juridico-folder-id', INFORMACION_GENERAL: 'commercial-folder-id' } },
    accessibleFiles: ['juridico-folder-id', 'commercial-folder-id'] });
  const blob = { getName: () => 'ficha.pdf', getContentType: () => 'application/pdf', getBytes: () => [1, 2, 3] };
  const result = s.service.receivePropertyDocument({ propertyId: PID, tipo: doc.tipo, operationId: OP, file: blob });
  assert.equal(result.status, 'RECEIVED');
  assert.equal(Array.from(s.files.keys())[0], `${PID}:${doc.id}:commercial-folder-id:${OP}`);
});

test('recibe documentos de propietario en Jurídico ligados al ownerId', () => {
  const doc = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', ownerId: OID, propertyId: PID,
    scope: 'PROPIETARIO', tipo: 'CURP', estado: 'Pendiente', archivo: '', driveFileId: '', verified: false };
  const s = setup({ documents: [doc], folderIds: { version: 1, rootId: 'root-folder-id', folders: { JURIDICO: 'juridico-folder-id' } },
    accessibleFiles: ['juridico-folder-id'] });
  const blob = { getName: () => 'curp.pdf', getContentType: () => 'application/pdf', getBytes: () => [1, 2, 3] };
  const result = s.service.receivePropertyDocument({ propertyId: PID, ownerId: OID, scope: 'PROPIETARIO',
    tipo: 'CURP', operationId: OP, file: blob });
  assert.equal(result.status, 'RECEIVED');
  assert.equal(doc.estado, 'En revisión');
  assert.equal(doc.ownerId, OID);
  assert.equal(Array.from(s.files.keys())[0], `${PID}:${doc.id}:juridico-folder-id:${OP}`);
});

test('crea una sola fila documental para propiedades históricas cuando falta el tipo seleccionado', () => {
  const s = setup({ folderIds: { version: 1, rootId: 'root-folder-id', folders: { JURIDICO: 'juridico-folder-id' } },
    accessibleFiles: ['juridico-folder-id'] });
  const request = { propertyId: PID, tipo: 'Contrato de servicio', operationId: OP,
    file: { getName: () => 'contrato.pdf', getContentType: () => 'application/pdf', getBytes: () => [1] } };
  const first = s.service.receivePropertyDocument(request);
  const second = s.service.receivePropertyDocument(request);
  assert.equal(first.documentId, 'dddddddd-dddd-4ddd-8ddd-dddddddddddd');
  assert.equal(second.documentId, first.documentId);
  assert.equal(s.records.length, 1);
  assert.equal(s.records[0].estado, 'En revisión');
});

test('permite cargar el opcional Factura complemento sin volverlo requisito de Completo', () => {
  const s = setup({ folderIds: { version: 1, rootId: 'root-folder-id', folders: { JURIDICO: 'juridico-folder-id' } },
    accessibleFiles: ['juridico-folder-id'] });
  const result = s.service.receivePropertyDocument({ propertyId: PID, tipo: 'Factura complemento', operationId: OP,
    file: { getName: () => 'factura.pdf', getContentType: () => 'application/pdf', getBytes: () => [1] } });
  assert.equal(result.status, 'RECEIVED');
  assert.equal(s.records[0].tipo, 'Factura complemento');
  assert.equal(s.records[0].estado, 'En revisión');
  const status = s.service.expedienteStatus(PID);
  assert.equal(status.expediente, 'Incompleto');
  assert.equal(status.optionalPropertyDocuments.includes('Factura complemento'), true);
});

test('reintento de carga reutiliza el archivo si falló la escritura del Registro', () => {
  const doc = { id: '44444444-4444-4444-8444-444444444444', ownerId: '', propertyId: PID,
    scope: 'PROPIEDAD', tipo: 'Plano', estado: 'Pendiente', archivo: '', driveFileId: '', verified: false };
  const s = setup({ documents: [doc], failDocumentWrite: true,
    folderIds: { version: 1, rootId: 'root-folder-id', folders: { JURIDICO: 'juridico-folder-id' } },
    accessibleFiles: ['juridico-folder-id'] });
  const request = { propertyId: PID, tipo: 'Plano', operationId: OP,
    file: { getName: () => 'plano.pdf', getContentType: () => 'application/pdf', getBytes: () => [1] } };
  assert.throws(() => s.service.receivePropertyDocument(request), /sheet update failed/);
  const result = s.service.receivePropertyDocument({ ...request, operationId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' });
  assert.equal(result.status, 'RECEIVED');
  assert.equal(result.reused, true);
  assert.equal(s.files.size, 1);
  assert.equal(doc.driveFileId, result.driveFileId);
});

test('un registrador autorizado puede verificar o rechazar con motivo y se audita', () => {
  const doc = { id: '66666666-6666-4666-8666-666666666666', ownerId: '', propertyId: PID,
    scope: 'PROPIEDAD', tipo: 'Escrituras', estado: 'En revisión', archivo: '', driveFileId: 'uploaded-doc', verified: false };
  const s = setup({ documents: [doc], accessibleFiles: ['uploaded-doc'] });
  const verified = s.service.verifyPropertyDocument({ propertyId: PID, documentId: doc.id, operationId: OP });
  assert.equal(verified.status, 'VERIFIED');
  assert.equal(doc.estado, 'Recibido');
  assert.equal(doc.verified, true);
  assert.equal(s.auditEvents.length, 1);
  assert.equal(s.auditEvents[0].evento, 'DOCUMENTO_VERIFICADO');

  const rejectedDoc = { id: '77777777-7777-4777-8777-777777777777', ownerId: '', propertyId: PID,
    scope: 'PROPIEDAD', tipo: 'Predial', estado: 'En revisión', archivo: '', driveFileId: 'uploaded-predial', verified: false };
  const rejectedSetup = setup({ documents: [rejectedDoc], accessibleFiles: ['uploaded-predial'] });
  const rejected = rejectedSetup.service.rejectPropertyDocument({ propertyId: PID, documentId: rejectedDoc.id,
    operationId: OP, reason: 'La imagen está cortada.' });
  assert.equal(rejected.status, 'REJECTED');
  assert.equal(rejectedDoc.estado, 'Rechazado');
  assert.equal(rejectedDoc.detalle, 'La imagen está cortada.');
  assert.equal(rejectedSetup.auditEvents[0].evento, 'DOCUMENTO_RECHAZADO');
});

test('un documento rechazado acepta una nueva versión, que vuelve a En revisión', () => {
  const doc = { id: '88888888-8888-4888-8888-888888888888', ownerId: '', propertyId: PID,
    scope: 'PROPIEDAD', tipo: 'Plano', estado: 'Rechazado', archivo: '', driveFileId: 'old-file', verified: false };
  const s = setup({ documents: [doc], accessibleFiles: ['juridico-folder-id'] });
  s.service.ensure(PID, OP);
  const result = s.service.receivePropertyDocument({ propertyId: PID, tipo: 'Plano', operationId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    file: { getName: () => 'plano-corregido.pdf', getContentType: () => 'application/pdf', getBytes: () => [1] } });
  assert.equal(result.status, 'RECEIVED');
  assert.equal(doc.estado, 'En revisión');
  assert.equal(doc.verified, false);
  assert.notEqual(doc.driveFileId, 'old-file');
});

test('rechaza archivos no permitidos, tipos documentales desconocidos y estructura ausente', () => {
  const doc = { id: '55555555-5555-4555-8555-555555555555', ownerId: '', propertyId: PID,
    scope: 'PROPIEDAD', tipo: 'Predial', estado: 'Pendiente', archivo: '', driveFileId: '', verified: false };
  const s = setup({ documents: [doc], folderIds: { version: 1, rootId: 'root-folder-id', folders: { JURIDICO: 'juridico-folder-id' } },
    accessibleFiles: ['juridico-folder-id'] });
  const badFile = { getName: () => 'script.html', getContentType: () => 'text/html', getBytes: () => [1] };
  const pdf = { getName: () => 'predial.pdf', getContentType: () => 'application/pdf', getBytes: () => [1] };
  assert.throws(() => s.service.receivePropertyDocument({ propertyId: PID, tipo: 'Predial', operationId: OP, file: badFile }),
    { code: 'DOCUMENT_FILE_TYPE_INVALID' });
  assert.throws(() => s.service.receivePropertyDocument({ propertyId: PID, tipo: 'Acta de nacimiento', operationId: OP, file: pdf }),
    { code: 'PROPERTY_DOCUMENT_TYPE_INVALID' });
  const notReady = setup({ documents: [doc] });
  assert.throws(() => notReady.service.receivePropertyDocument({ propertyId: PID, tipo: 'Predial', operationId: OP, file: pdf }),
    { code: 'PROPERTY_STRUCTURE_NOT_READY' });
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
    'Contrato de servicio', 'Predial', 'Recibo de luz', 'Escrituras', 'Plano', 'Datos generales de la propiedad'
  ].map((tipo, index) => ({
    id: `doc-${index}`, ownerId: index < 3 ? OID : '', propertyId: PID,
    scope: index < 3 ? 'PROPIETARIO' : 'PROPIEDAD', tipo, estado: 'Recibido',
    driveFileId: `file-${index}`, verified: true
  }));
  const s = setup({ documents: docs, accessibleFiles: docs.map((d) => d.driveFileId) });
  s.service.ensure(PID, OP);
  const result = s.service.expedienteStatus(PID);
  assert.equal(result.expediente, 'Completo');
  assert.equal(result.requiredCount, 9);
  assert.equal(result.receivedCount, 9);
});

test('documento opcional no es requisito y un archivo histórico sin driveFileId no se considera verificado', () => {
  const docs = [
    'Identificación oficial', 'Comprobante de domicilio', 'CURP',
    'Contrato de servicio', 'Predial', 'Recibo de luz', 'Escrituras', 'Plano', 'Datos generales de la propiedad'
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
  assert.equal(result.receivedCount, 8);
  assert.equal(result.optionalPropertyDocuments.includes('Factura complemento'), true);
});

test('rechaza operación inválida, rol opcional desconocido y usuario sin permiso', () => {
  const s = setup();
  assert.throws(() => s.service.ensure(PID, 'bad-op'), { code: 'INVALID_OPERATION_ID' });
  assert.throws(() => s.service.ensureOptionalFolder(PID, 'NO_EXISTE', OP), { code: 'OPTIONAL_FOLDER_ROLE_INVALID' });
  const denied = setup({ email: 'otro@test.invalid' });
  assert.throws(() => denied.service.ensure(PID, OP), { code: 'PERMISO_DENEGADO' });
});
