/**
 * Documentos de propietario y de propiedad (TEST): recepción, revisión, «No aplica»
 * y cálculo del estado del expediente. Drive y Registro se inyectan.
 */
var DocumentService = (function () {
  var OWNER_REQUIRED = Object.freeze(['Identificación oficial', 'Comprobante de domicilio', 'CURP']);
  var OWNER_CONDITIONAL = 'Acta de matrimonio';
  var MARRIED = Object.freeze(['Casado(a)', 'Viudo(a)']);
  var OWNER_OPTIONAL = Object.freeze(['Acta de nacimiento', 'Constancia de situación fiscal']);
  var MAX_DOCUMENT_BYTES = 15 * 1024 * 1024;
  var MIME_TYPES = Object.freeze(['application/pdf', 'image/jpeg', 'image/png']);
  var fail = function (code) { return LifecycleCommon.fail(code); };

  function propertyCatalog() { return RegistrySchema.PROPERTY_DOCUMENT_CATALOG; }
  function scopeOf(document) { return document.scope || 'PROPIETARIO'; }

  /** Tipos aplicables a un propietario (con owner) o a la propiedad (sin owner). */
  function requirements(owner) {
    var required = owner
      ? OWNER_REQUIRED.concat(MARRIED.indexOf(owner.estadoCivil) !== -1 ? [OWNER_CONDITIONAL] : [])
      : Array.from(propertyCatalog().required);
    var optional = owner ? OWNER_OPTIONAL : propertyCatalog().optional;
    return required.map(function (tipo) { return { tipo: tipo, obligatorio: true }; })
      .concat(Array.from(optional).map(function (tipo) { return { tipo: tipo, obligatorio: false }; }));
  }

  function belongsTo(document, propertyId, owner) {
    return owner
      ? scopeOf(document) === 'PROPIETARIO' && document.ownerId === owner.id
      : scopeOf(document) === 'PROPIEDAD' && document.propertyId === propertyId;
  }

  function create(deps) {
    deps = LifecycleCommon.assertDeps(deps || {});
    var properties = deps.properties;
    var drive = deps.drive;

    function newId() {
      var id = deps.idGenerator ? deps.idGenerator() : Utilities.getUuid();
      if (!id) throw fail('UUID_GENERATOR_REQUIRED');
      return id;
    }
    function ownerOf(propertyId, ownerId) {
      var owner = (properties.listOwners(propertyId) || []).filter(function (item) { return item.id === ownerId; })[0];
      if (!owner) throw fail('OWNER_NOT_IN_PROPERTY');
      return owner;
    }
    function isOptional(document, owner) {
      if (document.tipo === 'Documento adicional') return true;
      return requirements(owner).some(function (item) { return item.tipo === document.tipo && !item.obligatorio; });
    }

    /**
     * Fila documental por documentId o por (ámbito, propietario, tipo). En propiedades
     * históricas sin fila para un tipo del catálogo, devuelve una fila nueva sin guardar.
     */
    function resolveRow(propertyId, request) {
      var documents = properties.listDocuments(propertyId) || [];
      var documentId = String(request.documentId || '');
      var ownerId = String(request.ownerId || '');
      var owner = null;
      if (documentId) {
        var found = documents.filter(function (item) { return item.id === documentId; });
        if (found.length !== 1) throw fail(found.length ? 'DOCUMENT_NOT_UNIQUE' : 'DOCUMENT_NOT_REGISTERED');
        if (scopeOf(found[0]) === 'PROPIETARIO') owner = ownerOf(propertyId, found[0].ownerId);
        return { document: found[0], owner: owner, isNew: false };
      }
      var scope = String(request.scope || 'PROPIEDAD');
      if (scope !== 'PROPIEDAD' && scope !== 'PROPIETARIO') throw fail('DOCUMENT_SCOPE_INVALID');
      if (scope === 'PROPIETARIO') owner = ownerOf(propertyId, ownerId);
      else if (ownerId) throw fail('DOCUMENT_SCOPE_INVALID');
      var tipo = String(request.tipo || '');
      if (!requirements(owner).some(function (item) { return item.tipo === tipo; })) throw fail('DOCUMENT_TYPE_INVALID');
      var matches = documents.filter(function (item) { return belongsTo(item, propertyId, owner) && item.tipo === tipo; });
      if (matches.length > 1) throw fail('DOCUMENT_NOT_UNIQUE');
      if (matches.length) return { document: matches[0], owner: owner, isNew: false };
      return { owner: owner, isNew: true, document: {
        id: newId(), ownerId: owner ? owner.id : '', propertyId: propertyId, scope: scope, tipo: tipo,
        etiqueta: '', detalle: '', estado: 'Pendiente', archivo: '', driveFileId: '', verified: false,
        receivedAt: '', receivedBy: ''
      } };
    }

    function auditFor(property, document, operationId, email, eventName, result, extra) {
      var detail = { documentId: document.id, tipo: document.tipo, ambito: scopeOf(document), driveFileId: document.driveFileId || '' };
      if (extra) detail.detalle = extra;
      return LifecycleCommon.auditEvent(deps, property, operationId, email, eventName, result, detail);
    }
    function save(document, changes, event) {
      if (!properties.updateDocumentAndAppendAudit(document.id, changes, event)) throw fail('DOCUMENT_NOT_REGISTERED');
    }

    function targetFolder(property, document) {
      var folderIds = LifecycleCommon.folderIds(property);
      if (!PropertyFolderService.isComplete(folderIds)) throw fail('PROPERTY_STRUCTURE_NOT_READY');
      var role = scopeOf(document) === 'PROPIETARIO' ? 'JUR_PROPIETARIOS'
        : (document.tipo === 'Contrato de servicio' ? 'JUR_CONTRATOS' : 'JUR_LEGAL');
      var folderId = folderIds.folders[role];
      if (!drive.isAccessible(folderId)) throw fail('PROPERTY_STRUCTURE_NOT_READY');
      return folderId;
    }

    function receiveDocument(form) {
      var email = LifecycleCommon.authorize(deps);
      if (!form || typeof form !== 'object' || Array.isArray(form)) throw fail('INVALID_DOCUMENT_UPLOAD');
      var propertyId = LifecycleCommon.requireId(String(form.propertyId || ''));
      var operationId = LifecycleCommon.requireOperationId(String(form.operationId || ''));
      var blob = form.file;
      if (!blob || typeof blob.getBytes !== 'function' || typeof blob.getName !== 'function' ||
          typeof blob.getContentType !== 'function') throw fail('DOCUMENT_FILE_REQUIRED');
      if (MIME_TYPES.indexOf(String(blob.getContentType() || '').toLowerCase()) === -1) throw fail('DOCUMENT_FILE_TYPE_INVALID');
      var bytes = blob.getBytes();
      if (!bytes || !bytes.length) throw fail('DOCUMENT_FILE_EMPTY');
      if (bytes.length > MAX_DOCUMENT_BYTES) throw fail('DOCUMENT_FILE_TOO_LARGE');
      var originalName = String(blob.getName() || 'documento').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 120) || 'documento';

      return deps.lock.withLock(15000, function () {
        var property = LifecycleCommon.findProperty(deps, propertyId);
        LifecycleCommon.assertOpen(property);
        var row = resolveRow(propertyId, form);
        var document = row.document;
        var folderId = targetFolder(property, document);
        if (row.isNew) properties.appendDocument(document);
        if (document.estado === 'Recibido' && document.verified === true) throw fail('DOCUMENT_ALREADY_VERIFIED');
        if (document.estado === 'En revisión' && document.driveFileId && drive.isAccessible(document.driveFileId)) {
          return { ok: true, status: 'RECEIVED', documentId: document.id, driveFileId: document.driveFileId,
            url: drive.getFileUrl(document.driveFileId), verified: false, reused: true };
        }
        var uploaded = drive.findPropertyDocument(propertyId, document.id, folderId, operationId);
        // Recupera una carga creada en Drive antes de que fallara Sheets o se reiniciara el navegador.
        if (!uploaded && document.estado === 'Pendiente') uploaded = drive.findPropertyDocument(propertyId, document.id, folderId);
        var reused = !!uploaded;
        if (!uploaded) {
          var holder = row.owner ? ' - Propietario ' + row.owner.order : '';
          uploaded = drive.createPropertyDocument({
            name: property.key + holder + ' - ' + document.tipo + ' - ' + originalName,
            parentId: folderId, propertyId: propertyId, documentId: document.id,
            ownerId: row.owner ? row.owner.id : '', operationId: operationId, env: 'TEST'
          }, blob);
        }
        if (!uploaded || !uploaded.id || !drive.isAccessible(uploaded.id)) throw fail('DOCUMENT_FILE_NOT_ACCESSIBLE');
        var audited = { id: document.id, tipo: document.tipo, scope: document.scope, driveFileId: uploaded.id };
        save(document, { driveFileId: uploaded.id, estado: 'En revisión', detalle: '', verified: false,
          receivedAt: LifecycleCommon.now(deps), receivedBy: email },
        auditFor(property, audited, operationId, email, 'DOCUMENTO_RECIBIDO', 'OK'));
        return { ok: true, status: 'RECEIVED', documentId: document.id, driveFileId: uploaded.id,
          url: uploaded.webViewLink || drive.getFileUrl(uploaded.id), verified: false, reused: reused };
      });
    }

    /** Envoltura común de las revisiones: permisos, identificadores, bloqueo y fila. */
    function withDocument(request, action) {
      var email = LifecycleCommon.authorize(deps);
      request = request && typeof request === 'object' ? request : {};
      var propertyId = LifecycleCommon.requireId(String(request.propertyId || ''));
      var operationId = LifecycleCommon.requireOperationId(String(request.operationId || ''));
      return deps.lock.withLock(15000, function () {
        var property = LifecycleCommon.findProperty(deps, propertyId);
        LifecycleCommon.assertOpen(property);
        return action(property, resolveRow(propertyId, request), operationId, email, request);
      });
    }
    function reasonOf(request) {
      var reason = typeof request.reason === 'string' ? request.reason.replace(/[\u0000-\u001f]/g, ' ').trim() : '';
      if (reason.length < 5 || reason.length > 300) throw fail('DOCUMENT_REASON_REQUIRED');
      return reason;
    }

    function verifyDocument(request) {
      return withDocument(request, function (property, row, operationId, email) {
        var document = row.document;
        if (document.estado === 'Recibido' && document.verified === true) {
          return { ok: true, status: 'VERIFIED', alreadyVerified: true, expediente: calculate(property.id).expediente };
        }
        if (document.estado !== 'En revisión' || !document.driveFileId) throw fail('DOCUMENT_NOT_READY_FOR_VERIFICATION');
        if (!drive.isAccessible(document.driveFileId)) throw fail('DOCUMENT_FILE_NOT_ACCESSIBLE');
        save(document, { estado: 'Recibido', verified: true },
          auditFor(property, document, operationId, email, 'DOCUMENTO_VERIFICADO', 'OK'));
        return { ok: true, status: 'VERIFIED', alreadyVerified: false, expediente: calculate(property.id).expediente };
      });
    }

    function rejectDocument(request) {
      return withDocument(request, function (property, row, operationId, email, input) {
        var reason = reasonOf(input);
        var document = row.document;
        if (document.estado === 'Rechazado') return { ok: true, status: 'REJECTED', alreadyRejected: true, expediente: property.expediente };
        if (document.estado !== 'En revisión' || !document.driveFileId) throw fail('DOCUMENT_NOT_READY_FOR_REVIEW');
        if (!drive.isAccessible(document.driveFileId)) throw fail('DOCUMENT_FILE_NOT_ACCESSIBLE');
        save(document, { estado: 'Rechazado', verified: false, detalle: reason },
          auditFor(property, document, operationId, email, 'DOCUMENTO_RECHAZADO', 'REJECTED', document.detalle));
        return { ok: true, status: 'REJECTED', alreadyRejected: false, expediente: calculate(property.id).expediente };
      });
    }

    function markNotApplicable(request) {
      return withDocument(request, function (property, row, operationId, email, input) {
        var reason = reasonOf(input);
        var document = row.document;
        if (!isOptional(document, row.owner)) throw fail('DOCUMENT_IS_REQUIRED');
        if (document.estado === 'No aplica') return { ok: true, status: 'NOT_APPLICABLE', documentId: document.id };
        if (document.estado !== 'Pendiente' && document.estado !== 'Rechazado') throw fail('DOCUMENT_HAS_FILE');
        if (row.isNew) properties.appendDocument(document);
        save(document, { estado: 'No aplica', verified: false, detalle: reason },
          auditFor(property, document, operationId, email, 'DOCUMENTO_NO_APLICA', 'OK'));
        return { ok: true, status: 'NOT_APPLICABLE', documentId: document.id };
      });
    }

    /** Completo solo con la estructura accesible y todo lo obligatorio verificado y accesible. */
    function calculate(propertyId) {
      var property = LifecycleCommon.findProperty(deps, propertyId);
      var owners = properties.listOwners(propertyId) || [];
      var documents = properties.listDocuments(propertyId) || [];
      var folderIds = LifecycleCommon.folderIds(property);
      var structureOk = PropertyFolderService.isComplete(folderIds) &&
        PropertyFolderService.STRUCTURE_ROLES.every(function (role) { return drive.isAccessible(folderIds.folders[role]); });
      var required = [];
      owners.concat([null]).forEach(function (owner) {
        requirements(owner).forEach(function (item) {
          if (item.obligatorio) required.push({ owner: owner, tipo: item.tipo });
        });
      });
      var received = required.filter(function (req) {
        return documents.some(function (doc) {
          return belongsTo(doc, property.id, req.owner) && doc.tipo === req.tipo && doc.estado === 'Recibido' &&
            doc.verified === true && !!String(doc.driveFileId || '').trim() && drive.isAccessible(doc.driveFileId);
        });
      });
      var result = structureOk && owners.length > 0 && received.length === required.length ? 'Completo' : 'Incompleto';
      properties.updateById(property.id, { expediente: result, updatedAt: LifecycleCommon.now(deps) });
      return { expediente: result, structureVerified: structureOk, requiredCount: required.length, receivedCount: received.length };
    }

    function expedienteStatus(propertyId) {
      LifecycleCommon.authorize(deps);
      return deps.lock.withLock(15000, function () {
        var property = LifecycleCommon.findProperty(deps, propertyId);
        // Un expediente finalizado es de solo lectura: se reporta lo guardado.
        if (property.estatus === 'Finalizada') return { expediente: property.expediente };
        return calculate(propertyId);
      });
    }

    function checklist(propertyId, owner, documents) {
      var rows = documents.filter(function (doc) { return belongsTo(doc, propertyId, owner); });
      var items = requirements(owner).map(function (req) {
        var row = rows.filter(function (doc) { return doc.tipo === req.tipo; })[0];
        return { tipo: req.tipo, obligatorio: req.obligatorio, row: row };
      }).concat(rows.filter(function (doc) { return doc.tipo === 'Documento adicional'; }).map(function (doc) {
        return { tipo: doc.tipo, obligatorio: false, row: doc };
      }));
      return items.map(function (item) {
        var doc = item.row || {};
        var accessible = doc.driveFileId && drive.isAccessible(doc.driveFileId);
        return { tipo: item.tipo, obligatorio: item.obligatorio, documentId: doc.id || '', etiqueta: doc.etiqueta || '',
          estado: doc.estado || 'Pendiente', verified: doc.verified === true,
          detalle: doc.estado === 'Rechazado' || doc.estado === 'No aplica' ? (doc.detalle || '') : '',
          url: accessible ? drive.getFileUrl(doc.driveFileId) : '' };
      });
    }

    /** Vista para registradores; de los propietarios solo expone nombre y orden. */
    function findPropertyByKey(key) {
      LifecycleCommon.authorize(deps);
      if (typeof key !== 'string' || !key.trim() || key.trim().length > 80) throw fail('INVALID_PROPERTY_KEY');
      var matches = properties.findByKey(key.trim().toUpperCase()) || [];
      if (matches.length > 1) throw fail('PROPERTY_KEY_NOT_UNIQUE');
      if (!matches.length) return { found: false };
      var property = matches[0];
      var documents = properties.listDocuments(property.id) || [];
      var folderIds = LifecycleCommon.folderIds(property);
      var folders = PropertyFolderService.isComplete(folderIds) ? folderIds.folders : null;
      return { found: true, property: {
        id: property.id, key: property.key, titulo: property.titulo || '', estatus: property.estatus || 'Activa',
        expediente: property.expediente || 'Incompleto', structureReady: !!folders,
        linkComercial: folders ? drive.getUrl(folders.EXP_COMERCIAL) : '',
        linkJuridico: folders ? drive.getUrl(folders.EXP_JURIDICO) : '',
        documentos: checklist(property.id, null, documents),
        propietarios: (properties.listOwners(property.id) || []).map(function (owner) {
          return { id: owner.id, orden: owner.order, nombre: owner.nombreCompleto, documentos: checklist(property.id, owner, documents) };
        })
      } };
    }

    return Object.freeze({
      receiveDocument: receiveDocument, verifyDocument: verifyDocument, rejectDocument: rejectDocument,
      markNotApplicable: markNotApplicable, expedienteStatus: expedienteStatus, findPropertyByKey: findPropertyByKey
    });
  }

  return Object.freeze({ create: create });
})();
