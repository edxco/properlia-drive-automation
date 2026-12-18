const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGas } = require('../helpers/gas-loader');

const REGISTRY_ID = '1kSDc3VdZpvPh2oxdD8R8zudSGzZzhfbaSH4S6aHel0g';
const ROOT_ID = '1-KTE76Sia0kGGOb5-GxUYt4Nha49W1Xo';

function ctxWith(props, overrides = {}) {
  const store = { ...props };
  const PropertiesService = { getScriptProperties: () => ({
    getProperty: (k) => (k in store ? store[k] : null),
    setProperty: (k, v) => { store[k] = v; }
  }) };
  const schemaCtx = loadGas(['00_config/RegistrySchema.js']);
  const names = schemaCtx.RegistrySchema.sheetNames();
  const titles = names.map((title, index) => ({ properties: { sheetId: index, title } }));
  const spreadsheet = {
    spreadsheetId: REGISTRY_ID,
    properties: { title: '[TEST] Properlia - Registro Central' },
    sheets: titles
  };
  const values = {};
  names.forEach((name) => { values[`'${name}'!A1:${columnLetter(schemaCtx.RegistrySchema.headers(name).length)}1`] = [schemaCtx.RegistrySchema.headers(name)]; });
  const Sheets = { Spreadsheets: {
    get: () => overrides.spreadsheet || spreadsheet,
    Values: { get: (_id, range) => ({ values: overrides.values && range in overrides.values ? overrides.values[range] : values[range] || [] }) }
  } };
  const ctx = loadGas([
    '00_config/Constants.js', '01_utils/Errors.js', '01_utils/Utils.js',
    '00_config/Config.js', '00_config/RegistrySchema.js',
    '03_repositories/SheetRepository.js', '04_services/EnvironmentGuard.js'
  ], { PropertiesService, Sheets });
  return { ctx, store, spreadsheet, values };
}
function columnLetter(n) {
  let s = '';
  while (n) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

test('Config.getEnv rechaza PROD en este proyecto', () => {
  const { ctx } = ctxWith({ ENV: 'PROD' });
  assert.throws(() => ctx.Config.getEnv(), /ENV_INVALID/);
});

test('Config.set solo permite propiedades generadas por el setup', () => {
  const { ctx, store } = ctxWith({ ENV: 'TEST' });
  assert.throws(() => ctx.Config.set('ENV', 'PROD'), /CONFIG_READONLY/);
  ctx.Config.set('ROOT_FOLDER_ID', 'abc');
  assert.equal(store.ROOT_FOLDER_ID, 'abc');
});

test('valida Registro Central por ID, nombre, cuatro pestañas y encabezados', () => {
  const { ctx } = ctxWith({ ENV: 'TEST', ROOT_FOLDER_ID: ROOT_ID, REGISTRY_SHEET_ID: REGISTRY_ID });
  const result = ctx.EnvironmentGuard.assertRegistrySpreadsheet(REGISTRY_ID);
  assert.equal(result.properties.title, '[TEST] Properlia - Registro Central');
});

test('rechaza cualquier ID distinto al Registro Central configurado', () => {
  const { ctx } = ctxWith({ ENV: 'TEST', ROOT_FOLDER_ID: ROOT_ID, REGISTRY_SHEET_ID: REGISTRY_ID });
  assert.throws(() => ctx.EnvironmentGuard.assertRegistrySpreadsheet('otro-id'), /REGISTRY_ID_MISMATCH/);
});

test('rechaza nombre incorrecto aunque el ID sea el autorizado', () => {
  const { ctx, spreadsheet } = ctxWith({ ENV: 'TEST', ROOT_FOLDER_ID: ROOT_ID, REGISTRY_SHEET_ID: REGISTRY_ID }, {
    spreadsheet: { ...spreadsheetPlaceholder(), properties: { title: '[TEST] Properlia - Registro' } }
  });
  assert.throws(() => ctx.EnvironmentGuard.assertRegistrySpreadsheet(REGISTRY_ID), /REGISTRY_NAME_MISMATCH/);
});

function spreadsheetPlaceholder() {
  return { properties: { title: '[TEST] Properlia - Registro Central' }, sheets: [
    { properties: { title: 'Propiedades' } }, { properties: { title: 'Propietarios' } },
    { properties: { title: 'Documentos' } }, { properties: { title: 'Auditoria' } }
  ] };
}

test('rechaza pestañas adicionales o faltantes', () => {
  const bad = spreadsheetPlaceholder();
  bad.sheets = bad.sheets.slice(0, 3);
  const { ctx } = ctxWith({ ENV: 'TEST', ROOT_FOLDER_ID: ROOT_ID, REGISTRY_SHEET_ID: REGISTRY_ID }, { spreadsheet: bad });
  assert.throws(() => ctx.EnvironmentGuard.assertRegistrySpreadsheet(REGISTRY_ID), /REGISTRY_TABS_MISMATCH/);
});

test('rechaza encabezados que no coinciden con RegistrySchema', () => {
  const { ctx, values } = ctxWith({ ENV: 'TEST', ROOT_FOLDER_ID: ROOT_ID, REGISTRY_SHEET_ID: REGISTRY_ID });
  const altered = { ...values, "'Propiedades'!A1:AC1": [['ID', 'Clave'] ] };
  const { ctx: badCtx } = ctxWith({ ENV: 'TEST', ROOT_FOLDER_ID: ROOT_ID, REGISTRY_SHEET_ID: REGISTRY_ID }, { values: altered });
  assert.throws(() => badCtx.EnvironmentGuard.assertRegistrySpreadsheet(REGISTRY_ID), /REGISTRY_HEADERS_MISMATCH/);
});

test('rechaza REGISTRY_SHEET_ID fuera de la lista de recursos autorizados', () => {
  const { ctx } = ctxWith({ ENV: 'TEST', ROOT_FOLDER_ID: ROOT_ID, REGISTRY_SHEET_ID: '1CLlfcdUpxUFY-EZhDzF5VDOzi_aNgdr7Q98MhEUo13M' });
  assert.throws(() => ctx.EnvironmentGuard.assertRegistrySpreadsheet('1CLlfcdUpxUFY-EZhDzF5VDOzi_aNgdr7Q98MhEUo13M'), /REGISTRY_ID_NOT_AUTHORIZED/);
});

test('rechaza ROOT_FOLDER_ID fuera de la lista de recursos autorizados', () => {
  const { ctx } = ctxWith({ ENV: 'TEST', ROOT_FOLDER_ID: 'otra-carpeta', REGISTRY_SHEET_ID: REGISTRY_ID });
  assert.throws(() => ctx.EnvironmentGuard.assertRegistrySpreadsheet(REGISTRY_ID), /ROOT_ID_NOT_AUTHORIZED/);
});

test('rechaza si la API devuelve una hoja con otro ID', () => {
  const other = { ...spreadsheetPlaceholder(), spreadsheetId: 'otro-id' };
  const { ctx } = ctxWith({ ENV: 'TEST', ROOT_FOLDER_ID: ROOT_ID, REGISTRY_SHEET_ID: REGISTRY_ID }, { spreadsheet: other });
  assert.throws(() => ctx.EnvironmentGuard.assertRegistrySpreadsheet(REGISTRY_ID), /REGISTRY_ID_MISMATCH/);
});
