/**
 * Adaptador del bloqueo global de Apps Script (Fase 2.2 · T6).
 *
 * Contrato consumido por RegistrationService:
 *   ScriptLock.create().withLock(timeoutMs, callback)
 *
 * Usa exclusivamente LockService.getScriptLock() para serializar los registros
 * de todos los usuarios del proyecto. El callback es síncrono, como el flujo
 * actual de RegistrationService y los servicios de Apps Script.
 *
 * La dependencia puede inyectarse en pruebas; en Apps Script se toma del
 * servicio global LockService.
 */
var ScriptLock = (function () {
  var DEFAULT_TIMEOUT_MS = 15000;

  function codedError(code, message, cause) {
    var error = new Error('[' + code + '] ' + message);
    error.name = 'ProperliaLockError';
    error.code = code;
    if (cause) error.cause = cause;
    return error;
  }

  function create(deps) {
    deps = deps || {};
    var lockService = Object.prototype.hasOwnProperty.call(deps, 'lockService')
      ? deps.lockService
      : (typeof LockService !== 'undefined' ? LockService : null);

    function withLock(timeoutMs, callback) {
      if (timeoutMs === undefined || timeoutMs === null) timeoutMs = DEFAULT_TIMEOUT_MS;
      if (typeof timeoutMs !== 'number' || !isFinite(timeoutMs) || timeoutMs <= 0 || Math.floor(timeoutMs) !== timeoutMs) {
        throw codedError('INVALID_LOCK_TIMEOUT', 'El tiempo de espera debe ser un entero positivo en milisegundos.');
      }
      if (typeof callback !== 'function') {
        throw codedError('INVALID_LOCK_CALLBACK', 'Se requiere una función para ejecutar dentro del bloqueo.');
      }
      if (!lockService || typeof lockService.getScriptLock !== 'function') {
        throw codedError('LOCK_SERVICE_UNAVAILABLE', 'No está disponible LockService.getScriptLock().');
      }

      var lock;
      try {
        lock = lockService.getScriptLock();
      } catch (error) {
        throw codedError('LOCK_ACQUISITION_FAILED', 'No fue posible obtener el bloqueo de script.', error);
      }

      if (!lock || typeof lock.tryLock !== 'function' || typeof lock.releaseLock !== 'function') {
        throw codedError('LOCK_SERVICE_INVALID', 'LockService devolvió un bloqueo sin tryLock() o releaseLock().');
      }

      var acquired;
      try {
        acquired = lock.tryLock(timeoutMs);
      } catch (error) {
        throw codedError('LOCK_ACQUISITION_FAILED', 'Falló el intento de adquirir el bloqueo de script.', error);
      }

      if (!acquired) {
        throw codedError('LOCK_TIMEOUT', 'No se obtuvo el bloqueo de script dentro de ' + timeoutMs + ' ms.');
      }

      var result;
      var callbackError = null;
      var releaseError = null;
      try {
        result = callback();
      } catch (error) {
        callbackError = error;
      } finally {
        // La liberación queda en finally para cubrir cualquier salida del callback.
        try { lock.releaseLock(); }
        catch (error) { releaseError = error; }
      }

      if (callbackError) {
        // No ocultar la excepción original del registro; adjuntar la falla secundaria.
        if (releaseError) {
          try { callbackError.releaseError = releaseError; } catch (ignored) { /* Error no extensible. */ }
        }
        throw callbackError;
      }
      if (releaseError) {
        throw codedError('LOCK_RELEASE_FAILED', 'No fue posible liberar el bloqueo de script.', releaseError);
      }
      return result;
    }

    return Object.freeze({ withLock: withLock });
  }

  return Object.freeze({ create: create, DEFAULT_TIMEOUT_MS: DEFAULT_TIMEOUT_MS });
})();
