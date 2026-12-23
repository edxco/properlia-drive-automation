/**
 * Esquema del Registro Central (Fase 2.2 · T2).
 *
 * Define las columnas y la conversión entre registros de dominio y filas de Sheets.
 * No accede a Google Sheets ni a servicios de Apps Script.
 *
 * Convenciones:
 * - Las columnas se escriben en el orden declarado aquí.
 * - Los campos opcionales se serializan como cadena vacía.
 * - `modalidades` se almacena como texto separado por punto y coma.
 * - `folderIds` se almacena como JSON para conservar su estructura.
 * - Las fechas se representan como texto ISO-8601.
 */
var RegistrySchema = (function () {
  var DOCUMENT_SCOPES = Object.freeze({ OWNER: 'PROPIETARIO', PROPERTY: 'PROPIEDAD' });
  var PROPERTY_DOCUMENT_CATALOG = Object.freeze({
    required: Object.freeze([
      'Contrato de servicio', 'Predial', 'Recibo de luz', 'Escrituras', 'Plano'
    ]),
    optional: Object.freeze([
      'Agua de no adeudo', 'Alineamiento y número oficial',
      'Factura complemento'
    ])
  });
  var FOLDER_IDS_VERSION = 2;
  var SHEETS = Object.freeze({
    PROPIEDADES: 'Propiedades',
    PROPIETARIOS: 'Propietarios',
    DOCUMENTOS: 'Documentos',
    AUDITORIA: 'Auditoria'
  });

  var DEFINITIONS = Object.freeze({
    Propiedades: Object.freeze({
      fields: Object.freeze([
        'id', 'key', 'origin', 'operation', 'type', 'zone', 'modalidades',
        'estatus', 'titulo', 'direccion', 'ciudad', 'propietarios',
        'linkComercial', 'linkJuridico', 'folderIds', 'createdAt', 'updatedAt',
        'createdBy', 'updatedBy', 'technicalState', 'baseKey', 'operationId',
        'catalogVersion', 'authorizationId', 'expediente',
        'terrenoM2', 'construccionM2', 'precio', 'moneda'
      ]),
      headers: Object.freeze([
        'ID interno', 'Clave institucional', 'Origen', 'Operación original', 'Tipo', 'Zona',
        'Modalidad comercial vigente', 'Estatus', 'Título', 'Dirección', 'Ciudad', 'Propietarios',
        'Link Comercial', 'Link Jurídico', 'IDs de carpetas', 'Fecha de creación',
        'Fecha de modificación', 'Usuario creador', 'Usuario modificador', 'Estado técnico',
        'Clave base', 'operationId', 'Versión de catálogo', 'ID de autorización', 'Estado del expediente',
        'Terreno (m²)', 'Construcción (m²)', 'Precio', 'Moneda'
      ]),
      required: Object.freeze([
        'id', 'key', 'origin', 'operation', 'type', 'zone', 'modalidades',
        'estatus', 'titulo', 'direccion', 'ciudad', 'propietarios', 'createdAt', 'updatedAt',
        'createdBy', 'updatedBy', 'technicalState', 'baseKey', 'operationId',
        'catalogVersion', 'expediente'
      ]),
      encoders: Object.freeze({ modalidades: 'list', folderIds: 'json' }),
      // Sheets can return formatted numeric cells as strings (for example "3,150,000").
      // Normalize these on reads so lifecycle updates can validate historical rows.
      decoders: Object.freeze({
        modalidades: 'list', folderIds: 'json',
        terrenoM2: 'number', construccionM2: 'number', precio: 'number'
      })
    }),
    Propietarios: Object.freeze({
      fields: Object.freeze([
        'id', 'propertyId', 'order', 'nombreCompleto', 'telefono', 'correo', 'estadoCivil'
      ]),
      headers: Object.freeze([
        'ID de propietario', 'ID interno de la propiedad', 'Orden', 'Nombre completo',
        'Teléfono', 'Correo electrónico', 'Estado civil'
      ]),
      required: Object.freeze([
        'id', 'propertyId', 'order', 'nombreCompleto', 'telefono', 'correo', 'estadoCivil'
      ]),
      encoders: Object.freeze({}),
      decoders: Object.freeze({ order: 'number' })
    }),
    Documentos: Object.freeze({
      fields: Object.freeze([
        'id', 'ownerId', 'tipo', 'etiqueta', 'detalle', 'estado', 'archivo',
        'scope', 'propertyId', 'driveFileId', 'verified', 'receivedAt', 'receivedBy'
      ]),
      headers: Object.freeze([
        'ID de documento', 'ID de propietario', 'Tipo', 'Etiqueta', 'Detalle', 'Estado', 'Archivo',
        'Ámbito', 'ID de propiedad', 'ID de archivo Drive', 'Verificado', 'Fecha de recepción', 'Usuario receptor'
      ]),
      // ownerId remains in its historical position and may be blank for PROPIEDAD.
      // New rows must use scope; legacy rows without scope are interpreted as PROPIETARIO.
      required: Object.freeze(['id', 'tipo', 'estado']),
      encoders: Object.freeze({}),
      decoders: Object.freeze({})
    }),
    Auditoria: Object.freeze({
      fields: Object.freeze([
        'fecha', 'entorno', 'evento', 'operationId', 'usuario', 'claveBase',
        'claveAsignada', 'idInterno', 'resultado', 'detalle'
      ]),
      headers: Object.freeze([
        'Fecha', 'Entorno', 'Evento', 'operationId', 'Usuario', 'Clave base',
        'Clave asignada', 'ID interno', 'Resultado', 'Detalle (JSON breve)'
      ]),
      required: Object.freeze(['fecha', 'entorno', 'evento', 'resultado']),
      encoders: Object.freeze({ detalle: 'json' }),
      decoders: Object.freeze({ detalle: 'json' })
    })
  });

  function isBlank(value) {
    return value === undefined || value === null ||
      (typeof value === 'string' && value.trim() === '');
  }

  function definition(sheetName) {
    var def = DEFINITIONS[sheetName];
    if (!def) throw new Error('UNKNOWN_REGISTRY_SHEET: ' + sheetName);
    return def;
  }

  function encode(value, kind, field) {
    if (value === undefined || value === null || value === '') return '';
    if (kind === 'list') {
      if (!Array.isArray(value)) throw new Error('INVALID_FIELD_TYPE: ' + field + ' debe ser una lista.');
      return value.map(function (item) { return String(item); }).join('; ');
    }
    if (kind === 'json') return JSON.stringify(value);
    if (typeof value === 'object') throw new Error('INVALID_FIELD_TYPE: ' + field + ' debe ser un valor simple.');
    return value;
  }

  function decode(value, kind, field) {
    if (value === undefined || value === null || value === '') {
      if (kind === 'list') return [];
      if (kind === 'json') return null;
      return '';
    }
    if (kind === 'list') {
      if (Array.isArray(value)) return value.slice();
      return String(value).split(';').map(function (item) { return item.trim(); }).filter(Boolean);
    }
    if (kind === 'json') {
      if (typeof value !== 'string') return value;
      try { return JSON.parse(value); }
      catch (e) { throw new Error('INVALID_JSON_FIELD: ' + field); }
    }
    if (kind === 'number') {
      var numericValue = value;
      if (typeof value === 'string') {
        numericValue = value.trim();
        if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(numericValue)) {
          numericValue = numericValue.replace(/,/g, '');
        }
      }
      var number = Number(numericValue);
      if (!isFinite(number)) throw new Error('INVALID_NUMBER_FIELD: ' + field);
      return number;
    }
    return value;
  }

  function validateRecord(sheetName, record) {
    var def = definition(sheetName);
    var errors = [];
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      return { ok: false, errors: [{ code: 'INVALID_RECORD', field: null }] };
    }
    def.required.forEach(function (field) {
      if (isBlank(record[field])) errors.push({ code: 'REQUIRED_FIELD', field: field });
    });
    if (sheetName === SHEETS.PROPIEDADES &&
        (!Array.isArray(record.modalidades) || record.modalidades.length === 0)) {
      errors.push({ code: 'INVALID_FIELD_TYPE', field: 'modalidades' });
    }
    if (sheetName === SHEETS.PROPIEDADES) {
      ['terrenoM2', 'construccionM2', 'precio'].forEach(function (field) {
        var value = record[field];
        if (value !== undefined && value !== null && value !== '' && (typeof value !== 'number' || !isFinite(value) || value < 0)) errors.push({ code: 'INVALID_FIELD_TYPE', field: field });
      });
      if (record.moneda !== undefined && record.moneda !== '' && record.moneda !== 'MXN') errors.push({ code: 'INVALID_FIELD_VALUE', field: 'moneda' });
      var folderErrors = validateFolderIds(record.folderIds);
      folderErrors.forEach(function (item) { errors.push(item); });
    }
    if (sheetName === SHEETS.DOCUMENTOS) {
      var scope = record.scope || DOCUMENT_SCOPES.OWNER;
      if (scope !== DOCUMENT_SCOPES.OWNER && scope !== DOCUMENT_SCOPES.PROPERTY) {
        errors.push({ code: 'INVALID_FIELD_VALUE', field: 'scope' });
      }
      if (scope === DOCUMENT_SCOPES.OWNER && isBlank(record.ownerId)) {
        errors.push({ code: 'REQUIRED_FIELD', field: 'ownerId' });
      }
      if (scope === DOCUMENT_SCOPES.PROPERTY && (isBlank(record.propertyId) || !isBlank(record.ownerId))) {
        errors.push({ code: 'INVALID_DOCUMENT_SCOPE', field: 'propertyId' });
      }
      if (!isBlank(record.propertyId) && !isValidId(record.propertyId)) errors.push({ code: 'INVALID_IDENTIFIER', field: 'propertyId' });
      if (!isBlank(record.ownerId) && !isValidId(record.ownerId)) errors.push({ code: 'INVALID_IDENTIFIER', field: 'ownerId' });
      if (!isBlank(record.driveFileId) && !isValidId(record.driveFileId)) {
        errors.push({ code: 'INVALID_IDENTIFIER', field: 'driveFileId' });
      }
      if (record.verified !== undefined && record.verified !== '' && typeof record.verified !== 'boolean') {
        errors.push({ code: 'INVALID_FIELD_TYPE', field: 'verified' });
      }
      if (record.estado === 'Recibido') {
        if (isBlank(record.driveFileId) && isBlank(record.archivo)) errors.push({ code: 'DOCUMENT_FILE_REQUIRED', field: 'archivo' });
        if (record.verified !== true) errors.push({ code: 'DOCUMENT_NOT_VERIFIED', field: 'verified' });
      }
    }
    if (sheetName === SHEETS.PROPIETARIOS &&
        (typeof record.order !== 'number' || !isFinite(record.order) || record.order < 1)) {
      errors.push({ code: 'INVALID_FIELD_TYPE', field: 'order' });
    }
    return { ok: errors.length === 0, errors: errors };
  }

  function isValidId(value) {
    return typeof value === 'string' && /^[A-Za-z0-9_-]{10,}$/.test(value);
  }

  /**
   * folderIds v2 (actual): {version:2, folders:{ROL:id}, legacy?}.
   * v1 ({version:1, rootId, folders}) y los mapas sin versión siguen siendo legibles.
   */
  function validateFolderIds(value) {
    if (isBlank(value)) return [];
    var invalid = [{ code: 'INVALID_FOLDER_IDS', field: 'folderIds' }];
    var parsed = value;
    if (typeof value === 'string') {
      try { parsed = JSON.parse(value); }
      catch (e) { return invalid; }
    }
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.version === undefined) return [];
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
        !parsed.folders || typeof parsed.folders !== 'object' || Array.isArray(parsed.folders)) return invalid;
    if (parsed.version === 1) {
      if (!isValidId(parsed.rootId)) return invalid;
    } else if (parsed.version !== FOLDER_IDS_VERSION || !Object.keys(parsed.folders).length) {
      return invalid;
    }
    var errors = [];
    Object.keys(parsed.folders).forEach(function (role) {
      if (!/^[A-Z][A-Z0-9_]*$/.test(role) || !isValidId(parsed.folders[role])) {
        errors.push({ code: 'INVALID_FOLDER_IDS', field: 'folderIds.' + role });
      }
    });
    return errors;
  }

  function validateDocumentOperation(operation) {
    var errors = [];
    if (!operation || typeof operation !== 'object' || Array.isArray(operation)) {
      return [{ code: 'INVALID_OPERATION', field: null }];
    }
    if (!isValidId(operation.operationId)) errors.push({ code: 'INVALID_OPERATION_ID', field: 'operationId' });
    if (!isValidId(operation.propertyId)) errors.push({ code: 'INVALID_IDENTIFIER', field: 'propertyId' });
    if (operation.scope !== DOCUMENT_SCOPES.OWNER && operation.scope !== DOCUMENT_SCOPES.PROPERTY) {
      errors.push({ code: 'INVALID_FIELD_VALUE', field: 'scope' });
    }
    if (operation.scope === DOCUMENT_SCOPES.OWNER && !isValidId(operation.ownerId)) {
      errors.push({ code: 'INVALID_IDENTIFIER', field: 'ownerId' });
    }
    if (operation.scope === DOCUMENT_SCOPES.PROPERTY && !isBlank(operation.ownerId)) {
      errors.push({ code: 'INVALID_DOCUMENT_SCOPE', field: 'ownerId' });
    }
    return errors;
  }

  function headers(sheetName) {
    var def = definition(sheetName);
    return (def.headers || def.fields).slice();
  }

  function toRow(sheetName, record) {
    var def = definition(sheetName);
    var validation = validateRecord(sheetName, record);
    if (!validation.ok) {
      var error = new Error('INVALID_REGISTRY_RECORD: ' + validation.errors.map(function (item) {
        return item.field || item.code;
      }).join(', '));
      error.code = 'INVALID_REGISTRY_RECORD';
      error.details = validation.errors;
      throw error;
    }
    return def.fields.map(function (field) {
      return encode(record[field], def.encoders[field], field);
    });
  }

  function fromRow(sheetName, row) {
    var def = definition(sheetName);
    if (!Array.isArray(row) || row.length !== def.fields.length) {
      throw new Error('INVALID_REGISTRY_ROW_LENGTH: ' + sheetName);
    }
    var record = {};
    def.fields.forEach(function (field, index) {
      record[field] = decode(row[index], def.decoders[field], field);
    });
    return record;
  }

  function sheetNames() {
    return Object.keys(DEFINITIONS);
  }

  return Object.freeze({
    SHEETS: SHEETS,
    DOCUMENT_SCOPES: DOCUMENT_SCOPES,
    PROPERTY_DOCUMENT_CATALOG: PROPERTY_DOCUMENT_CATALOG,
    FOLDER_IDS_VERSION: FOLDER_IDS_VERSION,
    sheetNames: sheetNames,
    headers: headers,
    validateRecord: validateRecord,
    validateFolderIds: validateFolderIds,
    validateDocumentOperation: validateDocumentOperation,
    toRow: toRow,
    fromRow: fromRow
  });
})();
