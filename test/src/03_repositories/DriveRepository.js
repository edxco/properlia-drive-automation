/**
 * Acceso a Drive mediante Drive API v3 (servicio avanzado) con scope drive.file:
 * el script solo ve y edita archivos que él mismo creó.
 * Este módulo NO borra ni cambia permisos. Solo mueve carpetas de expediente propias de
 * TEST (moveFolder), para archivar una propiedad finalizada.
 */
var DriveRepository = (function () {
  var META_FIELDS = 'id,name,mimeType,parents,appProperties,webViewLink,createdTime';

  function envProperties_(env) {
    return { properliaApp: CONSTANTS.APP_TAG, properliaEnv: env };
  }

  function create_(name, mimeType, parentId, env) {
    var resource = { name: name, mimeType: mimeType, appProperties: envProperties_(env) };
    if (parentId) resource.parents = [parentId];
    var created = Drive.Files.create(resource);
    return getMeta(created.id);
  }

  function createFolder(name, parentId, env) {
    return create_(name, CONSTANTS.MIME.FOLDER, parentId, env);
  }

  /**
   * Busca o crea una carpeta de expediente. La identidad son los marcadores internos
   * (propiedad + rol), nunca el nombre. Dos candidatos bloquean la operación.
   */
  function ensureFolder(spec) {
    spec = spec || {};
    if (!spec.name || !spec.parentId || !spec.propertyId || !spec.role || !spec.operationId || spec.env !== 'TEST') {
      throw codedError_('INVALID_FOLDER_SPEC', 'Se requiere nombre, padre, propiedad, rol, operationId y entorno TEST.');
    }
    var fields = 'files(id,name,mimeType,parents,appProperties,webViewLink)';
    var marked = list_([
      "mimeType = '" + CONSTANTS.MIME.FOLDER + "'",
      appClause_('properliaApp', CONSTANTS.APP_TAG),
      appClause_('properliaEnv', 'TEST'),
      appClause_('properliaPropertyId', spec.propertyId),
      appClause_('properliaFolderRole', spec.role),
      'trashed = false'
    ], fields);
    if (marked.length > 1) throw codedError_('DUPLICATE_FOLDER_MATCH', 'Hay más de una carpeta Properlia para la misma propiedad y sección.');
    if (marked.length === 1) {
      if (!marked[0].id) throw codedError_('DRIVE_FOLDER_ID_MISSING', 'Drive devolvió una carpeta sin ID.');
      if ((marked[0].parents || []).indexOf(spec.parentId) === -1) {
        throw codedError_('FOLDER_PARENT_MISMATCH', 'La carpeta existe pero no está en la ubicación esperada.');
      }
      return marked[0].id;
    }
    var sameName = list_([
      "name = '" + escapeQuery_(spec.name) + "'",
      "mimeType = '" + CONSTANTS.MIME.FOLDER + "'",
      "'" + escapeQuery_(spec.parentId) + "' in parents",
      'trashed = false'
    ], fields);
    if (sameName.length) {
      throw codedError_('UNMANAGED_FOLDER_CONFLICT', 'Ya existe una carpeta con ese nombre sin metadatos compatibles de Properlia TEST.');
    }
    var created = Drive.Files.create({
      name: spec.name,
      mimeType: CONSTANTS.MIME.FOLDER,
      parents: [spec.parentId],
      appProperties: {
        properliaApp: CONSTANTS.APP_TAG,
        properliaEnv: 'TEST',
        properliaPropertyId: spec.propertyId,
        properliaFolderRole: spec.role,
        properliaOperationId: spec.operationId
      }
    });
    if (!created || !created.id) throw codedError_('DRIVE_FOLDER_ID_MISSING', 'Drive no devolvió el ID de la carpeta creada.');
    return created.id;
  }

  /** Mueve y renombra una carpeta propia de la propiedad. Repetirlo no cambia nada. */
  function moveFolder(spec) {
    spec = spec || {};
    if (!spec.folderId || !spec.fromParentId || !spec.toParentId || !spec.name || !spec.propertyId || spec.env !== 'TEST') {
      throw codedError_('INVALID_FOLDER_SPEC', 'El traslado requiere carpeta, origen, destino, nombre, propiedad y entorno TEST.');
    }
    var folder = getMeta(spec.folderId);
    var app = (folder && folder.appProperties) || {};
    if (!folder || folder.mimeType !== CONSTANTS.MIME.FOLDER || app.properliaApp !== CONSTANTS.APP_TAG ||
        app.properliaEnv !== 'TEST' || app.properliaPropertyId !== spec.propertyId) {
      throw codedError_('UNMANAGED_FOLDER_CONFLICT', 'La carpeta no pertenece a esta propiedad en TEST.');
    }
    var parents = folder.parents || [];
    if (parents.indexOf(spec.toParentId) !== -1 && folder.name === spec.name) return spec.folderId;
    var options = { fields: 'id,parents,name' };
    if (parents.indexOf(spec.toParentId) === -1) {
      if (parents.indexOf(spec.fromParentId) === -1) {
        throw codedError_('FOLDER_PARENT_MISMATCH', 'La carpeta no está en la ubicación esperada.');
      }
      options.addParents = spec.toParentId;
      options.removeParents = spec.fromParentId;
    }
    Drive.Files.update({ name: spec.name }, spec.folderId, null, options);
    return spec.folderId;
  }

  /** Reuses an upload left by a partial retry, keyed to its Documentos row. */
  function findPropertyDocument(propertyId, documentId, parentId, operationId) {
    if (!propertyId || !documentId || !parentId) throw codedError_('INVALID_DOCUMENT_FILE_SPEC');
    var clauses = [
      "'" + escapeQuery_(parentId) + "' in parents",
      appClause_('properliaApp', CONSTANTS.APP_TAG),
      appClause_('properliaEnv', 'TEST'),
      appClause_('properliaPropertyId', propertyId),
      appClause_('properliaDocumentId', documentId)
    ];
    if (operationId) clauses.push(appClause_('properliaOperationId', operationId));
    clauses.push('trashed = false');
    var matches = list_(clauses, 'files(id,name,mimeType,parents,appProperties,webViewLink)');
    if (matches.length > 1) throw codedError_('DUPLICATE_DOCUMENT_FILE_MATCH', 'Hay más de un archivo TEST vinculado al mismo documento.');
    if (!matches.length) return null;
    var file = matches[0];
    var app = file.appProperties || {};
    if (!file.id || app.properliaApp !== CONSTANTS.APP_TAG || app.properliaEnv !== 'TEST' ||
        app.properliaPropertyId !== propertyId || app.properliaDocumentId !== documentId ||
        (operationId && app.properliaOperationId !== operationId) || !app.properliaOperationId ||
        (file.parents || []).indexOf(parentId) === -1) {
      throw codedError_('UNMANAGED_DOCUMENT_FILE_CONFLICT', 'El archivo encontrado no coincide con los metadatos de Properlia TEST.');
    }
    return file;
  }

  /** Stores a property document in an already prepared TEST folder. */
  function createPropertyDocument(spec, blob) {
    spec = spec || {};
    if (!spec.name || !spec.parentId || !spec.propertyId || !spec.documentId || !spec.operationId || spec.env !== 'TEST' || !blob) {
      throw codedError_('INVALID_DOCUMENT_FILE_SPEC', 'La carga requiere nombre, carpeta, propiedad, documento y entorno TEST.');
    }
    var appProperties = {
      properliaApp: CONSTANTS.APP_TAG,
      properliaEnv: 'TEST',
      properliaPropertyId: spec.propertyId,
      properliaDocumentId: spec.documentId,
      properliaOperationId: spec.operationId
    };
    if (spec.ownerId) appProperties.properliaOwnerId = spec.ownerId;
    var created = Drive.Files.create({
      name: spec.name,
      mimeType: blob.getContentType(),
      parents: [spec.parentId],
      appProperties: appProperties
    }, blob, { fields: 'id,name,mimeType,parents,appProperties,webViewLink' });
    if (!created || !created.id) throw codedError_('DRIVE_FILE_ID_MISSING', 'Drive no devolvió el ID del documento.');
    return created;
  }

  function createSpreadsheet(name, parentId, env) {
    return create_(name, CONSTANTS.MIME.SHEET, parentId, env);
  }

  function getMeta(fileId) {
    return Drive.Files.get(fileId, { fields: META_FIELDS });
  }

  /** true si el archivo existe, es accesible y no está en la papelera. */
  function exists(fileId) {
    if (!fileId) return false;
    try {
      var f = Drive.Files.get(fileId, { fields: 'id,trashed' });
      return !f.trashed;
    } catch (e) {
      return false;
    }
  }

  function getUrl(fileId) {
    if (!fileId) throw codedError_('INVALID_DRIVE_ID', 'Se requiere un ID de carpeta.');
    return 'https://drive.google.com/drive/folders/' + encodeURIComponent(fileId);
  }
  function getFileUrl(fileId) {
    if (!fileId) throw codedError_('INVALID_DRIVE_ID', 'Se requiere un ID de archivo.');
    return 'https://drive.google.com/file/d/' + encodeURIComponent(fileId) + '/view';
  }

  function appClause_(key, value) {
    return "appProperties has { key='" + key + "' and value='" + escapeQuery_(value) + "' }";
  }
  function list_(clauses, fields) {
    var response = Drive.Files.list({ q: clauses.join(' and '), pageSize: 10, fields: fields });
    return response && response.files ? response.files : [];
  }
  function escapeQuery_(value) { return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'"); }
  function codedError_(code, message) { var error = new Error(message); error.code = code; return error; }

  return {
    createFolder: createFolder, ensureFolder: ensureFolder, moveFolder: moveFolder,
    findPropertyDocument: findPropertyDocument, createPropertyDocument: createPropertyDocument,
    createSpreadsheet: createSpreadsheet, getMeta: getMeta, exists: exists, isAccessible: exists,
    getUrl: getUrl, getFileUrl: getFileUrl
  };
})();
