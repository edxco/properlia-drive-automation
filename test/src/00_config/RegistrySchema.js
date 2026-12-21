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
      decoders: Object.freeze({ modalidades: 'list', folderIds: 'json' })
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
        'id', 'ownerId', 'tipo', 'etiqueta', 'detalle', 'estado', 'archivo'
      ]),
      headers: Object.freeze([
        'ID de documento', 'ID de propietario', 'Tipo', 'Etiqueta', 'Detalle', 'Estado', 'Archivo'
      ]),
      required: Object.freeze(['id', 'ownerId', 'tipo', 'estado']),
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
      var number = Number(value);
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
    }
    if (sheetName === SHEETS.PROPIETARIOS &&
        (typeof record.order !== 'number' || !isFinite(record.order) || record.order < 1)) {
      errors.push({ code: 'INVALID_FIELD_TYPE', field: 'order' });
    }
    return { ok: errors.length === 0, errors: errors };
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
    sheetNames: sheetNames,
    headers: headers,
    validateRecord: validateRecord,
    toRow: toRow,
    fromRow: fromRow
  });
})();
