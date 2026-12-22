const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGas } = require('../helpers/gas-loader');

function setup(matches = []) {
  const calls = { list: [], create: [], media: [] };
  const ctx = loadGas(['00_config/Constants.js', '03_repositories/DriveRepository.js'], {
    Drive: { Files: {
      list: (request) => { calls.list.push(request); return { files: matches }; },
      create: (resource, media, options) => { calls.create.push(resource); calls.media.push({ media, options }); return { id: 'drive-created-id', webViewLink: 'https://drive.test/file/drive-created-id' }; },
      get: () => ({ id: 'drive-existing-id', trashed: false })
    } }
  });
  return { drive: ctx.DriveRepository, calls };
}

const spec = { name: 'PR-LV-CASA-CHL', parentId: 'authorized-test-root', role: 'PROPERTY_ROOT', propertyId: '11111111-1111-4111-8111-111111111111', env: 'TEST' };

test('ensureFolder busca por padre, entorno, propiedad y rol antes de crear', () => {
  const s = setup();
  assert.equal(s.drive.ensureFolder(spec), 'drive-created-id');
  assert.equal(s.calls.list.length, 1);
  assert.match(s.calls.list[0].q, /'authorized-test-root' in parents/);
  assert.equal(s.calls.create.length, 1);
  assert.equal(s.calls.create[0].appProperties.properliaEnv, 'TEST');
  assert.equal(s.calls.create[0].appProperties.properliaPropertyId, spec.propertyId);
  assert.equal(s.calls.create[0].appProperties.properliaFolderRole, spec.role);
});

test('ensureFolder reutiliza una coincidencia y rechaza duplicados', () => {
  const tags = { properliaApp: 'properlia', properliaEnv: 'TEST', properliaPropertyId: spec.propertyId, properliaFolderRole: spec.role };
  const existing = setup([{ id: 'existing-folder', appProperties: tags }]);
  assert.equal(existing.drive.ensureFolder(spec), 'existing-folder');
  assert.equal(existing.calls.create.length, 0);
  const duplicate = setup([{ id: 'folder-a' }, { id: 'folder-b' }]);
  assert.throws(() => duplicate.drive.ensureFolder(spec), { code: 'DUPLICATE_FOLDER_MATCH' });
  assert.equal(duplicate.calls.create.length, 0);
  const unmanaged = setup([{ id: 'manual-folder', appProperties: {} }]);
  assert.throws(() => unmanaged.drive.ensureFolder(spec), { code: 'UNMANAGED_FOLDER_CONFLICT' });
  assert.equal(unmanaged.calls.create.length, 0);
});

test('ensureFolder rechaza especificaciones fuera de TEST antes de llamar a Drive', () => {
  const s = setup();
  assert.throws(() => s.drive.ensureFolder({ ...spec, env: 'PROD' }), { code: 'INVALID_FOLDER_SPEC' });
  assert.equal(s.calls.list.length, 0);
});

test('crea documentos con metadatos de idempotencia dentro de la carpeta TEST recibida', () => {
  const s = setup();
  const blob = { getContentType: () => 'application/pdf' };
  const file = s.drive.createPropertyDocument({ name: 'PR-LV-CASA-CHL - Predial - predial.pdf',
    parentId: 'juridico-folder-id', propertyId: spec.propertyId, documentId: '22222222-2222-4222-8222-222222222222',
    operationId: '33333333-3333-4333-8333-333333333333', env: 'TEST' }, blob);
  assert.equal(file.id, 'drive-created-id');
  assert.equal(s.calls.create[0].parents[0], 'juridico-folder-id');
  assert.equal(s.calls.create[0].appProperties.properliaEnv, 'TEST');
  assert.equal(s.calls.create[0].appProperties.properliaDocumentId, '22222222-2222-4222-8222-222222222222');
  assert.equal(s.calls.create[0].appProperties.properliaOperationId, '33333333-3333-4333-8333-333333333333');
  assert.equal(s.calls.media[0].media, blob);
});

test('busca un archivo parcial por documento y operationId sin confundir versiones', () => {
  const tags = { properliaApp: 'properlia', properliaEnv: 'TEST', properliaPropertyId: spec.propertyId,
    properliaDocumentId: '22222222-2222-4222-8222-222222222222', properliaOperationId: '33333333-3333-4333-8333-333333333333' };
  const file = { id: 'existing-file', parents: ['juridico-folder-id'], appProperties: tags };
  const s = setup([file]);
  const found = s.drive.findPropertyDocument(spec.propertyId, tags.properliaDocumentId, 'juridico-folder-id', tags.properliaOperationId);
  assert.equal(found.id, 'existing-file');
  assert.match(s.calls.list[0].q, /properliaOperationId/);
});
