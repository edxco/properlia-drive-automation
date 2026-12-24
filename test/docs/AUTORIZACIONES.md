# Autorizaciones, riesgos y decisiones pendientes

## Acciones que requieren autorización (en orden)

| # | Acción | Qué cambia | Dónde | Reversible |
|---|---|---|---|---|
| A-1 | Activar "API de Google Apps Script" en la configuración del usuario | Ajuste de la cuenta (permite que clasp administre proyectos) | Cuenta que use clasp | Sí, desactivándola |
| A-2 | `clasp login` | Otorga a clasp (app oficial de Google) acceso a proyectos de Apps Script, implementaciones, metadatos de Drive y registros; guarda un token en la computadora local | Cuenta + computadora de quien desarrolla | Sí, revocando en "Apps vinculadas" y borrando `~/.clasprc.json` |
| A-3 | `clasp create` "Properlia [TEST]" | Crea un proyecto Apps Script independiente en Mi unidad | Drive de la cuenta | — (no se borra, por regla del proyecto) |
| A-4 | `clasp push` | Sube el código de `src/` al proyecto TEST | Proyecto TEST | Sí (push de otra versión) |
| A-5 | Capturar Script Properties `ENV`, `REGISTRAR_EMAILS`, `DUPLICATE_APPROVER_EMAILS`, `ROOT_FOLDER_ID`, `REGISTRY_SHEET_ID` | Configuración del proyecto TEST | Proyecto TEST | Sí |
| A-6 | Autorizar scopes `userinfo.email`, `drive.file` y `spreadsheets` | Consentimiento OAuth por cada usuario que ejecute la Web App como `USER_ACCESSING` | Cuenta de cada usuario | Sí, en "Apps vinculadas" |
| A-7 | `setupTestEnvironment` | Solo valida el entorno y los recursos existentes; no crea ni sobrescribe la hoja del Registro Central | Proyecto TEST | Sin cambios |
| A-8 | `runIntegrationTest` | Ejecuta seis comprobaciones de solo lectura: identidad, runtime, configuración, identidad/estructura del Registro Central, lectura real y roles | Proyecto TEST / Registro Central | Sin cambios |
| A-9 | Abrir la implementación de prueba `/dev` | Ninguno (no publica) | — | — |
| A-10 | Compartir Registro Central TEST como Editor con cada usuario autorizado | Cambia permisos de la hoja TEST; necesario con `USER_ACCESSING` | Registro Central TEST | Sí |
| A-11 | Crear implementación Web App con `USER_ACCESSING` y `ANYONE` | Publica endpoint accesible a cualquier usuario con sesión Google; el código filtra por listas explícitas | Apps Script TEST | Sí, con nueva implementación/configuración |

No se pedirá: scope `auth/drive`, scope `auth/drive.readonly`, unidad compartida ni `ANYONE_ANONYMOUS`. El scope `spreadsheets` ya fue aprobado por Leslie durante T7b; cada usuario que acceda con `USER_ACCESSING` deberá conceder el consentimiento que Google solicite. `ANYONE` significa cualquier usuario con sesión Google, no acceso anónimo. La implementación versionada no se creará sin autorización explícita.

## Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Todo vive en la cuenta de Leslie dentro del dominio de KW | Si cambia la relación con KW o la política del administrador, se pierde acceso al código y los datos | El código vive en Git (repositorio de Properlia). Decidir propiedad de datos antes de PROD |
| clasp con la cuenta de Leslie en la computadora de Lalo | El token de clasp da acceso a proyectos de Apps Script y metadatos de Drive de esa cuenta desde otra computadora | Opción B de D-1; proteger `~/.clasprc.json`; revocar al terminar |
| `clasp push` sobrescribe cambios hechos en el editor web | Pérdida de cambios | Regla: editar solo localmente; `pull:test` antes de cualquier push si hubo edición web |
| Recursos de prueba se acumulan (no se borran) | Desorden en la carpeta TEST | Todo queda dentro de `[TEST] Properlia`; limpieza manual por el usuario si lo decide |
| `drive.file` no permite trabajar con carpetas existentes | Si PROD debe usar carpetas que ya existen, habrá que ampliar el scope | Decidir en D-3 antes de PROD; preferir que el sistema cree su propia estructura |
| Comandos distintos entre clasp 2.x y 3.x | Errores en la configuración inicial | Documentados ambos en FLUJO-CLASP.md |

## Decisiones pendientes

- **D-1 · Cuenta para desarrollar con clasp.**
  - A) Lalo inicia sesión en clasp con la cuenta de Leslie (más simple; el token de su cuenta queda en la computadora de Lalo).
  - B) Leslie crea el proyecto TEST y lo comparte como editor con la cuenta de Lalo (Asymm); Lalo usa clasp con su propia cuenta. Implica compartir un archivo con un usuario externo a KW (cambio de permisos de ese archivo nuevo). Las ejecuciones de prueba las haría Leslie o se ajustaría la política multiusuario.
- **D-2 · Usuario autorizado (`ALLOWED_USER_EMAIL`)**: sustituido por P-08; el acceso se determina por la unión de `REGISTRAR_EMAILS` y `DUPLICATE_APPROVER_EMAILS`.
- **D-3 · Alcance de Drive para producción**: ¿el sistema solo crea su propia estructura (`drive.file`, recomendado) o debe operar sobre carpetas existentes (`auth/drive`)?
- **D-4 · Propiedad de los datos en producción**: cuenta de Leslie en KW, unidad compartida solicitada al administrador de KW, o Workspace propio de Properlia.
- **D-5 · Repositorio remoto de Git** (GitHub/GitLab de Asymm o de Properlia) y quién lo administra.


## P-08 — pasos manuales pendientes

1. **Tercer registrador confirmado:** `eduardo.baeza@yahoo.com` (se puede sustituir más adelante actualizando las listas y los permisos).
2. **Correos identificados:** Leslie `leslie.cabrera@kwmexico.mx`; segundo registrador `eduardon.baeza@gmail.com` (conservar exactamente el correo proporcionado hasta que se confirme una corrección); tercer registrador `eduardo.baeza@yahoo.com`.
3. Confirmar en Script Properties las listas: `REGISTRAR_EMAILS=leslie.cabrera@kwmexico.mx,eduardon.baeza@gmail.com,eduardo.baeza@yahoo.com` y `DUPLICATE_APPROVER_EMAILS=leslie.cabrera@kwmexico.mx`.
4. Compartir `[TEST] Properlia - Registro Central` como Editor con las tres cuentas. Es un cambio de permisos de Google Sheets y requiere autorización explícita.
5. Sincronizar el código P-08 al proyecto `Properlia [TEST]` después de revisar el diff; nunca hacer push desde una copia anterior a T7.
6. Validar que `USER_ACCESSING`/`ANYONE` quedó en el manifiesto online.
7. Para probar usuarios finales no editores del proyecto, crear una implementación versionada de TEST. La URL `/dev` está limitada a editores de Apps Script y no sirve como prueba multiusuario con permisos mínimos. La creación de implementación versionada requiere autorización explícita.
8. Probar con cada cuenta: acceso permitido, correo activo correcto, registro solo para registradores y aprobación de duplicados solo para Leslie.
