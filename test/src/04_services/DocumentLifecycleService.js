/**
 * Orquestación pura del ciclo documental (TEST).
 * Drive y Registro se inyectan como adaptadores; este módulo no accede a APIs globales.
 */
var DocumentLifecycleService = (function () {
  var BASE_FOLDERS = Object.freeze([
    { role: 'JURIDICO', name: 'Jurídico' },
    { role: 'INFORMACION_GENERAL', name: 'Información General' }
  ]);
  var OPTIONAL_FOLDERS = Object.freeze({
    FOTOGRAFIAS: 'Fotografías', VIDEOS: 'Videos', DESCRIPCION: 'Descripción'
  });
  var OWNER_REQUIRED = Object.freeze(['Identificación oficial', 'Comprobante de domicilio', 'CURP']);
  var PROPERTY_REQUIRED = Object.freeze(['Contrato de servicio', 'Predial', 'Recibo de luz', 'Escrituras', 'Plano']);
  var OPTIONAL_PROPERTY = Object.freeze(['Agua de no adeudo', 'Alineamiento y número oficial', 'Factura complemento']);

  function fail(code, message) {
    var error = new Error(message || code);
    error.code = code;
    return error;
  }
  function validOperationId(value) {
    return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
  }
  function clone(value) { return JSON.parse(JSON.stringify(value)); }

  function create(deps) {
    deps = deps || {};
    var properties = deps.properties;
    var drive = deps.drive;
    var lock = deps.lock;
    var identity = deps.identity;
    var policy = deps.policy;
    var clock = deps.clock || { now: function () { return new Date().toISOString(); } };
    if (!properties || !drive || !lock || !identity || !policy) throw fail('DEPENDENCIES_REQUIRED');

    function authorize() {
      var email = identity.activeEmail();
      if (!email || !policy.canRegister(email)) throw fail('PERMISO_DENEGADO');
      return email;
    }
    function persist(property, folderIds) {
      var updated = clone(property);
      updated.folderIds = folderIds;
      updated.updatedAt = clock.now();
      updated.linkJuridico = folderIds.folders.JURIDICO
        ? drive.getUrl(folderIds.folders.JURIDICO) : '';
      updated.linkComercial = folderIds.folders.INFORMACION_GENERAL
        ? drive.getUrl(folderIds.folders.INFORMACION_GENERAL) : '';
      properties.updateById(property.id, {
        folderIds: folderIds, updatedAt: updated.updatedAt,
        linkJuridico: updated.linkJuridico, linkComercial: updated.linkComercial
      });
      return updated;
    }
    function ensure(propertyId, operationId) {
      authorize();
      if (!validOperationId(operationId)) throw fail('INVALID_OPERATION_ID');
      return lock.withLock(15000, function () {
        var property = properties.findById(propertyId);
        if (!property) throw fail('PROPERTY_NOT_FOUND');
        if (!property.key) throw fail('PROPERTY_KEY_REQUIRED');
        var stored = property.folderIds || {};
        if (typeof stored === 'string' && stored) {
          try { stored = JSON.parse(stored); } catch (e) { stored = {}; }
        }
        var folderIds = stored.version === 1 && stored.folders
          ? clone(stored) : { version: 1, rootId: '', folders: {} };
        var parentId = deps.authorizedRootId;
        if (!parentId) throw fail('AUTHORIZED_ROOT_REQUIRED');
        var rootId = drive.ensureFolder({
          parentId: parentId, name: property.key, role: 'PROPERTY_ROOT',
          propertyId: property.id, key: property.key, operationId: operationId, env: 'TEST'
        });
        folderIds.rootId = rootId;
        persist(property, folderIds);
        BASE_FOLDERS.forEach(function (folder) {
          var id = drive.ensureFolder({
            parentId: rootId, name: folder.name, role: folder.role,
            propertyId: property.id, key: property.key, operationId: operationId, env: 'TEST'
          });
          folderIds.folders[folder.role] = id;
          persist(property, folderIds);
        });
        return { ok: true, status: 'READY', propertyId: property.id, key: property.key, folderIds: folderIds };
      });
    }
    function findPropertyByKey(key) {
      authorize();
      if (typeof key !== 'string' || !key.trim() || key.trim().length > 80) throw fail('INVALID_PROPERTY_KEY');
      var matches = properties.findByKey(key.trim().toUpperCase()) || [];
      if (matches.length > 1) throw fail('PROPERTY_KEY_NOT_UNIQUE');
      if (!matches.length) return { found: false };
      var property = matches[0];
      return { found: true, property: {
        id: property.id, key: property.key, titulo: property.titulo || '', expediente: property.expediente || 'Incompleto'
      } };
    }
    function ensureOptionalFolder(propertyId, role, operationId) {
      authorize();
      if (!Object.prototype.hasOwnProperty.call(OPTIONAL_FOLDERS, role)) throw fail('OPTIONAL_FOLDER_ROLE_INVALID');
      if (!validOperationId(operationId)) throw fail('INVALID_OPERATION_ID');
      return lock.withLock(15000, function () {
        var property = properties.findById(propertyId);
        if (!property) throw fail('PROPERTY_NOT_FOUND');
        var current = property.folderIds || {};
        if (typeof current === 'string' && current) current = JSON.parse(current);
        if (!current || current.version !== 1 || !current.rootId) throw fail('PROPERTY_STRUCTURE_NOT_READY');
        current = clone(current);
        current.folders = current.folders || {};
        var folderId = drive.ensureFolder({
            parentId: current.rootId, name: OPTIONAL_FOLDERS[role], role: role,
            propertyId: property.id, key: property.key, operationId: operationId, env: 'TEST'
          });
        if (current.folders[role] !== folderId) {
          current.folders[role] = folderId;
          persist(property, current);
        }
        return { ok: true, status: 'READY', role: role, folderId: current.folders[role] };
      });
    }
    function calculateExpedienteStatus(propertyId) {
      var property = properties.findById(propertyId);
      if (!property) throw fail('PROPERTY_NOT_FOUND');
      var owners = properties.listOwners(propertyId) || [];
      var documents = properties.listDocuments(propertyId) || [];
      var folders = property.folderIds || {};
      if (typeof folders === 'string' && folders) {
        try { folders = JSON.parse(folders); } catch (e) { folders = {}; }
      }
      var referencedFoldersAccessible = folders.folders && Object.keys(folders.folders).every(function (role) {
        return drive.isAccessible(folders.folders[role]);
      });
      var structureOk = !!(folders.version === 1 && folders.rootId && folders.folders &&
        folders.folders.JURIDICO && folders.folders.INFORMACION_GENERAL &&
        drive.isAccessible(folders.rootId) && drive.isAccessible(folders.folders.JURIDICO) &&
        drive.isAccessible(folders.folders.INFORMACION_GENERAL) && referencedFoldersAccessible);
      var ownerRequirements = [];
      owners.forEach(function (owner) {
        OWNER_REQUIRED.forEach(function (tipo) { ownerRequirements.push({ scope: 'PROPIETARIO', ownerId: owner.id, tipo: tipo }); });
        if (['Casado(a)', 'Viudo(a)'].indexOf(owner.estadoCivil) !== -1) {
          ownerRequirements.push({ scope: 'PROPIETARIO', ownerId: owner.id, tipo: 'Acta de matrimonio' });
        }
      });
      var required = ownerRequirements.concat(PROPERTY_REQUIRED.map(function (tipo) {
        return { scope: 'PROPIEDAD', tipo: tipo };
      }));
      function received(req) {
        return documents.some(function (doc) {
          var scope = doc.scope || 'PROPIETARIO';
          var scopeMatches = scope === req.scope &&
            (req.scope === 'PROPIEDAD' ? doc.propertyId === property.id : doc.ownerId === req.ownerId);
          var hasDriveId = typeof doc.driveFileId === 'string' && doc.driveFileId.trim() !== '';
          return scopeMatches && doc.tipo === req.tipo && doc.estado === 'Recibido' &&
            doc.verified === true && hasDriveId && drive.isAccessible(doc.driveFileId);
        });
      }
      var allDocumentsOk = owners.length > 0 && required.length > 0 && required.every(received);
      var result = structureOk && allDocumentsOk ? 'Completo' : 'Incompleto';
      properties.updateById(property.id, { expediente: result, updatedAt: clock.now() });
      return { expediente: result, structureVerified: structureOk, requiredCount: required.length,
        receivedCount: required.filter(received).length,
        optionalPropertyDocuments: OPTIONAL_PROPERTY.slice() };
    }
    function expedienteStatus(propertyId) {
      authorize();
      return lock.withLock(15000, function () { return calculateExpedienteStatus(propertyId); });
    }
    return Object.freeze({ findPropertyByKey: findPropertyByKey, ensure: ensure,
      ensureOptionalFolder: ensureOptionalFolder, expedienteStatus: expedienteStatus });
  }
  return Object.freeze({ create: create });
})();
