/**
 * Constantes del proyecto. Sin lógica ni dependencias.
 * Los valores que cambian por entorno NO van aquí: van en Script Properties (ver Config.js).
 */
var CONSTANTS = Object.freeze({
  PROJECT_NAME: 'Properlia',
  APP_TAG: 'properlia',
  TIMEZONE: 'America/Mexico_City',
  // Entornos habilitados en ESTE proyecto Apps Script. PROD vivirá en un proyecto distinto.
  ALLOWED_ENVS: ['TEST'],
  // Claves de Script Properties
  PROP: Object.freeze({
    ENV: 'ENV',
    // Heredada: sin efecto en la autorización. P-08 usa REGISTRAR_EMAILS y DUPLICATE_APPROVER_EMAILS.
    ALLOWED_USER_EMAIL: 'ALLOWED_USER_EMAIL',
    REGISTRAR_EMAILS: 'REGISTRAR_EMAILS',
    DUPLICATE_APPROVER_EMAILS: 'DUPLICATE_APPROVER_EMAILS',
    ROOT_FOLDER_ID: 'ROOT_FOLDER_ID',
    REGISTRY_SHEET_ID: 'REGISTRY_SHEET_ID'
  }),
  // Lista explícita de recursos autorizados por entorno (T7b). Son IDs, no credenciales.
  // Script Properties debe coincidir exactamente; cualquier otro ID se rechaza.
  AUTHORIZED_RESOURCES: Object.freeze({
    TEST: Object.freeze({
      ROOT_FOLDER_ID: '1-KTE76Sia0kGGOb5-GxUYt4Nha49W1Xo',
      REGISTRY_SHEET_ID: '1kSDc3VdZpvPh2oxdD8R8zudSGzZzhfbaSH4S6aHel0g',
      REGISTRY_NAME: '[TEST] Properlia - Registro Central'
    })
  }),
  // Únicas propiedades que el código puede escribir (las genera el setup)
  WRITABLE_PROPS: ['ROOT_FOLDER_ID', 'REGISTRY_SHEET_ID'],
  MIME: Object.freeze({
    FOLDER: 'application/vnd.google-apps.folder',
    SHEET: 'application/vnd.google-apps.spreadsheet'
  })
});
