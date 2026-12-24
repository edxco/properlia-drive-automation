const test = require('node:test');
const assert = require('node:assert/strict');
const { setup, deliver, pdf, OP, PID, ANA, BETO } = require('../helpers/lifecycle-fakes');

const OTHER_OP = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PROPERTY_DOCS = ['Contrato de servicio', 'Predial', 'Recibo de luz', 'Escrituras', 'Plano'];
const OWNER_DOCS = ['Identificación oficial', 'Comprobante de domicilio', 'CURP'];

function ready(options) {
  const s = setup(options);
  s.folders.ensure(PID, OP);
  return s;
}
function deliverAll(s) {
  PROPERTY_DOCS.forEach((tipo) => deliver(s, { tipo }));
  [ANA, BETO].forEach((ownerId) => OWNER_DOCS.forEach((tipo) => deliver(s, { scope: 'PROPIETARIO', ownerId, tipo })));
  return deliver(s, { scope: 'PROPIETARIO', ownerId: ANA, tipo: 'Acta de matrimonio' });
}
const upload = (s, request) => s.documents.receiveDocument({ propertyId: PID, operationId: OP, file: pdf(), ...request });
const fileOf = (s, result) => s.drive.files.get(result.driveFileId);

test('cada documento va a la carpeta de su ámbito', () => {
  const s = ready();
  const folders = s.property.folderIds.folders;
  assert.equal(fileOf(s, upload(s, { tipo: 'Predial' })).parentId, folders.JUR_LEGAL);
  assert.equal(fileOf(s, upload(s, { tipo: 'Contrato de servicio' })).parentId, folders.JUR_CONTRATOS);
  const owner = fileOf(s, upload(s, { scope: 'PROPIETARIO', ownerId: BETO, tipo: 'CURP' }));
  assert.equal(owner.parentId, folders.JUR_PROPIETARIOS);
  assert.equal(owner.ownerId, BETO);
  assert.equal(owner.name, 'PR-LV-CASA-CHL - Propietario 2 - CURP - archivo.pdf');
});

test('los documentos de un propietario no cuentan para otro', () => {
  const s = ready();
  upload(s, { scope: 'PROPIETARIO', ownerId: ANA, tipo: 'CURP' });
  const view = s.documents.findPropertyByKey('pr-lv-casa-chl').property;
  const curp = (index) => view.propietarios[index].documentos.find((d) => d.tipo === 'CURP').estado;
  assert.equal(curp(0), 'En revisión');
  assert.equal(curp(1), 'Pendiente');
});

test('Completo exige todos los obligatorios de propiedad y de cada propietario', () => {
  const s = ready();
  const last = deliverAll(s);
  assert.equal(last.expediente, 'Completo');
  const status = s.documents.expedienteStatus(PID);
  assert.equal(status.requiredCount, 12);
  assert.equal(status.receivedCount, 12);
});

test('sin un documento, o con un archivo inaccesible, el expediente es Incompleto', () => {
  const s = ready();
  PROPERTY_DOCS.forEach((tipo) => deliver(s, { tipo }));
  assert.equal(s.documents.expedienteStatus(PID).expediente, 'Incompleto');
  const full = ready();
  deliverAll(full);
  full.drive.broken.add(Array.from(full.drive.files.keys())[0]);
  assert.equal(full.documents.expedienteStatus(PID).expediente, 'Incompleto');
});

test('reintentar tras un fallo de Sheets reutiliza el archivo', () => {
  const s = ready();
  s.registry.failDocumentWrite = true;
  assert.throws(() => upload(s, { tipo: 'Plano' }), { code: 'SHEET_DOWN' });
  const result = upload(s, { tipo: 'Plano', operationId: OTHER_OP });
  assert.equal(result.reused, true);
  assert.equal(s.drive.files.size, 1);
  assert.equal(s.registry.documents.length, 1);
});

test('rechazar exige motivo y permite una versión corregida', () => {
  const s = ready();
  const first = upload(s, { tipo: 'Predial' });
  const review = { propertyId: PID, documentId: first.documentId, operationId: OP };
  assert.throws(() => s.documents.rejectDocument(review), { code: 'DOCUMENT_REASON_REQUIRED' });
  s.documents.rejectDocument({ ...review, reason: 'Imagen cortada' });
  assert.equal(s.registry.documents[0].estado, 'Rechazado');
  const second = upload(s, { tipo: 'Predial', operationId: OTHER_OP });
  assert.notEqual(second.driveFileId, first.driveFileId);
  assert.equal(s.registry.documents[0].estado, 'En revisión');
});

test('«No aplica» solo para opcionales, con motivo y auditoría', () => {
  const s = ready();
  const mark = (request) => s.documents.markNotApplicable({ propertyId: PID, operationId: OP, reason: 'No existe', ...request });
  assert.equal(mark({ tipo: 'Factura complemento' }).status, 'NOT_APPLICABLE');
  assert.equal(s.registry.documents[0].estado, 'No aplica');
  assert.equal(s.registry.audit.at(-1).evento, 'DOCUMENTO_NO_APLICA');
  assert.throws(() => mark({ tipo: 'Predial' }), { code: 'DOCUMENT_IS_REQUIRED' });
  assert.throws(() => mark({ scope: 'PROPIETARIO', ownerId: ANA, tipo: 'Acta de matrimonio' }), { code: 'DOCUMENT_IS_REQUIRED' });
});

test('rechaza archivos, tipos, propietarios y estados no permitidos sin escribir filas', () => {
  const s = ready();
  const html = { getName: () => 'x.html', getContentType: () => 'text/html', getBytes: () => [1] };
  assert.throws(() => upload(s, { tipo: 'Predial', file: html }), { code: 'DOCUMENT_FILE_TYPE_INVALID' });
  assert.throws(() => upload(s, { tipo: 'CURP' }), { code: 'DOCUMENT_TYPE_INVALID' });
  assert.throws(() => upload(s, { scope: 'PROPIETARIO', ownerId: PID, tipo: 'CURP' }), { code: 'OWNER_NOT_IN_PROPERTY' });
  assert.throws(() => upload(s, { scope: 'PROPIETARIO', ownerId: BETO, tipo: 'Acta de matrimonio' }), { code: 'DOCUMENT_TYPE_INVALID' });
  assert.throws(() => upload(setup(), { tipo: 'Predial' }), { code: 'PROPERTY_STRUCTURE_NOT_READY' });
  assert.equal(s.registry.documents.length, 0);
});

test('un documento adicional se carga por su documentId', () => {
  const s = ready({ documents: [{ id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', ownerId: ANA, scope: 'PROPIETARIO',
    tipo: 'Documento adicional', etiqueta: 'Poder notarial', estado: 'Pendiente', verified: false }] });
  const result = upload(s, { documentId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' });
  assert.equal(result.status, 'RECEIVED');
});
