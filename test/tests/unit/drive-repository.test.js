const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGas } = require('../helpers/gas-loader');

function setup(matches = [], options = {}) {
  const calls = { list: [], create: [], media: [], update: [] };
  const ctx = loadGas(['00_config/Constants.js', '03_repositories/DriveRepository.js'], {
    Drive: { Files: {
      list: (request) => {
        calls.list.push(request);
        const byName = request.q.indexOf("name = '") === 0;
        return { files: byName ? (options.sameName || []) : matches };
      },
      create: (resource, media, opts) => { calls.create.push(resource); calls.media.push({ media, options: opts }); return { id: 'drive-created-id', webViewLink: 'https://drive.test/file/drive-created-id' }; },
      get: () => options.meta || { id: 'drive-existing-id', trashed: false },
      update: (resource, id, media, opts) => { calls.update.push({ resource, id, opts }); return { id }; }
    } }
  });
  return { drive: ctx.DriveRepository, calls };
}

const spec = { name: 'PR-LV-CASA-CHL', parentId: 'authorized-test-root', role: 'EXP_COMERCIAL', propertyId: '11111111-1111-4111-8111-111111111111', operationId: '33333333-3333-4333-8333-333333333333', env: 'TEST' };

test('ensureFolder busca por marcadores y crea con operationId', () => {
  const s = setup();
  assert.equal(s.drive.ensureFolder(spec), 'drive-created-id');
  assert.match(s.calls.list[0].q, /properliaPropertyId/);
  assert.match(s.calls.list[0].q, /properliaFolderRole/);
  assert.doesNotMatch(s.calls.list[0].q, /name = /);
  assert.equal(s.calls.create[0].parents[0], 'authorized-test-root');
  assert.equal(s.calls.create[0].appProperties.properliaEnv, 'TEST');
  assert.equal(s.calls.create[0].appProperties.properliaFolderRole, spec.role);
  assert.equal(s.calls.create[0].appProperties.properliaOperationId, spec.operationId);
});

test('ensureFolder reutiliza una coincidencia y bloquea duplicados, padres ajenos y carpetas no gestionadas', () => {
  const existing = setup([{ id: 'existing-folder', parents: [spec.parentId] }]);
  assert.equal(existing.drive.ensureFolder(spec), 'existing-folder');
  assert.equal(existing.calls.create.length, 0);
  const duplicate = setup([{ id: 'folder-a' }, { id: 'folder-b' }]);
  assert.throws(() => duplicate.drive.ensureFolder(spec), { code: 'DUPLICATE_FOLDER_MATCH' });
  const moved = setup([{ id: 'moved', parents: ['other-parent'] }]);
  assert.throws(() => moved.drive.ensureFolder(spec), { code: 'FOLDER_PARENT_MISMATCH' });
  const unmanaged = setup([], { sameName: [{ id: 'manual-folder' }] });
  assert.throws(() => unmanaged.drive.ensureFolder(spec), { code: 'UNMANAGED_FOLDER_CONFLICT' });
  [duplicate, moved, unmanaged].forEach((s) => assert.equal(s.calls.create.length, 0));
});

test('ensureFolder rechaza especificaciones fuera de TEST antes de llamar a Drive', () => {
  const s = setup();
  assert.throws(() => s.drive.ensureFolder({ ...spec, env: 'PROD' }), { code: 'INVALID_FOLDER_SPEC' });
  assert.equal(s.calls.list.length, 0);
});

const move = { folderId: 'folder-to-move', fromParentId: 'from-id', toParentId: 'to-id', name: 'COMERCIAL', propertyId: spec.propertyId, env: 'TEST' };
const meta = (extra) => ({ id: 'folder-to-move', name: 'PR-LV-CASA-CHL', mimeType: 'application/vnd.google-apps.folder', parents: ['from-id'],
  appProperties: { properliaApp: 'properlia', properliaEnv: 'TEST', properliaPropertyId: spec.propertyId }, ...extra });

test('moveFolder mueve y renombra, y repetirlo no vuelve a escribir', () => {
  const s = setup([], { meta: meta() });
  s.drive.moveFolder(move);
  assert.equal(s.calls.update[0].opts.addParents, 'to-id');
  assert.equal(s.calls.update[0].opts.removeParents, 'from-id');
  assert.equal(s.calls.update[0].resource.name, 'COMERCIAL');
  const done = setup([], { meta: meta({ parents: ['to-id'], name: 'COMERCIAL' }) });
  done.drive.moveFolder(move);
  assert.equal(done.calls.update.length, 0);
});

test('moveFolder rechaza carpetas ajenas o fuera de lugar', () => {
  const foreign = setup([], { meta: meta({ appProperties: {} }) });
  assert.throws(() => foreign.drive.moveFolder(move), { code: 'UNMANAGED_FOLDER_CONFLICT' });
  const elsewhere = setup([], { meta: meta({ parents: ['otro'] }) });
  assert.throws(() => elsewhere.drive.moveFolder(move), { code: 'FOLDER_PARENT_MISMATCH' });
  assert.equal(foreign.calls.update.length + elsewhere.calls.update.length, 0);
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
