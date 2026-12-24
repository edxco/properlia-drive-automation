const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadGas } = require('../helpers/gas-loader');

const ENDPOINTS = [
  ['api_ensurePropertyFolders', 'ensure'], ['api_receiveDocument', 'receiveDocument'],
  ['api_verifyDocument', 'verifyDocument'], ['api_rejectDocument', 'rejectDocument'],
  ['api_markDocumentNotApplicable', 'markNotApplicable'], ['api_suspendProperty', 'suspend'],
  ['api_reactivateProperty', 'reactivate'], ['api_finalizeProperty', 'finalize'],
  ['api_refreshExpedienteStatus', 'expedienteStatus'], ['api_findPropertyForDocuments', 'findPropertyByKey']
];

function setup(authorized = true) {
  const calls = [];
  const service = {};
  ENDPOINTS.forEach(([, method]) => { service[method] = () => { calls.push(method); return { ok: true }; }; });
  const ctx = loadGas(['05_api/Api.js'], {
    Identity: { assertCanRegister: () => { if (!authorized) throw Object.assign(new Error('denied'), { code: 'ACCESS_DENIED' }); } },
    DocumentLifecycleFactory: { create: () => service },
    Logger: { log: () => {} }
  });
  return { ctx, calls };
}

test('cada endpoint documental delega en su operación del servicio TEST', () => {
  const s = setup();
  ENDPOINTS.forEach(([endpoint]) => assert.equal(s.ctx[endpoint]({ propertyId: 'property-1' }).ok, true));
  assert.deepEqual(s.calls, ENDPOINTS.map(([, method]) => method));
});

test('los endpoints documentales deniegan a usuarios no autorizados', () => {
  const s = setup(false);
  ENDPOINTS.forEach(([endpoint]) => assert.equal(s.ctx[endpoint]({ propertyId: 'property-1' }).code, 'ACCESS_DENIED'));
  assert.equal(s.calls.length, 0);
});

test('el cliente de la preparación documental conserva sintaxis válida', () => {
  const html = fs.readFileSync(path.resolve(__dirname, '../../src/06_ui/Client.html'), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/i);
  assert.ok(script);
  assert.doesNotThrow(() => new vm.Script(script[1], { filename: 'Client.html' }));
});
