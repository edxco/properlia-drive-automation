/**
 * Funciones para ejecutar manualmente desde el editor de Apps Script (menú "Ejecutar").
 * Son globales, así que también se pueden invocar con google.script.run desde el
 * navegador: todas validan acceso antes de hacer nada.
 */
function validateProductionEnvironment() {
  var r = SetupService.run(); // valida Identity.assertAuthorized() internamente
  Logger.log(JSON.stringify(r, null, 2));
  return r;
}

function runIntegrationTest() {
  return IntegrationTestService.run(); // valida Identity.assertAuthorized() como primer paso
}

function showStatus() {
  Identity.assertAuthorized();
  var s = EnvironmentService.getStatus();
  Logger.log(JSON.stringify(s, null, 2));
  return s;
}
