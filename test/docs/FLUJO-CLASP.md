# Flujo de desarrollo con clasp

## Configuración inicial (una sola vez, requiere autorización — ver AUTORIZACIONES.md)

1. **Activar la API de Apps Script** para la cuenta que usará clasp:
   https://script.google.com/home/usersettings → "API de Google Apps Script" → Activado.
2. **Iniciar sesión** en clasp con la cuenta que tenga acceso de Editor al proyecto TEST:
   ```bash
   clasp login
   ```
   El token queda en `~/.clasprc.json` (nunca en el repositorio). En esta sesión todavía no hay token ni binario `clasp`; se deben preparar antes de consultar el estado remoto.
3. **Vincular el proyecto TEST existente**: no ejecutar `clasp create` ni `clasp create-script`. El `scriptId` confirmado de `Properlia [TEST]` ya está guardado en `config/clasp.test.json`. Ejecutar `npm run env:test` para generar `.clasp.json` localmente. Si se vincula un proyecto nuevo en el futuro, entonces sí se crea y registra su `scriptId` por separado.
4. **Subir el código**:
   ```bash
   npm run push:test
   ```
5. **Configurar Script Properties** en el editor web (`ENV=TEST`, `REGISTRAR_EMAILS`, `DUPLICATE_APPROVER_EMAILS`, `ROOT_FOLDER_ID` y `REGISTRY_SHEET_ID`). `ALLOWED_USER_EMAIL` queda como propiedad heredada y no controla el acceso multiusuario.
6. Ejecutar únicamente las funciones de validación indicadas para la tarea; no ejecutar `setupTestEnvironment` si el Registro Central ya existe y debe conservarse.

## Comandos diarios

| Acción | Comando |
|---|---|
| Pruebas locales | `npm test` |
| Activar TEST (genera `.clasp.json`) | `npm run env:test` |
| Ver qué archivos se subirían | `npm run status:test` |
| Subir código a TEST (solo tras revisar diff y autorización) | `npm run push:test` |
| Traer cambios hechos en el editor web | `npm run pull:test` |
| Abrir el editor | `clasp open` (2.x) / `clasp open-script` (3.x) |
| Ver registros | Editor → Ejecuciones |

## Sincronización

- **La fuente de verdad es Git**, no el editor web. Se edita localmente y se sube con `push:test`.
- `clasp push` **reemplaza** todos los archivos del proyecto remoto por los de `src/`. Si alguien editó en el web, hacer `pull:test` y commit antes de volver a subir.
- `push:test` corre `npm test` primero; si falla, no sube nada.

## Git

- Rama `main`: siempre estable y desplegable en TEST.
- Ramas `feature/<tema>` para cada cambio; merge a `main` cuando pasan las pruebas de integración.
- Commit antes de cada `push:test`, para que lo que hay en Apps Script corresponda a un commit.
- Al crear una versión de Apps Script (implementación), etiquetar el commit: `git tag test-v<N>`.
- No se versionan: `.clasp.json`, `.clasprc.json`, `config/*.local.json`.

## Web App en TEST

La URL de **implementación de prueba** (`/dev`) siempre ejecuta el último código, pero está limitada a editores del proyecto Apps Script; no sirve para validar el acceso de usuarios finales sin darles permisos de edición del código.

P-08 requiere `executeAs: USER_ACCESSING` y `access: ANYONE`, con autorización aplicada por `Identity` y `AuthorizationPolicy`. Para probar a registradores que no son editores del proyecto, se necesita una implementación versionada de TEST. Crear esa implementación y compartir el Registro Central son acciones externas: requieren autorización explícita y deben hacerse solo después de sincronizar y revisar el código.

## Separación de entornos

- Un `scriptId` por entorno, en `config/clasp.<env>.json`. `.clasp.json` es temporal y lo genera `use-env.js`.
- `use-env.js` solo acepta `test`. Habilitar `prod` requiere cambiar el script deliberadamente en una fase autorizada.
- Script Properties distintas por proyecto: no hay forma de que TEST lea la configuración de PROD.
