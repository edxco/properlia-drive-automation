/**
 * Acceso a Hojas mediante Sheets API v4 (servicio avanzado).
 * Requiere el scope spreadsheets para la hoja precreada del Registro Central.
 * No borra hojas ni filas.
 *
 * Los métodos aceptan una API opcional para permitir dobles en pruebas.
 */
var SheetRepository = (function () {
  function api_(injected) {
    var api = injected || (typeof Sheets !== 'undefined' ? Sheets : null);
    if (!api || !api.Spreadsheets) {
      var error = new Error('No está disponible el servicio avanzado de Google Sheets.');
      error.code = 'SHEETS_API_UNAVAILABLE';
      throw error;
    }
    return api;
  }

  function quote_(tab) { return "'" + tab.replace(/'/g, "''") + "'"; }

  /** Renombra la primera pestaña y agrega las demás. Solo para hojas recién creadas. */
  function setupTabs(spreadsheetId, tabNames, injectedApi) {
    var requests = [{
      updateSheetProperties: { properties: { sheetId: 0, title: tabNames[0] }, fields: 'title' }
    }];
    for (var i = 1; i < tabNames.length; i++) {
      requests.push({ addSheet: { properties: { title: tabNames[i] } } });
    }
    return api_(injectedApi).Spreadsheets.batchUpdate({ requests: requests }, spreadsheetId);
  }

  function getSpreadsheet(spreadsheetId, injectedApi) {
    return api_(injectedApi).Spreadsheets.get(spreadsheetId, {
      fields: 'spreadsheetId,properties(title),sheets.properties(sheetId,title)'
    });
  }

  function batchUpdate(spreadsheetId, requests, injectedApi) {
    if (!Array.isArray(requests) || requests.length === 0) {
      var error = new Error('La escritura por lotes requiere al menos una solicitud.');
      error.code = 'EMPTY_BATCH';
      throw error;
    }
    return api_(injectedApi).Spreadsheets.batchUpdate({ requests: requests }, spreadsheetId);
  }

  function writeValues(spreadsheetId, rangeA1, values, injectedApi) {
    return api_(injectedApi).Spreadsheets.Values.update({ values: values }, spreadsheetId, rangeA1, { valueInputOption: 'RAW' });
  }

  function readValues(spreadsheetId, rangeA1, injectedApi) {
    var res = api_(injectedApi).Spreadsheets.Values.get(spreadsheetId, rangeA1);
    return res.values || [];
  }

  function appendRow(spreadsheetId, tab, row, injectedApi) {
    return api_(injectedApi).Spreadsheets.Values.append({ values: [row] }, spreadsheetId, quote_(tab) + '!A1',
      { valueInputOption: 'RAW', insertDataOption: 'INSERT_ROWS' });
  }

  function writeHeaders(spreadsheetId, tab, headers, injectedApi) {
    return writeValues(spreadsheetId, quote_(tab) + '!A1', [headers], injectedApi);
  }

  return {
    setupTabs: setupTabs,
    getSpreadsheet: getSpreadsheet,
    batchUpdate: batchUpdate,
    writeValues: writeValues,
    readValues: readValues,
    appendRow: appendRow,
    writeHeaders: writeHeaders,
    quote: quote_
  };
})();
