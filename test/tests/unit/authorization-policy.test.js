// Fase 2.2 · T4 — Política de permisos basada en dos listas independientes.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGas } = require('../helpers/gas-loader');

const ctx = loadGas(['00_config/Constants.js', '04_services/AuthorizationPolicy.js']);
const AuthorizationPolicy = ctx.AuthorizationPolicy;

function policy(values = {}) {
  return AuthorizationPolicy.create({
    config: { get: (key) => Object.prototype.hasOwnProperty.call(values, key) ? values[key] : null }
  });
}

test('Constants declara los nombres exactos de las dos Script Properties', () => {
  assert.equal(ctx.CONSTANTS.PROP.REGISTRAR_EMAILS, 'REGISTRAR_EMAILS');
  assert.equal(ctx.CONSTANTS.PROP.DUPLICATE_APPROVER_EMAILS, 'DUPLICATE_APPROVER_EMAILS');
  assert.ok(!ctx.CONSTANTS.WRITABLE_PROPS.includes('REGISTRAR_EMAILS'));
  assert.ok(!ctx.CONSTANTS.WRITABLE_PROPS.includes('DUPLICATE_APPROVER_EMAILS'));
});

test('listas ausentes o vacías deniegan ambos permisos', () => {
  const p = policy();
  assert.equal(p.canRegister('leslie@example.com'), false);
  assert.equal(p.canApproveDuplicate('leslie@example.com'), false);
  assert.equal(p.canAccessApp('leslie@example.com'), false);
  const empty = policy({ REGISTRAR_EMAILS: '  ', DUPLICATE_APPROVER_EMAILS: '' });
  assert.equal(empty.canRegister('leslie@example.com'), false);
  assert.equal(empty.canApproveDuplicate('leslie@example.com'), false);
});

test('canRegister reconoce correos separados por coma, punto y coma o salto de línea', () => {
  const p = policy({ REGISTRAR_EMAILS: 'uno@example.com, dos@example.com;\ntres@example.com' });
  assert.equal(p.canRegister('uno@example.com'), true);
  assert.equal(p.canRegister('dos@example.com'), true);
  assert.equal(p.canRegister('tres@example.com'), true);
  assert.equal(p.canRegister('cuatro@example.com'), false);
});

test('las comparaciones ignoran espacios exteriores y mayúsculas', () => {
  const p = policy({ REGISTRAR_EMAILS: '  Leslie@Example.com  ', DUPLICATE_APPROVER_EMAILS: 'LESLIE@example.com' });
  assert.equal(p.canRegister(' leslie@EXAMPLE.com '), true);
  assert.equal(p.canApproveDuplicate('Leslie@example.com'), true);
});

test('registrar y autorizador son roles independientes', () => {
  const p = policy({ REGISTRAR_EMAILS: 'registrador@example.com', DUPLICATE_APPROVER_EMAILS: 'leslie@example.com' });
  assert.equal(p.canAccessApp('registrador@example.com'), true);
  assert.equal(p.canAccessApp('leslie@example.com'), true);
  assert.equal(p.canRegister('registrador@example.com'), true);
  assert.equal(p.canApproveDuplicate('registrador@example.com'), false);
  assert.equal(p.canRegister('leslie@example.com'), false);
  assert.equal(p.canApproveDuplicate('leslie@example.com'), true);
  assert.equal(p.canAccessApp('otro@example.com'), false);
});

test('un usuario ausente o inválido nunca obtiene permisos', () => {
  const p = policy({ REGISTRAR_EMAILS: 'uno@example.com', DUPLICATE_APPROVER_EMAILS: 'uno@example.com' });
  for (const email of ['', null, undefined, '   ', 'no-es-correo', 'uno@']) {
    assert.equal(p.canRegister(email), false);
    assert.equal(p.canApproveDuplicate(email), false);
  }
});

test('entradas inválidas se ignoran y duplicados se normalizan', () => {
  assert.deepEqual(Array.from(AuthorizationPolicy.parseEmailList('NO-VALIDO, UNO@example.com; uno@example.com\n dos@example.com')), ['uno@example.com', 'dos@example.com']);
});

test('un error al leer Script Properties falla de forma segura', () => {
  const p = AuthorizationPolicy.create({ config: { get: () => { throw new Error('properties unavailable'); } } });
  assert.equal(p.canRegister('leslie@example.com'), false);
  assert.equal(p.canApproveDuplicate('leslie@example.com'), false);
});

test('la política consulta la configuración en cada verificación', () => {
  const store = { REGISTRAR_EMAILS: 'uno@example.com' };
  const p = AuthorizationPolicy.create({ config: { get: (key) => store[key] || null } });
  assert.equal(p.canRegister('uno@example.com'), true);
  store.REGISTRAR_EMAILS = 'dos@example.com';
  assert.equal(p.canRegister('uno@example.com'), false);
  assert.equal(p.canRegister('dos@example.com'), true);
});

test('sin adaptador de configuración no concede permisos', () => {
  const p = AuthorizationPolicy.create({ config: null });
  assert.equal(p.canRegister('leslie@example.com'), false);
  assert.equal(p.canApproveDuplicate('leslie@example.com'), false);
});
