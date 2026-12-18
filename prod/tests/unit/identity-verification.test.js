// P-08 · Ajuste final: la identidad solo es válida si el correo activo y el efectivo
// existen, coinciden y pertenecen a REGISTRAR_EMAILS. Solo Leslie aprueba duplicados.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGas } = require('../helpers/gas-loader');

const LESLIE = 'leslie.cabrera@kwmexico.mx';
const EDUARDO = 'eduardon.baeza@gmail.com';
const EDUARDO_YAHOO = 'eduardo.baeza@yahoo.com';
const EXTERNO = 'externo@gmail.com';

// Mismos valores que Script Properties de TEST (config/script-properties.test.example.json).
const PROPS = {
  ENV: 'PROD',
  ALLOWED_USER_EMAIL: LESLIE,
  REGISTRAR_EMAILS: `${LESLIE},${EDUARDO},${EDUARDO_YAHOO}`,
  DUPLICATE_APPROVER_EMAILS: LESLIE
};

function identity(active, effective, props = {}) {
  const store = { ...PROPS, ...props };
  const ctx = loadGas([
    '00_config/Config.js', '00_config/Constants.js', '01_utils/Errors.js', '01_utils/Utils.js',
    '04_services/AuthorizationPolicy.js', '04_services/Identity.js'
  ], {
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in store ? store[k] : null) }) },
    Session: {
      getActiveUser: () => ({ getEmail: () => active }),
      getEffectiveUser: () => ({ getEmail: () => effective })
    }
  });
  return ctx.Identity;
}

const code = (fn) => { try { fn(); return 'OK'; } catch (e) { return e.code; } };

// 1–3. Identidad no verificable

test('1. identidad activa vacía: acceso denegado', () => {
  const id = identity('', LESLIE);
  assert.equal(code(() => id.requireVerifiedUser()), 'IDENTITY_UNVERIFIED');
  assert.equal(code(() => id.assertAuthorized()), 'IDENTITY_UNVERIFIED');
});

test('2. identidad efectiva vacía: acceso denegado aunque el activo esté autorizado', () => {
  for (const effective of ['', null, undefined]) {
    const id = identity(LESLIE, effective);
    assert.equal(code(() => id.assertAuthorized()), 'IDENTITY_UNVERIFIED', String(effective));
  }
});

test('2b. getEffectiveUser que lanza excepción: acceso denegado', () => {
  const store = { ...PROPS };
  const ctx = loadGas([
    '00_config/Config.js', '00_config/Constants.js', '01_utils/Errors.js', '01_utils/Utils.js',
    '04_services/AuthorizationPolicy.js', '04_services/Identity.js'
  ], {
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => store[k] || null }) },
    Session: { getActiveUser: () => ({ getEmail: () => LESLIE }), getEffectiveUser: () => { throw new Error('policy'); } }
  });
  assert.equal(code(() => ctx.Identity.assertAuthorized()), 'IDENTITY_UNVERIFIED');
});

test('3. identidad activa y efectiva diferentes: acceso denegado', () => {
  // Ambos autorizados por separado: la discrepancia basta para negar.
  assert.equal(code(() => identity(EDUARDO, LESLIE).assertAuthorized()), 'IDENTITY_UNVERIFIED');
  assert.equal(code(() => identity(LESLIE, EDUARDO).assertAuthorized()), 'IDENTITY_UNVERIFIED');
  assert.equal(code(() => identity(EXTERNO, LESLIE).assertAuthorized()), 'IDENTITY_UNVERIFIED');
});

test('3b. activo y efectivo iguales salvo mayúsculas y espacios se consideran la misma cuenta', () => {
  assert.equal(identity(' Leslie.Cabrera@KWMexico.mx ', LESLIE).assertAuthorized(), LESLIE);
});

// 4–6. Usuarios autorizados

for (const [n, name, email] of [[4, 'Leslie', LESLIE], [5, 'Eduardo Baeza', EDUARDO], [6, 'Eduardo Baeza (Yahoo)', EDUARDO_YAHOO]]) {
  test(`${n}. identidad válida de ${name}: acceso permitido`, () => {
    const id = identity(email, email);
    assert.equal(id.requireVerifiedUser(), email);
    assert.equal(id.assertAuthorized(), email);
    assert.equal(id.assertCanRegister(), email);
  });
}

// 7. Usuario externo

test('7. usuario externo con identidad verificada: acceso denegado', () => {
  const id = identity(EXTERNO, EXTERNO);
  assert.equal(id.requireVerifiedUser(), EXTERNO); // la identidad es real…
  assert.equal(code(() => id.assertAuthorized()), 'ACCESS_DENIED'); // …pero no está autorizada
  assert.equal(code(() => id.assertCanApproveDuplicates()), 'ACCESS_DENIED');
});

test('7b. estar solo en DUPLICATE_APPROVER_EMAILS o en ALLOWED_USER_EMAIL no da acceso', () => {
  const props = { REGISTRAR_EMAILS: EDUARDO, DUPLICATE_APPROVER_EMAILS: LESLIE, ALLOWED_USER_EMAIL: LESLIE };
  assert.equal(code(() => identity(LESLIE, LESLIE, props).assertAuthorized()), 'ACCESS_DENIED');
});

test('7c. ALLOWED_USER_EMAIL distinta no bloquea a los registradores P-08', () => {
  for (const email of [LESLIE, EDUARDO, EDUARDO_YAHOO]) {
    assert.equal(identity(email, email, { ALLOWED_USER_EMAIL: 'otra@example.com' }).assertAuthorized(), email);
  }
});

// 8. Aprobación de duplicados

test('8. solo Leslie puede aprobar duplicados', () => {
  assert.equal(identity(LESLIE, LESLIE).assertCanApproveDuplicates(), LESLIE);
  assert.equal(code(() => identity(EDUARDO, EDUARDO).assertCanApproveDuplicates()), 'PERMISO_DENEGADO');
  assert.equal(code(() => identity(EDUARDO_YAHOO, EDUARDO_YAHOO).assertCanApproveDuplicates()), 'PERMISO_DENEGADO');
  assert.equal(code(() => identity(LESLIE, '').assertCanApproveDuplicates()), 'IDENTITY_UNVERIFIED');
});
