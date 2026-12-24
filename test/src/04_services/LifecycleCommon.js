/** Utilidades compartidas por los servicios del ciclo documental (TEST). */
var LifecycleCommon = (function () {
  function fail(code, message) {
    var error = new Error(message || code);
    error.code = code;
    return error;
  }
  function assertDeps(deps) {
    if (!deps.properties || !deps.drive || !deps.lock || !deps.identity || !deps.policy) throw fail('DEPENDENCIES_REQUIRED');
    return deps;
  }
  /** Correo del registrador autorizado; falla cerrado. */
  function authorize(deps) {
    var email = deps.identity.activeEmail();
    if (!email || !deps.policy.canRegister(email)) throw fail('PERMISO_DENEGADO');
    return email;
  }
  function requireOperationId(value) {
    if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
      throw fail('INVALID_OPERATION_ID');
    }
    return value;
  }
  function requireId(value) {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{10,}$/.test(value)) throw fail('INVALID_IDENTIFIER');
    return value;
  }
  function now(deps) { return deps.clock ? deps.clock.now() : new Date().toISOString(); }
  function findProperty(deps, propertyId) {
    var property = deps.properties.findById(propertyId);
    if (!property) throw fail('PROPERTY_NOT_FOUND');
    return property;
  }
  function assertOpen(property) {
    if (property.estatus === 'Finalizada') throw fail('PROPERTY_FINALIZED');
  }
  /** folderIds como objeto, o null si no hay un contrato versionado. */
  function folderIds(property) {
    var value = property.folderIds;
    if (typeof value === 'string' && value) {
      try { value = JSON.parse(value); } catch (e) { return null; }
    }
    if (!value || !value.version || !value.folders) return null;
    return JSON.parse(JSON.stringify(value));
  }
  function auditEvent(deps, property, operationId, email, eventName, result, detail) {
    return {
      fecha: now(deps), entorno: 'TEST', evento: eventName, operationId: operationId,
      usuario: email, claveBase: property.baseKey || property.key, claveAsignada: property.key,
      idInterno: property.id, resultado: result, detalle: detail || {}
    };
  }
  return Object.freeze({
    fail: fail, assertDeps: assertDeps, authorize: authorize, requireOperationId: requireOperationId,
    requireId: requireId, now: now, findProperty: findProperty, assertOpen: assertOpen,
    folderIds: folderIds, auditEvent: auditEvent
  });
})();
