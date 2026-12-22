const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadGas } = require('../helpers/gas-loader');

function setup(authorized = true) {
  const calls = [];
  const service = {
    findPropertyByKey: (key) => { calls.push(['find', key]); return { found: true, property: { id: 'property-1', key } }; },
    ensure: (...args) => { calls.push(['ensure', ...args]); return { ok: true, status: 'READY' }; },
    ensureOptionalFolder: (...args) => { calls.push(['optional', ...args]); return { ok: true, status: 'READY' }; },
    expedienteStatus: (...args) => { calls.push(['status', ...args]); return { expediente: 'Incompleto' }; }
  };
  const ctx = loadGas(['05_api/Api.js'], {
    Identity: { assertCanRegister: () => { if (!authorized) throw Object.assign(new Error('denied'), { code: 'ACCESS_DENIED' }); } },
    DocumentLifecycleFactory: { create: () => service },
    Logger: { log: () => {} }
  });
  return { ctx, calls };
}

test('endpoints documentales delegan con datos permitidos al servicio TEST', () => {
  const s = setup();
  assert.equal(s.ctx.api_findPropertyForDocuments('PR-LV-CASA-CHL').property.key, 'PR-LV-CASA-CHL');
  assert.equal(s.ctx.api_ensurePropertyFolders({ propertyId: 'property-1', operationId: 'op-1' }).status, 'READY');
  assert.equal(s.ctx.api_ensurePropertySubfolder({ propertyId: 'property-1', role: 'VIDEOS', operationId: 'op-2' }).status, 'READY');
  assert.equal(s.ctx.api_refreshExpedienteStatus({ propertyId: 'property-1' }).expediente, 'Incompleto');
  assert.deepEqual(s.calls, [
    ['find', 'PR-LV-CASA-CHL'],
    ['ensure', 'property-1', 'op-1'],
    ['optional', 'property-1', 'VIDEOS', 'op-2'],
    ['status', 'property-1']
  ]);
});

test('endpoints documentales deniegan la acción si el usuario no está autorizado', () => {
  const s = setup(false);
  assert.equal(s.ctx.api_findPropertyForDocuments('PR-LV-CASA-CHL').code, 'ACCESS_DENIED');
  assert.equal(s.ctx.api_ensurePropertyFolders({ propertyId: 'property-1' }).code, 'ACCESS_DENIED');
  assert.equal(s.calls.length, 0);
});

test('el cliente de la preparación documental conserva sintaxis válida', () => {
  const html = fs.readFileSync(path.resolve(__dirname, '../../src/06_ui/Client.html'), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/i);
  assert.ok(script);
  assert.doesNotThrow(() => new vm.Script(script[1], { filename: 'Client.html' }));
});
