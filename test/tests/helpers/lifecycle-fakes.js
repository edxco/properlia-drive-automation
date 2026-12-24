// Dobles en memoria de Drive y Registro Central para el ciclo documental.
const { loadGas } = require('./gas-loader');
const { FakeLock } = require('./fakes');

const gas = loadGas(['00_config/RegistrySchema.js', '04_services/LifecycleCommon.js',
  '04_services/PropertyFolderService.js', '04_services/DocumentService.js', '04_services/PropertyStatusService.js']);

const OP = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PID = '11111111-1111-4111-8111-111111111111';
const ANA = '22222222-2222-4222-8222-222222222222';
const BETO = '33333333-3333-4333-8333-333333333333';
const ROOT = 'authorized-test-root';
const REGISTRAR = 'registrar@test.invalid';

const coded = (code) => Object.assign(new Error(code), { code });
const pdf = (name = 'archivo.pdf') => ({ getName: () => name, getContentType: () => 'application/pdf', getBytes: () => [1] });

function fakeDrive() {
  const folders = new Map();
  const files = new Map();
  let sequence = 0;
  const drive = {
    folders, files, broken: new Set(), failOn: null,
    fail(step) { if (drive.failOn === step) { drive.failOn = null; throw coded('DRIVE_DOWN'); } },
    byRole: (role) => Array.from(folders.values()).filter((f) => f.role === role),
    ensureFolder({ parentId, name, role, propertyId, operationId }) {
      drive.fail(role);
      const found = Array.from(folders.values()).filter((f) => f.role === role && f.propertyId === propertyId);
      if (found.length) {
        if (found[0].parentId !== parentId) throw coded('FOLDER_PARENT_MISMATCH');
        return found[0].id;
      }
      const id = `folder-id-${++sequence}`;
      folders.set(id, { id, parentId, name, role, propertyId, operationId });
      return id;
    },
    moveFolder({ folderId, fromParentId, toParentId, name }) {
      drive.fail(`move:${name}`);
      const folder = folders.get(folderId);
      if (folder.parentId === toParentId) return folderId;
      if (folder.parentId !== fromParentId) throw coded('FOLDER_PARENT_MISMATCH');
      Object.assign(folder, { parentId: toParentId, name });
      return folderId;
    },
    getUrl: (id) => `https://drive.test/folders/${id}`,
    getFileUrl: (id) => `https://drive.test/file/${id}`,
    isAccessible: (id) => !drive.broken.has(id) && (folders.has(id) || files.has(id)),
    findPropertyDocument(propertyId, documentId, parentId, operationId) {
      return Array.from(files.values()).find((f) => f.documentId === documentId && f.parentId === parentId &&
        (!operationId || f.operationId === operationId)) || null;
    },
    createPropertyDocument(spec) {
      const file = { ...spec, id: `uploaded-file-${++sequence}` };
      files.set(file.id, file);
      return file;
    }
  };
  return drive;
}

function fakeRegistry(property, owners, documents) {
  const audit = [];
  const registry = {
    property, owners, documents, audit, failDocumentWrite: false,
    findById: (id) => (id === property.id ? JSON.parse(JSON.stringify(property)) : null),
    findByKey: (key) => (key === property.key ? [registry.findById(property.id)] : []),
    updateById: (id, changes) => Object.assign(property, JSON.parse(JSON.stringify(changes))),
    updateByIdAndAppendAudit(id, changes, event) { audit.push(event); return registry.updateById(id, changes); },
    updateDocumentAndAppendAudit(id, changes, event) {
      if (registry.failDocumentWrite) { registry.failDocumentWrite = false; throw coded('SHEET_DOWN'); }
      const document = documents.find((d) => d.id === id);
      if (!document) return null;
      audit.push(event);
      return Object.assign(document, changes);
    },
    appendDocument: (document) => { documents.push({ ...document }); return document; },
    appendAudit: (event) => { audit.push(event); return event; },
    listOwners: () => owners,
    listDocuments: () => documents.map((d) => ({ ...d }))
  };
  return registry;
}

function setup(options = {}) {
  const property = { id: PID, key: 'PR-LV-CASA-CHL', titulo: 'Casa ficticia', estatus: 'Activa',
    expediente: 'Incompleto', folderIds: '', ...options.property };
  const owners = options.owners || [
    { id: ANA, order: 1, nombreCompleto: 'Ana Ficticia', estadoCivil: 'Casado(a)' },
    { id: BETO, order: 2, nombreCompleto: 'Beto Ficticio', estadoCivil: 'Soltero(a)' }
  ];
  const registry = fakeRegistry(property, owners, options.documents || []);
  const drive = fakeDrive();
  let ids = 0;
  const deps = {
    properties: registry, drive, lock: new FakeLock(), authorizedRootId: ROOT,
    identity: { activeEmail: () => options.email || REGISTRAR },
    policy: { canRegister: (email) => email === REGISTRAR },
    idGenerator: () => `dddddddd-dddd-4ddd-8ddd-${String(++ids).padStart(12, '0')}`,
    clock: { now: () => '2026-12-23T10:00:00.000Z' }
  };
  const folders = gas.PropertyFolderService.create(deps);
  const documentService = gas.DocumentService.create(deps);
  const status = gas.PropertyStatusService.create({ ...deps, folders });
  return { registry, drive, property, folders, documents: documentService, status };
}

/** Sube y verifica un documento; devuelve el resultado de la verificación. */
function deliver(s, request) {
  const received = s.documents.receiveDocument({ propertyId: PID, operationId: OP, file: pdf(), ...request });
  return s.documents.verifyDocument({ propertyId: PID, documentId: received.documentId, operationId: OP });
}

module.exports = { setup, deliver, pdf, OP, PID, ANA, BETO, ROOT };
