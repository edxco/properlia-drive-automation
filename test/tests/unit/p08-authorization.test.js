// P-08 — Autorización multiusuario: identidad del servidor, roles y endpoints protegidos.
// Cubre las 10 pruebas obligatorias del diseño con Session simulado (sin servicios de Google).
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGas } = require('../helpers/gas-loader');
const F = require('../fixtures/registry.fixtures');
const { InMemoryRegistry, FakeLock, FakeClock, FakeIds } = require('../helpers/fakes');

const REGISTRY_ID = '1kSDc3VdZpvPh2oxdD8R8zudSGzZzhfbaSH4S6aHel0g';
const ROOT_ID = '1-KTE76Sia0kGGOb5-GxUYt4Nha49W1Xo';
const LESLIE = 'leslie.cabrera@kwmexico.mx';
const EDUARDO = 'eduardon.baeza@gmail.com';
const EDUARDO_YAHOO = 'eduardo.baeza@yahoo.com';
const EXTERNO = 'externo@gmail.com';
const OP = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const FILES = [
  '00_config/Config.js', '00_config/Constants.js', '00_config/KeyCatalog.js', '00_config/RegistrySchema.js',
  '01_utils/Clock.js', '01_utils/Errors.js', '01_utils/ScriptLock.js', '01_utils/Utils.js',
  '02_audit/AuditLog.js',
  '03_repositories/CentralRegistryRepository.js', '03_repositories/DriveRepository.js', '03_repositories/SheetRepository.js',
  '04_services/AuthorizationPolicy.js', '04_services/EnvironmentGuard.js', '04_services/EnvironmentService.js',
  '04_services/Identity.js', '04_services/IntegrationTestService.js', '04_services/PropertyKey.js',
  '04_services/RegistrationFactory.js', '04_services/RegistrationService.js', '04_services/SetupService.js',
  '05_api/Api.js', '05_api/Main.js', '05_api/WebApp.js'
];

/**
 * Contexto Apps Script simulado. `active` / `effective` controlan Session.
 * Un valor función se ejecuta en cada lectura (permite simular excepciones).
 */
function build({ active, effective, registry } = {}) {
  const store = {
    ENV: 'TEST', ALLOWED_USER_EMAIL: LESLIE, ROOT_FOLDER_ID: ROOT_ID, REGISTRY_SHEET_ID: REGISTRY_ID,
    REGISTRAR_EMAILS: `${LESLIE},${EDUARDO},${EDUARDO_YAHOO}`, DUPLICATE_APPROVER_EMAILS: LESLIE
  };
  const read = (v) => (typeof v === 'function' ? v() : v);
  const effectiveValue = effective === undefined ? active : effective;
  const calls = { factory: 0, requests: [], logs: [], html: [] };
  const globals = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in store ? store[k] : null), setProperty: () => { throw new Error('no debe escribir'); } }) },
    Session: {
      getActiveUser: () => ({ getEmail: () => read(active) }),
      getEffectiveUser: () => ({ getEmail: () => read(effectiveValue) }),
      getScriptTimeZone: () => 'America/Mexico_City'
    },
    Utilities: { formatDate: () => '2026-12-16 17:00:00', getUuid: () => 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' },
    Logger: { log: (m) => calls.logs.push(String(m)) },
    HtmlService: {
      createHtmlOutput: (h) => { calls.html.push(h); return { setTitle: () => ({ denied: true, html: h }) }; },
      createTemplateFromFile: () => ({ evaluate: () => ({ setTitle: () => ({ addMetaTag: () => ({ denied: false }) }) }) }),
      createHtmlOutputFromFile: () => ({ getContent: () => '' })
    },
    Sheets: { Spreadsheets: { get: () => { throw new Error('Sheets no debe usarse en estas pruebas'); } } },
    JSON, Date
  };
  const ctx = loadGas(FILES, globals);
  // Fábrica de prueba: servicio y política reales, Identity real (Session simulado), registro en memoria.
  const repo = registry || new InMemoryRegistry([]);
  ctx.RegistrationFactory = {
    create: () => {
      calls.factory++;
      const service = ctx.RegistrationService.create({
        propertyKey: ctx.PropertyKey, repository: repo, lock: new FakeLock(),
        policy: ctx.AuthorizationPolicy.create(),
        identity: { activeEmail: ctx.Identity.requireVerifiedUser },
        clock: new FakeClock(), ids: new FakeIds(500), environment: 'TEST'
      });
      return {
        previewRegistration: (d) => { calls.requests.push({ preview: d }); return service.previewRegistration(d); },
        submitRegistration: (r) => { calls.requests.push({ submit: r }); return service.submitRegistration(r); }
      };
    }
  };
  return { ctx, calls, repo };
}

function auth(overrides = {}) {
  return { baseKey: F.BASE, acknowledgedKeys: [F.BASE], motivo: 'Segunda propiedad revisada y autorizada', ...overrides };
}
function submitDuplicate(email, autorizacion = auth()) {
  const s = build({ active: email, registry: new InMemoryRegistry(F.SCENARIOS.baseOnly()) });
  const r = s.ctx.api_submitRegistration({ operationId: OP, datos: F.registrationInput(), autorizacion });
  return { ...s, r };
}

// 1–3. Los tres usuarios autorizados acceden

for (const [name, email, approver] of [['Leslie', LESLIE, true], ['Eduardo (Gmail)', EDUARDO, false], ['Eduardo (Yahoo)', EDUARDO_YAHOO, false]]) {
  test(`P-08 #1-3: ${name} accede a la Web App y recibe sus permisos reales`, () => {
    const { ctx } = build({ active: email });
    assert.equal(ctx.Identity.assertAuthorized(), email);
    assert.equal(ctx.doGet().denied, false);
    const p = ctx.api_getMyPermissions();
    assert.equal(p.error, undefined, JSON.stringify(p));
    assert.deepEqual({ ...p }, { email, canRegister: true, canApproveDuplicate: approver });
  });

  test(`P-08 #1-3: ${name} puede consultar y registrar una propiedad nueva`, () => {
    const { ctx, repo } = build({ active: email });
    const preview = ctx.api_previewRegistration(F.registrationInput());
    assert.equal(preview.status, 'DISPONIBLE', JSON.stringify(preview));
    const r = ctx.api_submitRegistration({ operationId: OP, datos: F.registrationInput() });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(repo.snapshot().properties.length, 1);
  });
}

test('P-08 #1-3: mayúsculas y espacios en el correo de sesión se normalizan', () => {
  const { ctx } = build({ active: '  Eduardo.Baeza@Yahoo.com ' });
  assert.equal(ctx.Identity.assertAuthorized(), EDUARDO_YAHOO);
});

// 4. Usuario externo

test('P-08 #4: un usuario externo es rechazado en doGet y en todos los endpoints', () => {
  const { ctx, calls } = build({ active: EXTERNO });
  assert.equal(ctx.doGet().denied, true);
  for (const fn of ['api_getStatus', 'api_runIntegrationTest', 'api_getMyPermissions', 'api_previewRegistration', 'api_submitRegistration']) {
    assert.equal(ctx[fn]({}).code, 'ACCESS_DENIED', fn);
  }
  assert.equal(calls.factory, 0);
});

test('P-08 #4: ALLOWED_USER_EMAIL no concede acceso por sí sola', () => {
  const s = build({ active: LESLIE });
  s.ctx.PropertiesService.getScriptProperties = () => ({ getProperty: (k) => ({ ENV: 'TEST', ALLOWED_USER_EMAIL: LESLIE })[k] || null });
  assert.throws(() => s.ctx.Identity.assertAuthorized(), /ACCESS_DENIED/);
});

// 5–7. Aprobación de duplicados solo para Leslie

test('P-08 #5: Leslie aprueba un duplicado y se asigna el sufijo -02', () => {
  const { r, repo } = submitDuplicate(LESLIE);
  assert.equal(r.status, 'DUPLICATE_AUTHORIZED', JSON.stringify(r));
  assert.equal(r.key, `${F.BASE}-02`);
  assert.equal(repo.snapshot().properties.length, 2);
});

for (const [name, email] of [['Eduardo (Gmail)', EDUARDO], ['Eduardo (Yahoo)', EDUARDO_YAHOO]]) {
  test(`P-08 #6-7: ${name} no puede aprobar duplicados (validación en servidor)`, () => {
    const { ctx, r, repo } = submitDuplicate(email);
    assert.equal(r.errors[0].code, 'PERMISO_DENEGADO');
    assert.equal(repo.snapshot().properties.length, 1);
    assert.equal(repo.writes, 0);
    assert.equal(repo.snapshot().audit.at(-1).evento, 'PERMISO_DENEGADO');
    assert.throws(() => ctx.Identity.assertCanApproveDuplicates(), /PERMISO_DENEGADO/);
  });

  test(`P-08 #6-7: ${name} sin autorización deja el duplicado bloqueado`, () => {
    const s = build({ active: email, registry: new InMemoryRegistry(F.SCENARIOS.baseOnly()) });
    const r = s.ctx.api_submitRegistration({ operationId: OP, datos: F.registrationInput() });
    assert.equal(r.status, 'DUPLICADO');
    assert.equal(s.repo.snapshot().properties.length, 1);
  });
}

// 8. Identidad vacía o no verificable

const UNVERIFIABLE = [
  ['cadena vacía', { active: '' }],
  ['null', { active: null }],
  ['getEmail lanza excepción', { active: () => { throw new Error('policy'); } }],
  ['texto que no es correo', { active: 'leslie' }],
  ['activo distinto de efectivo (Web App como otra cuenta)', { active: EDUARDO, effective: LESLIE }],
  ['efectivo vacío con activo autorizado', { active: LESLIE, effective: '' }]
];
for (const [label, opts] of UNVERIFIABLE) {
  test(`P-08 #8: identidad no verificable (${label}) → acceso denegado`, () => {
    const { ctx, calls } = build(opts);
    assert.throws(() => ctx.Identity.requireVerifiedUser(), /IDENTITY_UNVERIFIED/);
    assert.equal(ctx.doGet().denied, true);
    for (const fn of ['api_getStatus', 'api_getMyPermissions', 'api_previewRegistration', 'api_submitRegistration']) {
      assert.equal(ctx[fn]({}).code, 'IDENTITY_UNVERIFIED', fn);
    }
    assert.equal(calls.factory, 0);
  });
}

test('P-08 #8: el mensaje al usuario no revela si falló la identidad o la autorización', () => {
  const a = build({ active: '' }).ctx.api_getMyPermissions();
  const b = build({ active: EXTERNO }).ctx.api_getMyPermissions();
  assert.equal(a.error.replace(/\[\w+\] /, ''), b.error.replace(/\[\w+\] /, ''));
});

// 9. Manipulación del correo desde el cliente

test('P-08 #9: Eduardo no puede suplantar a Leslie con autorizacion.by ni campos extra', () => {
  const { r, calls, repo } = submitDuplicate(EDUARDO, auth({ by: LESLIE, email: LESLIE, usuario: LESLIE }));
  assert.equal(r.errors[0].code, 'PERMISO_DENEGADO');
  assert.equal(repo.snapshot().properties.length, 1);
  const sent = calls.requests.at(-1).submit;
  assert.deepEqual(Object.keys(sent.autorizacion).sort(), ['acknowledgedKeys', 'baseKey', 'motivo']);
});

test('P-08 #9: campos de identidad en la raíz de la solicitud se descartan', () => {
  const { ctx, calls } = build({ active: EDUARDO_YAHOO });
  const r = ctx.api_submitRegistration({ operationId: OP, datos: F.registrationInput(), email: LESLIE, user: LESLIE, identity: LESLIE });
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(calls.requests.at(-1).submit).sort(), ['datos', 'operationId']);
  assert.equal(ctx.api_getMyPermissions(LESLIE).email, EDUARDO_YAHOO);
});

test('P-08 #9: Leslie con autorizacion.by ajeno sigue aprobando como ella misma', () => {
  const { r, repo } = submitDuplicate(LESLIE, auth({ by: EDUARDO }));
  assert.equal(r.status, 'DUPLICATE_AUTHORIZED');
  assert.equal(repo.snapshot().properties.at(-1).authorizationId ? true : false, true);
});

// 10. Acceso directo a endpoints protegidos

// Funciones globales sin "_" final = invocables con google.script.run desde el navegador.
const PUBLIC_ALLOWLIST = ['ProperliaError', 'doGet', 'api_getStatus', 'api_runIntegrationTest', 'api_getMyPermissions',
  'api_previewRegistration', 'api_submitRegistration', 'api_ensurePropertyFolders', 'api_findPropertyForDocuments',
  'api_receiveDocument', 'api_verifyDocument', 'api_rejectDocument', 'api_markDocumentNotApplicable',
  'api_suspendProperty', 'api_reactivateProperty', 'api_finalizeProperty', 'api_refreshExpedienteStatus',
  'setupTestEnvironment', 'runIntegrationTest', 'showStatus'];
// Atajos puros de PropertyKey (especificación T3): no leen sesión, propiedades ni hojas.
const PURE_ALLOWLIST = ['generatePropertyKey', 'validatePropertyKey', 'resolveDuplicate'];

test('P-08 #10: solo las funciones permitidas quedan expuestas a google.script.run', () => {
  const { ctx } = build({ active: LESLIE });
  const exposed = Object.keys(ctx).filter((k) => typeof ctx[k] === 'function' && !k.endsWith('_')
    && !['JSON', 'Date'].includes(k));
  assert.deepEqual(exposed.sort(), PUBLIC_ALLOWLIST.concat(PURE_ALLOWLIST).sort());
});

for (const [label, active] of [['externo', EXTERNO], ['identidad vacía', '']]) {
  test(`P-08 #10: llamada directa a cada función expuesta con ${label} no ejecuta nada`, () => {
    const { ctx, calls } = build({ active });
    for (const fn of PUBLIC_ALLOWLIST.filter((f) => !['ProperliaError', 'doGet'].includes(f))) {
      let out;
      try { out = ctx[fn]({ operationId: OP, datos: F.registrationInput() }); } catch (e) { out = e; }
      const code = out && (out.code || (out.steps && !out.passed && 'STEP_FAILED'));
      assert.ok(['ACCESS_DENIED', 'IDENTITY_UNVERIFIED', 'STEP_FAILED'].includes(code), `${fn}: ${JSON.stringify(out)}`);
      if (out && out.steps) assert.equal(out.steps.length, 1, `${fn} se detiene en el primer paso`);
    }
    assert.equal(ctx.doGet().denied, true);
    assert.equal(calls.factory, 0);
  });
}

test('P-08 #10: los atajos puros de PropertyKey no acceden a sesión, propiedades ni hojas', () => {
  const { ctx } = build({ active: EXTERNO });
  const touched = [];
  const trap = (name) => new Proxy({}, { get: () => { touched.push(name); throw new Error(name); } });
  ctx.Session = trap('Session'); ctx.PropertiesService = trap('PropertiesService'); ctx.Sheets = trap('Sheets');
  ctx.generatePropertyKey(F.registrationInput());
  ctx.validatePropertyKey(F.BASE);
  ctx.resolveDuplicate(F.BASE, [], null);
  assert.deepEqual(touched, []);
});

test('P-08 #10: ProperliaError invocado sin new no contamina el objeto global', () => {
  const { ctx } = build({ active: LESLIE });
  const e = ctx.ProperliaError('X', 'y');
  assert.equal(e.code, 'X');
  assert.equal(ctx.code, undefined);
});

test('P-08: Config.snapshot ya no expone ALLOWED_USER_EMAIL', () => {
  const { ctx } = build({ active: LESLIE });
  assert.equal('allowedUser' in ctx.Config.snapshot(), false);
});
