// Fase 2.2 · T3 — Servicio de registro puro, probado con dobles en memoria.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGas } = require('../helpers/gas-loader');
const F = require('../fixtures/registry.fixtures');
const { InMemoryRegistry, FakeLock, FakeClock, FakeIds, FakePolicy } = require('../helpers/fakes');

const ctx = loadGas(['00_config/KeyCatalog.js', '04_services/PropertyKey.js', '04_services/RegistrationService.js']);
const PropertyKey = ctx.PropertyKey;
const RegistrationService = ctx.RegistrationService;
const OP = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function setup(options = {}) {
  const repository = options.repository || new InMemoryRegistry(options.properties || []);
  const lock = options.lock || new FakeLock();
  const clock = new FakeClock();
  const ids = new FakeIds(100);
  const policy = options.policy || new FakePolicy({ registrars: [F.USERS.registrador, F.USERS.registradorProperlia, F.USERS.registradorGmail, F.USERS.autorizadora], duplicateApprovers: [F.USERS.autorizadora] });
  let email = options.email || F.USERS.registrador;
  const service = RegistrationService.create({
    propertyKey: PropertyKey, repository, lock, policy,
    identity: { activeEmail: () => email }, clock, ids, environment: 'TEST'
  });
  return { service, repository, lock, setEmail: (value) => { email = value; } };
}

function validInput(overrides = {}) { return F.registrationInput(overrides); }
function auth(keys, overrides = {}) {
  return { baseKey: F.BASE, acknowledgedKeys: keys, motivo: 'Segunda propiedad revisada y autorizada', ...overrides };
}

// Consulta previa

test('previewRegistration devuelve DISPONIBLE sin escribir ni tomar el bloqueo', () => {
  const s = setup();
  const r = s.service.previewRegistration(validInput());
  assert.equal(r.status, 'DISPONIBLE');
  assert.equal(r.proposedKey, F.BASE);
  assert.equal(s.repository.writes, 0);
  assert.equal(s.lock.acquisitions, 0);
});

test('previewRegistration devuelve DUPLICADO y no expone propietarios', () => {
  const s = setup({ properties: F.SCENARIOS.baseOnly() });
  const r = s.service.previewRegistration(validInput());
  assert.equal(r.status, 'DUPLICADO');
  assert.equal(r.proposedKey, `${F.BASE}-02`);
  assert.equal(r.existing.length, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(r.existing[0], 'propietarios'), false);
});

test('previewRegistration bloquea usuarios sin permiso y no lee el registro', () => {
  const s = setup();
  s.setEmail(F.USERS.ajeno);
  const r = s.service.previewRegistration(validInput());
  assert.equal(r.errors[0].code, 'PERMISO_DENEGADO');
  assert.equal(s.repository.reads, 0);
});

// Validación de datos y propietarios

test('submitRegistration rechaza una solicitud sin propietarios antes del bloqueo', () => {
  const s = setup();
  const r = s.service.submitRegistration({ operationId: OP, datos: validInput({ propietarios: [] }) });
  assert.equal(r.status, 'INVALID');
  assert.ok(r.errors.some((e) => e.code === 'OWNER_REQUIRED'));
  assert.equal(s.lock.acquisitions, 0);
  assert.equal(s.repository.writes, 0);
});

test('submitRegistration valida nombre, teléfono, correo y estado civil de cada propietario', () => {
  const s = setup();
  const r = s.service.submitRegistration({ operationId: OP, datos: validInput({ propietarios: [F.owner({ nombreCompleto: '', telefono: '123', correo: 'correo-invalido', estadoCivil: 'Desconocido' })] }) });
  const codes = r.errors.map((e) => e.code);
  assert.ok(codes.includes('OWNER_NAME_REQUIRED'));
  assert.ok(codes.includes('INVALID_PHONE'));
  assert.ok(codes.includes('INVALID_EMAIL'));
  assert.ok(codes.includes('INVALID_MARITAL_STATUS'));
  assert.equal(s.lock.acquisitions, 0);
});

test('submitRegistration rechaza superficies y precio negativos antes del bloqueo', () => {
  for (const field of ['terrenoM2', 'construccionM2', 'precio']) {
    const s = setup();
    const r = s.service.submitRegistration({ operationId: OP, datos: validInput({ [field]: -1 }) });
    assert.equal(r.status, 'INVALID');
    assert.ok(r.errors.some((e) => e.code === 'INVALID_NUMBER' && e.field === field));
    assert.equal(s.lock.acquisitions, 0);
    assert.equal(s.repository.writes, 0);
  }
});

test('submitRegistration rechaza moneda distinta de MXN', () => {
  const s = setup();
  const r = s.service.submitRegistration({ operationId: OP, datos: validInput({ moneda: 'USD' }) });
  assert.ok(r.errors.some((e) => e.code === 'INVALID_CURRENCY'));
  assert.equal(s.lock.acquisitions, 0);
});

test('submitRegistration acepta teléfono con exactamente 10 dígitos', () => {
  const s = setup();
  const r = s.service.submitRegistration({ operationId: OP, datos: validInput({ propietarios: [F.owner({ telefono: '2221223456' })] }) });
  assert.equal(r.ok, true);
});

test('submitRegistration rechaza prefijo, separadores y más de 10 dígitos en teléfono', () => {
  for (const telefono of ['+52 222 122 3456', '222 122 3456', '22212234567']) {
    const s = setup();
    const r = s.service.submitRegistration({ operationId: OP, datos: validInput({ propietarios: [F.owner({ telefono })] }) });
    assert.ok(r.errors.some((e) => e.code === 'INVALID_PHONE'));
    assert.equal(s.lock.acquisitions, 0);
  }
});

test('submitRegistration rechaza enlaces que son generados por la estructura documental', () => {
  const s = setup();
  const r = s.service.submitRegistration({ operationId: OP, datos: validInput({ linkComercial: 'https://example.test/comercial' }) });
  assert.ok(r.errors.some((e) => e.code === 'GENERATED_LINK_READ_ONLY' && e.field === 'linkComercial'));
  assert.equal(s.lock.acquisitions, 0);
});

// Registro y documentos

test('registro disponible crea propiedad, propietario, documentos pendientes y auditoría en una escritura', () => {
  const s = setup();
  const r = s.service.submitRegistration({ operationId: OP, datos: validInput() });
  const snapshot = s.repository.snapshot();
  assert.equal(r.status, 'CREATED');
  assert.equal(r.key, F.BASE);
  assert.equal(r.technicalState, 'REGISTRADA');
  assert.equal(r.expediente, 'Incompleto');
  assert.equal(snapshot.properties.length, 1);
  assert.equal(snapshot.properties[0].terrenoM2, 164);
  assert.equal(snapshot.properties[0].construccionM2, 176);
  assert.equal(snapshot.properties[0].precio, 3150000);
  assert.equal(snapshot.properties[0].moneda, 'MXN');
  assert.equal(snapshot.owners.length, 1);
  assert.equal(snapshot.documents.length, 9);
  assert.deepEqual(snapshot.documents.filter((d) => d.scope === 'PROPIETARIO').map((d) => d.tipo).sort(), ['CURP', 'Comprobante de domicilio', 'Identificación oficial'].sort());
  assert.deepEqual(snapshot.documents.filter((d) => d.scope === 'PROPIEDAD').map((d) => d.tipo).sort(), ['Contrato de servicio', 'Datos generales de la propiedad', 'Escrituras', 'Plano', 'Predial', 'Recibo de luz'].sort());
  assert.ok(snapshot.documents.every((d) => d.propertyId === snapshot.properties[0].id));
  assert.ok(snapshot.documents.every((d) => d.estado === 'Pendiente'));
  assert.equal(snapshot.audit.length, 1);
  assert.equal(snapshot.audit[0].evento, 'REGISTRO_CREADO');
  assert.equal(s.repository.writes, 1);
});

test('propietario casado o viudo recibe acta de matrimonio requerida', () => {
  for (const estadoCivil of ['Casado(a)', 'Viudo(a)']) {
    const s = setup();
    const r = s.service.submitRegistration({ operationId: OP, datos: validInput({ propietarios: [F.owner({ estadoCivil })] }) });
    const docs = s.repository.snapshot().documents;
    assert.equal(r.documentCount, 10);
    assert.ok(docs.some((d) => d.tipo === 'Acta de matrimonio' && d.estado === 'Pendiente'));
  }
});

test('documentos opcionales y adicionales se agregan con etiqueta', () => {
  const s = setup();
  const r = s.service.submitRegistration({ operationId: OP, datos: validInput({ propietarios: [F.owner({ documentosOpcionales: ['Acta de nacimiento'], documentosAdicionales: ['Acta de defunción'] })] }) });
  const docs = s.repository.snapshot().documents;
  assert.equal(r.documentCount, 11);
  assert.ok(docs.some((d) => d.tipo === 'Acta de nacimiento'));
  assert.ok(docs.some((d) => d.tipo === 'Documento adicional' && d.etiqueta === 'Acta de defunción'));
});

test('documento adicional sin etiqueta se rechaza antes del bloqueo', () => {
  const s = setup();
  const r = s.service.submitRegistration({ operationId: OP, datos: validInput({ propietarios: [F.owner({ documentosAdicionales: [' '] })] }) });
  assert.ok(r.errors.some((e) => e.code === 'DOCUMENT_LABEL_REQUIRED'));
  assert.equal(s.lock.acquisitions, 0);
});

test('getExpedienteStatus conserva Incompleto hasta que se verifiquen estructura y acceso a Drive', () => {
  const s = setup();
  const pending = [{ tipo: 'CURP', estado: 'Pendiente' }, { tipo: 'Identificación oficial', estado: 'Recibido' }];
  assert.equal(s.service.getExpedienteStatus(pending), 'Incompleto');
  assert.equal(s.service.getExpedienteStatus(pending.map((d) => ({ ...d, estado: 'Recibido', verified: true, driveFileId: 'drive-file-id' }))), 'Incompleto');
});

// Duplicados, idempotencia y concurrencia

test('duplicado sin autorización queda bloqueado y no consume operationId', () => {
  const s = setup({ properties: F.SCENARIOS.baseOnly() });
  const r = s.service.submitRegistration({ operationId: OP, datos: validInput() });
  assert.equal(r.status, 'DUPLICADO');
  assert.equal(r.proposedKey, `${F.BASE}-02`);
  assert.equal(s.repository.snapshot().properties.length, 1);
  assert.equal(s.repository.writes, 0);
  assert.equal(s.repository.snapshot().audit.at(-1).evento, 'DUPLICADO_DETECTADO');
});

test('duplicado autorizado asigna siguiente sufijo y conserva ID de autorización', () => {
  const s = setup({ properties: F.SCENARIOS.baseOnly(), email: F.USERS.autorizadora });
  const r = s.service.submitRegistration({ operationId: OP, datos: validInput(), autorizacion: auth([F.BASE]) });
  const p = s.repository.snapshot().properties.at(-1);
  assert.equal(r.status, 'DUPLICATE_AUTHORIZED');
  assert.equal(r.key, `${F.BASE}-02`);
  assert.ok(p.authorizationId);
  assert.equal(s.repository.snapshot().audit.at(-1).evento, 'DUPLICADO_AUTORIZADO');
});

test('motivo de autorización menor a 10 caracteres se rechaza', () => {
  const s = setup({ properties: F.SCENARIOS.baseOnly(), email: F.USERS.autorizadora });
  const r = s.service.submitRegistration({ operationId: OP, datos: validInput(), autorizacion: auth([F.BASE], { motivo: 'No' }) });
  assert.equal(r.errors[0].code, 'AUTHORIZATION_REASON_REQUIRED');
  assert.equal(s.repository.writes, 0);
});

test('usuario registrador sin permiso de autorizar no puede autorizar duplicados', () => {
  const s = setup({ properties: F.SCENARIOS.baseOnly() });
  const r = s.service.submitRegistration({ operationId: OP, datos: validInput(), autorizacion: auth([F.BASE]) });
  assert.equal(r.errors[0].code, 'PERMISO_DENEGADO');
  assert.equal(s.repository.writes, 0);
});

test('autorización desactualizada se rechaza si no reconoce todas las claves existentes', () => {
  const s = setup({ properties: F.SCENARIOS.baseAnd02(), email: F.USERS.autorizadora });
  const r = s.service.submitRegistration({ operationId: OP, datos: validInput(), autorizacion: auth([F.BASE]) });
  assert.equal(r.errors[0].code, 'AUTHORIZATION_INVALID');
  assert.equal(s.repository.writes, 0);
});

test('mismo operationId devuelve el registro previo sin crear otra fila', () => {
  const s = setup();
  const first = s.service.submitRegistration({ operationId: OP, datos: validInput() });
  const second = s.service.submitRegistration({ operationId: OP, datos: validInput() });
  assert.equal(second.status, 'REPLAYED');
  assert.equal(second.id, first.id);
  assert.equal(second.key, first.key);
  assert.equal(s.repository.snapshot().properties.length, 1);
  assert.equal(s.repository.writes, 1);
});

test('mismo operationId con otra clasificación devuelve IDEMPOTENCY_CONFLICT', () => {
  const s = setup();
  s.service.submitRegistration({ operationId: OP, datos: validInput() });
  const r = s.service.submitRegistration({ operationId: OP, datos: validInput({ zona: 'Atlixco' }) });
  assert.equal(r.errors[0].code, 'IDEMPOTENCY_CONFLICT');
  assert.equal(s.repository.snapshot().properties.length, 1);
});

test('operationId inválido se rechaza antes de tomar el bloqueo', () => {
  const s = setup();
  const r = s.service.submitRegistration({ operationId: 'no-es-uuid', datos: validInput() });
  assert.equal(r.errors[0].code, 'INVALID_OPERATION_ID');
  assert.equal(s.lock.acquisitions, 0);
});

test('timeout devuelve respuesta reintentable y no escribe', () => {
  const s = setup();
  s.lock.holdExternally();
  const r = s.service.submitRegistration({ operationId: OP, datos: validInput() });
  assert.equal(r.status, 'RETRYABLE');
  assert.equal(r.errors[0].code, 'LOCK_TIMEOUT');
  assert.equal(s.repository.writes, 0);
  s.lock.releaseExternal();
  assert.equal(s.service.submitRegistration({ operationId: OP, datos: validInput() }).status, 'CREATED');
});

test('fallo de escritura atómica no deja propiedad, propietarios, documentos ni evento de éxito', () => {
  const s = setup();
  s.repository.failNextWrite();
  const r = s.service.submitRegistration({ operationId: OP, datos: validInput() });
  const snapshot = s.repository.snapshot();
  assert.equal(r.status, 'ERROR');
  assert.equal(snapshot.properties.length, 0);
  assert.equal(snapshot.owners.length, 0);
  assert.equal(snapshot.documents.length, 0);
  assert.equal(snapshot.audit.filter((a) => a.evento === 'REGISTRO_CREADO').length, 0);
  assert.equal(s.service.submitRegistration({ operationId: OP, datos: validInput() }).status, 'CREATED');
});

test('ningún evento de auditoría contiene nombre, teléfono, correo, título o dirección', () => {
  const s = setup();
  const input = validInput();
  const owner = input.propietarios[0];
  s.service.submitRegistration({ operationId: OP, datos: input });
  const audit = JSON.stringify(s.repository.snapshot().audit);
  for (const value of [owner.nombreCompleto, owner.telefono, owner.correo, input.titulo, input.direccion]) {
    assert.equal(audit.includes(value), false);
  }
});

test('lista de claves y escritura se ejecutan dentro del bloqueo de 15 segundos', () => {
  const s = setup();
  s.service.submitRegistration({ operationId: OP, datos: validInput() });
  assert.equal(s.lock.lastTimeoutMs, 15000);
  assert.equal(s.lock.acquisitions, 1);
  assert.equal(s.lock.held, false);
});

test('tercer registro autorizado continúa la secuencia con -03', () => {
  const s = setup({ properties: F.SCENARIOS.baseAnd02(), email: F.USERS.autorizadora });
  const r = s.service.submitRegistration({ operationId: OP, datos: validInput(), autorizacion: auth([F.BASE, `${F.BASE}-02`]) });
  assert.equal(r.key, `${F.BASE}-03`);
  assert.equal(r.status, 'DUPLICATE_AUTHORIZED');
});

test('sufijo agotado rechaza el registro sin crear filas', () => {
  const s = setup({ properties: F.SCENARIOS.exhausted(), email: F.USERS.autorizadora });
  const r = s.service.submitRegistration({ operationId: OP, datos: validInput(), autorizacion: auth([F.BASE, `${F.BASE}-99`]) });
  assert.equal(r.status, 'REJECTED');
  assert.equal(r.errors[0].code, 'SUFFIX_EXHAUSTED');
  assert.equal(s.repository.snapshot().properties.length, 2);
});

test('dos solicitudes secuenciales autorizadas reciben sufijos distintos', () => {
  const s = setup({ properties: F.SCENARIOS.baseOnly(), email: F.USERS.autorizadora });
  const second = s.service.submitRegistration({ operationId: OP, datos: validInput(), autorizacion: auth([F.BASE]) });
  const third = s.service.submitRegistration({ operationId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', datos: validInput(), autorizacion: auth([F.BASE, `${F.BASE}-02`]) });
  assert.equal(second.key, `${F.BASE}-02`);
  assert.equal(third.key, `${F.BASE}-03`);
});

test('clave o zona no catalogada se rechaza sin tomar el bloqueo', () => {
  const s = setup();
  const r = s.service.submitRegistration({ operationId: OP, datos: validInput({ zona: 'Zona inventada' }) });
  assert.ok(r.errors.some((e) => e.code === 'ZONE_NOT_CATALOGED'));
  assert.equal(s.lock.acquisitions, 0);
});

test('el motivo de autorización no conserva datos personales de propietario ni de la propiedad en auditoría', () => {
  const s = setup({ properties: F.SCENARIOS.baseOnly(), email: F.USERS.autorizadora });
  const input = validInput();
  const owner = input.propietarios[0];
  const reason = `Segunda propiedad para ${owner.nombreCompleto}, ${owner.telefono}, ${owner.correo}; ${input.direccion}`;
  s.service.submitRegistration({ operationId: OP, datos: input, autorizacion: auth([F.BASE], { motivo: reason }) });
  const audit = JSON.stringify(s.repository.snapshot().audit);
  for (const value of [owner.nombreCompleto, owner.telefono, owner.correo, input.direccion, input.titulo]) {
    assert.equal(audit.includes(value), false);
  }
});
