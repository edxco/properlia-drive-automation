/**
 * Prueba de integración de Fase 2.2 contra el Registro Central de producción. SOLO LECTURA.
 * - No crea carpetas ni hojas, no escribe filas y no usa la pestaña "Pruebas" (ya no existe).
 * - Valida identidad, entorno, configuración y el Registro Central (ID, nombre, pestañas y
 *   encabezados contra RegistrySchema) y hace una lectura real mediante CentralRegistryRepository.
 * El resultado queda solo en el registro de ejecución (Logger).
 */
var IntegrationTestService = (function () {
  function run() {
    var steps = [];
    var ctx = { env: null, user: null, registryId: null };

    function step(name, fn) {
      try {
        var detail = fn();
        steps.push({ name: name, ok: true, detail: detail || '' });
        return true;
      } catch (e) {
        steps.push({ name: name, ok: false, detail: e.message });
        return false;
      }
    }

    step('Identidad del usuario', function () {
      ctx.user = Identity.assertAuthorized();
      return 'Activo: ' + ctx.user + ' / Efectivo: ' + Identity.effectiveEmail();
    })
    && step('Ejecución de Apps Script', function () {
      return 'Runtime V8, zona ' + Session.getScriptTimeZone();
    })
    && step('Lectura de configuración', function () {
      ctx.env = EnvironmentGuard.assertProdEnv();
      Config.require(CONSTANTS.PROP.ROOT_FOLDER_ID);
      ctx.registryId = Config.require(CONSTANTS.PROP.REGISTRY_SHEET_ID);
      return 'ENV=' + ctx.env + ', raíz y registro configurados';
    })
    && step('Registro Central autorizado', function () {
      var spreadsheet = EnvironmentGuard.assertRegistrySpreadsheet(ctx.registryId);
      return spreadsheet.properties.title + ': ID, nombre, 4 pestañas y encabezados válidos';
    })
    && step('Lectura del Registro Central', function () {
      var repository = CentralRegistryRepository.create({ spreadsheetId: ctx.registryId });
      return repository.listKeys().length + ' propiedad(es) registradas';
    })
    && step('Listas de autorización', function () {
      var policy = AuthorizationPolicy.create();
      var registrar = policy.canRegister(ctx.user);
      var approver = policy.canApproveDuplicate(ctx.user);
      if (!registrar) throw new ProperliaError('NOT_REGISTRAR', 'El usuario no está en REGISTRAR_EMAILS.');
      return 'Registrador: sí / Aprueba duplicados: ' + (approver ? 'sí' : 'no');
    });

    var summary = Utils.summarizeSteps(steps);
    var result = {
      passed: summary.passed,
      ok: summary.ok,
      total: summary.total,
      steps: steps,
      registryUrl: ctx.registryId ? 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(ctx.registryId) + '/edit' : null,
      timestamp: Clock.nowStamp()
    };
    Logger.log(JSON.stringify(result, null, 2));
    return result;
  }
  return { run: run };
})();
