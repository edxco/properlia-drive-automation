# Properlia — Fase 2.2: Integración del Registro Central (análisis)

Nov 26, 2026 · @Lalo

## Resumen

La lógica de claves ya resuelve qué clave corresponde; lo que falta es el Registro Central, el bloqueo, la idempotencia, los permisos y la auditoría que la rodean. La propuesta los agrega en 10 tareas, con un orquestador que se prueba localmente con dobles en memoria antes de tocar Google. **Análisis aprobado el 9 dic 2026; la implementación comenzó por T1.**

Puntos centrales de la propuesta:

- **Registro Central TEST nuevo** (una Hoja nueva creada por el sistema dentro de `[TEST] Properlia`), con pestañas Propiedades y Auditoria. La pestaña Registro actual no se reutiliza: solo tiene 5 columnas y está vacía.
- **Registro en una sola escritura atómica:** la lectura de claves existentes, el cálculo del sufijo y la escritura de la fila ocurren dentro de un bloqueo corto (`LockService`); las validaciones y los permisos se revisan antes, fuera del bloqueo.
- **`operationId` por solicitud** guardado en la propia fila de la propiedad: un reintento devuelve el resultado ya obtenido y nunca crea otra propiedad.
- **Autorización de duplicados** con instantánea de las claves revisadas: si la combinación cambió entre la revisión y la confirmación, se pide revisar de nuevo.
- **Sin nuevos permisos OAuth** para TEST.

**Decisiones que necesito antes de implementar** (detalle en la sección K):

| ID | Decisión | Propuesta |
| --- | --- | --- |
| P-01 | Quién puede registrar y quién puede autorizar duplicados | Dos listas en Script Properties; en TEST, Leslie en ambas |
| P-02 | Si el motivo de autorización es obligatorio | Obligatorio, mínimo 10 caracteres |
| P-03 | Registro Central TEST como Hoja nueva | Sí, sin tocar la Hoja de registro actual |
| P-04 | Campos nuevos propuestos (sección C) | Aprobar o descartar uno por uno |
| P-05 | Creación de carpetas de Drive dentro de esta fase | Fuera de la 2.2; el diseño la deja preparada |
| P-06 | Alcance y espera del bloqueo | Un bloqueo de script para todo el registro, espera de 15 s |
| P-07 | Cómo guardar la idempotencia | `operationId` en la fila y escritura atómica, sin pestaña aparte |

## A. Estado actual del repositorio

Baseline: **104 pruebas, 104 aprobadas, 0 fallas** (`npm test`, 26 nov 2026), incluida la verificación de sintaxis, manifiesto y sincronización de `CLAVES.md`. No hay errores abiertos.

**Alcance de la inspección:** se revisó la copia del repositorio en esta sesión, que contiene los mismos archivos entregados y confirmados en tu repositorio (`properlia-drive-automation`). Esta sesión no está vinculada a tu computadora; si tu copia tiene cambios locales que no conozco, el baseline debe repetirse ahí con `npm test`. La Hoja TEST se revisó en el navegador, sin modificarla.

| Área | Archivos | Estado |
| --- | --- | --- |
| Catálogo | `src/00_config/KeyCatalog.js` (v2026.2) | Implementado |
| Configuración | `Constants.js`, `Config.js` (Script Properties: `ENV`, `ALLOWED_USER_EMAIL`, `ROOT_FOLDER_ID`, `REGISTRY_SHEET_ID`) | Implementado |
| Lógica de claves | `src/04_services/PropertyKey.js`: `generatePropertyKey`, `validatePropertyKey`, `resolveDuplicate`, `composeKey` | Implementado, puro |
| Utilidades | `Utils.js`, `Errors.js`, `Clock.js` | Implementado |
| Auditoría | `src/02_audit/AuditLog.js`: Logger + fila en pestaña Auditoria | Implementado, básico |
| Acceso a Google | `DriveRepository.js` (crear carpeta/hoja, leer metadatos), `SheetRepository.js` (leer, escribir, agregar fila) | Implementado; sin actualizar filas por ID |
| Identidad y entorno | `Identity.js` (un solo usuario autorizado), `EnvironmentGuard.js` (TEST, marca, raíz) | Implementado |
| Setup y diagnóstico | `SetupService.js`, `EnvironmentService.js`, `IntegrationTestService.js` | Implementado |
| API e interfaz | `Api.js`, `Main.js`, `WebApp.js`, `06_ui/*` | Implementado (estado y prueba de integración) |
| Apps Script | `appsscript.json`: Drive v3, Sheets v4; scopes `userinfo.email` y `drive.file`; Web App `MYSELF` | Implementado |
| clasp y entornos | `config/clasp.test.json`, `scripts/use-env.js` (solo TEST) | Implementado |
| Documentación derivada | `scripts/build-key-docs.js` → `docs/CLAVES.md` | Implementado |
| Pruebas | 7 archivos en `tests/unit`, cargador `gas-loader.js` | 104 en verde |
| Variables de entorno | Solo Script Properties; no hay `.env` ni credenciales en el repositorio | Correcto |

**Hoja TEST actual** (`[TEST] Properlia - Registro`): pestaña Registro vacía con 5 columnas (ID, Propiedad, Colonia, Estatus, Creado); pestañas Auditoria y Pruebas con filas de la Fase 2.0.

**No existe todavía:**

- Registro Central con los campos de la especificación.
- Repositorio de propiedades (consultar por combinación, insertar, actualizar por ID).
- Servicio de registro que coordine generación, duplicados y escritura.
- Bloqueo (`LockService` no se usa en ningún archivo).
- Idempotencia (`operationId`).
- Permisos por rol: hoy solo existe un usuario autorizado (`ALLOWED_USER_EMAIL`).
- Estado técnico de automatización.
- Fixtures de registro y dobles en memoria para pruebas.
- Mocks de servicios de Google (solo hay mocks mínimos en `guards.test.js`).

**Problemas críticos en `KeyCatalog.js` o `PropertyKey.js`:** ninguno. Una observación no crítica: `resolveDuplicate` recibe la lista de claves existentes como parámetro, que es justo lo que necesita esta fase; no requiere cambios.

## B. Arquitectura propuesta

El envío pasa por tres decisiones y solo una escritura; todo lo que lee y escribe el registro ocurre dentro del bloqueo.

```mermaid
flowchart TD
  A[Envío con operationId] --> B{¿Permisos y datos válidos?}
  B -- no --> R[Rechazo con código, sin tomar el bloqueo]
  B -- sí --> L[Tomar bloqueo de script, espera hasta 15 s]
  L -- timeout --> T[LOCK_TIMEOUT: nada escrito; se puede reintentar]
  L --> C{¿operationId ya registrado?}
  C -- sí --> S[Devolver el mismo resultado, sin escribir]
  C -- no --> D[Leer claves de la base y aplicar resolveDuplicate]
  D --> E{¿Disponible o autorizado?}
  E -- no --> X[Bloqueado: muestra los registros existentes]
  X -. reenvío con autorización y el mismo operationId .-> A
  E -- sí --> W[Escritura atómica: fila + propietarios + documentos + auditoría]
  W --> F[Liberar bloqueo y confirmar la clave]
```

Un rechazo por datos o permisos nunca toma el bloqueo; un duplicado sin autorización se bloquea sin escribir y puede reenviarse con autorización usando el mismo `operationId`.

**Componentes:**

| Ruta | Responsabilidad | Exporta | Usa |
| --- | --- | --- | --- |
| `src/04_services/PropertyKey.js` (existente, sin cambios) | Lógica pura de claves | `generatePropertyKey`, `validatePropertyKey`, `resolveDuplicate`, `composeKey` | `KeyCatalog.js` |
| `src/00_config/RegistrySchema.js` (nuevo) | Columnas del Registro Central y conversión fila ↔ registro | `REGISTRY_SCHEMA`, `toRow`, `fromRow` | — |
| `src/04_services/RegistrationService.js` (nuevo) | Orquesta consulta previa y envío; recibe sus dependencias como parámetros, por eso se prueba en local | `previewRegistration`, `submitRegistration` | `PropertyKey`, repositorio, bloqueo, permisos, auditoría, reloj, generador de IDs |
| `src/04_services/AuthorizationPolicy.js` (nuevo) | Quién registra y quién autoriza | `canRegister`, `canApproveDuplicate` | `Config` |
| `src/03_repositories/CentralRegistryRepository.js` (nuevo) | Lectura y escritura del Registro Central con la API de Sheets | `findByBaseKey`, `findById`, `findByOperationId`, `insertWithAudit`, `listKeys` | `SheetRepository`, `RegistrySchema` |
| `src/01_utils/ScriptLock.js` (nuevo) | Bloqueo de script con espera y liberación garantizada | `withLock` | `LockService` |
| `src/02_audit/AuditLog.js` (existente) | Se mantiene para Logger; los eventos del registro se escriben con el repositorio | — | — |
| `src/05_api/Api.js` (existente, se amplía) | Endpoints con validación de acceso | `api_previewRegistration`, `api_submitRegistration` | `RegistrationService` |

Ninguna lógica de Sheets o Apps Script entra en `PropertyKey.js`. El servicio de registro no llama directamente a Google: recibe el repositorio y el bloqueo, y en pruebas se le pasan dobles en memoria.

## C. Diseño del Registro Central

Una Hoja con dos pestañas: **Propiedades** (fuente de verdad) y **Auditoria** (eventos). En TEST se crea nueva dentro de `[TEST] Properlia` (P-03).

### C.1 Pestaña Propiedades: campos de la especificación

| Campo | Tipo | Obligatorio | Escribe | Modifica |
| --- | --- | --- | --- | --- |
| ID interno | Texto (UUID) | Sí | Sistema al registrar | Nunca |
| Clave institucional | Texto | Sí | Sistema al registrar | Nunca |
| Origen | Código (PR/KW/AE) | Sí | Sistema | Nunca |
| Operación original | Código (LV/LA) | Sí | Sistema | Nunca |
| Tipo | Código | Sí | Sistema | Nunca |
| Zona | Código | Sí | Sistema | Nunca |
| Modalidad comercial vigente | Texto (una o varias: Preventa, Venta, Renta) | Sí | Sistema, desde el formulario | Usuario autorizado |
| Estatus | Texto (Activa, Suspendida, Vendida, Rentada) | Sí | Sistema (Activa) | Usuario autorizado |
| Título | Texto | Sí | Formulario | Usuario autorizado |
| Dirección | Texto | Sí | Formulario | Usuario autorizado |
| Ciudad | Texto | Sí | Formulario | Usuario autorizado |
| Propietarios | Texto | Por definir (K) | Formulario | Usuario autorizado |
| Link Comercial | URL | No | Formulario o fase de carpetas | Usuario autorizado |
| Link Jurídico | URL | No | Formulario o fase de carpetas | Usuario autorizado |
| IDs de carpetas | Texto (JSON) | No | Fase de carpetas | Sistema |
| Fecha de creación | Fecha-hora | Sí | Sistema | Nunca |
| Fecha de modificación | Fecha-hora | Sí | Sistema | Sistema en cada cambio |
| Usuario creador | Correo | Sí | Sistema | Nunca |
| Usuario modificador | Correo | Sí | Sistema | Sistema en cada cambio |
| Estado técnico | Texto: `REGISTRADA` (ver C.3) | Sí | Sistema | Sistema |

Los códigos de origen, operación, tipo y zona se guardan como código (no como texto del formulario) porque son los que forman la clave y no cambian aunque cambie una etiqueta.

### C.2 Campos nuevos propuestos (P-04)

| Campo | Propósito | Tipo | Obligatorio | Escribe / modifica | Qué resuelve |
| --- | --- | --- | --- | --- | --- |
| Clave base | Combinación sin sufijo (`PR-LV-CASA-ZAV`) | Texto | Sí en registros nuevos; vacío permitido en históricos irregulares | Sistema al registrar / nunca | Buscar duplicados por igualdad exacta, sin depender de interpretar claves históricas con formatos distintos |
| operationId | Solicitud que creó la propiedad | Texto (UUID) | Sí en registros nuevos | Sistema al registrar / nunca | Reconocer reintentos y recuperar una operación a medias |
| Versión de catálogo | Versión de `KeyCatalog.js` con la que se generó la clave | Texto (`2026.2`) | Sí en registros nuevos | Sistema / nunca | Saber con qué reglas se asignó cada clave cuando el catálogo cambie |
| ID de autorización | Evento de auditoría que autorizó el duplicado | Texto | Solo en duplicados | Sistema / nunca | Ver desde la propiedad quién y cuándo autorizó, sin buscar en la auditoría |

### C.3 Escritura atómica, sin pestaña de operaciones

La fila de la propiedad y su evento de auditoría se escriben en **una sola llamada** `spreadsheets.batchUpdate` de la API de Sheets, que aplica todas sus solicitudes o ninguna. Por eso la fila es el punto de confirmación: si existe, el registro está hecho; si no, no se escribió nada. Con el `operationId` en la fila (C.2) se reconoce cualquier reintento, sin una pestaña de operaciones aparte que agregaría otra escritura capaz de fallar a medias.

**Estado técnico en la Fase 2.2:** toda fila nueva nace como `REGISTRADA`. Las fases de carpetas agregarán estados posteriores (por ejemplo, carpetas creadas o error de carpetas) sin cambiar este diseño.

### C.4 Identificadores

| Identificador | Quién lo genera | Uso |
| --- | --- | --- |
| ID interno | Sistema (`Utilities.getUuid()`) | Llave técnica de la fila; nunca cambia; no es la clave institucional |
| Clave institucional | `PropertyKey.js` + reserva bajo bloqueo | Identificador de negocio; única en la pestaña |
| operationId | Cliente al abrir el formulario | Idempotencia de la solicitud |
| IDs de Drive | Fase de carpetas | Validar carpetas asociadas; la detección de duplicados nunca depende de nombres de carpetas |

### C.5 Interfaces

| Componente | Funciones |
| --- | --- |
| `CentralRegistryRepository` | `findByBaseKey(baseKey)`, `findById(id)`, `findByOperationId(opId)`, `insertReserved(record)`, `updateById(id, cambios)`, `listKeys()` |
| `IdGenerator y Clock` | `newId(), now() (sustituibles en prueba``s)` |
| `LockProvider` | `withLock(timeoutMs, fn)` |
| `AuthorizationPolicy` | `canRegister(email)`, `canApproveDuplicate(email)` |
| `AuditSink` | `record(evento)` |

En producción se implementan sobre Sheets y `LockService`; en pruebas, con dobles en memoria.

## D. Flujo de registro

El registro usa dos llamadas: una **consulta previa** de solo lectura, que muestra si la combinación existe, y un **envío** que confirma el registro. Solo el envío escribe, y solo dentro del bloqueo.

**Consulta previa** — `previewRegistration(datos)`, sin bloqueo y sin escritura:

1. Verifica identidad y permiso de registrar.
2. Genera la clave base con `generatePropertyKey`. Si hay errores de datos, los devuelve y termina.
3. Lee en Propiedades las filas con esa clave base.
4. Devuelve `DISPONIBLE` (clave base) o `DUPLICADO` con los registros existentes (sección E) y la clave que probablemente se asignaría. El resultado es informativo: la clave definitiva se decide en el envío.

**Envío** — `submitRegistration({ operationId, datos, autorizacion? })`:

1. **Fuera del bloqueo:**
   1. Verifica identidad y permiso de registrar; si trae autorización, verifica también el permiso de autorizar duplicados.
   2. Valida `operationId` (UUID) y los datos completos: clasificación con `generatePropertyKey` y campos descriptivos obligatorios.
   3. Si algo falla, registra el rechazo en auditoría y responde sin tomar el bloqueo.
2. **Dentro del bloqueo** (sección F):
   1. Busca una fila con ese `operationId`. Si existe con los mismos datos de clasificación, devuelve ese resultado (reintento). Si existe con datos distintos, rechaza con `IDEMPOTENCY_CONFLICT`.
   2. Lee las filas con la misma clave base.
   3. Ejecuta `resolveDuplicate(claveBase, existentes, autorizacion)`.
   4. Si el resultado es `DUPLICATE_BLOCKED` o `REJECTED`, libera el bloqueo y devuelve el motivo y los registros existentes. No escribe.
   5. Si es `AVAILABLE` o `DUPLICATE_AUTHORIZED`, escribe en una sola llamada atómica la fila completa en Propiedades (estado `REGISTRADA`) y el evento de auditoría.
3. **Después del bloqueo:** responde con el ID interno, la clave asignada y el estado.

La respuesta de un envío bloqueado no consume el `operationId`: el mismo envío puede repetirse con la autorización y sigue siendo la misma operación.

## E. Flujo de duplicados y autorización

La detección compara la **clave base** contra la columna Clave base del Registro Central, nunca contra nombres de carpetas. Un duplicado solo se registra cuando la autorización reconoce exactamente las claves que existen en el momento de escribir.

**Lo que se muestra al detectar un duplicado** (por cada registro existente de la combinación):

| Dato | Origen |
| --- | --- |
| Clave base y número de propiedades registradas | Cálculo |
| Clave institucional | Propiedades |
| Título, dirección, ciudad | Propiedades |
| Estatus | Propiedades |
| Fecha de creación | Propiedades |
| Link Comercial y Link Jurídico, si existen | Propiedades |

No se muestran propietarios: no son necesarios para decidir si es un duplicado.

**Pasos:**

1. La consulta previa devuelve `DUPLICADO` con los registros existentes.
2. La interfaz muestra los registros y pide confirmación explícita a un usuario con permiso de autorizar duplicados.
3. Ese usuario envía la autorización: `{ authorized: true, by, baseKey, acknowledgedKeys, motivo }`. `acknowledgedKeys` son exactamente las claves que se le mostraron.
4. Dentro del bloqueo, `resolveDuplicate` vuelve a leer las claves. Si apareció otra entre la revisión y el envío, la autorización ya no las reconoce todas y se rechaza (`AUTHORIZATION_INVALID`): el usuario debe revisar de nuevo.
5. Si es válida, se asigna el mayor sufijo existente más uno y se escriben la fila y el evento `DUPLICADO_AUTORIZADO` en la misma llamada.

**Permisos actuales:** solo existe `ALLOWED_USER_EMAIL` (un usuario, Leslie) y la Web App se abre solo para el propietario (`MYSELF`). No hay roles.

**Propuesta compatible (P-01), sin implementarla todavía:**

- Dos listas nuevas en Script Properties: `REGISTRAR_EMAILS` (pueden registrar) y `DUPLICATE_APPROVER_EMAILS` (pueden autorizar duplicados).
- `ALLOWED_USER_EMAIL` se conserva como acceso general al entorno.
- En TEST, Leslie en ambas listas. Que la misma persona registre y autorice queda permitido en TEST; para producción es una decisión pendiente.
- Abrir la Web App a más usuarios exige cambiar su acceso (`MYSELF`), lo que es un cambio de permisos fuera de esta fase.

## F. Concurrencia

Un único bloqueo de script (`LockService.getScriptLock()`) serializa la secuencia leer → calcular → escribir de todos los registros; así dos solicitudes nunca leen el mismo estado ni obtienen el mismo sufijo.

| Pregunta | Propuesta |
| --- | --- |
| Qué se bloquea | El registro completo, mediante el bloqueo de script. Apps Script no ofrece bloqueos por clave; un bloqueo por combinación tendría que simularse con `CacheService`, que no garantiza exclusión. Con el volumen esperado de registros, serializar todo cuesta segundos, no minutos |
| Por qué de script | El bloqueo de usuario solo excluye al mismo usuario y el de documento solo aplica a scripts ligados a un archivo; el de script excluye a todos los usuarios del proyecto |
| Cuándo se toma | Después de validar permisos y datos, justo antes de leer el registro |
| Cuánto se espera | `tryLock(15000)`: hasta 15 segundos |
| Cuánto dura | Lo que tardan 3 llamadas: buscar el `operationId`, leer las claves de la combinación y escribir con `batchUpdate`. Estimado: 1 a 3 segundos |
| Dentro del bloqueo | Comprobación de `operationId`, lectura de claves, `resolveDuplicate`, escritura atómica de la fila y la auditoría |
| Fuera del bloqueo | Identidad, permisos, validación de datos, consulta previa, auditoría de rechazos, respuesta al usuario y, en fases futuras, creación de carpetas |
| Timeout | Error `LOCK_TIMEOUT` con mensaje claro; no se escribe nada; el usuario reintenta con el mismo `operationId` sin riesgo |
| Errores dentro | `try/finally` libera siempre el bloqueo; si la escritura falla, no quedó nada a medias porque `batchUpdate` es todo o nada |
| Evitar bloqueos innecesarios | La consulta previa y los rechazos por datos o permisos nunca toman el bloqueo |

**Cómo se cubre cada riesgo:**

| Riesgo | Mitigación |
| --- | --- |
| Dos solicitudes obtienen el mismo sufijo | La segunda espera el bloqueo y lee la fila que escribió la primera |
| Leer antes de que otro escriba | Lectura y escritura dentro del mismo bloqueo; la API de Sheets devuelve lo ya escrito |
| Solicitudes simultáneas iguales | Mismo `operationId`: la segunda encuentra la fila y devuelve el mismo resultado |
| Registro a medias | Una sola escritura atómica |
| Reintento que genera otra clave | Comprobación de `operationId` antes de calcular |
| Autorización repetida | La autorización queda ligada al `operationId`; una segunda operación necesita una autorización nueva que reconozca la clave recién creada |

**Límite de la plataforma:** el bloqueo solo protege escrituras hechas por este script. Si alguien edita la Hoja a mano, el bloqueo no lo detiene. Mitigación propuesta para más adelante: proteger las columnas de clave en la Hoja, que es un cambio de permisos y requiere autorización aparte.

## G. Idempotencia y recuperación

Cada envío lleva un `operationId` (UUID) que el formulario genera una sola vez al abrirse y reutiliza en cualquier reintento; el servidor lo guarda en la fila que crea y lo busca antes de calcular nada.

| Situación | Qué encuentra el servidor | Respuesta |
| --- | --- | --- |
| Primer envío | Ninguna fila con ese `operationId` | Procesa normalmente |
| Reintento tras una respuesta perdida | Fila con ese `operationId` y misma clasificación | Devuelve la misma clave e ID; no escribe |
| Mismo `operationId` con otra clasificación | Fila con datos distintos | Rechaza con `IDEMPOTENCY_CONFLICT` |
| Envío bloqueado por duplicado y repetido con autorización | Ninguna fila (el bloqueo no escribe) | Procesa con la autorización |
| Falló la escritura | Ninguna fila (`batchUpdate` es todo o nada) | El reintento procesa normalmente |
| Timeout del bloqueo | Ninguna fila | El reintento procesa normalmente |
| `operationId` ausente o con formato inválido | — | Rechaza con `INVALID_OPERATION_ID` antes del bloqueo |

"Misma clasificación" significa los mismos códigos de origen, operación, tipo y zona. Si un reintento cambia solo campos descriptivos (título, dirección), se devuelve el registro existente sin sobrescribirlo; editar esos datos es otra operación.

**Recuperación de una operación parcial:** con la escritura atómica no hay estado intermedio en esta fase. Cuando la creación de carpetas se agregue (fase posterior), la fila nacerá `REGISTRADA` y el reintento retomará desde ese estado usando el mismo `operationId`.

## H. Auditoría

La pestaña Auditoria del Registro Central guarda un evento por acción relevante, sin datos personales; el detalle referencia IDs y claves, nunca propietarios ni direcciones.

**Columnas:** Fecha, Entorno, Evento, `operationId`, Usuario, Clave base, Clave asignada, ID interno, Resultado, Detalle (JSON breve).

| Evento | Cuándo | Detalle |
| --- | --- | --- |
| `REGISTRO_CREADO` | Se escribe una propiedad sin duplicado | Versión de catálogo |
| `DUPLICADO_DETECTADO` | Un envío queda bloqueado por duplicado | Claves existentes, número de registros |
| `DUPLICADO_AUTORIZADO` | Se escribe un duplicado autorizado | Quién autorizó, fecha y hora, claves revisadas, clave nueva, motivo |
| `AUTORIZACION_RECHAZADA` | La autorización no es válida o llegó desactualizada | Código de error, claves que faltaron |
| `REGISTRO_RECHAZADO` | Datos inválidos o sufijos agotados | Códigos de error |
| `PERMISO_DENEGADO` | Usuario sin permiso intenta registrar o autorizar | Acción intentada |
| `REINTENTO_RECONOCIDO` | Un `operationId` ya procesado vuelve a llegar | ID interno existente |
| `CONFLICTO_IDEMPOTENCIA` | Mismo `operationId` con otra clasificación | — |
| `BLOQUEO_TIMEOUT` | No se obtuvo el bloqueo | Tiempo de espera |
| `CLAVE_HISTORICA_ANOMALA` | Al leer la combinación aparece una clave fuera del formato vigente | Clave tal como está (no se corrige) |

`REGISTRO_CREADO` y `DUPLICADO_AUTORIZADO` se escriben en la misma llamada que la fila. Los demás se escriben fuera del bloqueo; si esa escritura falla, se deja constancia en el registro de ejecución de Apps Script y la respuesta al usuario no cambia.

## I. Riesgos y seguridad

Los riesgos más altos son las ediciones manuales a la Hoja, que el bloqueo no detecta, y el acceso de producción con `drive.file`, que no ve un registro creado fuera del sistema.

| Tipo | Riesgo | Impacto | Mitigación |
| --- | --- | --- | --- |
| Datos | Edición manual de claves en la Hoja | Duplicados o claves inválidas fuera de control | Validar todas las claves al leer y reportar anomalías; proteger columnas más adelante (requiere autorización) |
| Datos | Claves históricas con formato distinto (G-5) | Duplicados no detectados | Se leen y reportan sin corregir (`CLAVE_HISTORICA_ANOMALA`); `resolveDuplicate` ya cuenta `-01` histórico; para las irregulares, la columna Clave base se llena en la migración |
| Técnico | Producción con `drive.file` no puede leer un Registro Central que no creó el sistema | La integración real falla | Decidir en la fase de producción: crear el registro desde el sistema y migrar, o pedir otro scope con justificación. En TEST no aplica |
| Técnico | Crecimiento del registro: cada envío lee la columna de claves completa | Lentitud con muchos miles de filas | Leer solo las columnas necesarias; volumen esperado bajo |
| Concurrencia | El bloqueo de script serializa todo el registro | Esperas si hay muchos envíos a la vez | Bloqueo de 1 a 3 s; `LOCK_TIMEOUT` reintentable |
| Concurrencia | Cuotas de Apps Script y Sheets | Errores transitorios | Reintento con el mismo `operationId` |
| Seguridad | Autorizar duplicados sin permiso | Duplicados indebidos | Lista de autorizadores (P-01); evento `PERMISO_DENEGADO` |
| Seguridad | Datos personales de propietarios en registros de ejecución | Exposición innecesaria | Nunca registrar propietarios, direcciones ni títulos en Logger ni en Auditoria; solo IDs y claves |
| Seguridad | Mensajes de error que muestren detalles internos | Exposición de estructura | Responder solo código y mensaje funcional; el detalle técnico queda en el registro de ejecución sin datos personales |
| Seguridad | Exposición de IDs de Drive y de la Hoja | Acceso indebido si se comparten | Los IDs no dan acceso por sí mismos; la Hoja sigue privada; no se agregan permisos |
| Operación | Una sola persona registra y autoriza en TEST | No hay segunda revisión | Aceptable en TEST; separación de funciones como decisión de producción |
| Operación | Interfaz que no muestre bien los registros existentes | Autorizaciones sin revisar | La autorización exige reconocer cada clave existente |

**Revisión de seguridad:**

- **Credenciales:** no hay en el repositorio; la configuración vive en Script Properties.
- **Scopes:** no se requieren nuevos en TEST. `LockService` y `Utilities` no necesitan scopes, y la API de Sheets funciona con `drive.file` sobre la Hoja creada por el sistema.
- **Acceso al registro:** solo mediante el repositorio; la Web App sigue con acceso `MYSELF`.
- **Permisos:** no se modifican en esta fase.

## Pruebas propuestas

La mayoría de los escenarios se prueban **en local** con dobles en memoria del repositorio, el bloqueo, el reloj y los permisos; un subconjunto se repite **en Apps Script TEST** contra la Hoja real de pruebas. Todos usan datos ficticios.

| Escenario | Nivel | Resultado esperado |
| --- | --- | --- |
| Registro sin duplicado | Local y TEST | Clave base, sin autorización, fila `REGISTRADA`, evento `REGISTRO_CREADO` |
| Duplicado sin autorización | Local y TEST | Bloqueado, sin fila nueva, sin sufijo, registros existentes devueltos, evento `DUPLICADO_DETECTADO` |
| Duplicado autorizado | Local y TEST | `-02`, fila con ID de autorización, evento `DUPLICADO_AUTORIZADO` con claves revisadas y motivo |
| Tercer duplicado | Local | Base y `-02` existentes → `-03` |
| Huecos | Local | Base, `-02`, `-03`, `-05` → `-06` |
| Sufijo agotado | Local | `-99` existente → `SUFFIX_EXHAUSTED`, mensaje claro, sin fila |
| Simultaneidad | Local | Un doble de bloqueo que detecta acceso simultáneo: una segunda solicitud lanzada mientras la primera tiene el bloqueo recibe `LOCK_TIMEOUT`; en secuencia obtienen `-02` y `-03`, nunca el mismo |
| Simultaneidad | TEST (manual) | Dos envíos casi al mismo tiempo desde dos pestañas: sufijos distintos o uno en espera |
| Autorización desactualizada | Local | Se crea `-02` entre la revisión y el envío → `AUTHORIZATION_INVALID`, sin fila |
| Reintento | Local y TEST | Mismo `operationId` → mismo resultado, una sola fila |
| Conflicto de idempotencia | Local | Mismo `operationId` con otra zona → `IDEMPOTENCY_CONFLICT` |
| Error parcial | Local | Fallo simulado en la escritura → sin fila ni evento; el reintento registra una sola vez |
| Timeout del bloqueo | Local | `LOCK_TIMEOUT`, sin escritura; el reintento funciona |
| Claves históricas | Local | Registro con `KW-LV-CASA-ZAV-01` o claves irregulares → reportadas sin modificarse; secuencia correcta |
| Permisos: registrar | Local | Usuario fuera de la lista → `PERMISO_DENEGADO`, sin bloqueo ni escritura |
| Permisos: autorizar | Local | Usuario que registra pero no autoriza envía autorización → `PERMISO_DENEGADO` |
| Datos inválidos | Local | Tipo, zona, origen o modalidad desconocidos, o datos incompletos → códigos de `PropertyKey.js`, sin bloqueo |
| Datos personales | Local | Ningún evento ni mensaje contiene propietarios, direcciones o títulos |
| Atomicidad de la escritura | TEST | Fila y evento aparecen juntos; una escritura rechazada no deja ninguno |

## J. Plan de implementación

Diez tareas en orden. T1 a T6 son locales y se prueban con `npm test` sin tocar Google; T7 a T9 escriben en Apps Script TEST y cada una pide autorización antes de ejecutarse. `KeyCatalog.js` y `PropertyKey.js` no se modifican en ninguna tarea.

| Tarea | Objetivo | Archivos nuevos / modificados | Depende de | Pruebas | Criterio de aceptación | Riesgo y rollback |
| --- | --- | --- | --- | --- | --- | --- |
| T1 Fixtures y dobles | Datos ficticios del registro y dobles en memoria (registro, bloqueo, reloj, IDs, auditoría, permisos) | Nuevos: `tests/fixtures/registry.fixtures.js`, `tests/helpers/fakes.js` | — | Pruebas propias de los dobles | Los dobles reproducen lectura, escritura atómica, timeout y fallos simulados | Bajo. Rollback: borrar los 2 archivos |
| T2 Esquema del registro | Columnas de Propiedades y Auditoria, y conversión fila ↔ registro | Nuevo: `src/00_config/RegistrySchema.js` | P-04 | Ida y vuelta fila ↔ registro; columnas obligatorias | Coincide con la sección C aprobada | Bajo. Rollback: borrar el archivo |
| T3 Servicio de registro | `previewRegistration` y `submitRegistration` con dependencias inyectadas | Nuevo: `src/04_services/RegistrationService.js` | T1, T2, `PropertyKey.js` | Todos los escenarios locales de la sección de pruebas | Todos en verde; sin llamadas a Google | Medio (núcleo). Rollback: borrar el archivo |
| T4 Política de permisos | Quién registra y quién autoriza | Nuevo: `src/04_services/AuthorizationPolicy.js`; modificado: `Constants.js` (nombres de propiedades) | P-01 | Listas vacías, mayúsculas, usuario ausente | Ningún acceso sin estar en la lista | Medio. Rollback: revertir commit |
| T5 Repositorio en Sheets | Leer por clave base, ID y `operationId`; escribir fila + evento en un `batchUpdate` | Nuevo: `src/03_repositories/CentralRegistryRepository.js`; modificado: `SheetRepository.js` (agregar escritura por lotes) | T2 | Con un doble de la API de Sheets: solicitudes generadas, lectura de columnas, una sola llamada de escritura | Mismo contrato que el doble de T1 | Medio. Rollback: revertir commit |
| T6 Adaptador de bloqueo | `withLock` sobre `LockService` con `tryLock(15000)` y liberación en `finally` | Nuevo: `src/01_utils/ScriptLock.js` | — | Con un doble de `LockService`: timeout, error dentro, liberación | El bloqueo se libera siempre | Bajo. Rollback: borrar el archivo |
| T7 Registro Central TEST | Crear la Hoja `[TEST] Properlia - Registro Central` con pestañas y encabezados | Modificados: `SetupService.js`, `Constants.js` (propiedad `CENTRAL_REGISTRY_ID`) | T2, P-03, **autorización** | Setup dos veces sin duplicar | Hoja creada en la carpeta TEST, marcada como TEST | Bajo. Rollback: quitar la propiedad; la Hoja queda en TEST (no se borran archivos) |
| T8 Endpoints | Exponer consulta y envío; función de escenarios de prueba con datos ficticios | Modificados: `Api.js`, `Main.js` | T3 a T7 | Locales con dobles | Endpoints validan acceso; sin interfaz nueva | Bajo. Rollback: revertir commit |
| T9 Prueba en TEST | `clasp push` y ejecución de los escenarios TEST | Ninguno | T8, **autorización** | Escenarios marcados "TEST" | Todos correctos; nada fuera de `[TEST] Properlia` | Medio. Rollback: `clasp push` del commit anterior; filas de prueba quedan en TEST |
| T10 Documentación | Registro Central, flujos, eventos y requisitos para claves históricas (G-5) | Nuevo: `docs/REGISTRO.md`; modificados: `docs/ARQUITECTURA.md`, `docs/AUTORIZACIONES.md` | T1 a T9 | `npm test` completo | Documentación coincide con lo implementado | Bajo |

**Requisitos para conectar claves históricas (G-5, fase posterior):** una exportación con, por propiedad, la clave tal como existe, un identificador estable, estatus, fecha de alta e IDs de carpetas si los hay. Con eso se llena la columna Clave base donde se pueda derivar y se reportan las irregulares sin corregirlas.

**Ajustes al plan por P-08 y P-09:**

- **T2:** el esquema incluye también las pestañas Propietarios y Documentos, y el campo Estado del expediente.
- **T3:** el envío valida al menos un propietario con nombre, teléfono, correo y estado civil; crea los documentos requeridos en Pendiente y escribe propiedad, propietarios, documentos y auditoría en la misma llamada atómica.
- **T4:** dos listas en Script Properties: usuarios que registran (3 correos, dos con marcador en `example.com`) y autorizadora de duplicados (Leslie).
- **T7:** además de crear la Hoja, compartirla como editor con los 3 correos. Requiere autorización.
- **T7b (nueva):** cambiar la Web App a ejecución como el usuario y acceso para cualquier cuenta de Google, agregar el scope `spreadsheets` y ajustar `check-syntax.js`. Requiere autorización.
- **Pruebas nuevas:** propietario faltante o incompleto, correo y teléfono inválidos, acta de matrimonio requerida según estado civil, documento adicional sin etiqueta, expediente Incompleto/Completo, y ningún dato personal en auditoría ni en mensajes.

## K. Pendientes y decisiones

Las propuestas P-01 a P-09 están aprobadas (9 dic 2026). Solo faltan dos de los tres correos de la lista, que se cubren con marcadores provisionales.

**Decisiones ya aprobadas** (Fase 2.1 y esta solicitud): reglas D-01 a D-13, G-6, catálogo 2026.2; primera propiedad sin sufijo; duplicados solo con autorización explícita; mayor + 1 sin reutilizar ni rellenar huecos; G-5 pospuesto; todo en TEST con datos ficticios; sin cambios de permisos ni scopes.

**Decisiones propuestas** (requieren tu aprobación):

| ID | Propuesta | Estado (26 nov 2026) |
| --- | --- | --- |
| P-01 | Registran los usuarios de una lista de 3 correos (kwmexico.mx, properlia.com, gmail.com) que pueden abrir la Web App; solo Leslie autoriza duplicados | **Aprobada. Correos con marcadores provisionales hasta definirlos (ver K.1**) |
| P-02 | Motivo de autorización obligatorio, mínimo 10 caracteres | Aprobada |
| P-03 | Registro Central TEST como Hoja nueva; la Hoja de la Fase 2.0 queda intacta | Aprobada (opción A) |
| P-04 | Campos nuevos generados por el sistema: Clave base, operationId, Versión de catálogo, ID de autorización | Aprobada |
| P-05 | Creación de carpetas fuera de la Fase 2.2 | Aprobada |
| P-06 | Un solo bloqueo de script para todo el registro, con espera de 15 s | Aprobada |
| P-07 | Idempotencia con el `operationId` en la fila, sin pestaña de operaciones | Aprobada |
| P-08 | Cómo identificar a usuarios de otros dominios en la Web App | Aprobada (9 dic 2026): opción A, cada usuario ejecuta como sí mismo. Consecuencias en K.1 |

### K.1 Consecuencias de la opción A (P-08)

Con la opción A la Web App se ejecuta con la cuenta de quien la abre, así que el sistema conoce su correo aunque sea de otro dominio. Cambia lo siguiente, todo solo en TEST y con autorización antes de aplicarlo:

| Elemento | Hoy | Con la opción A |
| --- | --- | --- |
| Ejecución de la Web App | Como Leslie (`USER_DEPLOYING`) | Como el usuario (`USER_ACCESSING`) |
| Acceso a la Web App | Solo el propietario (`MYSELF`) | Cualquier cuenta de Google (`ANYONE`); el código filtra por la lista |
| Scopes | `userinfo.email`, `drive.file` | Se agrega `spreadsheets` para leer y escribir la Hoja del Registro Central compartida |
| Hoja del Registro Central TEST | Privada | Compartida como editor con los 3 correos de la lista |
| Primer uso | — | Cada usuario autoriza la app una vez |
| Validación local (`check-syntax.js`) | Bloquea `spreadsheets` y exige `MYSELF` | Se ajusta para permitir `spreadsheets` y `ANYONE`; sigue bloqueando `auth/drive` |

**Ajuste de diseño:** el flujo de registro usa solo la API de Sheets. Las verificaciones con la API de Drive (marca TEST de carpetas) siguen siendo tareas de Leslie, porque `drive.file` no deja a otro usuario leer archivos que creó ella.

**Riesgo nuevo:** los 3 usuarios pueden abrir y editar la Hoja a mano, y el bloqueo no protege esas ediciones. Mitigación: validar las claves al leer y, más adelante, proteger las columnas de clave.

**Correos provisionales:** mientras se definen los dos correos faltantes se usan marcadores en el dominio reservado `example.com` (por ejemplo, `registrador.properlia@example.com` y `registrador.gmail@example.com`), que no corresponden a nadie y no dan acceso a ninguna persona real. Las pruebas locales también usan `example.com`. No se usan direcciones con apariencia real como `pendiente@gmail.com`, porque podrían existir.

### K.2 P-09: formato de Propietarios (propuesta)

Un propietario es obligatorio y se pueden agregar varios. Se proponen dos pestañas nuevas en el Registro Central: **Propietarios** (datos de cada persona) y **Documentos** (un renglón por documento), para que cada propietario pueda tener cualquier número de documentos adicionales con su propia etiqueta.

**Pestaña Propietarios** (una fila por propietario)

| Campo | Tipo | Obligatorio | Nota |
| --- | --- | --- | --- |
| ID de propietario | Texto (UUID) | Sí | Lo genera el sistema |
| ID interno de la propiedad | Texto (UUID) | Sí | Liga con Propiedades |
| Orden | Número | Sí | 1 = propietario principal |
| Nombre completo | Texto | Sí |  |
| Teléfono | Texto | Sí | Diez dígitos exactos, sin separadores ni prefijo; el formulario limita la entrada a diez dígitos |
| Correo electrónico | Texto | Sí | Se valida el formato |
| Estado civil | Lista: Soltero(a), Casado(a), Divorciado(a), Viudo(a), Unión libre | Sí |  |

**Pestaña Documentos** (un renglón por documento de cada propietario)

| Campo | Tipo | Obligatorio | Nota |
| --- | --- | --- | --- |
| ID de documento | Texto (UUID) | Sí | Lo genera el sistema |
| ID de propietario | Texto (UUID) | Sí | Liga con Propietarios |
| Tipo | Lista (abajo) | Sí |  |
| Etiqueta | Texto | Solo si el tipo es "Documento adicional" | Lo escribe el usuario: "Acta de matrimonio", "Acta de defunción", etc. |
| Detalle | Lista | Solo para Identificación oficial | INE, Pasaporte, Cédula profesional, Otra |
| Estado | Pendiente / Recibido | Sí | Nace en Pendiente |
| Archivo | Texto (ID de Drive) | No | Se llena en la fase de carpetas |

**Tipos de documento:**

| Tipo | Requerido |
| --- | --- |
| Identificación oficial | Sí |
| Comprobante de domicilio | Sí |
| CURP | Sí (solo el documento; no se captura el número) |
| Acta de matrimonio | Solo si el estado civil es Casado(a) o Viudo(a) |
| Acta de nacimiento | No (opcional) |
| Constancia de situación fiscal | No (opcional) |
| Documento adicional | No; cero o más, cada uno con su etiqueta |

Al registrar un propietario, el sistema crea en estado Pendiente los documentos requeridos que le correspondan: 3, o 4 si es casado(a) o viudo(a). Si después cambia el estado civil a Casado(a) o Viudo(a), se agrega el acta de matrimonio como requerida. Los opcionales y los adicionales se agregan cuando el usuario los marca o con el botón "Agregar documento", que pide una etiqueta.

En Propiedades, el campo Propietarios guarda solo los nombres, separados por punto y coma; el sistema lo escribe a partir de la pestaña Propietarios.

**Privacidad:** teléfono, correo y estado civil son datos personales. No aparecen en la auditoría ni en los registros de ejecución, y no se muestran en la pantalla de duplicados. Se recomienda no guardar números de identificación ni domicilios completos en la Hoja, solo el tipo de documento, su estado y el archivo. Los 3 usuarios con acceso a la Hoja podrán ver estos datos.

**Por confirmar:**

- Resuelto: CURP solo como documento.
- Resuelto: estado civil con 5 opciones; acta de matrimonio requerida si es Casado(a) o Viudo(a).
- Resuelto: requeridos identificación oficial, comprobante de domicilio y CURP; acta de nacimiento y constancia de situación fiscal opcionales.
- Resuelto: la propiedad se registra con los documentos requeridos en Pendiente. El sistema calcula un campo nuevo en Propiedades, **Estado del expediente** (Completo / Incompleto): queda Incompleto mientras algún documento requerido de cualquier propietario esté en Pendiente. Lo escribe solo el sistema.

**Información que falta:**

- **Estatus (resuelto):** Activa `4470cd78-8e77-40de-b702-15c6b4ca473d`, Suspendida `7d4a2f8e-6c91-4b5d-a3f2-9e0c1b8a7d64`, Vendida `9f3b6e4a-2c7d-4a8a-9c1d-6e7f8a2b5c31`, Rentada `c1a8e5d4-9b62-4f3e-8a71-2d6c9f0e4b58`.
- **Volumen (resuelto):** 5 a 7 registros al día en promedio; un bloqueo global es suficiente.
- **Autorizadora de duplicados (resuelto):** solo Leslie.
- Propietarios y documentos: resuelto y aprobado (K.2).
- Pendiente: dos de los 3 correos de la lista; mientras tanto, marcadores en example.com (K.1).

**Dependencias externas:**

- Autorización para T7 (crear la Hoja TEST) y T9 (`clasp push` y ejecución en TEST).
- `clasp push` desde tu computadora, porque esta sesión no está vinculada a ella.
- Fase de producción: acceso al Registro Central real y decisión sobre `drive.file` (riesgo de la sección I).
- G-5: exportación de claves históricas, en una fase posterior.
