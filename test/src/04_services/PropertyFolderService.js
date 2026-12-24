/**
 * Estructura institucional de Drive (TEST): expediente Comercial y Jurídico por clave.
 * Saga recuperable: cada carpeta se identifica por (propiedad, rol) y su ID se guarda al confirmarse.
 */
var PropertyFolderService = (function () {
  // Las carpetas raíz son compartidas por todas las propiedades.
  var SHARED = 'PROPERLIA_SHARED';
  var ROOTS = Object.freeze({
    COMERCIAL: { role: 'ROOT_COMERCIAL', name: 'PROPIEDADES COMERCIAL' },
    JURIDICO: { role: 'ROOT_JURIDICO', name: 'PROPIEDADES JURÍDICO' },
    FINALIZADAS: { role: 'ROOT_FINALIZADAS', name: 'PROPIEDADES FINALIZADAS' }
  });
  var EXPEDIENTES = Object.freeze([
    { root: 'COMERCIAL', role: 'EXP_COMERCIAL', folders: [
      { role: 'COM_MATERIAL_VISUAL', name: '01_MATERIAL_VISUAL' },
      { role: 'COM_INFORMACION', name: '02_INFORMACIÓN DE LA PROPIEDAD' }
    ] },
    { root: 'JURIDICO', role: 'EXP_JURIDICO', folders: [
      { role: 'JUR_LEGAL', name: '01_EXPEDIENTE_LEGAL' },
      { role: 'JUR_PROPIETARIOS', name: '02_DOCUMENTOS_PROPIETARIOS' },
      { role: 'JUR_CONTRATOS', name: '03_CONTRATOS' }
    ] }
  ]);
  var STRUCTURE_ROLES = Object.freeze(EXPEDIENTES.reduce(function (roles, expediente) {
    return roles.concat(expediente.role, expediente.folders.map(function (folder) { return folder.role; }));
  }, []));

  function isComplete(folderIds) {
    return !!(folderIds && folderIds.version === 2 && STRUCTURE_ROLES.every(function (role) {
      return !!folderIds.folders[role];
    }));
  }

  function create(deps) {
    deps = LifecycleCommon.assertDeps(deps || {});
    var drive = deps.drive;

    function folder(parentId, name, role, propertyId, operationId) {
      return drive.ensureFolder({
        parentId: parentId, name: name, role: role, propertyId: propertyId,
        operationId: operationId, env: 'TEST'
      });
    }
    function ensureRoot(key, operationId) {
      if (!deps.authorizedRootId) throw LifecycleCommon.fail('AUTHORIZED_ROOT_REQUIRED');
      return folder(deps.authorizedRootId, ROOTS[key].name, ROOTS[key].role, SHARED, operationId);
    }
    function persist(property, folderIds) {
      var link = function (role) { return folderIds.folders[role] ? drive.getUrl(folderIds.folders[role]) : ''; };
      deps.properties.updateById(property.id, {
        folderIds: folderIds, updatedAt: LifecycleCommon.now(deps),
        linkComercial: link('EXP_COMERCIAL'), linkJuridico: link('EXP_JURIDICO')
      });
    }

    function ensure(propertyId, operationId) {
      var email = LifecycleCommon.authorize(deps);
      LifecycleCommon.requireOperationId(operationId);
      return deps.lock.withLock(15000, function () {
        var property = LifecycleCommon.findProperty(deps, propertyId);
        LifecycleCommon.assertOpen(property);
        if (!property.key) throw LifecycleCommon.fail('PROPERTY_KEY_REQUIRED');
        var stored = LifecycleCommon.folderIds(property);
        var alreadyComplete = isComplete(stored);
        var folderIds = stored && stored.version === 2 ? stored : { version: 2, folders: {} };
        // La estructura anterior no se mueve ni se borra; sus IDs se conservan.
        if (stored && stored.version === 1) folderIds.legacy = stored;
        try {
          EXPEDIENTES.forEach(function (expediente) {
            var rootId = ensureRoot(expediente.root, operationId);
            var expedienteId = folder(rootId, property.key, expediente.role, property.id, operationId);
            folderIds.folders[expediente.role] = expedienteId;
            persist(property, folderIds);
            expediente.folders.forEach(function (child) {
              folderIds.folders[child.role] = folder(expedienteId, child.name, child.role, property.id, operationId);
              persist(property, folderIds);
            });
          });
          ensureRoot('FINALIZADAS', operationId);
        } catch (error) {
          try {
            deps.properties.appendAudit(LifecycleCommon.auditEvent(deps, property, operationId, email,
              'EXPEDIENTE_INICIALIZADO', 'ERROR', { code: error.code || 'UNEXPECTED' }));
          } catch (auditError) { /* El error original es el que se reporta. */ }
          throw error;
        }
        if (!alreadyComplete) {
          deps.properties.appendAudit(LifecycleCommon.auditEvent(deps, property, operationId, email,
            'EXPEDIENTE_INICIALIZADO', 'OK', {}));
        }
        return { ok: true, status: 'READY', propertyId: property.id, key: property.key, folderIds: folderIds };
      });
    }

    return Object.freeze({ ensure: ensure, ensureRoot: ensureRoot, persist: persist });
  }

  return Object.freeze({ create: create, isComplete: isComplete, STRUCTURE_ROLES: STRUCTURE_ROLES });
})();
