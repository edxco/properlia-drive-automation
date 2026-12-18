/**
 * Barreras del entorno PROD para el Registro Central de producción.
 * La carpeta raíz se conserva como referencia de configuración, pero no se consulta
 * en tiempo de ejecución: el acceso queda limitado al ID exacto de la hoja autorizada.
 * La hoja se valida por ID, nombre, pestañas y encabezados antes de operar.
 */
var EnvironmentGuard = (function () {
  function assertProdEnv() {
    var env = Config.getEnv();
    if (env !== 'PROD') throw new ProperliaError('ENV_NOT_PROD', 'Esta operación solo se permite en PROD. ENV actual: ' + env);
    return env;
  }

  /** Recursos autorizados del entorno actual (lista explícita en CONSTANTS). */
  function authorizedResources_(env) {
    var resources = CONSTANTS.AUTHORIZED_RESOURCES[env];
    if (!resources) throw new ProperliaError('NO_AUTHORIZED_RESOURCES', 'No hay recursos autorizados para ' + env + '.');
    return resources;
  }

  /** La configuración debe apuntar exactamente a los recursos autorizados. */
  function assertConfiguredResources() {
    var resources = authorizedResources_(assertProdEnv());
    if (Config.require(CONSTANTS.PROP.ROOT_FOLDER_ID) !== resources.ROOT_FOLDER_ID) {
      throw new ProperliaError('ROOT_ID_NOT_AUTHORIZED', 'ROOT_FOLDER_ID no coincide con la carpeta autorizada.');
    }
    if (Config.require(CONSTANTS.PROP.REGISTRY_SHEET_ID) !== resources.REGISTRY_SHEET_ID) {
      throw new ProperliaError('REGISTRY_ID_NOT_AUTHORIZED', 'REGISTRY_SHEET_ID no coincide con el Registro Central autorizado.');
    }
    return resources;
  }

  function assertRegistrySpreadsheet(spreadsheetId, injectedApi) {
    var resources = assertConfiguredResources();
    if (spreadsheetId !== resources.REGISTRY_SHEET_ID) {
      throw new ProperliaError('REGISTRY_ID_MISMATCH', 'El ID solicitado no coincide con el Registro Central autorizado.');
    }

    var spreadsheet = SheetRepository.getSpreadsheet(spreadsheetId, injectedApi);
    if (spreadsheet.spreadsheetId && spreadsheet.spreadsheetId !== spreadsheetId) {
      throw new ProperliaError('REGISTRY_ID_MISMATCH', 'La API devolvió una hoja distinta a la solicitada.');
    }
    var properties = spreadsheet.properties || {};
    if (properties.title !== resources.REGISTRY_NAME) {
      throw new ProperliaError('REGISTRY_NAME_MISMATCH', 'La hoja autorizada debe llamarse exactamente "' + resources.REGISTRY_NAME + '".');
    }

    var actualSheets = (spreadsheet.sheets || []).map(function (sheet) {
      return sheet.properties && sheet.properties.title;
    });
    var expectedSheets = RegistrySchema.sheetNames();
    if (actualSheets.length !== expectedSheets.length || expectedSheets.some(function (name) {
      return actualSheets.indexOf(name) === -1;
    })) {
      throw new ProperliaError('REGISTRY_TABS_MISMATCH', 'El Registro Central no contiene exactamente las cuatro pestañas autorizadas.');
    }

    expectedSheets.forEach(function (name) {
      var expectedHeaders = RegistrySchema.headers(name);
      var actualRows = SheetRepository.readValues(spreadsheetId, SheetRepository.quote(name) + '!A1:' + columnLetter_(expectedHeaders.length) + '1', injectedApi);
      var actualHeaders = actualRows[0] || [];
      if (actualHeaders.length !== expectedHeaders.length || expectedHeaders.some(function (header, index) {
        return actualHeaders[index] !== header;
      })) {
        throw new ProperliaError('REGISTRY_HEADERS_MISMATCH', 'Los encabezados de la pestaña "' + name + '" no coinciden con el esquema de Fase 2.2.');
      }
    });
    return spreadsheet;
  }

  function columnLetter_(column) {
    var result = '';
    while (column > 0) {
      var remainder = (column - 1) % 26;
      result = String.fromCharCode(65 + remainder) + result;
      column = Math.floor((column - 1) / 26);
    }
    return result;
  }

  return {
    assertProdEnv: assertProdEnv,
    assertConfiguredResources: assertConfiguredResources,
    assertRegistrySpreadsheet: assertRegistrySpreadsheet
  };
})();
