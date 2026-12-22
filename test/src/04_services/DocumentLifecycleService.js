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
  var OWNER_OPTIONAL = Object.freeze(['Acta de nacimiento', 'Constancia de situación fiscal']);
  var PROPERTY_REQUIRED = Object.freeze(['Contrato de servicio', 'Predial', 'Recibo de luz', 'Escrituras', 'Plano', 'Datos generales de la propiedad']);
  var OPTIONAL_PROPERTY = Object.freeze(['Agua de no adeudo', 'Alineamiento y número oficial', 'Factura complemento']);
  var PROPERTY_DOCUMENT_TYPES = PROPERTY_REQUIRED.concat(OPTIONAL_PROPERTY);
  var MAX_DOCUMENT_BYTES = 15 * 1024 * 1024;
  var PROPERTY_DOCUMENT_MIME_TYPES = Object.freeze(['application/pdf', 'image/jpeg', 'image/png']);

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
    var idGenerator = deps.idGenerator;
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
      var folderIds = property.folderIds || {};
      if (typeof folderIds === 'string' && folderIds) {
        try { folderIds = JSON.parse(folderIds); } catch (e) { folderIds = {}; }
      }
      var allDocuments = properties.listDocuments(property.id) || [];
      var documentSummary = allDocuments.filter(function (document) {
        return (document.scope || 'PROPIETARIO') === 'PROPIEDAD' && document.propertyId === property.id &&
          PROPERTY_DOCUMENT_TYPES.indexOf(document.tipo) !== -1;
      }).map(function (document) {
        var accessible = document.driveFileId && drive.isAccessible(document.driveFileId);
        return { id: document.id, tipo: document.tipo, estado: document.estado || 'Pendiente',
          verified: document.verified === true, driveFileId: document.driveFileId || '',
          detalle: document.detalle || '', url: accessible ? drive.getFileUrl(document.driveFileId) : '' };
      });
      var owners = (properties.listOwners(property.id) || []).map(function (owner, index) {
        return { id: owner.id, label: 'Propietario ' + (index + 1), documentos: allDocuments.filter(function (document) {
          return (document.scope || 'PROPIETARIO') === 'PROPIETARIO' && document.ownerId === owner.id;
        }).map(function (document) {
          var accessible = document.driveFileId && drive.isAccessible(document.driveFileId);
          return { id: document.id, tipo: document.tipo, estado: document.estado || 'Pendiente',
            verified: document.verified === true, driveFileId: document.driveFileId || '',
            detalle: document.detalle || '', url: accessible ? drive.getFileUrl(document.driveFileId) : '' };
        }) };
      });
      return { found: true, property: {
        id: property.id, key: property.key, titulo: property.titulo || '', expediente: property.expediente || 'Incompleto',
        folderIds: folderIds && folderIds.version === 1 ? clone(folderIds) : null,
        documentos: documentSummary, propietarios: owners
      } };
    }
    function receivePropertyDocument(form) {
      var email = authorize();
      if (!form || typeof form !== 'object' || Array.isArray(form)) throw fail('INVALID_DOCUMENT_UPLOAD');
      var propertyId = String(form.propertyId || '');
      var scope = String(form.scope || 'PROPIEDAD');
      if (scope !== 'PROPIETARIO' && scope !== 'PROPIEDAD') throw fail('INVALID_DOCUMENT_SCOPE');
      var ownerId = scope === 'PROPIETARIO' ? String(form.ownerId || '') : '';
      var tipo = String(form.tipo || '');
      var operationId = String(form.operationId || '');
      var blob = form.file;
      if (!propertyId || !/^[A-Za-z0-9_-]{10,}$/.test(propertyId)) throw fail('INVALID_IDENTIFIER');
      if (!validOperationId(operationId)) throw fail('INVALID_OPERATION_ID');
      if (scope === 'PROPIEDAD' && PROPERTY_DOCUMENT_TYPES.indexOf(tipo) === -1) throw fail('PROPERTY_DOCUMENT_TYPE_INVALID');
      if (scope === 'PROPIETARIO' && OWNER_REQUIRED.concat(['Acta de matrimonio']).concat(OWNER_OPTIONAL).indexOf(tipo) === -1) throw fail('OWNER_DOCUMENT_TYPE_INVALID');
      if (scope === 'PROPIETARIO' && !/^[A-Za-z0-9_-]{10,}$/.test(ownerId)) throw fail('INVALID_IDENTIFIER');
      if (!blob || typeof blob.getBytes !== 'function' || typeof blob.getName !== 'function' ||
          typeof blob.getContentType !== 'function') throw fail('DOCUMENT_FILE_REQUIRED');
      var mimeType = String(blob.getContentType() || '').toLowerCase();
      if (PROPERTY_DOCUMENT_MIME_TYPES.indexOf(mimeType) === -1) throw fail('DOCUMENT_FILE_TYPE_INVALID');
      var bytes = blob.getBytes();
      if (!bytes || !bytes.length) throw fail('DOCUMENT_FILE_EMPTY');
      if (bytes.length > MAX_DOCUMENT_BYTES) throw fail('DOCUMENT_FILE_TOO_LARGE');
      var originalName = String(blob.getName() || 'documento').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 120);
      if (!originalName) originalName = 'documento';

      return lock.withLock(15000, function () {
        var property = properties.findById(propertyId);
        if (!property) throw fail('PROPERTY_NOT_FOUND');
        var owners = properties.listOwners(propertyId) || [];
        if (scope === 'PROPIETARIO' && !owners.some(function (owner) { return owner.id === ownerId; })) throw fail('OWNER_NOT_FOUND');
        var folderIds = property.folderIds || {};
        if (typeof folderIds === 'string' && folderIds) {
          try { folderIds = JSON.parse(folderIds); } catch (e) { folderIds = {}; }
        }
        var folders = folderIds && folderIds.version === 1 && folderIds.folders ? folderIds.folders : {};
        var destinationId = scope === 'PROPIEDAD' && tipo === 'Datos generales de la propiedad'
          ? folders.INFORMACION_GENERAL : folders.JURIDICO;
        if (!destinationId || !drive.isAccessible(destinationId)) throw fail('PROPERTY_STRUCTURE_NOT_READY');
        var matches = (properties.listDocuments(propertyId) || []).filter(function (document) {
          var documentScope = document.scope || 'PROPIETARIO';
          return documentScope === scope && document.propertyId === propertyId && document.tipo === tipo &&
            (scope === 'PROPIEDAD' || document.ownerId === ownerId);
        });
        if (matches.length > 1) throw fail(scope === 'PROPIEDAD' ? 'PROPERTY_DOCUMENT_NOT_UNIQUE' : 'OWNER_DOCUMENT_NOT_UNIQUE');
        var document = matches[0];
        if (!document) {
          if (!properties.appendDocument) throw fail(scope === 'PROPIEDAD' ? 'PROPERTY_DOCUMENT_NOT_REGISTERED' : 'OWNER_DOCUMENT_NOT_REGISTERED');
          var documentId = typeof idGenerator === 'function'
            ? idGenerator() : (typeof Utilities !== 'undefined' && Utilities.getUuid ? Utilities.getUuid() : '');
          if (!documentId) throw fail('UUID_GENERATOR_REQUIRED');
          document = { id: documentId, ownerId: ownerId, propertyId: propertyId, scope: scope,
            tipo: tipo, etiqueta: '', detalle: '', estado: 'Pendiente', archivo: '',
            driveFileId: '', verified: false, receivedAt: '', receivedBy: '' };
          properties.appendDocument(document);
        }
        if (document.estado === 'Recibido' && document.verified === true) throw fail('DOCUMENT_ALREADY_VERIFIED');
        if (document.estado === 'En revisión' && document.driveFileId && drive.isAccessible(document.driveFileId)) {
          return { ok: true, status: 'RECEIVED', documentId: document.id,
            driveFileId: document.driveFileId, url: drive.getFileUrl(document.driveFileId), verified: false, reused: true };
        }
        var uploaded = drive.findPropertyDocument(propertyId, document.id, destinationId, operationId);
        if (!uploaded && document.estado === 'Pendiente') {
          // Recover an upload whose Drive create succeeded before the browser was restarted.
          uploaded = drive.findPropertyDocument(propertyId, document.id, destinationId);
        }
        var reused = !!uploaded;
        if (!uploaded) {
          uploaded = drive.createPropertyDocument({
            name: property.key + (scope === 'PROPIETARIO' ? ' - ' + (owners.findIndex(function (owner) { return owner.id === ownerId; }) + 1) + ' - ' : ' - ') + tipo + ' - ' + originalName,
            parentId: destinationId, propertyId: propertyId, documentId: document.id,
            operationId: operationId, env: 'TEST'
          }, blob);
        }
        if (!uploaded || !uploaded.id || !drive.isAccessible(uploaded.id)) throw fail('DOCUMENT_FILE_NOT_ACCESSIBLE');
        var receivedAt = clock.now();
        var auditDocument = clone(document);
        auditDocument.driveFileId = uploaded.id;
        var event = verificationAudit(property, auditDocument, operationId, email, 'DOCUMENTO_RECIBIDO', 'OK', '');
        var saved = properties.updateDocumentAndAppendAudit(document.id, {
          driveFileId: uploaded.id, estado: 'En revisión', detalle: '', verified: false,
          receivedAt: receivedAt, receivedBy: email
        }, event);
        if (!saved) throw fail(scope === 'PROPIEDAD' ? 'PROPERTY_DOCUMENT_NOT_REGISTERED' : 'OWNER_DOCUMENT_NOT_REGISTERED');
        return { ok: true, status: 'RECEIVED', documentId: document.id,
          driveFileId: uploaded.id, url: uploaded.webViewLink || drive.getFileUrl(uploaded.id), verified: false, reused: reused };
      });
    }
    function verificationAudit(property, document, operationId, email, eventName, result, detail) {
      return {
        fecha: clock.now(), entorno: 'TEST', evento: eventName, operationId: operationId,
        usuario: email, claveBase: property.baseKey || property.key, claveAsignada: property.key,
        idInterno: property.id, resultado: result,
        detalle: { documentId: document.id, tipo: document.tipo, driveFileId: document.driveFileId || '', detalle: detail || '' }
      };
    }
    function verifyPropertyDocument(request) {
      var email = authorize();
      request = request && typeof request === 'object' ? request : {};
      var propertyId = String(request.propertyId || '');
      var documentId = String(request.documentId || '');
      var operationId = String(request.operationId || '');
      if (!/^[A-Za-z0-9_-]{10,}$/.test(propertyId) || !/^[A-Za-z0-9_-]{10,}$/.test(documentId)) throw fail('INVALID_IDENTIFIER');
      if (!validOperationId(operationId)) throw fail('INVALID_OPERATION_ID');
      return lock.withLock(15000, function () {
        var property = properties.findById(propertyId);
        if (!property) throw fail('PROPERTY_NOT_FOUND');
        var matches = (properties.listDocuments(propertyId) || []).filter(function (document) {
          return document.id === documentId && (document.scope === 'PROPIEDAD' || document.scope === 'PROPIETARIO') &&
            document.propertyId === propertyId;
        });
        if (matches.length !== 1) throw fail(matches.length ? 'PROPERTY_DOCUMENT_NOT_UNIQUE' : 'PROPERTY_DOCUMENT_NOT_REGISTERED');
        var document = matches[0];
        if (document.estado === 'Recibido' && document.verified === true) {
          var current = calculateExpedienteStatus(propertyId);
          return { ok: true, status: 'VERIFIED', alreadyVerified: true, expediente: current.expediente };
        }
        if (document.estado !== 'En revisión' || !document.driveFileId) throw fail('DOCUMENT_NOT_READY_FOR_VERIFICATION');
        if (!drive.isAccessible(document.driveFileId)) throw fail('DOCUMENT_FILE_NOT_ACCESSIBLE');
        var event = verificationAudit(property, document, operationId, email, 'DOCUMENTO_VERIFICADO', 'OK', '');
        var saved = properties.updateDocumentAndAppendAudit(document.id, { estado: 'Recibido', verified: true }, event);
        if (!saved) throw fail('PROPERTY_DOCUMENT_NOT_REGISTERED');
        var status = calculateExpedienteStatus(propertyId);
        return { ok: true, status: 'VERIFIED', alreadyVerified: false, expediente: status.expediente };
      });
    }
    function rejectPropertyDocument(request) {
      var email = authorize();
      request = request && typeof request === 'object' ? request : {};
      var propertyId = String(request.propertyId || '');
      var documentId = String(request.documentId || '');
      var operationId = String(request.operationId || '');
      var reason = typeof request.reason === 'string' ? request.reason.trim() : '';
      if (!/^[A-Za-z0-9_-]{10,}$/.test(propertyId) || !/^[A-Za-z0-9_-]{10,}$/.test(documentId)) throw fail('INVALID_IDENTIFIER');
      if (!validOperationId(operationId)) throw fail('INVALID_OPERATION_ID');
      if (reason.length < 5 || reason.length > 300) throw fail('DOCUMENT_REJECTION_REASON_REQUIRED');
      return lock.withLock(15000, function () {
        var property = properties.findById(propertyId);
        if (!property) throw fail('PROPERTY_NOT_FOUND');
        var matches = (properties.listDocuments(propertyId) || []).filter(function (document) {
          return document.id === documentId && (document.scope === 'PROPIEDAD' || document.scope === 'PROPIETARIO') &&
            document.propertyId === propertyId;
        });
        if (matches.length !== 1) throw fail(matches.length ? 'PROPERTY_DOCUMENT_NOT_UNIQUE' : 'PROPERTY_DOCUMENT_NOT_REGISTERED');
        var document = matches[0];
        if (document.estado === 'Rechazado') return { ok: true, status: 'REJECTED', alreadyRejected: true, expediente: property.expediente };
        if (document.estado !== 'En revisión' || !document.driveFileId) throw fail('DOCUMENT_NOT_READY_FOR_REVIEW');
        if (!drive.isAccessible(document.driveFileId)) throw fail('DOCUMENT_FILE_NOT_ACCESSIBLE');
        var safeReason = reason.replace(/[\u0000-\u001f]/g, ' ').slice(0, 300);
        var event = verificationAudit(property, document, operationId, email, 'DOCUMENTO_RECHAZADO', 'REJECTED', '');
        var saved = properties.updateDocumentAndAppendAudit(document.id,
          { estado: 'Rechazado', verified: false, detalle: safeReason }, event);
        if (!saved) throw fail('PROPERTY_DOCUMENT_NOT_REGISTERED');
        var status = calculateExpedienteStatus(propertyId);
        return { ok: true, status: 'REJECTED', alreadyRejected: false, expediente: status.expediente };
      });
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
        var informationGeneralId = current.folders.INFORMACION_GENERAL;
        if (!informationGeneralId) {
          informationGeneralId = drive.ensureFolder({
            parentId: current.rootId, name: 'Información General', role: 'INFORMACION_GENERAL',
            propertyId: property.id, key: property.key, operationId: operationId, env: 'TEST'
          });
          current.folders.INFORMACION_GENERAL = informationGeneralId;
          persist(property, current);
        }
        var folderId = drive.ensureFolder({
            parentId: informationGeneralId, name: OPTIONAL_FOLDERS[role], role: role,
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
      receivePropertyDocument: receivePropertyDocument, verifyPropertyDocument: verifyPropertyDocument,
      rejectPropertyDocument: rejectPropertyDocument,
      ensureOptionalFolder: ensureOptionalFolder, expedienteStatus: expedienteStatus });
  }
  return Object.freeze({ create: create });
})();
