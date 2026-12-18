# Fase 2.2 — Reporte de estado

**Fecha:** 15 de diciembre de 2026
**Fase:** 2.2 · Integración del Registro Central y validación de duplicados
**Estado:** migración T7/T7b validada en vivo (6/6); P-08 implementado localmente (207/207 pruebas) y pendiente de sincronización, permisos de hoja y prueba multiusuario. La Web App aún no se ha desplegado.
**Pruebas P-08 local:** `npm test` → 207 pruebas, 207 aprobadas, 0 fallas.

El análisis completo y aprobado está en `docs/FASE-2.2-ANALISIS.md`.

## Decisiones aprobadas

| ID | Decisión |
| --- | --- |
| P-01 | Registran los usuarios de una lista de 3 correos (kwmexico.mx, properlia.com, gmail.com). Solo Leslie autoriza duplicados. Dos correos pendientes: se usan marcadores en `example.com` |
| P-02 | Motivo de autorización obligatorio (mínimo 10 caracteres) |
| P-03 | Registro Central TEST como Hoja nueva; la Hoja de la Fase 2.0 queda intacta |
| P-04 | Campos generados por el sistema: Clave base, operationId, Versión de catálogo, ID de autorización |
| P-05 | Creación de carpetas fuera de la Fase 2.2 |
| P-06 | Un solo bloqueo de script para todo el registro, espera de 15 s |
| P-07 | Idempotencia con `operationId` en la fila, sin pestaña de operaciones |
| P-08 | Opción A: la Web App se ejecuta como el usuario que accede (`USER_ACCESSING`), acceso `ANYONE` filtrado por lista, scope `spreadsheets`, Hoja compartida con los 3 correos |
| P-09 | Pestañas Propietarios y Documentos; campo Estado del expediente (ver abajo) |

**Propietarios (P-09):** al menos uno obligatorio. Campos obligatorios: nombre completo, teléfono, correo electrónico, estado civil (Soltero(a), Casado(a), Divorciado(a), Viudo(a), Unión libre).

**Documentos por propietario:**

| Documento | Requerido |
| --- | --- |
| Identificación oficial | Sí |
| Comprobante de domicilio | Sí |
| CURP (solo documento, sin número) | Sí |
| Acta de matrimonio | Si el estado civil es Casado(a) o Viudo(a) |
| Acta de nacimiento | Opcional |
| Constancia de situación fiscal | Opcional |
| Documento adicional con etiqueta | Opcional, cero o más |

La propiedad se registra con los requeridos en Pendiente; el Estado del expediente queda Incompleto hasta recibirlos.

**Estatus de la propiedad:** Activa `4470cd78-8e77-40de-b702-15c6b4ca473d`, Suspendida `7d4a2f8e-6c91-4b5d-a3f2-9e0c1b8a7d64`, Vendida `9f3b6e4a-2c7d-4a8a-9c1d-6e7f8a2b5c31`, Rentada `c1a8e5d4-9b62-4f3e-8a71-2d6c9f0e4b58`.

**Volumen esperado:** 5 a 7 registros al día.

## Avance del plan

| Tarea | Descripción | Estado |
| --- | --- | --- |
| T1 | Datos ficticios y dobles en memoria | **Terminada** (18 pruebas) |
| T2 | Esquema del Registro Central (Propiedades, Propietarios, Documentos, Auditoria) | **Terminada** (6 pruebas) |
| T3 | Servicio de registro (consulta previa y envío) | **Terminada** (28 pruebas) |
| T4 | Política de permisos (dos listas) | **Terminada** (10 pruebas) |
| T5 | Repositorio en Sheets con escritura atómica | **Terminada** (11 pruebas) |
| T6 | Adaptador de bloqueo (`LockService`) | **Terminada** (10 pruebas) |
| T7 | Crear y compartir la Hoja Registro Central TEST | Pendiente · requiere autorización |
| T7b | Web App como usuario que accede, acceso ANYONE, scope `spreadsheets`, ajuste de `check-syntax.js` | Pendiente · requiere autorización |
| T8 | Endpoints de consulta y envío | Pendiente |
| T9 | Prueba en Apps Script TEST | Pendiente · requiere autorización |
| T10 | Documentación final | Pendiente |

## T1 — Entregado

| Archivo | Contenido |
| --- | --- |
| `tests/fixtures/registry.fixtures.js` | Usuarios, propietarios y propiedades ficticios (solo `example.com`, teléfonos 555); escenarios: vacío, base, base + `-02`, hueco hasta `-05`, agotado en `-99`, claves históricas irregulares, otras combinaciones |
| `tests/helpers/fakes.js` | Dobles: Registro Central en memoria con escritura atómica y fallos simulados, bloqueo con `LOCK_TIMEOUT`, reloj e IDs deterministas, política de permisos, detector de datos personales |
| `tests/unit/registry-fakes.test.js` | 18 pruebas de los dobles y los escenarios |

Verificación adicional: dos mutaciones deliberadas (escritura no atómica y bloqueo sin liberar ante error) hicieron fallar las pruebas; se restauraron.

## T2 — Entregado

| Archivo | Contenido |
| --- | --- |
| `src/00_config/RegistrySchema.js` | Encabezados y orden de columnas de las cuatro pestañas; campos obligatorios; conversiones registro ↔ fila; serialización de modalidades, IDs de carpetas y detalle de auditoría |
| `tests/unit/registry-schema.test.js` | 6 pruebas de estructura, conversiones ida y vuelta, validación de obligatorios, privacidad de auditoría y manejo de filas/JSON inválidos |

Las columnas de auditoría no incluyen nombre, teléfono ni correo de propietarios. Las fechas se representan en ISO-8601; `modalidades` se almacena separado por punto y coma y `folderIds`/`detalle` como JSON.

## T3 — Entregado

| Archivo | Contenido |
| --- | --- |
| `src/04_services/RegistrationService.js` | Servicio puro con dependencias inyectadas: consulta previa, validación de datos y propietarios, documentos requeridos/opcionales, autorización de duplicados, bloqueo de 15 s, idempotencia por `operationId`, escritura atómica y auditoría sin datos personales |
| `tests/unit/registration-service.test.js` | 28 pruebas de disponibilidad, duplicados, propietarios, documentos, autorización, idempotencia, timeout, fallos atómicos y privacidad |

La consulta previa no escribe ni toma el bloqueo. El envío valida antes de bloquear y, dentro del bloqueo, revisa idempotencia, vuelve a consultar duplicados y solicita al repositorio una sola escritura de propiedad, propietarios, documentos y auditoría. La implementación no llama directamente a Google Sheets, Drive ni servicios de Apps Script.

## Pendientes

- Dos correos de la lista de usuarios.
- Autorizaciones de T7, T7b y T9 cuando lleguen.
- Antes de producción: acceso al Registro Central real (`drive.file` no ve archivos que no creó el sistema) y claves históricas (G-5).

## Sin cambios

`KeyCatalog.js` y `PropertyKey.js` (Fase 2.1) no se modificaron. No se tocó Google Drive, Sheets ni Apps Script en esta fase.

## T4 — Entregado

| Archivo | Contenido |
| --- | --- |
| `src/04_services/AuthorizationPolicy.js` | Política pura con `canRegister(email)` y `canApproveDuplicate(email)`; lee las listas configuradas en Script Properties, normaliza correos y falla cerrado ante listas ausentes, inválidas o errores de configuración |
| `src/00_config/Constants.js` | Nombres de propiedades `REGISTRAR_EMAILS` y `DUPLICATE_APPROVER_EMAILS`; no se agregan a `WRITABLE_PROPS` porque se configuran manualmente |
| `tests/unit/authorization-policy.test.js` | 10 pruebas de listas vacías, delimitadores, normalización, separación de roles, correos inválidos, errores de configuración y lectura dinámica |

La política no cambia `ALLOWED_USER_EMAIL`, el manifiesto, la implementación de Web App ni permisos de Google. Las listas todavía deben capturarse manualmente en Script Properties del proyecto TEST cuando se conozcan los correos definitivos; los dos marcadores `example.com` no conceden acceso a usuarios reales.


## T5 — Entregado

| Archivo | Contenido |
| --- | --- |
| `src/03_repositories/CentralRegistryRepository.js` | Repositorio sobre Sheets API v4: lectura por clave base, ID y `operationId`; listado de claves; actualización por ID; escritura atómica de propiedad, propietarios, documentos y auditoría mediante `appendCells` en un solo `batchUpdate`; auditoría independiente para eventos fuera del alta |
| `src/03_repositories/SheetRepository.js` | Ampliado con lectura de metadatos de la Hoja y ejecución de `batchUpdate`; sus dependencias admiten inyección para pruebas |
| `tests/unit/central-registry-repository.test.js` | 11 pruebas con doble de Sheets API: consultas, claves históricas sin `baseKey`, encabezados, pestañas requeridas, escritura atómica, fallo sin filas parciales, actualización por ID con protección de identificadores e integración con `RegistrationService` |

El repositorio valida la existencia de las cuatro pestañas y compara sus encabezados con `RegistrySchema` antes de operar. Las filas se convierten mediante el esquema aprobado; los valores se envían como valores literales (`userEnteredValue`), sin interpretar contenido de formulario como fórmulas.

La prueba de integración ejecuta `RegistrationService` contra `CentralRegistryRepository` y un doble de Sheets: crea la propiedad, sus propietarios, documentos y evento de auditoría en una sola llamada de escritura; el reintento con el mismo `operationId` devuelve el registro existente sin duplicar la propiedad.

**Límite de T5:** las pruebas utilizan un doble de la API avanzada de Google Sheets. No se ha creado ni consultado una Hoja real, no se han cambiado scopes ni permisos y no se ha ejecutado `clasp push`. Eso queda para T7, T7b y T9 con autorización explícita.


## T6 — Entregado

| Archivo | Contenido |
| --- | --- |
| `src/01_utils/ScriptLock.js` | Adaptador `ScriptLock.create().withLock(timeoutMs, callback)` sobre `LockService.getScriptLock()`; espera configurable con predeterminado de 15,000 ms, timeout `LOCK_TIMEOUT`, validación de dependencias y liberación en `finally` |
| `tests/unit/script-lock.test.js` | 10 pruebas con doble inyectado: adquisición, espera exacta de 15 s, timeout sin ejecutar callback, liberación tras éxito/error, errores de adquisición/liberación y argumentos inválidos |

El adaptador implementa el mismo contrato que ya consume `RegistrationService`; no fue necesario modificar el servicio ni sus pruebas. Ante timeout lanza `LOCK_TIMEOUT`, que el servicio convierte en respuesta reintentable. Si el callback falla, se conserva el error original después de intentar liberar el bloqueo.

**Límite de T6:** el comportamiento se verificó localmente con un doble de `LockService`. No se ejecutó en Apps Script, no se hizo `clasp push` y no se modificaron recursos o permisos de Google.

## Ajuste de seguridad del Registro Central (16 dic 2026)

Se aprobó mantener privada la carpeta `[TEST] Properlia` y sustituir la validación basada en `appProperties`/recorrido de padres por una lista explícita de recursos autorizados:

- `ROOT_FOLDER_ID` conserva el ID de la carpeta como referencia; la aplicación no consulta ni necesita acceso a esa carpeta en tiempo de ejecución.
- `REGISTRY_SHEET_ID` debe contener el ID exacto de `[TEST] Properlia - Registro Central`.
- `EnvironmentGuard.assertRegistrySpreadsheet()` valida entorno TEST, ID exacto, nombre exacto, las cuatro pestañas y todos sus encabezados contra `RegistrySchema` antes de operar.
- `SetupService` ahora valida recursos precreados y no crea una hoja nueva ni modifica la hoja legada de Fase 2.0.
- `EnvironmentService` genera los enlaces a partir de los IDs configurados, sin consultar la carpeta privada.

**Pendiente antes de ejecutar en Apps Script:** configurar manualmente `ROOT_FOLDER_ID` y `REGISTRY_SHEET_ID` en Script Properties y completar T7b (scope `spreadsheets` y configuración de Web App). Este cambio local no modifica el manifiesto, no ejecuta `clasp push` y no accede a Google Drive/Sheets.

## T7 / T7b — Migración del proyecto online (16 dic 2026)

Proyecto `Properlia [TEST]` en Apps Script migrado desde código de Fase 1 a Fase 2.2. Sin `clasp push`: el código se cargó en el editor web y se verificó por hash contra este repositorio (27 archivos idénticos).

- **Nuevos online:** `KeyCatalog`, `RegistrySchema`, `ScriptLock`, `CentralRegistryRepository`, `AuthorizationPolicy`, `PropertyKey`, `RegistrationService`.
- **Reemplazados por la versión 2.2:** `EnvironmentService`, `SetupService` (solo valida; no crea ni sobrescribe el registro de Fase 2.0).
- **Adaptados en esta tarea:**
  - `Constants`: lista explícita `AUTHORIZED_RESOURCES.TEST` (ID de carpeta, ID y nombre del Registro Central); se eliminan `TABS`/`HEADERS` de Fase 1 (incluida `Pruebas`).
  - `EnvironmentGuard`: `assertConfiguredResources()`; Script Properties debe coincidir con la lista explícita y la API debe devolver la misma hoja. Antes solo comparaba contra la propia Script Property.
  - `IntegrationTestService`: solo lectura contra el Registro Central; no crea carpetas/hojas ni usa `Pruebas`.
  - `AuditLog`: filas según `RegistrySchema` vía `CentralRegistryRepository.appendAudit`, solo si la hoja pasa el guard.
  - `SheetRepository`: comentario de scope.
  - `appsscript.json`: scope `spreadsheets` (agregado primero en el editor web). `scripts/check-syntax.js` ya no lo prohíbe; `auth/drive` sigue prohibido.
- **Script Properties:** `REGISTRY_SHEET_ID` = Registro Central; `ROOT_FOLDER_ID` sin cambio; `REGISTRAR_EMAILS` previsto = Leslie (`leslie.cabrera@kwmexico.mx`), Eduardo (`eduardon.baeza@gmail.com`) y tercer registrador (`eduardiximo@gmail.com`); `DUPLICATE_APPROVER_EMAILS` = Leslie. Las listas se actualizan manualmente en Script Properties.
- **Pruebas:** `npm test` → 204/204 (incluye `tests/unit/migration-2-2.test.js`).
- **Sin cambios:** implementación de Web App (`USER_DEPLOYING` / `MYSELF`), `ALLOWED_USER_EMAIL`, permisos de Drive.


## P-08 — Implementación local (16 dic 2026)

- `AuthorizationPolicy.canAccessApp(email)` concede acceso general a la unión de `REGISTRAR_EMAILS` y `DUPLICATE_APPROVER_EMAILS`; no agrega permisos de registro ni aprobación.
- `Identity.assertAuthorized()` ya no usa `ALLOWED_USER_EMAIL` como barrera única; verifica el correo activo contra `canAccessApp`. Si no se puede obtener el correo o no aparece en ninguna lista, falla cerrado.
- `appsscript.json`: `executeAs=USER_ACCESSING`, `access=ANYONE`, conservando scopes existentes (`userinfo.email`, `drive.file`, `spreadsheets`).
- UI: texto de prueba corregido para indicar que `runIntegrationTest` es de solo lectura.
- `check-syntax.js` ahora exige la configuración P-08 y sigue bloqueando `auth/drive`.
- Pruebas locales: `npm test` → 207/207 aprobadas.
- **No sincronizado con Apps Script y no desplegado.** Antes de probar la Web App, compartir manualmente el Registro Central TEST como Editor con cada cuenta autorizada. Los tres correos están identificados: `leslie.cabrera@kwmexico.mx`, `eduardon.baeza@gmail.com` y `eduardiximo@gmail.com`. Cada usuario debe autorizar el acceso OAuth al abrir la app por primera vez.
- `ALLOWED_USER_EMAIL` queda como propiedad heredada sin efecto en la autorización multiusuario; no es necesario borrarla en esta tarea.

**Riesgo P-08 aceptado:** `ANYONE` permite que cualquier cuenta Google llegue al punto de entrada, pero `Identity` bloquea la app si el correo activo no pertenece a alguna de las listas. El Registro Central además exige permisos Google de Editor por usuario.


## P-08 — Tercer registrador confirmado y siguiente control (16 dic 2026)

- Tercer registrador provisional confirmado: `eduardiximo@gmail.com`; puede cambiarse posteriormente actualizando `REGISTRAR_EMAILS` y los permisos del Registro Central.
- Segundo registrador: se conserva exactamente `eduardon.baeza@gmail.com`, correo comunicado anteriormente. Si la dirección tiene una errata, corregirla antes de compartir el Registro Central.
- `npm test` ejecutado nuevamente sobre el paquete P-08: 207/207 aprobadas.
- **Nota operativa:** `/dev` está restringida a editores del proyecto Apps Script; no debe usarse para validar usuarios finales sin darles acceso de edición al código. Para validar el acceso multiusuario con permisos mínimos se requiere una implementación versionada de TEST.
- Pendiente autorización explícita para compartir el Registro Central como Editor con las tres cuentas y para crear la implementación versionada de TEST. No se ha hecho `clasp push`, no se han cambiado permisos y no se ha desplegado.


## P-08 — Vinculación local con el proyecto TEST (16 dic 2026)

- Se recibió y verificó el `scriptId` proporcionado para `Properlia [TEST]`: `1CWi-yDG3Dj82bQT8P8JXxAmO6EqTfkARYJAUMwz8QWWqC9IF3EKkm1Ae`.
- Se creó `config/clasp.test.json` con ese ID y `rootDir: "src"`; `npm run env:test` generó `.clasp.json` y confirmó el entorno TEST.
- `config/script-properties.test.example.json` ahora refleja los tres registradores confirmados y Leslie como única aprobadora. Es una plantilla de referencia; no escribe Script Properties online.
- Se actualizaron las instrucciones y checklists obsoletos para reflejar que `setupTestEnvironment` valida, `runIntegrationTest` es de solo lectura (6/6) y la prueba multiusuario requiere una implementación versionada.
- Verificación local posterior: sintaxis/manifiesto OK y `npm test` → 207/207, 0 fallas.
- **Pendiente:** no se pudo ejecutar `clasp status` porque el entorno de trabajo no tiene el ejecutable `clasp` ni credenciales `~/.clasprc.json`. No se consultó ni modificó el proyecto remoto, no se hizo `clasp push`, no se compartió la hoja y no se desplegó la Web App.

## P-08 · Corrección de autorización multiusuario (2026-12-16, solo local)

- `Identity.requireVerifiedUser()`: correo de sesión no vacío, normalizado y, si hay usuario efectivo, igual al activo; si no, `IDENTITY_UNVERIFIED`. `assertAuthorized()` lo usa y devuelve el correo normalizado. Nuevos `assertCanRegister()` y `assertCanApproveDuplicates()`.
- `RegistrationFactory` (nuevo): arma `RegistrationService` con repositorio real, `ScriptLock`, política y la identidad del servidor.
- Endpoints nuevos: `api_getMyPermissions`, `api_previewRegistration`, `api_submitRegistration`. `sanitizeRequest_` descarta cualquier dato de identidad enviado por el cliente (incluido `autorizacion.by`).
- `showStatus()` valida acceso; `include` pasa a `include_` (privada); `doGet` registra el código del rechazo.
- `ProperliaError` sin `new` ya no escribe en el objeto global.
- `Config.snapshot()` deja de exponer `ALLOWED_USER_EMAIL`, que queda como propiedad heredada sin efecto.
- Interfaz: muestra los permisos del usuario (solo informativo).
- Pruebas: `tests/unit/p08-authorization.test.js` cubre las 10 pruebas obligatorias y la lista de funciones expuestas a `google.script.run`.
- Pendiente con autorización: `clasp push`, nueva implementación versionada (`/exec`) y pruebas en vivo con las tres cuentas.

## P-08 · Ajustes finales de seguridad (2026-12-16, solo local)

- Identidad válida solo si el correo activo y el efectivo existen, son correos válidos y coinciden (`IDENTITY_UNVERIFIED` en otro caso).
- Acceso a la app: exige `REGISTRAR_EMAILS` (antes: unión con `DUPLICATE_APPROVER_EMAILS`). Una cuenta que solo esté en la lista de aprobadores ya no entra. `canAccessApp` se conserva en la política por compatibilidad, sin uso en `Identity`.
- `assertCanRegister()` queda como alias de `assertAuthorized()`.
- Nuevos `.gitignore` y `.claspignore` (lista permitida: `appsscript.json`, `*.js`, `*.gs`, `*.html` dentro de `src/`). Verificado con `clasp status`: 28 archivos rastreados, sin `.DS_Store` ni archivos de prueba, locales o temporales.
- Pruebas: `tests/unit/identity-verification.test.js` (nuevo). Total: 249/249.
