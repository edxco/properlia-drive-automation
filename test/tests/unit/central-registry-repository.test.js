// Fase 2.2 · T5 — Repositorio real de Sheets probado con un doble de la API v4.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGas } = require('../helpers/gas-loader');
const F = require('../fixtures/registry.fixtures');

const ctx = loadGas([
  '00_config/RegistrySchema.js',
  '00_config/KeyCatalog.js',
  '03_repositories/SheetRepository.js',
  '03_repositories/CentralRegistryRepository.js',
  '04_services/PropertyKey.js',
  '04_services/RegistrationService.js'
]);
const Schema = ctx.RegistrySchema;
const SheetRepository = ctx.SheetRepository;
const CentralRegistryRepository = ctx.CentralRegistryRepository;
const RegistrationService = ctx.RegistrationService;
const PropertyKey = ctx.PropertyKey;
const { FakeLock, FakePolicy } = require('../helpers/fakes');

function clone(value) { return JSON.parse(JSON.stringify(value)); }

function cellValue(cell) {
  const value = cell && cell.userEnteredValue;
  if (!value) return '';
  if (Object.prototype.hasOwnProperty.call(value, 'stringValue')) return value.stringValue;
  if (Object.prototype.hasOwnProperty.call(value, 'numberValue')) return value.numberValue;
  if (Object.prototype.hasOwnProperty.call(value, 'boolValue')) return value.boolValue;
  return '';
}

function makeSheetsApi(seed = {}) {
  const names = ['Propiedades', 'Propietarios', 'Documentos', 'Auditoria'];
  const ids = { Propiedades: 11, Propietarios: 12, Documentos: 13, Auditoria: 14 };
  const tabs = {};
  names.forEach((name) => {
    tabs[name] = [Schema.headers(name)];
    (seed[name] || []).forEach((record) => tabs[name].push(Array.isArray(record) ? clone(record) : Schema.toRow(name, record)));
  });
  const calls = { metadata: 0, reads: [], batches: [] };
  let failNextBatch = null;

  const api = {
    Spreadsheets: {
      get(spreadsheetId, options) {
        calls.metadata += 1;
        assert.equal(spreadsheetId, 'test-spreadsheet-id');
        assert.match(options.fields, /sheets\.properties/);
        return { spreadsheetId, sheets: names.map((title) => ({ properties: { sheetId: ids[title], title } })) };
      },
      batchUpdate(body, spreadsheetId) {
        assert.equal(spreadsheetId, 'test-spreadsheet-id');
        calls.batches.push(clone(body));
        if (failNextBatch) {
          const error = failNextBatch;
          failNextBatch = null;
          throw error;
        }
        const next = clone(tabs);
        body.requests.forEach((request) => {
          if (request.appendCells) {
            const tabName = names.find((name) => ids[name] === request.appendCells.sheetId);
            assert.ok(tabName);
            request.appendCells.rows.forEach((row) => next[tabName].push(row.values.map(cellValue)));
          } else if (request.updateCells) {
            const tabName = names.find((name) => ids[name] === request.updateCells.start.sheetId);
            assert.ok(tabName);
            const rowIndex = request.updateCells.start.rowIndex;
            request.updateCells.rows.forEach((row, index) => {
              next[tabName][rowIndex + index] = row.values.map(cellValue);
            });
          } else {
            throw new Error('Solicitud no soportada por el doble de prueba.');
          }
        });
        names.forEach((name) => { tabs[name] = next[name]; });
        return { replies: body.requests.map(() => ({})) };
      },
      Values: {
        get(spreadsheetId, range) {
          assert.equal(spreadsheetId, 'test-spreadsheet-id');
          calls.reads.push(range);
          const match = /^'((?:[^']|'')+)'!A:([A-Z]+)$/.exec(range);
          assert.ok(match, `Rango inesperado: ${range}`);
          const tabName = match[1].replace(/''/g, "'");
          return { values: clone(tabs[tabName] || []) };
        }
      }
    }
  };
  return {
    api,
    tabs,
    calls,
    failNextBatch(error = Object.assign(new Error('Fallo simulado'), { code: 'SIMULATED_FAILURE' })) { failNextBatch = error; }
  };
}

function setup(seed = {}) {
  const fake = makeSheetsApi(seed);
  const repository = CentralRegistryRepository.create({
    spreadsheetId: 'test-spreadsheet-id',
    sheetRepository: SheetRepository,
    schema: Schema,
    sheetsApi: fake.api
  });
  return { ...fake, repository };
}

function property(overrides = {}) {
  return {
    id: F.fakeUuid(101), key: F.BASE, origin: 'KW', operation: 'LV', type: 'CASA', zone: 'ZAV',
    modalidades: ['Venta'], estatus: 'Activa', titulo: 'Propiedad de prueba', direccion: 'Calle de prueba 10',
    ciudad: 'Puebla', propietarios: 'Propietario Ficticio', linkComercial: '', linkJuridico: '',
    folderIds: '', createdAt: '2026-12-10T10:00:00.000Z', updatedAt: '2026-12-10T10:00:00.000Z',
    createdBy: F.USERS.registrador, updatedBy: F.USERS.registrador, technicalState: 'REGISTRADA',
    baseKey: F.BASE, operationId: F.fakeUuid(501), catalogVersion: '2026.2', authorizationId: '', expediente: 'Incompleto',
    terrenoM2: 164, construccionM2: 176, precio: 3150000, moneda: 'MXN',
    ...overrides
  };
}

function owner(overrides = {}) {
  return { id: F.fakeUuid(201), propertyId: F.fakeUuid(101), order: 1, nombreCompleto: 'Nombre de prueba',
    telefono: '5550000001', correo: 'persona@example.com', estadoCivil: 'Soltero(a)', ...overrides };
}

function document(overrides = {}) {
  return { id: F.fakeUuid(301), ownerId: F.fakeUuid(201), tipo: 'CURP', etiqueta: '', detalle: '', estado: 'Pendiente', archivo: '', ...overrides };
}

function audit(overrides = {}) {
  return { fecha: '2026-12-10T10:00:00.000Z', entorno: 'TEST', evento: 'REGISTRO_CREADO',
    operationId: F.fakeUuid(501), usuario: F.USERS.registrador, claveBase: F.BASE, claveAsignada: F.BASE,
    idInterno: F.fakeUuid(101), resultado: 'OK', detalle: { catalogVersion: '2026.2' }, ...overrides };
}

test('lee propiedades por clave base y conserva claves históricas sin baseKey', () => {
  const legacy = Schema.toRow('Propiedades', property({ id: F.fakeUuid(102), key: `${F.BASE}-02` }));
  legacy[20] = ''; // Una fila histórica puede no tener Clave base.
  const s = setup({ Propiedades: [property(), legacy, property({ id: F.fakeUuid(103), key: 'PR-LV-CASA-ATL', baseKey: 'PR-LV-CASA-ATL' })] });
  const records = s.repository.findByBaseKey(F.BASE);
  assert.deepEqual(Array.from(records, (record) => record.key), [F.BASE, `${F.BASE}-02`]);
  assert.equal(records[0].titulo, 'Propiedad de prueba');
  assert.equal(records[1].baseKey, '');
  assert.equal(s.calls.metadata, 1);
  assert.equal(s.calls.reads.length, 5); // Cuatro verificaciones de encabezados + lectura de datos.
});

test('busca por ID y operationId y lista claves', () => {
  const p = property();
  const s = setup({ Propiedades: [p] });
  assert.equal(s.repository.findById(p.id).key, p.key);
  assert.equal(s.repository.findByKey(p.key)[0].id, p.id);
  assert.equal(s.repository.findByKey('otra-clave').length, 0);
  assert.equal(s.repository.findByOperationId(p.operationId).id, p.id);
  assert.deepEqual(Array.from(s.repository.listKeys()), [p.key]);
});

test('lista propietarios y documentos por propiedad con compatibilidad histórica de ownerId', () => {
  const p = property();
  const o = owner({ propertyId: p.id });
  const s = setup({
    Propiedades: [p],
    Propietarios: [o, owner({ id: F.fakeUuid(202), propertyId: F.fakeUuid(999) })],
    Documentos: [
      document({ ownerId: o.id, propertyId: p.id, scope: 'PROPIETARIO' }),
      document({ id: F.fakeUuid(302), ownerId: o.id, propertyId: '', scope: '' }),
      document({ id: F.fakeUuid(303), ownerId: '', propertyId: p.id, scope: 'PROPIEDAD' }),
      document({ id: F.fakeUuid(304), ownerId: '', propertyId: F.fakeUuid(999), scope: 'PROPIEDAD' })
    ]
  });
  assert.equal(s.repository.listOwners(p.id).length, 1);
  assert.equal(s.repository.listDocuments(p.id).length, 3);
});

test('insertWithAudit agrega las cuatro pestañas en una sola llamada batchUpdate', () => {
  const s = setup();
  const p = property({ key: `${F.BASE}-02`, authorizationId: 'auth-1' });
  const o = owner({ propertyId: p.id });
  const d = document({ ownerId: o.id });
  const a = audit({ idInterno: p.id, claveAsignada: p.key });
  const result = s.repository.insertWithAudit({ property: p, owners: [o], documents: [d], audit: [a] });

  assert.equal(result.id, p.id);
  assert.equal(s.calls.batches.length, 1);
  assert.equal(s.calls.batches[0].requests.length, 4);
  assert.deepEqual(s.calls.batches[0].requests.map((request) => request.appendCells.sheetId), [11, 12, 13, 14]);
  assert.equal(s.tabs.Propiedades.length, 2);
  assert.equal(s.tabs.Propietarios.length, 2);
  assert.equal(s.tabs.Documentos.length, 2);
  assert.equal(s.tabs.Auditoria.length, 2);
  assert.equal(s.tabs.Propietarios[1][2], 1);
  assert.equal(s.tabs.Propiedades[1][1], p.key);
  assert.equal(s.tabs.Propiedades[1][25], 164);
  assert.equal(s.tabs.Propiedades[1][26], 176);
  assert.equal(s.tabs.Propiedades[1][27], 3150000);
  assert.equal(s.tabs.Propiedades[1][28], 'MXN');
});

test('appendDocument agrega una fila documental validada a Documentos', () => {
  const p = property();
  const d = { id: F.fakeUuid(307), ownerId: '', propertyId: p.id, scope: 'PROPIEDAD', tipo: 'Contrato de servicio',
    etiqueta: '', detalle: '', estado: 'Pendiente', archivo: '', driveFileId: '', verified: false, receivedAt: '', receivedBy: '' };
  const s = setup();
  s.repository.appendDocument(d);
  assert.equal(s.tabs.Documentos.length, 2);
  assert.equal(s.tabs.Documentos[1][0], d.id);
  assert.equal(s.tabs.Documentos[1][7], 'PROPIEDAD');
  assert.equal(s.calls.batches.length, 1);
  assert.equal(s.calls.batches[0].requests[0].appendCells.sheetId, 13);
});

test('un fallo de batchUpdate no deja filas parciales en ninguna pestaña', () => {
  const s = setup();
  s.failNextBatch();
  assert.throws(() => s.repository.insertWithAudit({
    property: property(), owners: [owner()], documents: [document()], audit: [audit()]
  }), { code: 'SIMULATED_FAILURE' });
  assert.equal(s.calls.batches.length, 1);
  assert.equal(s.tabs.Propiedades.length, 1);
  assert.equal(s.tabs.Propietarios.length, 1);
  assert.equal(s.tabs.Documentos.length, 1);
  assert.equal(s.tabs.Auditoria.length, 1);
});

test('valida todos los registros antes de ejecutar la escritura atómica', () => {
  const s = setup();
  assert.throws(() => s.repository.insertWithAudit({
    property: property(), owners: [owner({ order: 0 })], documents: [], audit: [audit()]
  }), /INVALID_REGISTRY_RECORD/);
  assert.equal(s.calls.batches.length, 0);
  assert.equal(s.tabs.Propiedades.length, 1);
});

test('appendAudit usa batchUpdate y no expone datos de propietarios', () => {
  const s = setup();
  s.repository.appendAudit(audit({ detalle: { codigo: 'PERMISO_DENEGADO' } }));
  assert.equal(s.calls.batches.length, 1);
  assert.equal(s.calls.batches[0].requests.length, 1);
  assert.equal(s.calls.batches[0].requests[0].appendCells.sheetId, 14);
  assert.equal(s.tabs.Auditoria[1][9], '{"codigo":"PERMISO_DENEGADO"}');
});

test('rechaza encabezados incompatibles antes de leer filas', () => {
  const fake = makeSheetsApi();
  fake.tabs.Propiedades[0][0] = 'ID distinto';
  const repository = CentralRegistryRepository.create({
    spreadsheetId: 'test-spreadsheet-id', sheetRepository: SheetRepository, schema: Schema, sheetsApi: fake.api
  });
  assert.throws(() => repository.findByBaseKey(F.BASE), { code: 'REGISTRY_SCHEMA_MISMATCH' });
});

test('falla de forma explícita si falta una pestaña requerida', () => {
  const fake = makeSheetsApi();
  const originalGet = fake.api.Spreadsheets.get;
  fake.api.Spreadsheets.get = (id, options) => {
    const result = originalGet(id, options);
    result.sheets = result.sheets.filter((sheet) => sheet.properties.title !== 'Documentos');
    return result;
  };
  const repository = CentralRegistryRepository.create({
    spreadsheetId: 'test-spreadsheet-id', sheetRepository: SheetRepository, schema: Schema, sheetsApi: fake.api
  });
  assert.throws(() => repository.findByBaseKey(F.BASE), { code: 'REGISTRY_SHEET_MISSING' });
});

test('updateById actualiza la fila localizada y conserva los demás campos', () => {
  const p = property();
  const s = setup({ Propiedades: [p] });
  const updated = s.repository.updateById(p.id, { estatus: 'Suspendida', updatedAt: '2026-12-11T10:00:00.000Z' });
  assert.equal(updated.estatus, 'Suspendida');
  assert.equal(s.tabs.Propiedades[1][7], 'Suspendida');
  assert.equal(s.tabs.Propiedades[1][8], p.titulo);
  assert.equal(s.calls.batches.length, 1);
});


test('RegistrationService opera con CentralRegistryRepository sin cambiar su contrato', () => {
  const s = setup();
  let id = 700;
  let tick = Date.parse('2026-12-10T12:00:00.000Z');
  const service = RegistrationService.create({
    propertyKey: PropertyKey,
    repository: s.repository,
    lock: new FakeLock(),
    policy: new FakePolicy({ registrars: [F.USERS.registrador], duplicateApprovers: [F.USERS.autorizadora] }),
    identity: { activeEmail: () => F.USERS.registrador },
    clock: { now: () => new Date(tick += 1000).toISOString() },
    ids: { newId: () => F.fakeUuid(id++) },
    environment: 'TEST'
  });
  const operationId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const first = service.submitRegistration({ operationId, datos: F.registrationInput() });
  assert.equal(first.status, 'CREATED');
  assert.equal(s.calls.batches.length, 1);
  assert.equal(s.calls.batches[0].requests.length, 4);
  assert.equal(s.tabs.Propiedades.length, 2);
  assert.equal(s.tabs.Propietarios.length, 2);
  assert.equal(s.tabs.Documentos.length, 9); // Encabezado + tres de propietario + cinco de propiedad.
  assert.equal(s.tabs.Auditoria.length, 2);

  const replay = service.submitRegistration({ operationId, datos: F.registrationInput() });
  assert.equal(replay.status, 'REPLAYED');
  assert.equal(replay.id, first.id);
  assert.equal(s.tabs.Propiedades.length, 2);
  assert.equal(s.calls.batches.length, 2); // Segundo batch: solo evento de reintento.
});

test('actualiza verificación documental y agrega auditoría en un solo batch', () => {
  const p = property();
  const d = { id: F.fakeUuid(305), ownerId: '', propertyId: p.id, scope: 'PROPIEDAD', tipo: 'Predial',
    etiqueta: '', detalle: '', estado: 'En revisión', archivo: '', driveFileId: F.fakeUuid(901), verified: false,
    receivedAt: '2026-12-22T10:00:00.000Z', receivedBy: F.USERS.registrador };
  const s = setup({ Propiedades: [p], Documentos: [d] });
  const event = audit({ evento: 'DOCUMENTO_VERIFICADO', operationId: F.fakeUuid(902), idInterno: p.id,
    claveAsignada: p.key, detalle: { documentId: d.id, tipo: d.tipo } });
  const updated = s.repository.updateDocumentAndAppendAudit(d.id, { estado: 'Recibido', verified: true }, event);
  assert.equal(updated.estado, 'Recibido');
  assert.equal(updated.verified, true);
  assert.equal(s.tabs.Documentos[1][5], 'Recibido');
  assert.equal(s.tabs.Documentos[1][10], true);
  assert.equal(s.tabs.Auditoria.length, 2);
  assert.equal(s.calls.batches.length, 1);
  assert.deepEqual(s.calls.batches[0].requests.map((request) => request.updateCells ? 'update' : 'append'), ['update', 'append']);
});

test('si falla el batch de verificación, ni documento ni auditoría quedan parcialmente escritos', () => {
  const p = property();
  const d = { id: F.fakeUuid(306), ownerId: '', propertyId: p.id, scope: 'PROPIEDAD', tipo: 'Plano',
    etiqueta: '', detalle: '', estado: 'En revisión', archivo: '', driveFileId: F.fakeUuid(903), verified: false };
  const s = setup({ Propiedades: [p], Documentos: [d] });
  s.failNextBatch();
  assert.throws(() => s.repository.updateDocumentAndAppendAudit(d.id, { estado: 'Recibido', verified: true },
    audit({ evento: 'DOCUMENTO_VERIFICADO', operationId: F.fakeUuid(904), idInterno: p.id })), { code: 'SIMULATED_FAILURE' });
  assert.equal(s.tabs.Documentos[1][5], 'En revisión');
  assert.equal(s.tabs.Documentos[1][10], false);
  assert.equal(s.tabs.Auditoria.length, 1);
});

test('updateById protege los identificadores y rechaza campos desconocidos', () => {
  const p = property();
  const s = setup({ Propiedades: [p] });
  assert.throws(() => s.repository.updateById(p.id, { key: 'OTRA-CLAVE' }), { code: 'IMMUTABLE_FIELD' });
  assert.throws(() => s.repository.updateById(p.id, { campoInventado: true }), { code: 'UNKNOWN_PROPERTY_FIELD' });
  assert.equal(s.calls.batches.length, 0);
});

test('updateByIdAndAppendAudit escribe propiedad y auditoría en un solo batch', () => {
  const p = property();
  const s = setup({ Propiedades: [p] });
  s.repository.updateByIdAndAppendAudit(p.id, { estatus: 'Suspendida' }, audit({ evento: 'PROPIEDAD_SUSPENDIDA' }));
  assert.equal(s.calls.batches.length, 1);
  assert.equal(s.calls.batches[0].requests.length, 2);
  assert.equal(s.tabs.Propiedades[1][7], 'Suspendida');
  assert.equal(s.tabs.Auditoria.length, 2);
  assert.throws(() => s.repository.updateByIdAndAppendAudit(p.id, { estatus: 'Activa' }), { code: 'AUDIT_EVENT_REQUIRED' });
});
