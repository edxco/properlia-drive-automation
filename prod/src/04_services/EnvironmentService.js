/** Estado del entorno para la Web App. Solo lectura. */
var EnvironmentService = (function () {
  function getStatus() {
    var status = {
      project: CONSTANTS.PROJECT_NAME,
      env: null,
      activeUser: Identity.activeEmail(),
      effectiveUser: Identity.effectiveEmail(),
      config: Config.snapshot(),
      connection: { ok: false, detail: '' },
      rootFolderUrl: null,
      registryUrl: null,
      timestamp: Clock.nowStamp()
    };
    try {
      status.env = EnvironmentGuard.assertProdEnv();
      var rootId = Config.require(CONSTANTS.PROP.ROOT_FOLDER_ID);
      var registryId = Config.require(CONSTANTS.PROP.REGISTRY_SHEET_ID);
      var registry = EnvironmentGuard.assertRegistrySpreadsheet(registryId);
      // No se consulta la carpeta raíz: puede permanecer privada para los registradores.
      status.rootFolderUrl = 'https://drive.google.com/drive/folders/' + encodeURIComponent(rootId);
      status.registryUrl = 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(registryId) + '/edit';
      status.connection = { ok: true, detail: 'Registro Central de producción accesible; ID, nombre, pestañas y encabezados validados.' };
    } catch (e) {
      status.connection = { ok: false, detail: e.message };
    }
    return status;
  }
  return { getStatus: getStatus };
})();
