// Fase 2.2 · T6 — Adaptador real de LockService probado con dobles inyectados.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGas } = require('../helpers/gas-loader');

const ctx = loadGas(['01_utils/ScriptLock.js']);
const ScriptLock = ctx.ScriptLock;

function makeLockService(options = {}) {
  const calls = { getScriptLock: 0, tryLock: [], releaseLock: 0 };
  const lock = {
    tryLock(timeoutMs) {
      calls.tryLock.push(timeoutMs);
      if (options.tryLockError) throw options.tryLockError;
      return options.acquired !== false;
    },
    releaseLock() {
      calls.releaseLock += 1;
      if (options.releaseError) throw options.releaseError;
    }
  };
  return {
    calls,
    lock,
    service: {
      getScriptLock() {
        calls.getScriptLock += 1;
        if (options.getLockError) throw options.getLockError;
        return options.invalidLock ? {} : lock;
      }
    }
  };
}

test('usa getScriptLock y tryLock con los 15 segundos aprobados; devuelve el resultado y libera', () => {
  const fake = makeLockService();
  const adapter = ScriptLock.create({ lockService: fake.service });
  const result = adapter.withLock(15000, () => 'registro-completado');

  assert.equal(result, 'registro-completado');
  assert.equal(fake.calls.getScriptLock, 1);
  assert.deepEqual(fake.calls.tryLock, [15000]);
  assert.equal(fake.calls.releaseLock, 1);
});

test('usa 15000 ms por defecto si no se especifica timeout', () => {
  const fake = makeLockService();
  const adapter = ScriptLock.create({ lockService: fake.service });

  assert.equal(adapter.withLock(undefined, () => 42), 42);
  assert.deepEqual(fake.calls.tryLock, [ScriptLock.DEFAULT_TIMEOUT_MS]);
  assert.equal(fake.calls.releaseLock, 1);
});

test('si tryLock devuelve false lanza LOCK_TIMEOUT y no ejecuta ni libera', () => {
  const fake = makeLockService({ acquired: false });
  const adapter = ScriptLock.create({ lockService: fake.service });
  let executed = false;

  assert.throws(() => adapter.withLock(15000, () => { executed = true; }), (error) => error.code === 'LOCK_TIMEOUT');
  assert.equal(executed, false);
  assert.equal(fake.calls.releaseLock, 0);
});

test('libera el bloqueo en finally cuando el callback lanza y conserva el error original', () => {
  const fake = makeLockService();
  const adapter = ScriptLock.create({ lockService: fake.service });
  const original = Object.assign(new Error('fallo del repositorio'), { code: 'WRITE_FAILED' });

  assert.throws(() => adapter.withLock(15000, () => { throw original; }), (error) => error === original);
  assert.equal(fake.calls.releaseLock, 1);
});

test('un fallo al liberar no oculta el error original del callback', () => {
  const fake = makeLockService({ releaseError: new Error('release failed') });
  const adapter = ScriptLock.create({ lockService: fake.service });
  const original = Object.assign(new Error('callback failed'), { code: 'CALLBACK_FAILED' });

  assert.throws(() => adapter.withLock(15000, () => { throw original; }), (error) => error === original && error.releaseError.message === 'release failed');
  assert.equal(fake.calls.releaseLock, 1);
});

test('un fallo al liberar después de un callback exitoso se reporta como LOCK_RELEASE_FAILED', () => {
  const fake = makeLockService({ releaseError: new Error('release failed') });
  const adapter = ScriptLock.create({ lockService: fake.service });

  assert.throws(() => adapter.withLock(15000, () => 'ok'), (error) => error.code === 'LOCK_RELEASE_FAILED');
  assert.equal(fake.calls.releaseLock, 1);
});

test('un fallo al obtener el bloqueo se normaliza y no ejecuta el callback', () => {
  const fake = makeLockService({ getLockError: new Error('service error') });
  const adapter = ScriptLock.create({ lockService: fake.service });
  let executed = false;

  assert.throws(() => adapter.withLock(15000, () => { executed = true; }), (error) => error.code === 'LOCK_ACQUISITION_FAILED');
  assert.equal(executed, false);
  assert.equal(fake.calls.releaseLock, 0);
});

test('un fallo de tryLock se normaliza y no intenta liberar un bloqueo no adquirido', () => {
  const fake = makeLockService({ tryLockError: new Error('try failed') });
  const adapter = ScriptLock.create({ lockService: fake.service });

  assert.throws(() => adapter.withLock(15000, () => 'no'), (error) => error.code === 'LOCK_ACQUISITION_FAILED');
  assert.equal(fake.calls.releaseLock, 0);
});

test('falla de forma explícita si LockService no está disponible o su bloqueo es inválido', () => {
  assert.throws(() => ScriptLock.create({ lockService: null }).withLock(15000, () => {}), (error) => error.code === 'LOCK_SERVICE_UNAVAILABLE');
  const fake = makeLockService({ invalidLock: true });
  assert.throws(() => ScriptLock.create({ lockService: fake.service }).withLock(15000, () => {}), (error) => error.code === 'LOCK_SERVICE_INVALID');
});

test('rechaza timeout y callback inválidos antes de solicitar el bloqueo', () => {
  const fake = makeLockService();
  const adapter = ScriptLock.create({ lockService: fake.service });

  for (const timeout of [0, -1, 1.5, NaN, '15000']) {
    assert.throws(() => adapter.withLock(timeout, () => {}), (error) => error.code === 'INVALID_LOCK_TIMEOUT');
  }
  assert.throws(() => adapter.withLock(15000, null), (error) => error.code === 'INVALID_LOCK_CALLBACK');
  assert.equal(fake.calls.getScriptLock, 0);
});
