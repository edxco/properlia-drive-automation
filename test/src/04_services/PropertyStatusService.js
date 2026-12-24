/**
 * Ciclo comercial de la propiedad (TEST): suspender, reactivar y finalizar.
 * El estatus comercial es independiente del estado documental del expediente.
 */
var PropertyStatusService = (function () {
  var FINALIZATION_TYPES = Object.freeze(['VENTA', 'RENTA']);
  var fail = function (code) { return LifecycleCommon.fail(code); };

  function create(deps) {
    deps = LifecycleCommon.assertDeps(deps || {});
    if (!deps.folders) throw fail('DEPENDENCIES_REQUIRED');

    function withProperty(request, action) {
      var email = LifecycleCommon.authorize(deps);
      request = request && typeof request === 'object' ? request : {};
      var propertyId = LifecycleCommon.requireId(String(request.propertyId || ''));
      var operationId = LifecycleCommon.requireOperationId(String(request.operationId || ''));
      return deps.lock.withLock(15000, function () {
        return action(LifecycleCommon.findProperty(deps, propertyId), operationId, email, request);
      });
    }

    function apply(property, estatus, operationId, email, eventName, detail) {
      var saved = deps.properties.updateByIdAndAppendAudit(property.id,
        { estatus: estatus, updatedAt: LifecycleCommon.now(deps), updatedBy: email },
        LifecycleCommon.auditEvent(deps, property, operationId, email, eventName, 'OK', detail));
      if (!saved) throw fail('PROPERTY_NOT_FOUND');
    }

    function change(request, from, to, eventName) {
      return withProperty(request, function (property, operationId, email) {
        var current = property.estatus || 'Activa';
        if (current === to) return { ok: true, estatus: to, alreadyApplied: true };
        if (current !== from) throw fail('INVALID_STATUS_TRANSITION');
        apply(property, to, operationId, email, eventName, {});
        return { ok: true, estatus: to, alreadyApplied: false };
      });
    }

    function finalize(request) {
      return withProperty(request, function (property, operationId, email, input) {
        var tipo = String(input.tipo || '');
        if (FINALIZATION_TYPES.indexOf(tipo) === -1) throw fail('FINALIZATION_TYPE_INVALID');
        if (property.estatus === 'Finalizada') return { ok: true, estatus: 'Finalizada', alreadyApplied: true };
        if ((property.estatus || 'Activa') !== 'Activa') throw fail('INVALID_STATUS_TRANSITION');
        var folderIds = LifecycleCommon.folderIds(property);
        if (!PropertyFolderService.isComplete(folderIds)) throw fail('PROPERTY_STRUCTURE_NOT_READY');
        try {
          var commercialRoot = deps.folders.ensureRoot('COMERCIAL', operationId);
          var legalRoot = deps.folders.ensureRoot('JURIDICO', operationId);
          var container = deps.drive.ensureFolder({
            parentId: deps.folders.ensureRoot('FINALIZADAS', operationId), name: property.key,
            role: 'FINAL_CONTAINER', propertyId: property.id, operationId: operationId, env: 'TEST'
          });
          folderIds.folders.FINAL_CONTAINER = container;
          deps.folders.persist(property, folderIds);
          [{ role: 'EXP_COMERCIAL', from: commercialRoot, name: 'COMERCIAL' },
            { role: 'EXP_JURIDICO', from: legalRoot, name: 'JURÍDICO' }].forEach(function (move) {
            deps.drive.moveFolder({ folderId: folderIds.folders[move.role], fromParentId: move.from,
              toParentId: container, name: move.name, propertyId: property.id, env: 'TEST' });
          });
          apply(property, 'Finalizada', operationId, email, 'PROPIEDAD_FINALIZADA', { tipo: tipo });
        } catch (error) {
          try {
            deps.properties.appendAudit(LifecycleCommon.auditEvent(deps, property, operationId, email,
              'PROPIEDAD_FINALIZADA', 'ERROR', { tipo: tipo, code: error.code || 'UNEXPECTED' }));
          } catch (auditError) { /* El error original es el que se reporta. */ }
          throw error;
        }
        return { ok: true, estatus: 'Finalizada', alreadyApplied: false };
      });
    }

    return Object.freeze({
      suspend: function (request) { return change(request, 'Activa', 'Suspendida', 'PROPIEDAD_SUSPENDIDA'); },
      reactivate: function (request) { return change(request, 'Suspendida', 'Activa', 'PROPIEDAD_REACTIVADA'); },
      finalize: finalize
    });
  }

  return Object.freeze({ create: create });
})();
