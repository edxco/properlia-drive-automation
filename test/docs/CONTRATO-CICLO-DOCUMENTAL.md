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
- `Datos generales de la propiedad` es un documento obligatorio separado que se guarda en la carpeta comercial `Información General`.

El alta crea filas pendientes para los documentos obligatorios de propietario y propiedad. Los opcionales no se crean como requisitos y no bloquean el expediente.

## Servicio de estructura y estado

`DocumentLifecycleService` es un orquestador con adaptadores inyectados. No llama globales de Drive/Sheets directamente. `DriveRepository.ensureFolder` busca por nombre y padre; solo reutiliza una coincidencia con etiquetas exactas de entorno, propiedad y rol. Una carpeta sin etiquetas compatibles o más de una coincidencia produce error explícito en lugar de crear otra carpeta o elegir arbitrariamente. Los reintentos reutilizan esos identificadores. El servicio persiste `folderIds` v1 por etapas, para que una falla parcial se pueda reanudar, y actualiza `Link Jurídico` y `Link Comercial` con las URLs de Jurídico e Información General.

`ensure` prepara la carpeta de propiedad, `JURIDICO` e `INFORMACION_GENERAL`. `ensureOptionalFolder` solo admite `FOTOGRAFIAS`, `VIDEOS` y `DESCRIPCION` y las crea al solicitarlas. Ambos requieren registrador autorizado, `operationId` UUID y bloqueo de script. La carpeta raíz autorizada se inyecta; el orquestador no elige un destino.

El alta inicial siempre deja `expediente=Incompleto`. `expedienteStatus` solo devuelve `Completo` si hay al menos un propietario, la estructura base existe y es accesible, y todos los documentos obligatorios aplicables tienen estado Recibido, `verified=true`, `driveFileId` y acceso comprobable. Los documentos opcionales nunca bloquean Completo. Las referencias históricas en `archivo` se preservan pero no sirven por sí solas como evidencia de acceso; deben resolverse y verificarse antes de migrar a `driveFileId`.

La fábrica `DocumentLifecycleFactory` valida identidad y recursos TEST antes de ensamblar los adaptadores. Después de la primera alta, el formulario muestra el paso 2 y prepara la estructura TEST para cargar documentos. Los documentos de propietario y los cinco documentos obligatorios de propiedad se guardan en Jurídico; `Datos generales de la propiedad` se guarda en Información General. Los tres opcionales de propiedad también se pueden cargar en Jurídico. Se aceptan PDF, JPG o PNG de hasta 15 MB. Al volver a consultar una propiedad cuya estructura ya está preparada, la UI muestra de nuevo las cargas, el estado de revisión y la opción para corregir documentos rechazados. La carga escribe el ID de Drive, estado `En revisión`, fecha y registrador en la fila pendiente existente. En propiedades históricas donde falte la fila del tipo seleccionado, se agrega una única fila documental bajo bloqueo. La carga se identifica con `propertyId`, `ownerId` cuando corresponde, `documentId` y `operationId`; si el navegador se reinicia con la fila aún Pendiente, el siguiente intento busca un único archivo Properlia TEST pendiente por documento para recuperarlo. Si hay varios, falla explícitamente para evitar asociar uno arbitrario.

Cualquier registrador autorizado puede verificar o rechazar cada documento. Verificar requiere que el archivo sea accesible y cambia su estado a `Recibido` junto con `verified=true`; el cambio y su evento `DOCUMENTO_VERIFICADO` se escriben en un batch atómico. Rechazar exige un motivo de al menos cinco caracteres, deja `estado=Rechazado` y conserva el motivo en `detalle`; registra `DOCUMENTO_RECHAZADO` en Auditoría. Una versión corregida se carga con un operationId nuevo y vuelve a `En revisión`. El expediente requiere los documentos obligatorios de cada propietario, los cinco documentos de propiedad en Jurídico y `Datos generales de la propiedad` en Información General.

Las subcarpetas `Fotografías`, `Videos` y `Descripción` se crean bajo demanda dentro de `Información General`, con reutilización idempotente. La UI ofrece una acción independiente para cada una y muestra el enlace al crearla; no son requisitos para completar el expediente. Las pruebas usan dobles y no ejecutan operaciones remotas de Drive o Sheets.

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

## Recepción y verificación documental

`RegistrySchema.validateDocumentOperation` valida el sobre `{operationId, propertyId, scope, ownerId?}`. Para cada carga, `operationId` es un UUID independiente del alta inicial y se conserva al reintentar la misma selección de archivo. La aplicación crea el archivo dentro del folderId Jurídico ya asociado, marca `appProperties` con el entorno, la propiedad, la fila de documento y el operationId, y después actualiza esa fila existente. Si la operación fue rechazada, una nueva carga usa un operationId diferente; el registro apunta a la nueva versión y la anterior permanece en Drive para recuperación.

La recepción, verificación y rechazo requieren operationId y se auditan. La recepción/verificación y sus eventos se escriben atómicamente en Sheets. Los motivos de rechazo se conservan en `detalle`; cada evento de auditoría registra documento, tipo y archivo, sin agregar columnas al esquema. El archivo nunca se considera verificado solo por existir en Drive.

## Estado y compatibilidad

`expediente` y sus valores actuales permanecen en Propiedades. Completo solo podrá calcularse cuando un servicio futuro verifique toda la estructura aplicable y todos los documentos obligatorios recibidos, verificados y accesibles. La creación de carpetas por sí sola nunca bastará. Las filas antiguas sin nuevos valores siguen decodificando con campos vacíos.

## Siguientes pendientes

1. Añadir carga, revisión y verificación para los documentos obligatorios del propietario; los requisitos condicionales y opcionales deben conservar su comportamiento.
2. Inventariar los formatos reales de `archivo` en filas históricas TEST; conservar cada valor original y comprobar acceso antes de tratarlo como archivo utilizable.
3. Decidir si se necesitan subcarpetas opcionales en la UI y cómo se mostrarán los documentos rechazados en reportes de expediente.
