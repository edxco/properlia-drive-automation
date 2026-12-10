// Fase 2.2 · T1 — Los dobles en memoria y los datos ficticios se comportan como el diseño espera.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGas } = require('../helpers/gas-loader');
const F = require('../fixtures/registry.fixtures');
const { InMemoryRegistry, FakeLock, FakeClock, FakeIds, FakePolicy, findPersonalData } = require('../helpers/fakes');

const PK = loadGas(['00_config/KeyCatalog.js', '04_services/PropertyKey.js']);

// ---------- Repositorio en memoria ----------

test('findByBaseKey devuelve solo la combinación pedida', () => {
  const repo = new InMemoryRegistry([...F.SCENARIOS.withGap(), ...F.SCENARIOS.otherCombinations()]);
  const keys = repo.findByBaseKey(F.BASE).map((p) => p.key).sort();
  assert.deepEqual(keys, [F.BASE, `${F.BASE}-02`, `${F.BASE}-03`, `${F.BASE}-05`]);
  assert.equal(repo.findByBaseKey('KW-LV-CASA-ATL').length, 1);
  assert.equal(repo.findByBaseKey('PR-LV-DEP-LMS').length, 0);
});

test('incluye claves históricas sin Clave base cuando su clave coincide con la combinación', () => {
  const repo = new InMemoryRegistry(F.SCENARIOS.historical());
  const keys = repo.findByBaseKey(F.BASE).map((p) => p.key).sort();
  assert.deepEqual(keys, [F.BASE, `${F.BASE}-01`]);
  // Las irregulares no se interpretan, pero siguen visibles en el listado completo.
  assert.ok(repo.listKeys().includes('kw-lv-casa-zav'));
  assert.ok(repo.listKeys().includes('KW-LV-CASA-ZAV 2'));
});

test('busca por ID interno y por operationId', () => {
  const rows = F.SCENARIOS.baseOnly();
  const repo = new InMemoryRegistry(rows);
  assert.equal(repo.findById(rows[0].id).key, F.BASE);
  assert.equal(repo.findByOperationId(rows[0].operationId).key, F.BASE);
  assert.equal(repo.findById('no-existe'), null);
  assert.equal(repo.findByOperationId('no-existe'), null);
});

test('las lecturas devuelven copias: modificarlas no altera el registro', () => {
  const repo = new InMemoryRegistry(F.SCENARIOS.baseOnly());
  const fila = repo.findByBaseKey(F.BASE)[0];
  fila.key = 'ALTERADA';
  assert.equal(repo.findByBaseKey(F.BASE)[0].key, F.BASE);
});

test('insertWithAudit escribe propiedad, propietarios, documentos y auditoría juntos', () => {
  const repo = new InMemoryRegistry();
  const property = F.propertyRecord(F.BASE);
  repo.insertWithAudit({
    property,
    owners: [{ id: 'o1', propertyId: property.id }],
    documents: [{ id: 'd1', ownerId: 'o1' }, { id: 'd2', ownerId: 'o1' }],
    audit: [{ evento: 'REGISTRO_CREADO', clave: F.BASE }]
  });
  const s = repo.snapshot();
  assert.equal(s.properties.length, 1);
  assert.equal(s.owners.length, 1);
  assert.equal(s.documents.length, 2);
  assert.equal(s.audit.length, 1);
  assert.equal(repo.writes, 1);
});

test('una escritura fallida no deja nada escrito y la siguiente funciona', () => {
  const repo = new InMemoryRegistry();
  repo.failNextWrite();
  const payload = { property: F.propertyRecord(F.BASE), owners: [{ id: 'o1' }], audit: [{ evento: 'X' }] };
  assert.throws(() => repo.insertWithAudit(payload), /WRITE_FAILED/);
  const s = repo.snapshot();
  assert.equal(s.properties.length + s.owners.length + s.audit.length, 0);
  repo.insertWithAudit(payload);
  assert.equal(repo.snapshot().properties.length, 1);
});

test('rechaza escribir una clave que ya existe (última defensa ante duplicados)', () => {
  const repo = new InMemoryRegistry(F.SCENARIOS.baseOnly());
  assert.throws(() => repo.insertWithAudit({ property: F.propertyRecord(F.BASE) }), /KEY_ALREADY_EXISTS/);
});

test('el gancho de lectura corre una sola vez (para intercalar otra solicitud)', () => {
  const repo = new InMemoryRegistry();
  let veces = 0;
  repo.onRead(() => { veces += 1; });
  repo.findByBaseKey(F.BASE);
  repo.findByBaseKey(F.BASE);
  assert.equal(veces, 1);
  assert.equal(repo.reads, 2);
});

// ---------- Bloqueo ----------

test('el bloqueo ejecuta la función y se libera siempre, aun con error', () => {
  const lock = new FakeLock();
  assert.equal(lock.withLock(15000, () => 'ok'), 'ok');
  assert.throws(() => lock.withLock(15000, () => { throw new Error('falla'); }), /falla/);
  assert.equal(lock.held, false);
  assert.equal(lock.acquisitions, 2);
  assert.equal(lock.lastTimeoutMs, 15000);
});

test('si otra ejecución tiene el bloqueo: LOCK_TIMEOUT sin ejecutar la función', () => {
  const lock = new FakeLock();
  lock.holdExternally();
  let ejecutada = false;
  assert.throws(() => lock.withLock(15000, () => { ejecutada = true; }), (e) => e.code === 'LOCK_TIMEOUT');
  assert.equal(ejecutada, false);
  assert.equal(lock.timeouts, 1);
  lock.releaseExternal();
  assert.equal(lock.withLock(15000, () => 'ok'), 'ok');
});

test('una segunda solicitud dentro del bloqueo recibe LOCK_TIMEOUT (simulación de simultaneidad)', () => {
  const lock = new FakeLock();
  let interna = null;
  lock.withLock(15000, () => {
    try { lock.withLock(15000, () => 'no debe correr'); } catch (e) { interna = e.code; }
  });
  assert.equal(interna, 'LOCK_TIMEOUT');
  assert.equal(lock.held, false);
});

// ---------- Reloj, IDs y permisos ----------

test('reloj e IDs deterministas', () => {
  const clock = new FakeClock('2026-12-09T10:00:00.000Z');
  assert.equal(clock.now(), '2026-12-09T10:00:00.000Z');
  assert.equal(clock.now(), '2026-12-09T10:00:01.000Z');
  const ids = new FakeIds();
  const a = ids.newId(), b = ids.newId();
  assert.notEqual(a, b);
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('política: registran los 4 de la lista; solo la autorizadora aprueba duplicados', () => {
  const policy = new FakePolicy(F.POLICY);
  for (const u of F.POLICY.registrars) assert.ok(policy.canRegister(u), u);
  assert.ok(policy.canRegister('  REGISTRADOR.KW@EXAMPLE.COM '));
  assert.ok(!policy.canRegister(F.USERS.ajeno));
  assert.ok(!policy.canRegister(''));
  assert.ok(!policy.canRegister(undefined));
  assert.ok(policy.canApproveDuplicate(F.USERS.autorizadora));
  assert.ok(!policy.canApproveDuplicate(F.USERS.registrador));
});

// ---------- Datos ficticios ----------

test('los datos ficticios usan solo example.com y teléfonos 555', () => {
  const input = F.registrationInput({ propietarios: [F.owner(), F.owner()] });
  const correos = [...Object.values(F.USERS), ...input.propietarios.map((o) => o.correo)];
  for (const c of correos) assert.match(c, /@example\.com$/, c);
  for (const o of input.propietarios) assert.match(o.telefono, /^555\d{7}$/);
});

test('la entrada ficticia genera la clave base esperada con PropertyKey', () => {
  const r = PK.generatePropertyKey(F.registrationInput());
  assert.equal(r.ok, true);
  assert.equal(r.key, F.BASE);
});

test('las claves estándar de los escenarios son válidas; las históricas se detectan', () => {
  for (const name of ['baseOnly', 'baseAnd02', 'withGap', 'exhausted', 'otherCombinations']) {
    for (const p of F.SCENARIOS[name]()) assert.equal(PK.validatePropertyKey(p.key).ok, true, `${name}: ${p.key}`);
  }
  const invalidas = F.SCENARIOS.historical().filter((p) => !PK.validatePropertyKey(p.key).ok).map((p) => p.key);
  assert.deepEqual(invalidas.sort(), [`${F.BASE}-01`, 'KW-LV-CASA-ZAV 2', 'kw-lv-casa-zav'].sort());
});

test('los escenarios cumplen la regla de sufijos al pasar por resolveDuplicate', () => {
  const next = (rows) => {
    const keys = rows.map((p) => p.key);
    return PK.resolveDuplicate(F.BASE, keys, F.authorization(keys)).key;
  };
  assert.equal(PK.resolveDuplicate(F.BASE, []).key, F.BASE);
  assert.equal(next(F.SCENARIOS.baseOnly()), `${F.BASE}-02`);
  assert.equal(next(F.SCENARIOS.baseAnd02()), `${F.BASE}-03`);
  assert.equal(next(F.SCENARIOS.withGap()), `${F.BASE}-06`);
  assert.equal(next(F.SCENARIOS.exhausted()), null);
});

test('findPersonalData detecta nombre, teléfono o correo de un propietario', () => {
  const o = F.owner();
  assert.deepEqual(findPersonalData({ evento: 'REGISTRO_CREADO', clave: F.BASE }, [o]), []);
  assert.equal(findPersonalData({ detalle: `contacto ${o.correo}` }, [o]).length, 1);
  assert.equal(findPersonalData([o.nombreCompleto, o.telefono], [o]).length, 2);
});
