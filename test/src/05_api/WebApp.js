/** Punto de entrada: USER_ACCESSING; Identity verifica la cuenta y filtra por la unión de listas de roles. */
function doGet() {
  try {
    Identity.assertAuthorized();
  } catch (e) {
    Logger.log('[doGet] ' + (e.code || 'UNEXPECTED'));
    return HtmlService.createHtmlOutput('<p>Acceso no autorizado.</p>').setTitle('Properlia');
  }
  var t = HtmlService.createTemplateFromFile('06_ui/Index');
  t.env = Config.get(CONSTANTS.PROP.ENV) || 'SIN ENV';
  // La interfaz consume el catálogo institucional vigente; no duplica opciones ni códigos.
  t.catalog = KEY_CATALOG;
  return t.evaluate()
    .setTitle(CONSTANTS.PROJECT_NAME + ' [' + t.env + ']')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Incluye parciales HTML: <?!= include_('06_ui/Styles') ?>. Privada: no invocable desde el cliente. */
function include_(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}
