/**
 * Arma RegistrationService con sus dependencias reales (P-08).
 * La identidad se inyecta desde Identity (servidor); el cliente nunca la aporta.
 */
var RegistrationFactory = (function () {
  function create() {
    var env = EnvironmentGuard.assertProdEnv();
    var resources = EnvironmentGuard.assertConfiguredResources();
    var repository = CentralRegistryRepository.create({ spreadsheetId: resources.REGISTRY_SHEET_ID });
    return RegistrationService.create({
      propertyKey: PropertyKey,
      repository: repository,
      lock: ScriptLock.create(),
      policy: AuthorizationPolicy.create(),
      identity: { activeEmail: Identity.requireVerifiedUser },
      clock: { now: function () { return new Date().toISOString(); } },
      ids: { newId: function () { return Utilities.getUuid(); } },
      environment: env
    });
  }
  return Object.freeze({ create: create });
})();
