/**
 * Auditoría de eventos fuera del alta de propiedades.
 * - Siempre en Logger (registro de ejecución de Apps Script).
 * - En la pestaña "Auditoria" del Registro Central solo si la hoja pasa
 *   EnvironmentGuard.assertRegistrySpreadsheet; la fila se arma con RegistrySchema.
 * Un fallo al auditar nunca oculta el resultado de la acción original.
 */
var AuditLog = (function () {
  function record(action, resourceId, result, detail) {
    var event = {
      fecha: new Date().toISOString(),
      entorno: Config.get(CONSTANTS.PROP.ENV) || 'SIN_ENV',
      evento: action,
      operationId: '',
      usuario: Identity.activeEmail() || 'desconocido',
      claveBase: '',
      claveAsignada: '',
      idInterno: '',
      resultado: result,
      detalle: { recurso: resourceId || '', detalle: detail ? String(detail).slice(0, 500) : '' }
    };
    Logger.log('[AUDIT] ' + JSON.stringify(event));

    var registryId = Config.get(CONSTANTS.PROP.REGISTRY_SHEET_ID);
    if (!registryId) return;
    try {
      EnvironmentGuard.assertRegistrySpreadsheet(registryId);
      CentralRegistryRepository.create({ spreadsheetId: registryId }).appendAudit(event);
    } catch (e) {
      Logger.log('[AUDIT] No se pudo escribir en la auditoría del Registro Central: ' + e.message);
    }
  }
  return { record: record };
})();
