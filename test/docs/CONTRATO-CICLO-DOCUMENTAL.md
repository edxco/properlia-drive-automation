# Contratos del ciclo documental (PR #4A / PR #4B / PR #4C)

Esta documentación cubre contratos y orquestación del ciclo documental. Las pruebas usan adaptadores en memoria; no se han ejecutado operaciones remotas de Drive o Sheets.

## Catálogo de documentos

El catálogo de propietario mantiene los requisitos existentes en `RegistrationService.buildDocuments`:

- Obligatorios: `Identificación oficial`, `Comprobante de domicilio` y `CURP`.
- Condicional: `Acta de matrimonio` para estado civil Casado(a) o Viudo(a).
- Opcionales: `Acta de nacimiento` y `Constancia de situación fiscal`.

Catálogo aprobado para `PROPIEDAD`, representado por `RegistrySchema.PROPERTY_DOCUMENT_CATALOG`:

- Obligatorios: `Contrato de servicio`, `Predial`, `Recibo de luz`, `Escrituras` y `Plano`.
- Opcionales: `Agua de no adeudo`, `Alineamiento y número oficial` y `Factura complemento`.
- `Factura complemento` es opcional sin condición por fecha de escrituración.

El alta crea filas pendientes para los documentos obligatorios de propietario y propiedad. Los opcionales no se crean como requisitos y no bloquean el expediente.

## Servicio de estructura y estado

`DocumentLifecycleService` es un orquestador con adaptadores inyectados. No llama globales de Drive/Sheets directamente. `DriveRepository.ensureFolder` busca por nombre y padre; solo reutiliza una coincidencia con etiquetas exactas de entorno, propiedad y rol. Una carpeta sin etiquetas compatibles o más de una coincidencia produce error explícito en lugar de crear otra carpeta o elegir arbitrariamente. Los reintentos reutilizan esos identificadores. El servicio persiste `folderIds` v1 por etapas, para que una falla parcial se pueda reanudar, y actualiza `Link Jurídico` y `Link Comercial` con las URLs de Jurídico e Información General.

`ensure` prepara la carpeta de propiedad, `JURIDICO` e `INFORMACION_GENERAL`. `ensureOptionalFolder` solo admite `FOTOGRAFIAS`, `VIDEOS` y `DESCRIPCION` y las crea al solicitarlas. Ambos requieren registrador autorizado, `operationId` UUID y bloqueo de script. La carpeta raíz autorizada se inyecta; el orquestador no elige un destino.

El alta inicial siempre deja `expediente=Incompleto`. `expedienteStatus` solo devuelve `Completo` si hay al menos un propietario, la estructura base existe y es accesible, y todos los documentos obligatorios aplicables tienen estado Recibido, `verified=true`, `driveFileId` y acceso comprobable. Los documentos opcionales nunca bloquean Completo. Las referencias históricas en `archivo` se preservan pero no sirven por sí solas como evidencia de acceso; deben resolverse y verificarse antes de migrar a `driveFileId`.

La fábrica `DocumentLifecycleFactory` valida identidad y recursos TEST antes de ensamblar los adaptadores. Se exponen endpoints protegidos para buscar por clave, preparar estructura, crear una subcarpeta opcional y recalcular el estado. La UI permite continuar un expediente existente por clave institucional y preparar la estructura base con confirmación explícita. La búsqueda devuelve solo ID, clave, título y estado. No crea carpetas automáticamente. Las subcarpetas opcionales aún no se ofrecen en UI. Las pruebas usan dobles y no se ejecutaron operaciones externas.

## `folderIds` v1

Contrato para nuevas asociaciones:

```json
{
  "version": 1,
  "rootId": "<Drive file id>",
  "folders": {
    "JURIDICO": "<Drive file id>",
    "INFORMACION_GENERAL": "<Drive file id>",
    "FOTOGRAFIAS": "<Drive file id>",
    "VIDEOS": "<Drive file id>",
    "DESCRIPCION": "<Drive file id>"
  }
}
```

Los roles anteriores corresponden a la estructura funcional aprobada. La posición actual de `folderIds` en Propiedades no cambia. Valores históricos vacíos o mapas JSON sin versión se aceptan para lectura; el escritor futuro debe emitir v1.

La obligatoriedad documental y la existencia de subcarpetas son decisiones distintas. Los documentos opcionales no deben bloquear `Completo`. La política aprobada para esta fase es crear `FOTOGRAFIAS`, `VIDEOS` y `DESCRIPCION` bajo demanda cuando se aporte contenido; `JURIDICO` e `INFORMACION_GENERAL` forman la estructura base. Una subcarpeta vacía no se vuelve un requisito implícito ni su mera existencia cuenta como contenido o evidencia documental.

## Documento

`Documentos` conserva sus siete columnas históricas en el mismo orden. Se añaden al final: `scope`, `propertyId`, `driveFileId`, `verified`, `receivedAt`, `receivedBy`.

- `scope`: `PROPIETARIO` o `PROPIEDAD`. En filas históricas sin scope se interpreta como `PROPIETARIO`.
- `ownerId`: conserva su columna y significado; es requerido en scope PROPIETARIO y vacío en PROPIEDAD.
- `propertyId`: relación con Propiedades para ambos ámbitos en nuevas operaciones.
- `archivo`: se conserva exactamente como referencia legada (puede ser URL, ID u otro contenido histórico; el esquema no permite inferir su formato). No se reemplaza ni se migra automáticamente. `driveFileId` será el identificador canónico para nuevas filas. Un lector compatible debe preservar el valor original, tratarlo como no verificado y, si necesita resolverlo, validar su formato y accesibilidad en TEST antes de usarlo. Una URL válida puede mostrarse como enlace sin afirmar que el archivo sigue accesible; un valor ambiguo no se debe convertir a ID ni sobrescribir. La migración, si se aprueba, será aditiva y conservará el valor original para recuperación.
- `verified`, `receivedAt`, `receivedBy`: evidencia de recepción verificada; la validación del esquema no puede comprobar accesibilidad real de Drive.
- Un documento `Recibido` requiere referencia de archivo y `verified=true` en el contrato nuevo.

## Operación documental

`RegistrySchema.validateDocumentOperation` valida el sobre `{operationId, propertyId, scope, ownerId?}`. `operationId` es un UUID independiente del alta inicial de propiedad y se conserva en cada reintento. Este contrato no prescribe todavía una tabla de operaciones persistentes ni implementa bloqueo, saga, creación de Drive o deduplicación remota.

## Estado y compatibilidad

`expediente` y sus valores actuales permanecen en Propiedades. Completo solo podrá calcularse cuando un servicio futuro verifique toda la estructura aplicable y todos los documentos obligatorios recibidos, verificados y accesibles. La creación de carpetas por sí sola nunca bastará. Las filas antiguas sin nuevos valores siguen decodificando con campos vacíos.

## Pendientes antes del servicio

1. Inventariar los formatos reales de `archivo` en filas históricas TEST; cualquier lector debe conservar el valor original, validarlo antes de resolverlo y comprobar acceso antes de tratarlo como archivo utilizable.
2. Definir evidencias y estados intermedios de una operación parcial (`INICIANDO`, `REPARACION`, etc.) sin confundirlos con `expediente`.
3. Aprobar migración aditiva de encabezados TEST antes de que el código extendido se sincronice.
