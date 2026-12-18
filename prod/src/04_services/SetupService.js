/**
 * Valida la infraestructura PROD creada manualmente en Drive.
 * No crea carpetas ni hojas: evita tocar el registro legado de Fase 2.0.
 */
var SetupService = (function () {
  function run() {
    var user = Identity.assertAuthorized();
    var env = EnvironmentGuard.assertProdEnv();
    var rootId = Config.require(CONSTANTS.PROP.ROOT_FOLDER_ID);
    var registryId = Config.require(CONSTANTS.PROP.REGISTRY_SHEET_ID);
    var spreadsheet = EnvironmentGuard.assertRegistrySpreadsheet(registryId);

    return {
      env: env,
      user: user,
      created: [],
      rootFolderUrl: 'https://drive.google.com/drive/folders/' + encodeURIComponent(rootId),
      registryUrl: 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(registryId) + '/edit',
      registryName: spreadsheet.properties.title
    };
  }
  return { run: run };
})();
