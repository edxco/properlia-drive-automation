/** Ensambla el ciclo documental exclusivamente con recursos autorizados de TEST. */
var DocumentLifecycleFactory = (function () {
  function create() {
    var email = Identity.assertCanRegister();
    var resources = EnvironmentGuard.assertConfiguredResources();
    if (!resources || !resources.ROOT_FOLDER_ID) throw new ProperliaError('ROOT_ID_NOT_AUTHORIZED');
    var deps = {
      properties: CentralRegistryRepository.create({ spreadsheetId: resources.REGISTRY_SHEET_ID }),
      drive: DriveRepository,
      authorizedRootId: resources.ROOT_FOLDER_ID,
      lock: ScriptLock.create(),
      identity: { activeEmail: function () { return email; } },
      policy: AuthorizationPolicy.create(),
      clock: { now: function () { return new Date().toISOString(); } }
    };
    var folders = PropertyFolderService.create(deps);
    var documents = DocumentService.create(deps);
    deps.folders = folders;
    var status = PropertyStatusService.create(deps);
    return Object.freeze({
      ensure: folders.ensure,
      findPropertyByKey: documents.findPropertyByKey,
      receiveDocument: documents.receiveDocument,
      verifyDocument: documents.verifyDocument,
      rejectDocument: documents.rejectDocument,
      markNotApplicable: documents.markNotApplicable,
      expedienteStatus: documents.expedienteStatus,
      suspend: status.suspend,
      reactivate: status.reactivate,
      finalize: status.finalize
    });
  }
  return Object.freeze({ create: create });
})();
