/** Ensambla el ciclo documental exclusivamente con recursos autorizados de TEST. */
var DocumentLifecycleFactory = (function () {
  function create() {
    var email = Identity.assertCanRegister();
    var resources = EnvironmentGuard.assertConfiguredResources();
    if (!resources || !resources.ROOT_FOLDER_ID) throw new ProperliaError('ROOT_ID_NOT_AUTHORIZED');
    return DocumentLifecycleService.create({
      properties: CentralRegistryRepository.create({ spreadsheetId: resources.REGISTRY_SHEET_ID }),
      drive: DriveRepository,
      authorizedRootId: resources.ROOT_FOLDER_ID,
      lock: ScriptLock.create(),
      identity: { activeEmail: function () { return email; } },
      policy: AuthorizationPolicy.create(),
      clock: { now: function () { return new Date().toISOString(); } }
    });
  }
  return Object.freeze({ create: create });
})();
