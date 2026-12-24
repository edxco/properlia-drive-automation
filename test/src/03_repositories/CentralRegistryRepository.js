/**
 * Repositorio del Registro Central sobre Google Sheets API v4 (Fase 2.2 · T5).
 *
 * Contrato consumido por RegistrationService:
 * - findByBaseKey(baseKey)
 * - findById(id)
 * - findByOperationId(operationId)
 * - insertWithAudit({ property, owners, documents, audit })
 * - appendAudit(event)
 * - listKeys()
 *
 * Una alta agrega Propiedades, Propietarios, Documentos y Auditoria mediante
 * una sola llamada Spreadsheets.batchUpdate con appendCells. Sheets aplica
 * todas las solicitudes del batch o ninguna.
 *
 * Dependencias inyectables:
 *   spreadsheetId: ID de la Hoja TEST
 *   sheetRepository: adaptador SheetRepository
 *   sheetsApi: servicio avanzado Sheets (solo para pruebas)
 *   schema: RegistrySchema
 */
var CentralRegistryRepository = (function () {
  var TAB_ORDER = ['Propiedades', 'Propietarios', 'Documentos', 'Auditoria'];
  var IMMUTABLE_PROPERTY_FIELDS = [
    'id', 'key', 'origin', 'operation', 'type', 'zone', 'createdAt', 'createdBy',
    'baseKey', 'operationId', 'catalogVersion', 'authorizationId'
  ];
  var IMMUTABLE_DOCUMENT_FIELDS = ['id', 'ownerId', 'propertyId', 'scope', 'tipo', 'etiqueta'];

  function codedError(code, message) {
    var error = new Error(message || code);
    error.code = code;
    return error;
  }

  function isBlankRow(row) {
    return !row || row.every(function (value) { return value === '' || value === null || value === undefined; });
  }

  function columnName(number) {
    var name = '';
    while (number > 0) {
      var remainder = (number - 1) % 26;
      name = String.fromCharCode(65 + remainder) + name;
      number = Math.floor((number - 1) / 26);
    }
    return name;
  }

  function cellData(value) {
    if (typeof value === 'number' && isFinite(value)) {
      return { userEnteredValue: { numberValue: value } };
    }
    if (typeof value === 'boolean') {
      return { userEnteredValue: { boolValue: value } };
    }
    return { userEnteredValue: { stringValue: value === null || value === undefined ? '' : String(value) } };
  }

  function rowData(row) {
    return { values: row.map(cellData) };
  }

  function create(deps) {
    deps = deps || {};
    var spreadsheetId = deps.spreadsheetId;
    var sheetRepo = deps.sheetRepository || (typeof SheetRepository !== 'undefined' ? SheetRepository : null);
    var schema = deps.schema || (typeof RegistrySchema !== 'undefined' ? RegistrySchema : null);
    var sheetsApi = deps.sheetsApi || null;
    var sheetMap = null;

    if (typeof spreadsheetId !== 'string' || !spreadsheetId.trim()) {
      throw codedError('REGISTRY_ID_REQUIRED', 'Se requiere el ID de la Hoja del Registro Central.');
    }
    if (!sheetRepo || !schema) {
      throw codedError('REPOSITORY_DEPENDENCY_MISSING', 'No están disponibles SheetRepository o RegistrySchema.');
    }

    function getSheetMap_() {
      if (sheetMap) return sheetMap;
      var spreadsheet;
      try { spreadsheet = sheetRepo.getSpreadsheet(spreadsheetId, sheetsApi); }
      catch (error) {
        throw codedError(error.code || 'REGISTRY_METADATA_READ_FAILED', 'No fue posible consultar la estructura del Registro Central.');
      }
      var map = {};
      (spreadsheet.sheets || []).forEach(function (sheet) {
        var properties = sheet.properties || {};
        if (properties.title && typeof properties.sheetId === 'number') map[properties.title] = properties.sheetId;
      });
      TAB_ORDER.forEach(function (tab) {
        if (map[tab] === undefined) throw codedError('REGISTRY_SHEET_MISSING', 'Falta la pestaña requerida: ' + tab + '.');
        var headers = schema.headers(tab);
        var headerRange = sheetRepo.quote(tab) + '!A:' + columnName(headers.length);
        var headerValues;
        try { headerValues = sheetRepo.readValues(spreadsheetId, headerRange, sheetsApi); }
        catch (readError) {
          throw codedError(readError.code || 'REGISTRY_HEADERS_READ_FAILED', 'No fue posible validar los encabezados de ' + tab + '.');
        }
        var actual = headerValues.length ? headerValues[0] : [];
        if (actual.length !== headers.length || headers.some(function (header, index) { return actual[index] !== header; })) {
          throw codedError('REGISTRY_SCHEMA_MISMATCH', 'Los encabezados de la pestaña ' + tab + ' no coinciden con el esquema aprobado.');
        }
      });
      sheetMap = map;
      return sheetMap;
    }

    function readTab_(tab) {
      var map = getSheetMap_();
      var headers = schema.headers(tab);
      var range = sheetRepo.quote(tab) + '!A:' + columnName(headers.length);
      var values;
      try { values = sheetRepo.readValues(spreadsheetId, range, sheetsApi); }
      catch (error) {
        throw codedError(error.code || 'REGISTRY_READ_FAILED', 'No fue posible leer la pestaña ' + tab + '.');
      }
      if (!values.length) throw codedError('REGISTRY_HEADERS_MISSING', 'La pestaña ' + tab + ' no contiene encabezados.');
      var actualHeaders = values[0] || [];
      if (actualHeaders.length !== headers.length || headers.some(function (header, index) { return actualHeaders[index] !== header; })) {
        throw codedError('REGISTRY_SCHEMA_MISMATCH', 'Los encabezados de la pestaña ' + tab + ' no coinciden con el esquema aprobado.');
      }
      var records = [];
      for (var i = 1; i < values.length; i++) {
        var row = values[i] || [];
        if (isBlankRow(row)) continue;
        if (row.length > headers.length) throw codedError('REGISTRY_SCHEMA_MISMATCH', 'La pestaña ' + tab + ' contiene columnas adicionales.');
        while (row.length < headers.length) row.push('');
        records.push({ rowNumber: i + 1, record: schema.fromRow(tab, row) });
      }
      return records;
    }

    function findProperty_(predicate) {
      return readTab_('Propiedades').filter(function (item) { return predicate(item.record); }).map(function (item) {
        return item.record;
      });
    }

    function appendRequest_(tab, rows) {
      if (!rows.length) return null;
      return {
        appendCells: {
          sheetId: getSheetMap_()[tab],
          rows: rows.map(rowData),
          fields: 'userEnteredValue'
        }
      };
    }

    function insertWithAudit(bundle) {
      bundle = bundle || {};
      var property = bundle.property;
      var owners = bundle.owners || [];
      var documents = bundle.documents || [];
      var audit = bundle.audit || [];
      if (!property) throw codedError('PROPERTY_REQUIRED', 'La escritura requiere un registro de propiedad.');
      if (!Array.isArray(owners) || !Array.isArray(documents) || !Array.isArray(audit)) {
        throw codedError('INVALID_REGISTRY_BATCH', 'Propietarios, documentos y auditoría deben ser listas.');
      }

      // La conversión/validación completa ocurre antes de contactar la API de escritura.
      var propertyRows = [schema.toRow('Propiedades', property)];
      var ownerRows = owners.map(function (owner) { return schema.toRow('Propietarios', owner); });
      var documentRows = documents.map(function (document) { return schema.toRow('Documentos', document); });
      var auditRows = audit.map(function (event) { return schema.toRow('Auditoria', event); });

      var requests = [
        appendRequest_('Propiedades', propertyRows),
        appendRequest_('Propietarios', ownerRows),
        appendRequest_('Documentos', documentRows),
        appendRequest_('Auditoria', auditRows)
      ].filter(Boolean);
      sheetRepo.batchUpdate(spreadsheetId, requests, sheetsApi);
      return property;
    }

    function appendDocument(record) {
      var row = schema.toRow('Documentos', record);
      sheetRepo.batchUpdate(spreadsheetId, [appendRequest_('Documentos', [row])], sheetsApi);
      return record;
    }

    function appendAudit(event) {
      var row = schema.toRow('Auditoria', event);
      sheetRepo.batchUpdate(spreadsheetId, [appendRequest_('Auditoria', [row])], sheetsApi);
      return event;
    }

    function propertyUpdate_(id, changes) {
      if (!id || !changes || typeof changes !== 'object' || Array.isArray(changes)) {
        throw codedError('INVALID_UPDATE', 'Se requiere un ID y un objeto de cambios.');
      }
      Object.keys(changes).forEach(function (field) {
        if (IMMUTABLE_PROPERTY_FIELDS.indexOf(field) !== -1) {
          throw codedError('IMMUTABLE_FIELD', 'No se puede modificar el campo inmutable: ' + field + '.');
        }
      });
      var rows = readTab_('Propiedades');
      var found = null;
      rows.some(function (item) {
        if (item.record.id === id) { found = item; return true; }
        return false;
      });
      if (!found) return null;
      var updated = {};
      Object.keys(found.record).forEach(function (field) { updated[field] = found.record[field]; });
      Object.keys(changes).forEach(function (field) {
        if (!Object.prototype.hasOwnProperty.call(updated, field)) {
          throw codedError('UNKNOWN_PROPERTY_FIELD', 'Campo de propiedad desconocido: ' + field + '.');
        }
        updated[field] = changes[field];
      });
      var row = schema.toRow('Propiedades', updated);
      var request = {
        updateCells: {
          start: { sheetId: getSheetMap_().Propiedades, rowIndex: found.rowNumber - 1, columnIndex: 0 },
          rows: [rowData(row)],
          fields: 'userEnteredValue'
        }
      };
      return { updated: updated, request: request };
    }

    function updateById(id, changes) {
      var update = propertyUpdate_(id, changes);
      if (!update) return null;
      sheetRepo.batchUpdate(spreadsheetId, [update.request], sheetsApi);
      return update.updated;
    }

    /** Cambio de propiedad y evento de auditoría en un solo batch atómico. */
    function updateByIdAndAppendAudit(id, changes, event) {
      if (!event) throw codedError('AUDIT_EVENT_REQUIRED', 'El cambio requiere un evento de auditoría.');
      var update = propertyUpdate_(id, changes);
      if (!update) return null;
      var auditRow = schema.toRow('Auditoria', event);
      sheetRepo.batchUpdate(spreadsheetId, [update.request, appendRequest_('Auditoria', [auditRow])], sheetsApi);
      return update.updated;
    }

    function updateDocumentById(id, changes) {
      if (!id || !changes || typeof changes !== 'object' || Array.isArray(changes)) {
        throw codedError('INVALID_UPDATE', 'Se requiere un ID de documento y un objeto de cambios.');
      }
      Object.keys(changes).forEach(function (field) {
        if (IMMUTABLE_DOCUMENT_FIELDS.indexOf(field) !== -1) {
          throw codedError('IMMUTABLE_FIELD', 'No se puede modificar el campo documental inmutable: ' + field + '.');
        }
      });
      var rows = readTab_('Documentos');
      var found = null;
      rows.some(function (item) {
        if (item.record.id === id) { found = item; return true; }
        return false;
      });
      if (!found) return null;
      var updated = {};
      Object.keys(found.record).forEach(function (field) { updated[field] = found.record[field]; });
      Object.keys(changes).forEach(function (field) {
        if (!Object.prototype.hasOwnProperty.call(updated, field)) {
          throw codedError('UNKNOWN_DOCUMENT_FIELD', 'Campo documental desconocido: ' + field + '.');
        }
        updated[field] = changes[field];
      });
      var row = schema.toRow('Documentos', updated);
      sheetRepo.batchUpdate(spreadsheetId, [{
        updateCells: {
          start: { sheetId: getSheetMap_().Documentos, rowIndex: found.rowNumber - 1, columnIndex: 0 },
          rows: [rowData(row)], fields: 'userEnteredValue'
        }
      }], sheetsApi);
      return updated;
    }

    function updateDocumentAndAppendAudit(id, changes, event) {
      if (!event) throw codedError('AUDIT_EVENT_REQUIRED', 'La verificación requiere un evento de auditoría.');
      if (!id || !changes || typeof changes !== 'object' || Array.isArray(changes)) {
        throw codedError('INVALID_UPDATE', 'Se requiere un ID de documento y un objeto de cambios.');
      }
      Object.keys(changes).forEach(function (field) {
        if (IMMUTABLE_DOCUMENT_FIELDS.indexOf(field) !== -1) {
          throw codedError('IMMUTABLE_FIELD', 'No se puede modificar el campo documental inmutable: ' + field + '.');
        }
      });
      var rows = readTab_('Documentos');
      var found = null;
      rows.some(function (item) {
        if (item.record.id === id) { found = item; return true; }
        return false;
      });
      if (!found) return null;
      var updated = {};
      Object.keys(found.record).forEach(function (field) { updated[field] = found.record[field]; });
      Object.keys(changes).forEach(function (field) {
        if (!Object.prototype.hasOwnProperty.call(updated, field)) throw codedError('UNKNOWN_DOCUMENT_FIELD');
        updated[field] = changes[field];
      });
      var documentRow = schema.toRow('Documentos', updated);
      var auditRow = schema.toRow('Auditoria', event);
      sheetRepo.batchUpdate(spreadsheetId, [
        { updateCells: {
          start: { sheetId: getSheetMap_().Documentos, rowIndex: found.rowNumber - 1, columnIndex: 0 },
          rows: [rowData(documentRow)], fields: 'userEnteredValue'
        } },
        appendRequest_('Auditoria', [auditRow])
      ], sheetsApi);
      return updated;
    }

    return Object.freeze({
      findByBaseKey: function (baseKey) {
        if (typeof baseKey !== 'string' || !baseKey) return [];
        var escaped = baseKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        var legacyPattern = new RegExp('^' + escaped + '(?:-\\d{2})?$');
        return findProperty_(function (property) {
          return property.baseKey === baseKey || (!property.baseKey && legacyPattern.test(property.key || ''));
        });
      },
      findById: function (id) {
        if (!id) return null;
        var matches = findProperty_(function (property) { return property.id === id; });
        return matches.length ? matches[0] : null;
      },
      findByKey: function (key) {
        if (typeof key !== 'string' || !key.trim()) return [];
        var exact = key.trim();
        return findProperty_(function (property) { return property.key === exact; });
      },
      findByOperationId: function (operationId) {
        if (!operationId) return null;
        var matches = findProperty_(function (property) { return property.operationId === operationId; });
        return matches.length ? matches[0] : null;
      },
      listOwners: function (propertyId) {
        if (!propertyId) return [];
        return readTab_('Propietarios').map(function (item) { return item.record; }).filter(function (owner) {
          return owner.propertyId === propertyId;
        });
      },
      listDocuments: function (propertyId) {
        if (!propertyId) return [];
        var ownerIds = readTab_('Propietarios').map(function (item) { return item.record; }).filter(function (owner) {
          return owner.propertyId === propertyId;
        }).map(function (owner) { return owner.id; });
        return readTab_('Documentos').map(function (item) { return item.record; }).filter(function (document) {
          return document.propertyId === propertyId || ownerIds.indexOf(document.ownerId) !== -1;
        });
      },
      listKeys: function () {
        return findProperty_(function () { return true; }).map(function (property) { return property.key; });
      },
      insertWithAudit: insertWithAudit,
      appendDocument: appendDocument,
      appendAudit: appendAudit,
      updateById: updateById,
      updateByIdAndAppendAudit: updateByIdAndAppendAudit,
      updateDocumentById: updateDocumentById,
      updateDocumentAndAppendAudit: updateDocumentAndAppendAudit
    });
  }

  return Object.freeze({ create: create });
})();
