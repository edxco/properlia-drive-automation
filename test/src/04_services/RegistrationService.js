/**
 * Servicio de registro del Registro Central (Fase 2.2 · T3).
 *
 * Orquesta validación, permisos, claves, duplicados, idempotencia y escritura.
 * No accede directamente a Google Apps Script, Drive ni Sheets: todas las
 * dependencias externas se inyectan al crear el servicio.
 *
 * Dependencias:
 *   propertyKey: PropertyKey
 *   repository: findByBaseKey/findByOperationId/insertWithAudit/appendAudit
 *   lock: withLock(timeoutMs, callback)
 *   policy: canRegister(email)/canApproveDuplicate(email)
 *   identity: activeEmail()
 *   clock: now()
 *   ids: newId()
 *   environment: string o función (opcional; predeterminado TEST)
 */
var RegistrationService = (function () {
  var LOCK_TIMEOUT_MS = 15000;
  var CIVIL_STATUSES = ['Soltero(a)', 'Casado(a)', 'Divorciado(a)', 'Viudo(a)', 'Unión libre'];
  var IDENTIFICATION_TYPES = ['INE', 'Pasaporte', 'Cédula profesional', 'Otra'];
  var REQUIRED_DOCUMENTS = ['Identificación oficial', 'Comprobante de domicilio', 'CURP'];
  var REQUIRED_PROPERTY_DOCUMENTS = ['Contrato de servicio', 'Predial', 'Recibo de luz', 'Escrituras', 'Plano'];
  var OPTIONAL_DOCUMENTS = ['Acta de nacimiento', 'Constancia de situación fiscal'];
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  function error(code, message, field) {
    var item = { code: code, message: message };
    if (field) item.field = field;
    return item;
  }

  function normalize(value) {
    return String(value === undefined || value === null ? '' : value)
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  }

  function isText(value) { return typeof value === 'string' && value.trim() !== ''; }
  function isObject(value) { return !!value && typeof value === 'object' && !Array.isArray(value); }
  function clone(value) { return JSON.parse(JSON.stringify(value)); }

  function safeCall(fn) {
    try { return fn(); } catch (e) { return null; }
  }

  function create(deps) {
    deps = deps || {};
    var propertyKey = deps.propertyKey || (typeof PropertyKey !== 'undefined' ? PropertyKey : null);
    var repository = deps.repository;
    var lock = deps.lock;
    var policy = deps.policy;
    var identity = deps.identity;
    var clock = deps.clock;
    var ids = deps.ids;

    function currentUser() {
      return identity && typeof identity.activeEmail === 'function' ? identity.activeEmail() : '';
    }
    function now() {
      return clock && typeof clock.now === 'function' ? clock.now() : new Date().toISOString();
    }
    function newId() {
      if (!ids || typeof ids.newId !== 'function') throw codedError('ID_GENERATOR_UNAVAILABLE', 'No está disponible el generador de identificadores.');
      return ids.newId();
    }
    function environment() {
      return typeof deps.environment === 'function' ? deps.environment() : (deps.environment || 'TEST');
    }
    function codedError(code, message) {
      var e = new Error(message || code);
      e.code = code;
      return e;
    }

    function makeAudit(event, data) {
      data = data || {};
      return {
        fecha: now(),
        entorno: environment(),
        evento: event,
        operationId: data.operationId || '',
        usuario: data.usuario || '',
        claveBase: data.claveBase || '',
        claveAsignada: data.claveAsignada || '',
        idInterno: data.idInterno || '',
        resultado: data.resultado || 'OK',
        detalle: data.detalle || {}
      };
    }

    // Los rechazos no deben convertir una falla de auditoría en una falla de validación.
    function appendAudit(event) {
      if (repository && typeof repository.appendAudit === 'function') {
        safeCall(function () { repository.appendAudit(event); });
      }
    }

    function reject(code, message, email, operationId, baseKey, details) {
      appendAudit(makeAudit(code === 'PERMISO_DENEGADO' ? 'PERMISO_DENEGADO' : 'REGISTRO_RECHAZADO', {
        usuario: email,
        operationId: operationId,
        claveBase: baseKey,
        resultado: code,
        detalle: { codigo: code }
      }));
      return { ok: false, status: 'REJECTED', errors: [error(code, message)], details: details || [] };
    }

    function validatePhone(phone) {
      if (!isText(phone)) return false;
      var digits = phone.replace(/\D/g, '');
      return digits.length === 10 || (digits.length === 12 && digits.indexOf('52') === 0);
    }

    function validateOwner(owner, index, errors) {
      var prefix = 'propietarios[' + index + '].';
      if (!isObject(owner)) {
        errors.push(error('INVALID_OWNER', 'Cada propietario debe ser un objeto válido.', 'propietarios'));
        return;
      }
      if (!isText(owner.nombreCompleto)) errors.push(error('OWNER_NAME_REQUIRED', 'Captura el nombre completo de cada propietario.', prefix + 'nombreCompleto'));
      if (!validatePhone(owner.telefono)) errors.push(error('INVALID_PHONE', 'El teléfono debe contener 10 dígitos; se permite el prefijo +52.', prefix + 'telefono'));
      if (!isText(owner.correo) || !EMAIL_RE.test(owner.correo.trim())) errors.push(error('INVALID_EMAIL', 'Captura un correo electrónico válido para cada propietario.', prefix + 'correo'));
      var civil = CIVIL_STATUSES.filter(function (v) { return normalize(v) === normalize(owner.estadoCivil); })[0];
      if (!civil) errors.push(error('INVALID_MARITAL_STATUS', 'Selecciona un estado civil válido.', prefix + 'estadoCivil'));
      if (owner.identificacionTipo && IDENTIFICATION_TYPES.indexOf(owner.identificacionTipo) === -1) {
        errors.push(error('INVALID_IDENTIFICATION_TYPE', 'Selecciona un tipo de identificación válido.', prefix + 'identificacionTipo'));
      }
      var additional = owner.documentosAdicionales || [];
      if (!Array.isArray(additional)) {
        errors.push(error('INVALID_ADDITIONAL_DOCUMENTS', 'Los documentos adicionales deben ser una lista.', prefix + 'documentosAdicionales'));
      } else {
        additional.forEach(function (doc, docIndex) {
          var label = isObject(doc) ? doc.etiqueta : doc;
          if (!isText(label)) errors.push(error('DOCUMENT_LABEL_REQUIRED', 'Cada documento adicional requiere una etiqueta.', prefix + 'documentosAdicionales[' + docIndex + ']'));
        });
      }
      var optional = owner.documentosOpcionales || [];
      if (!Array.isArray(optional) || optional.some(function (doc) {
        var type = isObject(doc) ? doc.tipo : doc;
        return OPTIONAL_DOCUMENTS.indexOf(type) === -1;
      })) {
        errors.push(error('INVALID_OPTIONAL_DOCUMENT', 'Selecciona documentos opcionales válidos.', prefix + 'documentosOpcionales'));
      }
    }

    function validateInput(datos) {
      var errors = [];
      if (!isObject(datos)) return { ok: false, errors: [error('INVALID_INPUT', 'Se esperaba un objeto con los datos de la propiedad.')] };

      var keyResult = propertyKey.generatePropertyKey(datos);
      if (!keyResult.ok) {
        keyResult.errors.forEach(function (e) { errors.push(error(e.code, e.message, e.field || undefined)); });
      }
      ['titulo', 'direccion', 'ciudad'].forEach(function (field) {
        if (!isText(datos[field])) errors.push(error('REQUIRED_FIELD', 'Este campo es obligatorio.', field));
      });
      ['terrenoM2', 'construccionM2', 'precio'].forEach(function (field) {
        var value = datos[field];
        if (value !== undefined && value !== null && value !== '' && (typeof value !== 'number' || !isFinite(value) || value < 0)) errors.push(error('INVALID_NUMBER', 'Captura un número válido igual o mayor que cero.', field));
      });
      if (datos.moneda !== undefined && datos.moneda !== '' && datos.moneda !== 'MXN') errors.push(error('INVALID_CURRENCY', 'La moneda debe ser MXN.', 'moneda'));
      ['linkComercial', 'linkJuridico'].forEach(function (field) {
        if (isText(datos[field]) && !/^https?:\/\/\S+$/i.test(datos[field].trim())) {
          errors.push(error('INVALID_URL', 'El enlace debe ser una URL http o https válida.', field));
        }
      });
      if (!Array.isArray(datos.propietarios) || datos.propietarios.length === 0) {
        errors.push(error('OWNER_REQUIRED', 'Agrega al menos un propietario.', 'propietarios'));
      } else {
        datos.propietarios.forEach(function (owner, index) { validateOwner(owner, index, errors); });
      }
      return { ok: errors.length === 0, errors: errors, keyResult: keyResult };
    }

    function sanitizeExisting(existing) {
      return existing.map(function (p) {
        return {
          key: p.key || '', baseKey: p.baseKey || '', titulo: p.titulo || '',
          direccion: p.direccion || '', ciudad: p.ciudad || '', estatus: p.estatus || '',
          createdAt: p.createdAt || '', linkComercial: p.linkComercial || '', linkJuridico: p.linkJuridico || ''
        };
      });
    }

    function getBaseKey(validation) {
      return validation.keyResult.key;
    }

    function previewRegistration(datos) {
      var email = currentUser();
      if (!email || !policy || !policy.canRegister(email)) {
        return reject('PERMISO_DENEGADO', 'Tu cuenta no tiene permiso para registrar propiedades.', email);
      }
      var validation = validateInput(datos);
      if (!validation.ok) {
        return { ok: false, status: 'INVALID', errors: validation.errors };
      }
      var baseKey = getBaseKey(validation);
      var existing;
      try { existing = repository.findByBaseKey(baseKey); }
      catch (e) { return { ok: false, status: 'ERROR', errors: [error(e.code || 'REGISTRY_READ_FAILED', 'No fue posible consultar el Registro Central.')] }; }
      var resolution = propertyKey.resolveDuplicate(baseKey, existing, null);
      if (resolution.status === 'AVAILABLE') {
        return { ok: true, status: 'DISPONIBLE', baseKey: baseKey, proposedKey: baseKey, existing: [], warnings: resolution.warnings || [] };
      }
      return {
        ok: resolution.status === 'DUPLICATE_BLOCKED',
        status: resolution.status === 'DUPLICATE_BLOCKED' ? 'DUPLICADO' : 'REJECTED',
        baseKey: baseKey,
        proposedKey: resolution.proposedKey || null,
        existing: sanitizeExisting(resolution.existing || []),
        errors: resolution.errors || [],
        warnings: resolution.warnings || []
      };
    }

    function validateOperationId(operationId) {
      return typeof operationId === 'string' && UUID_RE.test(operationId);
    }

    function validateAuthorization(auth, email) {
      if (!auth) return { ok: true };
      if (!policy.canApproveDuplicate(email)) return { ok: false, code: 'PERMISO_DENEGADO', message: 'Tu cuenta no tiene permiso para autorizar duplicados.' };
      if (!isText(auth.motivo) || auth.motivo.trim().length < 10) {
        return { ok: false, code: 'AUTHORIZATION_REASON_REQUIRED', message: 'El motivo de autorización debe tener al menos 10 caracteres.' };
      }
      if (auth.by && String(auth.by).trim().toLowerCase() !== String(email).trim().toLowerCase()) {
        return { ok: false, code: 'AUTHORIZATION_INVALID', message: 'La autorización debe corresponder al usuario autenticado.' };
      }
      return { ok: true };
    }

    function redactReason(reason, datos) {
      var result = String(reason || '');
      (datos && datos.propietarios || []).forEach(function (owner) {
        ['nombreCompleto', 'telefono', 'correo'].forEach(function (field) {
          if (isText(owner[field])) result = result.split(owner[field]).join('[DATO OMITIDO]');
        });
      });
      ['titulo', 'direccion'].forEach(function (field) {
        if (datos && isText(datos[field])) result = result.split(datos[field]).join('[DATO OMITIDO]');
      });
      return result.slice(0, 300);
    }

    function buildDocuments(owner, ownerId, propertyId) {
      var documents = [];
      REQUIRED_DOCUMENTS.forEach(function (type) {
        documents.push({
          id: newId(), ownerId: ownerId, propertyId: propertyId, scope: 'PROPIETARIO', tipo: type, etiqueta: '',
          detalle: type === 'Identificación oficial' ? (owner.identificacionTipo || '') : '',
          estado: 'Pendiente', archivo: ''
        });
      });
      if (['casado(a)', 'viudo(a)'].indexOf(normalize(owner.estadoCivil)) !== -1) {
        documents.push({ id: newId(), ownerId: ownerId, propertyId: propertyId, scope: 'PROPIETARIO', tipo: 'Acta de matrimonio', etiqueta: '', detalle: '', estado: 'Pendiente', archivo: '' });
      }
      (owner.documentosOpcionales || []).forEach(function (doc) {
        var type = isObject(doc) ? doc.tipo : doc;
        if (documents.every(function (item) { return item.tipo !== type; })) {
          documents.push({ id: newId(), ownerId: ownerId, propertyId: propertyId, scope: 'PROPIETARIO', tipo: type, etiqueta: '', detalle: '', estado: 'Pendiente', archivo: '' });
        }
      });
      (owner.documentosAdicionales || []).forEach(function (doc) {
        var label = isObject(doc) ? doc.etiqueta : doc;
        documents.push({ id: newId(), ownerId: ownerId, propertyId: propertyId, scope: 'PROPIETARIO', tipo: 'Documento adicional', etiqueta: String(label).trim(), detalle: '', estado: 'Pendiente', archivo: '' });
      });
      return documents;
    }

    function getExpedienteStatus() {
      // Registro no consulta estructura ni accesibilidad Drive: solo el ciclo documental puede concluirlo.
      return 'Incompleto';
    }

    function buildPropertyDocuments(propertyId) {
      return REQUIRED_PROPERTY_DOCUMENTS.map(function (type) {
        return {
          id: newId(), ownerId: '', propertyId: propertyId, scope: 'PROPIEDAD',
          tipo: type, etiqueta: '', detalle: '', estado: 'Pendiente', archivo: ''
        };
      });
    }

    function buildRecords(datos, keyResult, finalKey, operationId, email, authorizationId) {
      var propertyId = newId();
      var timestamp = now();
      var owners = [];
      var documents = [];
      datos.propietarios.forEach(function (input, index) {
        var ownerId = newId();
        owners.push({
          id: ownerId, propertyId: propertyId, order: index + 1,
          nombreCompleto: input.nombreCompleto.trim(), telefono: input.telefono.trim(),
          correo: input.correo.trim(), estadoCivil: CIVIL_STATUSES.filter(function (v) { return normalize(v) === normalize(input.estadoCivil); })[0]
        });
        documents = documents.concat(buildDocuments(input, ownerId, propertyId));
      });
      documents = documents.concat(buildPropertyDocuments(propertyId));
      var components = keyResult.components;
      var property = {
        id: propertyId,
        key: finalKey,
        origin: components.origin.code,
        operation: components.operation.code,
        type: components.type.code,
        zone: components.zone.code,
        modalidades: keyResult.modalities && keyResult.modalities.length ? keyResult.modalities.slice() : [keyResult.modality || (Array.isArray(datos.modalidad) ? datos.modalidad[0] : datos.modalidad)],
        estatus: 'Activa',
        titulo: datos.titulo.trim(),
        direccion: datos.direccion.trim(),
        ciudad: datos.ciudad.trim(),
        propietarios: owners.map(function (o) { return o.nombreCompleto; }).join('; '),
        linkComercial: datos.linkComercial || '',
        linkJuridico: datos.linkJuridico || '',
        folderIds: '',
        createdAt: timestamp,
        updatedAt: timestamp,
        createdBy: email,
        updatedBy: email,
        technicalState: 'REGISTRADA',
        baseKey: keyResult.key,
        operationId: operationId,
        catalogVersion: keyResult.catalogVersion,
        authorizationId: authorizationId || '',
        expediente: getExpedienteStatus(documents),
        terrenoM2: datos.terrenoM2 === undefined || datos.terrenoM2 === '' ? '' : datos.terrenoM2,
        construccionM2: datos.construccionM2 === undefined || datos.construccionM2 === '' ? '' : datos.construccionM2,
        precio: datos.precio === undefined || datos.precio === '' ? '' : datos.precio,
        moneda: datos.moneda || 'MXN'
      };
      return { property: property, owners: owners, documents: documents };
    }

    function submitRegistration(request) {
      request = request || {};
      var operationId = request.operationId;
      var datos = request.datos;
      var authorization = request.autorizacion || null;
      var email = currentUser();
      if (!email || !policy || !policy.canRegister(email)) {
        return reject('PERMISO_DENEGADO', 'Tu cuenta no tiene permiso para registrar propiedades.', email, operationId);
      }
      if (!validateOperationId(operationId)) {
        return reject('INVALID_OPERATION_ID', 'La solicitud no contiene un operationId con formato UUID válido.', email, operationId);
      }
      var authValidation = validateAuthorization(authorization, email);
      if (!authValidation.ok) return reject(authValidation.code, authValidation.message, email, operationId);

      var validation = validateInput(datos);
      if (!validation.ok) {
        appendAudit(makeAudit('REGISTRO_RECHAZADO', { usuario: email, operationId: operationId, resultado: 'INVALID', detalle: { codigo: 'VALIDATION_FAILED', campos: validation.errors.map(function (e) { return e.field || e.code; }) } }));
        return { ok: false, status: 'INVALID', errors: validation.errors };
      }
      var baseKey = getBaseKey(validation);
      var authId = authorization ? newId() : '';
      var resolverAuthorization = authorization ? {
        authorized: true,
        by: email,
        baseKey: authorization.baseKey || baseKey,
        acknowledgedKeys: Array.isArray(authorization.acknowledgedKeys) ? authorization.acknowledgedKeys.slice() : []
      } : null;

      try {
        return lock.withLock(LOCK_TIMEOUT_MS, function () {
          var previous = repository.findByOperationId(operationId);
          if (previous) {
            if (previous.baseKey !== baseKey) {
              appendAudit(makeAudit('CONFLICTO_IDEMPOTENCIA', { usuario: email, operationId: operationId, claveBase: baseKey, resultado: 'IDEMPOTENCY_CONFLICT', detalle: { claveBaseRegistrada: previous.baseKey || '' } }));
              return { ok: false, status: 'REJECTED', errors: [error('IDEMPOTENCY_CONFLICT', 'Este operationId ya fue utilizado para otra clasificación.')] };
            }
            appendAudit(makeAudit('REINTENTO_RECONOCIDO', { usuario: email, operationId: operationId, claveBase: baseKey, claveAsignada: previous.key, idInterno: previous.id, resultado: 'REPLAYED' }));
            return { ok: true, status: 'REPLAYED', id: previous.id, key: previous.key, baseKey: previous.baseKey, technicalState: previous.technicalState, expediente: previous.expediente };
          }

          var existing = repository.findByBaseKey(baseKey);
          var resolution = propertyKey.resolveDuplicate(baseKey, existing, resolverAuthorization);
          if (resolution.status === 'DUPLICATE_BLOCKED') {
            appendAudit(makeAudit('DUPLICADO_DETECTADO', { usuario: email, operationId: operationId, claveBase: baseKey, resultado: 'DUPLICATE_BLOCKED', detalle: { clavesExistentes: (resolution.existing || []).map(function (p) { return p.key; }) } }));
            return { ok: false, status: 'DUPLICADO', baseKey: baseKey, proposedKey: resolution.proposedKey, existing: sanitizeExisting(resolution.existing || []), errors: resolution.errors || [] };
          }
          if (resolution.status === 'REJECTED') {
            appendAudit(makeAudit('AUTORIZACION_RECHAZADA', { usuario: email, operationId: operationId, claveBase: baseKey, resultado: (resolution.errors[0] || {}).code || 'REJECTED' }));
            return { ok: false, status: 'REJECTED', baseKey: baseKey, existing: sanitizeExisting(resolution.existing || []), errors: resolution.errors || [] };
          }

          if (authorization && resolution.status === 'AVAILABLE') {
            // No había duplicado: la autorización no se consume ni se asocia al registro.
            authId = '';
          }
          var records = buildRecords(datos, validation.keyResult, resolution.key, operationId, email, authId);
          var auditEvent = makeAudit(resolution.status === 'DUPLICATE_AUTHORIZED' ? 'DUPLICADO_AUTORIZADO' : 'REGISTRO_CREADO', {
            usuario: email,
            operationId: operationId,
            claveBase: baseKey,
            claveAsignada: resolution.key,
            idInterno: records.property.id,
            resultado: 'OK',
            detalle: resolution.status === 'DUPLICATE_AUTHORIZED' ? {
              idAutorizacion: authId,
              clavesRevisadas: (resolution.existing || []).map(function (p) { return p.key; }),
              motivo: redactReason(authorization.motivo, datos)
            } : {}
          });
          repository.insertWithAudit({
            property: records.property,
            owners: records.owners,
            documents: records.documents,
            audit: [auditEvent]
          });
          return {
            ok: true,
            status: resolution.status === 'DUPLICATE_AUTHORIZED' ? 'DUPLICATE_AUTHORIZED' : 'CREATED',
            id: records.property.id,
            key: records.property.key,
            baseKey: records.property.baseKey,
            technicalState: records.property.technicalState,
            expediente: records.property.expediente,
            ownerCount: records.owners.length,
            documentCount: records.documents.length,
            authorizationId: records.property.authorizationId
          };
        });
      } catch (e) {
        if (e && e.code === 'LOCK_TIMEOUT') {
          return { ok: false, status: 'RETRYABLE', errors: [error('LOCK_TIMEOUT', 'El Registro Central está ocupado. Intenta nuevamente con el mismo operationId.')] };
        }
        if (e && e.code === 'KEY_ALREADY_EXISTS') {
          return { ok: false, status: 'RETRYABLE', errors: [error('KEY_ALREADY_EXISTS', 'La clave fue registrada por otra solicitud. Vuelve a consultar antes de intentar de nuevo.')] };
        }
        appendAudit(makeAudit('ERROR_REGISTRO', { usuario: email, operationId: operationId, claveBase: baseKey, resultado: (e && e.code) || 'WRITE_FAILED', detalle: { codigo: (e && e.code) || 'WRITE_FAILED' } }));
        return { ok: false, status: 'ERROR', errors: [error((e && e.code) || 'REGISTRATION_FAILED', 'No fue posible completar el registro. Puedes reintentar con el mismo operationId.')] };
      }
    }

    return {
      previewRegistration: previewRegistration,
      submitRegistration: submitRegistration,
      getExpedienteStatus: getExpedienteStatus,
      constants: Object.freeze({ LOCK_TIMEOUT_MS: LOCK_TIMEOUT_MS, REQUIRED_DOCUMENTS: REQUIRED_DOCUMENTS.slice(), OPTIONAL_DOCUMENTS: OPTIONAL_DOCUMENTS.slice() })
    };
  }

  return { create: create };
})();
