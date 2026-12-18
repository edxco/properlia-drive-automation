// Pruebas de la migración del proyecto online a Fase 2.2:
// IntegrationTestService (solo lectura, sin pestaña Pruebas) y AuditLog (filas según RegistrySchema).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadGas } = require('../helpers/gas-loader');

const REGISTRY_ID = '1JRgm8qoNZv-BBhVn3lJw4yRJEkJPzatuxVh_siIZDmA';
const ROOT_ID = '1RdvIxLmTCLJMAgJZDeLJ3lmLCs5ugdzF';
const LESLIE = 'leslie.cabrera@kwmexico.mx';
const EDUARDO = 'eduardon.baeza@gmail.com';

function columnLetter(n) {
  let s = '';
  while (n) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

function build({ activeUser = LESLIE, props = {}, title = 'Properlia - Registro Central' } = {}) {
  const store = {
    ENV: 'PROD', ALLOWED_USER_EMAIL: LESLIE, ROOT_FOLDER_ID: ROOT_ID, REGISTRY_SHEET_ID: REGISTRY_ID,
    REGISTRAR_EMAILS: `${LESLIE}, ${EDUARDO}`, DUPLICATE_APPROVER_EMAILS: LESLIE, ...props
  };
  const schema = loadGas(['00_config/RegistrySchema.js']).RegistrySchema;
  const names = schema.sheetNames();
  const tabs = {};
  names.forEach((n) => { tabs[n] = [schema.headers(n)]; });
  const calls = { writes: [], ranges: [], logs: [] };
  const Sheets = { Spreadsheets: {
    get: () => ({ spreadsheetId: REGISTRY_ID, properties: { title },
      sheets: names.map((t, i) => ({ properties: { sheetId: i, title: t } })) }),
    batchUpdate: (body, id) => { calls.writes.push({ id, body }); return {}; },
    Values: {
      get: (_id, range) => {
        calls.ranges.push(range);
        const tab = range.match(/^'(.+)'!/)[1];
        if (/!A1:[A-Z]+1$/.test(range)) return { values: [schema.headers(tab)] };
        return { values: tabs[tab] };
      },
      append: () => { calls.writes.push({ append: true }); return {}; },
      update: () => { calls.writes.push({ update: true }); return {}; }
    }
  } };
  const Drive = { Files: {
    create: () => { calls.writes.push({ drive: true }); throw new Error('Drive no debe usarse'); },
    get: () => { throw new Error('Drive no debe usarse'); }
  } };
  const globals = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in store ? store[k] : null), setProperty: (k, v) => { store[k] = v; } }) },
    Session: { getActiveUser: () => ({ getEmail: () => activeUser }), getEffectiveUser: () => ({ getEmail: () => activeUser }), getScriptTimeZone: () => 'America/Mexico_City' },
    Utilities: { formatDate: () => '2026-12-16 14:00:00' },
    Logger: { log: (m) => calls.logs.push(String(m)) },
    Sheets, Drive, JSON, Date
  };
  const ctx = loadGas([
    '00_config/Config.js', '00_config/Constants.js', '00_config/KeyCatalog.js', '00_config/RegistrySchema.js',
    '01_utils/Clock.js', '01_utils/Errors.js', '01_utils/ScriptLock.js', '01_utils/Utils.js',
    '02_audit/AuditLog.js',
    '03_repositories/CentralRegistryRepository.js', '03_repositories/DriveRepository.js', '03_repositories/SheetRepository.js',
    '04_services/AuthorizationPolicy.js', '04_services/EnvironmentGuard.js', '04_services/EnvironmentService.js',
    '04_services/Identity.js', '04_services/IntegrationTestService.js', '04_services/PropertyKey.js',
    '04_services/RegistrationService.js', '04_services/SetupService.js',
    '05_api/Api.js', '05_api/Main.js', '05_api/WebApp.js'
  ], globals);
  return { ctx, calls, store };
}

test('carga todos los módulos en el orden de archivos de Apps Script (alfabético)', () => {
  const { ctx } = build();
  ['RegistrySchema', 'CentralRegistryRepository', 'RegistrationService', 'AuthorizationPolicy', 'ScriptLock', 'PropertyKey']
    .forEach((name) => assert.ok(ctx[name], name + ' cargado'));
});

test('runIntegrationTest pasa contra el Registro Central y no escribe nada', () => {
  const { ctx, calls } = build();
  const r = ctx.runIntegrationTest();
  assert.equal(r.passed, true, JSON.stringify(r.steps));
  assert.equal(r.total, 6);
  assert.equal(calls.writes.length, 0);
  assert.ok(!calls.ranges.some((x) => /Pruebas/.test(x)), 'no toca la pestaña Pruebas');
});

test('runIntegrationTest falla si la hoja no es el Registro Central exacto', () => {
  const { ctx, calls } = build({ title: 'Properlia - Registro' });
  const r = ctx.runIntegrationTest();
  assert.equal(r.passed, false);
  assert.match(r.steps.find((s) => !s.ok).detail, /REGISTRY_NAME_MISMATCH/);
  assert.equal(calls.writes.length, 0);
});

test('runIntegrationTest falla si REGISTRY_SHEET_ID apunta a otra hoja', () => {
  const { ctx } = build({ props: { REGISTRY_SHEET_ID: '1CLlfcdUpxUFY-EZhDzF5VDOzi_aNgdr7Q98MhEUo13M' } });
  const r = ctx.runIntegrationTest();
  assert.equal(r.passed, false);
  assert.match(r.steps.find((s) => !s.ok).detail, /REGISTRY_ID_NOT_AUTHORIZED/);
});

test('validateProductionEnvironment valida y no crea ni sobrescribe propiedades', () => {
  const { ctx, calls, store } = build();
  const r = ctx.validateProductionEnvironment();
  assert.deepEqual(Array.from(r.created), []);
  assert.equal(store.REGISTRY_SHEET_ID, REGISTRY_ID);
  assert.equal(store.ROOT_FOLDER_ID, ROOT_ID);
  assert.equal(calls.writes.length, 0);
});

test('showStatus reporta conexión OK sin consultar Drive', () => {
  const { ctx } = build();
  const s = ctx.showStatus();
  assert.equal(s.connection.ok, true, s.connection.detail);
});

test('AuditLog escribe filas con el formato de RegistrySchema en Auditoria', () => {
  const { ctx, calls } = build();
  ctx.AuditLog.record('PRUEBA', 'recurso-1', 'OK', 'detalle');
  assert.equal(calls.writes.length, 1);
  const req = calls.writes[0].body.requests[0].appendCells;
  assert.equal(req.sheetId, 3);
  const schema = ctx.RegistrySchema;
  assert.equal(req.rows[0].values.length, schema.headers('Auditoria').length);
});

test('AuditLog no escribe si la hoja no pasa la validación', () => {
  const { ctx, calls } = build({ title: 'Otra hoja' });
  ctx.AuditLog.record('PRUEBA', 'x', 'OK', '');
  assert.equal(calls.writes.length, 0);
});

test('política: Eduardo registra, solo Leslie aprueba duplicados', () => {
  const { ctx } = build();
  const p = ctx.AuthorizationPolicy.create();
  assert.equal(p.canRegister(LESLIE), true);
  assert.equal(p.canRegister(EDUARDO), true);
  assert.equal(p.canApproveDuplicate(LESLIE), true);
  assert.equal(p.canApproveDuplicate(EDUARDO), false);
  assert.equal(p.canRegister('otro@example.com'), false);
});

test('manifiesto conserva spreadsheets y no agrega Drive completo', () => {
  const m = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../src/appsscript.json'), 'utf8'));
  assert.ok(m.oauthScopes.includes('https://www.googleapis.com/auth/spreadsheets'));
  assert.ok(!m.oauthScopes.includes('https://www.googleapis.com/auth/drive'));
  assert.equal(m.webapp.executeAs, 'USER_ACCESSING');
  assert.equal(m.webapp.access, 'ANYONE');
});

test('ningún archivo de src usa la pestaña Pruebas ni appProperties para validar', () => {
  const dir = path.resolve(__dirname, '../../src');
  const files = [];
  (function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : files.push(p); } })(dir);
  for (const f of files.filter((x) => x.endsWith('.js'))) {
    const code = fs.readFileSync(f, 'utf8');
    assert.ok(!/PRUEBAS|assertBelongsToEnv|assertInsideRoot/.test(code), path.basename(f));
  }
});


test('P-08: Leslie y Eduardo tienen acceso general por sus roles', () => {
  const { ctx } = build();
  assert.equal(ctx.Identity.assertAuthorized(), LESLIE);
  const eduardo = build({ activeUser: EDUARDO });
  assert.equal(eduardo.ctx.Identity.assertAuthorized(), EDUARDO);
});

test('P-08: una cuenta fuera de ambas listas queda bloqueada', () => {
  const outsider = build({ activeUser: 'intruso@example.com' });
  assert.throws(() => outsider.ctx.Identity.assertAuthorized(), /no está autorizada/);
});

test('P-08: Leslie conserva aprobación y Eduardo solo registro', () => {
  const { ctx } = build();
  const p = ctx.AuthorizationPolicy.create();
  assert.equal(p.canRegister(LESLIE), true);
  assert.equal(p.canApproveDuplicate(LESLIE), true);
  assert.equal(p.canRegister(EDUARDO), true);
  assert.equal(p.canApproveDuplicate(EDUARDO), false);
});
