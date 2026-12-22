/**
 * Acceso a Drive mediante Drive API v3 (servicio avanzado) con scope drive.file:
 * el script solo ve y edita archivos que él mismo creó.
 * Este módulo NO borra, NO mueve y NO cambia permisos. No existen funciones para ello.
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
   * Busca o crea una carpeta con identidad estable por propiedad/rol/padre.
   * Duplicados etiquetados fallan explícitamente para permitir reparación manual.
   */
  function ensureFolder(spec) {
    spec = spec || {};
    if (!spec.name || !spec.parentId || !spec.propertyId || !spec.role || spec.env !== 'TEST') {
      throw codedError_('INVALID_FOLDER_SPEC', 'Se requiere nombre, padre, propiedad, rol y entorno TEST.');
    }
    var query = [
      "name = '" + escapeQuery_(spec.name) + "'",
      "mimeType = '" + CONSTANTS.MIME.FOLDER + "'",
      "'" + escapeQuery_(spec.parentId) + "' in parents",
      'trashed = false'
    ].join(' and ');
    var response = Drive.Files.list({
      q: query,
      pageSize: 10,
      fields: 'files(id,name,mimeType,parents,appProperties,webViewLink,createdTime)'
    });
    var matches = response && response.files ? response.files : [];
    if (matches.length > 1) throw codedError_('DUPLICATE_FOLDER_MATCH', 'Hay más de una carpeta Properlia para la misma propiedad y sección.');
    if (matches.length === 1) {
      var appProperties = matches[0].appProperties || {};
      if (appProperties.properliaApp !== CONSTANTS.APP_TAG || appProperties.properliaEnv !== 'TEST' ||
          appProperties.properliaPropertyId !== spec.propertyId || appProperties.properliaFolderRole !== spec.role) {
        throw codedError_('UNMANAGED_FOLDER_CONFLICT', 'Ya existe una carpeta con ese nombre sin metadatos compatibles de Properlia TEST.');
      }
      if (!matches[0].id) throw codedError_('DRIVE_FOLDER_ID_MISSING', 'Drive devolvió una carpeta sin ID.');
      return matches[0].id;
    }
    var created = Drive.Files.create({
      name: spec.name,
      mimeType: CONSTANTS.MIME.FOLDER,
      parents: [spec.parentId],
      appProperties: {
        properliaApp: CONSTANTS.APP_TAG,
        properliaEnv: 'TEST',
        properliaPropertyId: spec.propertyId,
        properliaFolderRole: spec.role
      }
    });
    if (!created || !created.id) throw codedError_('DRIVE_FOLDER_ID_MISSING', 'Drive no devolvió el ID de la carpeta creada.');
    return created.id;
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

  function escapeQuery_(value) { return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'"); }
  function codedError_(code, message) { var error = new Error(message); error.code = code; return error; }

  return { createFolder: createFolder, ensureFolder: ensureFolder, createSpreadsheet: createSpreadsheet, getMeta: getMeta, exists: exists, getUrl: getUrl };
})();
