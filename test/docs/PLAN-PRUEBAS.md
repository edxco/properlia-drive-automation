# Plan de pruebas

## 1. Unitarias (local, sin Google) — `npm test`

| Prueba | Verifica |
|---|---|
| Sintaxis y manifiesto | Todos los `.js` compilan; no hay scope `auth/drive`; Web App con `USER_ACCESSING` y `ANYONE` |
| `utils.test.js` | Nombres con prefijo `[TEST]`, validación de ENV, comparación de correos y de datos |
| `guards.test.js` | PROD rechazado; `ENV` no editable desde código; marca de entorno; recursos fuera de la raíz rechazados |

## 2. Integración (Apps Script, cuenta autorizada)

Ejecutar en orden desde el editor. Ver `tests/integration/CHECKLIST.md`.

| # | Función | Resultado esperado |
|---|---|---|
| I-1 | `showStatus` (sin Script Properties) | Error claro: falta `ENV` |
| I-2 | `showStatus` (con `ENV=TEST`) | "Entorno sin inicializar" |
| I-3 | `setupTestEnvironment` | Crea `[TEST] Properlia` y `[TEST] Properlia - Registro`; guarda los IDs |
| I-4 | `setupTestEnvironment` (2.ª vez) | "Sin cambios": no duplica recursos |
| I-5 | `runIntegrationTest` | 6/6 pasos OK; solo lectura del Registro Central; no escribe filas ni crea recursos |
| I-6 | `showStatus` | Conexión OK con enlaces a carpeta y hoja |

Pasos actuales de `runIntegrationTest`: identidad del usuario · ejecución de Apps Script · lectura de configuración · validación del Registro Central autorizado (ID, nombre, pestañas y encabezados) · lectura real del Registro Central · listas de autorización. La prueba es de solo lectura.

## 3. Pruebas negativas (seguridad)

| # | Escenario | Esperado |
|---|---|---|
| N-1 | Cambiar `ENV` a `PROD` y ejecutar `runIntegrationTest` | Falla en "Lectura de configuración" (`ENV_INVALID`); no crea nada |
| N-2 | Cuenta fuera de `REGISTRAR_EMAILS` y `DUPLICATE_APPROVER_EMAILS` | `ACCESS_DENIED`; Web App muestra "Acceso no autorizado" |
| N-3 | Agregar `auth/drive` al manifiesto y `npm test` | `check-syntax` bloquea el push |
| N-4 | `node scripts/use-env.js prod` | Rechazado |

Tras N-1 y N-2, restaurar los valores correctos.

## 4. Web App (implementación versionada de TEST)

| # | Verifica |
|---|---|
| W-1 | Muestra "Properlia", insignia TEST, usuario ejecutor |
| W-2 | Estado de conexión OK con enlaces |
| W-3 | Botón "Ejecutar prueba" muestra 6/6 pasos; no crea ni modifica recursos |
| W-4 | Abrir la URL con otra cuenta → sin acceso |

## 5. Ciclo documental

Unitarias: `property-folder-service`, `document-service`, `property-status-service`, `drive-repository`. Remotas: sección «Ciclo documental» de `tests/integration/CHECKLIST.md`.

## Criterio de aceptación de la Fase 2.0

Criterio P-08: 207 pruebas unitarias aprobadas; prueba real de integración 6/6; acceso permitido a los tres correos configurados; cuenta no autorizada bloqueada; Leslie puede aprobar duplicados y los otros registradores no.
