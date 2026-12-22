# Contratos del ciclo documental (PR #4A)

Esta entrega define contratos puros. No crea ni inspecciona archivos Drive y no contiene un servicio real de carpetas.

## Catálogo obligatorio vigente

El catálogo real está en `RegistrationService.buildDocuments`:

- Para cada propietario: `Identificación oficial`, `Comprobante de domicilio` y `CURP`.
- Condicional: `Acta de matrimonio` para estado civil Casado(a) o Viudo(a).
- Opcionales existentes: `Acta de nacimiento` y `Constancia de situación fiscal`.

No hay documentos obligatorios de propiedad definidos en el código o fixtures actuales. La categoría `PROPIEDAD` permite modelarlos después de que el catálogo institucional sea aprobado; PR #4A no agrega tipos ni requisitos nuevos.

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

Los roles anteriores corresponden a la estructura funcional aprobada. La posición actual de `folderIds` en Propiedades no cambia. Valores históricos vacíos o mapas JSON sin versión se aceptan para lectura; el escritor futuro debe emitir v1. Las reglas exactas de obligatoriedad de cada subcarpeta durante una transición requieren revisión funcional.

## Documento

`Documentos` conserva sus siete columnas históricas en el mismo orden. Se añaden al final: `scope`, `propertyId`, `driveFileId`, `verified`, `receivedAt`, `receivedBy`.

- `scope`: `PROPIETARIO` o `PROPIEDAD`. En filas históricas sin scope se interpreta como `PROPIETARIO`.
- `ownerId`: conserva su columna y significado; es requerido en scope PROPIETARIO y vacío en PROPIEDAD.
- `propertyId`: relación con Propiedades para ambos ámbitos en nuevas operaciones.
- `archivo`: se conserva como referencia legada (URL o contenido previo según la fila). No se reemplaza ni se migra automáticamente. `driveFileId` será el identificador canónico nuevo; un servicio futuro documentará la conversión/lectura de legacy.
- `verified`, `receivedAt`, `receivedBy`: evidencia de recepción verificada; la validación del esquema no puede comprobar accesibilidad real de Drive.
- Un documento `Recibido` requiere referencia de archivo y `verified=true` en el contrato nuevo.

## Operación documental

`RegistrySchema.validateDocumentOperation` valida el sobre `{operationId, propertyId, scope, ownerId?}`. `operationId` es un UUID independiente del alta inicial de propiedad y se conserva en cada reintento. Este contrato no prescribe todavía una tabla de operaciones persistentes ni implementa bloqueo, saga, creación de Drive o deduplicación remota.

## Estado y compatibilidad

`expediente` y sus valores actuales permanecen en Propiedades. Completo solo podrá calcularse cuando un servicio futuro verifique toda la estructura aplicable y todos los documentos obligatorios recibidos, verificados y accesibles. La creación de carpetas por sí sola nunca bastará. Las filas antiguas sin nuevos valores siguen decodificando con campos vacíos.

## Pendientes antes del servicio

1. Confirmar si cada carpeta de la estructura aprobada siempre es obligatoria o si Fotografías/Videos/Descripción pueden quedar vacías.
2. Definir documentos obligatorios de PROPIEDAD; hoy no hay ninguno especificado.
3. Acordar normalización de `archivo` histórico (URL vs ID) y estrategia de lectura.
4. Definir evidencias y estados intermedios de una operación parcial (`INICIANDO`, `REPARACION`, etc.) sin confundirlos con `expediente`.
5. Aprobar migración aditiva de encabezados TEST antes de que el código extendido se sincronice.
