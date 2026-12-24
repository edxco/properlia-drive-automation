/**
 * Endpoints para la interfaz (google.script.run). Todos validan acceso en el servidor.
 * Ninguno acepta un correo del cliente: la identidad sale de Identity (Session).
 * Devuelven objetos simples (serializables). Los errores se convierten en {error, code}.
 */
function api_getStatus() {
  return safe_(function () {
    Identity.assertAuthorized();
    return EnvironmentService.getStatus();
  });
}

function api_runIntegrationTest() {
  return safe_(function () {
    Identity.assertAuthorized();
    return IntegrationTestService.run();
  });
}

/** Permisos del usuario autenticado. Solo informativo: cada acción se valida de nuevo. */
function api_getMyPermissions() {
  return safe_(function () {
    var email = Identity.assertAuthorized();
    var policy = AuthorizationPolicy.create();
    return {
      email: email,
      canRegister: policy.canRegister(email),
      canApproveDuplicate: policy.canApproveDuplicate(email)
    };
  });
}

function api_previewRegistration(datos) {
  return safe_(function () {
    Identity.assertCanRegister();
    return RegistrationFactory.create().previewRegistration(datos);
  });
}

function api_submitRegistration(request) {
  return safe_(function () {
    Identity.assertCanRegister();
    // La aprobación de duplicados la valida RegistrationService con la identidad del servidor.
    return RegistrationFactory.create().submitRegistration(sanitizeRequest_(request));
  });
}

/** Crea/repara la estructura base de una propiedad registrada en el Registro Central TEST. */
function api_ensurePropertyFolders(request) {
  return safe_(function () {
    Identity.assertCanRegister();
    request = request && typeof request === 'object' ? request : {};
    return DocumentLifecycleFactory.create().ensure(request.propertyId, request.operationId);
  });
}

/** Busca una clave institucional exacta para continuar un expediente existente. */
function api_findPropertyForDocuments(key) {
  return safe_(function () {
    Identity.assertCanRegister();
    return DocumentLifecycleFactory.create().findPropertyByKey(String(key || ''));
  });
}

/** Recibe un documento de propietario o de propiedad en el expediente Jurídico de TEST. */
function api_receiveDocument(form) {
  return safe_(function () {
    Identity.assertCanRegister();
    return DocumentLifecycleFactory.create().receiveDocument(form);
  });
}

/** Verifica un documento en revisión. */
function api_verifyDocument(request) {
  return safe_(function () {
    Identity.assertCanRegister();
    request = request && typeof request === 'object' ? request : {};
    return DocumentLifecycleFactory.create().verifyDocument(request);
  });
}

/** Rechaza un documento en revisión y solicita una nueva carga. */
function api_rejectDocument(request) {
  return safe_(function () {
    Identity.assertCanRegister();
    request = request && typeof request === 'object' ? request : {};
    return DocumentLifecycleFactory.create().rejectDocument(request);
  });
}

/** Marca «No aplica» un documento opcional. */
function api_markDocumentNotApplicable(request) {
  return safe_(function () {
    Identity.assertCanRegister();
    request = request && typeof request === 'object' ? request : {};
    return DocumentLifecycleFactory.create().markNotApplicable(request);
  });
}

/** Suspende una propiedad sin mover carpetas. */
function api_suspendProperty(request) {
  return safe_(function () {
    Identity.assertCanRegister();
    request = request && typeof request === 'object' ? request : {};
    return DocumentLifecycleFactory.create().suspend(request);
  });
}

/** Reactiva una propiedad suspendida. */
function api_reactivateProperty(request) {
  return safe_(function () {
    Identity.assertCanRegister();
    request = request && typeof request === 'object' ? request : {};
    return DocumentLifecycleFactory.create().reactivate(request);
  });
}

/** Finaliza por venta o renta y archiva ambos expedientes. */
function api_finalizeProperty(request) {
  return safe_(function () {
    Identity.assertCanRegister();
    request = request && typeof request === 'object' ? request : {};
    return DocumentLifecycleFactory.create().finalize(request);
  });
}

/** Recalcula y persiste el estado del expediente después de cambios documentales. */
function api_refreshExpedienteStatus(request) {
  return safe_(function () {
    Identity.assertCanRegister();
    request = request && typeof request === 'object' ? request : {};
    return DocumentLifecycleFactory.create().expedienteStatus(request.propertyId);
  });
}

/** Copia solo los campos esperados; descarta cualquier dato de identidad enviado por el cliente. */
function sanitizeRequest_(request) {
  request = request && typeof request === 'object' ? request : {};
  var clean = { operationId: request.operationId, datos: request.datos };
  var a = request.autorizacion;
  if (a && typeof a === 'object') {
    clean.autorizacion = {
      motivo: a.motivo,
      baseKey: a.baseKey,
      acknowledgedKeys: Array.isArray(a.acknowledgedKeys) ? a.acknowledgedKeys.slice() : []
    };
  }
  return clean;
}

function safe_(fn) {
  try {
    return fn();
  } catch (e) {
    Logger.log('[API] ' + (e.code || 'UNEXPECTED') + ': ' + e.message);
    return { error: e.message, code: e.code || 'UNEXPECTED' };
  }
}
