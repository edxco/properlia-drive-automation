# Contrato del ciclo documental (TEST)

Las pruebas usan adaptadores en memoria. La validación en TEST remoto se registra en `tests/integration/CHECKLIST.md`.

## Servicios

| Servicio | Responsabilidad |
|---|---|
| `PropertyFolderService` | Estructura de Drive, idempotencia y recuperación |
| `DocumentService` | Recepción, revisión, «No aplica», consulta y estado del expediente |
| `PropertyStatusService` | Suspender, reactivar y finalizar |

`DocumentLifecycleFactory` valida identidad y recursos TEST antes de ensamblarlos. Toda operación exige un registrador autorizado y bloqueo de script.

## Estructura de Drive

```
[raíz TEST autorizada]/
├── PROPIEDADES COMERCIAL/[CLAVE]/
│   ├── 01_MATERIAL_VISUAL/
│   └── 02_INFORMACIÓN DE LA PROPIEDAD/
├── PROPIEDADES JURÍDICO/[CLAVE]/
│   ├── 01_EXPEDIENTE_LEGAL/
│   ├── 02_DOCUMENTOS_PROPIETARIOS/
│   └── 03_CONTRATOS/
└── PROPIEDADES FINALIZADAS/[CLAVE]/{COMERCIAL, JURÍDICO}
```

Cada carpeta lleva `properliaApp`, `properliaEnv`, `properliaPropertyId`, `properliaFolderRole` y `properliaOperationId`. Se busca por propiedad y rol, no por nombre. Dos candidatos, una carpeta fuera de su lugar o una carpeta ajena con el mismo nombre detienen la operación. Nada se borra ni se comparte.

## `folderIds` v2

```json
{ "version": 2, "folders": { "EXP_COMERCIAL": "id", "COM_MATERIAL_VISUAL": "id", "COM_INFORMACION": "id",
  "EXP_JURIDICO": "id", "JUR_LEGAL": "id", "JUR_PROPIETARIOS": "id", "JUR_CONTRATOS": "id", "FINAL_CONTAINER": "id" } }
```

Se guarda por etapas para reanudar tras un fallo. `FINAL_CONTAINER` solo existe al finalizar. `Link Comercial` y `Link Jurídico` apuntan a `EXP_COMERCIAL` y `EXP_JURIDICO`.

**v1** (una carpeta por clave con `Jurídico` e `Información General`) sigue siendo legible. Al preparar una propiedad v1 se crea la estructura nueva y los IDs anteriores quedan en `legacy`; no se mueve ningún archivo. Los documentos ya cargados conservan su ID y se pueden verificar.

## Catálogo de documentos

| Ámbito | Obligatorios | Opcionales |
|---|---|---|
| Propiedad | Contrato de servicio, Predial, Recibo de luz, Escrituras, Plano | Agua de no adeudo, Alineamiento y número oficial, Factura complemento |
| Cada propietario | Identificación oficial, Comprobante de domicilio, CURP; Acta de matrimonio si es Casado(a) o Viudo(a) | Acta de nacimiento, Constancia de situación fiscal, Documento adicional |

Destino: propietarios → `02_DOCUMENTOS_PROPIETARIOS`; Contrato de servicio → `03_CONTRATOS`; resto → `01_EXPEDIENTE_LEGAL`.

## Estados documentales

`Pendiente` → `En revisión` → `Recibido` (con `verified=true`) o `Rechazado` → nueva carga.
`No aplica`: solo opcionales, sin archivo en revisión, con motivo de 5 a 300 caracteres.

PDF, JPG o PNG de hasta 15 MB. Un documento solo es `Recibido` tras la verificación y con el archivo accesible. Cada recepción, verificación, rechazo y «No aplica» se audita junto con el cambio. Si Drive creó el archivo y Sheets falló, el reintento reutiliza ese archivo.

`Documentos` conserva sus columnas. El campo histórico `archivo` se preserva y no cuenta como evidencia.

## Expediente

`Completo` exige las siete carpetas accesibles, al menos un propietario y todos los obligatorios de la propiedad y de cada propietario verificados y accesibles. Un error técnico nunca produce `Completo`.

## Estatus comercial

| Acción | Desde → a | Efecto |
|---|---|---|
| Suspender | Activa → Suspendida | No mueve carpetas; se pueden seguir cargando documentos |
| Reactivar | Suspendida → Activa | Conserva los mismos IDs |
| Finalizar (venta o renta) | Activa → Finalizada | Mueve ambos expedientes a `PROPIEDADES FINALIZADAS/[CLAVE]`; solo lectura |

Finalizar no exige expediente `Completo`. Si se interrumpe, se repite la acción y continúa donde quedó.

## Pendientes

1. Comprobar en TEST que un registrador pueda ver y verificar archivos cargados por otro (`drive.file` con `USER_ACCESSING`).
2. Inventariar los valores de `archivo` en filas históricas.
