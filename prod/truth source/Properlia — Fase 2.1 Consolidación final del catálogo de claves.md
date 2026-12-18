# Properlia — Fase 2.1: Consolidación final del catálogo de claves

Nov 26, 2026 · @Lalo

## Resumen

El catálogo queda consolidado: 3 orígenes, 2 operaciones, 7 tipos y 13 zonas, con `BONA` y `CMED` como códigos nuevos y Preventa fuera de la clave. Cumple los 11 criterios de aceptación; la propuesta fue aprobada el 26 nov 2026 y la implementación inició por T1. Las dos decisiones que surgieron al aplicar la regla de permanencia ya están resueltas (D-12 y D-13).

Este documento sustituye al análisis anterior de la Fase 2.1 y no se escribió código ni se modificó ningún archivo.

**Alcance de la comparación:** el Manual institucional y la especificación siguen sin estar disponibles para esta sesión. La comparativa de la sección C se basa en lo que el usuario reportó del Manual (catálogo de zonas, `IND` = Industrial, `LV`/`LA`, `LC`/`CR`). Para redactar los cambios exactos al Manual hace falta el archivo original (G-3).

| Criterio de aceptación | Estado |
| --- | --- |
| Catálogo consolidado | Cumplido |
| `BONA` para Bodega o nave | Cumplido |
| `IND` no se usa para Bodega o nave | Cumplido |
| `CMED` incorporado | Cumplido |
| Preventa separada de la clave | Cumplido |
| `LV` y `LA` definidos | Cumplido |
| Zonas completas | Cumplido (13 zonas) |
| Origen explícito | Cumplido |
| Duplicados definidos | Cumplido |
| Fuente única de verdad definida | Cumplido: `src/00_config/KeyCatalog.js` |
| Propuesta aprobada por el usuario | Cumplido (26 nov 2026) |

## A. Catálogo definitivo

Formato: `[ORIGEN]-[OPERACIÓN]-[TIPO]-[ZONA]`, con sufijo `-NN` (desde `-02`) solo para duplicados autorizados.

**Origen** (campo obligatorio y explícito del formulario; nunca se infiere)

| Código | Origen |
| --- | --- |
| PR | Properlia |
| KW | Keller Williams |
| AE | Asesor externo |

**Operación de la clave**

| Código | Significado | Modalidades del formulario que lo producen |
| --- | --- | --- |
| LV | Lado vendedor / venta | Preventa, Venta |
| LA | Lado arrendador / renta | Renta |

`LC` y `CR` quedan fuera de esta automatización. Preventa no es código de clave.

**Tipo de propiedad**

| Código | Tipo (opción del formulario) | Nota |
| --- | --- | --- |
| DEP | Departamento |  |
| CASA | Casa |  |
| TER | Terreno |  |
| LOC | Local comercial |  |
| BONA | Bodega o nave | Nuevo; una sola opción combinada |
| CMED | Consultorio | Nuevo |
| OF | Oficina |  |

`IND` queda reservado para Industrial según el Manual y no lo produce ninguna opción de este formulario.

**Zona** (solo del Manual; texto libre no permitido)

| Código | Zona |
| --- | --- |
| ZAV | Zavaleta |
| ATL | Atlixco |
| BAR | El Barreal |
| TLAX | Tlaxcalancingo |
| UDL | Zona UDLAP |
| CHL | Cholula |
| SACH | San Andrés Cholula |
| CUAU | Cuautlancingo |
| SON | Sonata |
| LMS | Lomas de Angelópolis |
| ANG | Angelópolis |
| CEN | Centro |
| SJO | San José |

## B. Decisiones aprobadas

Trece decisiones son definitivas y solo cambian con autorización explícita.

| ID | Decisión |
| --- | --- |
| D-01 | La clave identifica permanentemente al inmueble; no se reconstruye cuando cambian campos comerciales |
| D-02 | Bodega o nave es una sola opción del formulario con código `BONA` |
| D-03 | `IND` se reserva para Industrial del Manual y no se usa para Bodega o nave |
| D-04 | Consultorio usa el código nuevo `CMED`; Local comercial usa `LOC` |
| D-05 | Preventa no es código de clave: Preventa y Venta producen `LV`; Renta produce `LA` |
| D-06 | La modalidad comercial (Preventa, Venta, Renta) se guarda en un campo independiente |
| D-07 | El origen (PR, KW, AE) es un campo obligatorio del formulario y nunca se infiere de otros datos |
| D-08 | Zonas: solo las 13 del Manual; una zona no catalogada bloquea la generación y se solicita su incorporación formal |
| D-09 | La primera propiedad de una combinación usa la clave base sin sufijo; las siguientes usan `-02`, `-03`…; no se renombran claves históricas con `-01` |
| D-10 | Un duplicado se detecta, se muestra la propiedad existente y se bloquea; solo con autorización explícita se asigna el siguiente sufijo; nunca se modifica una propiedad existente |
| D-11 | Fuente única de verdad: `src/00_config/KeyCatalog.js`, versionado en el repositorio |
| D-12 | La clave conserva la operación con la que se registró (`LV` o `LA`) aunque la propiedad cambie de Venta a Renta o viceversa; la modalidad vigente se guarda en su propio campo. Una propiedad ofrecida en venta y en renta a la vez se registra una sola vez |
| D-13 | Los sufijos se asignan siempre en secuencia: el mayor existente más uno. Un número usado nunca se reutiliza, aunque haya huecos (con `-02` y `-04`, el siguiente es `-05`) |

## C. Comparativa contra el Manual y propuesta documental

El Manual conserva su formato, orígenes, operaciones de propiedad y zonas; cambian dos códigos de tipo nuevos, la interpretación de Preventa y las reglas de duplicidad. (Basado en lo reportado del Manual; ver G-3.)

| Categoría | Elemento | Manual original | Decisión vigente |
| --- | --- | --- | --- |
| Igual | Formato | `[ORIGEN]-[OPERACIÓN]-[TIPO]-[ZONA]` | Igual |
| Igual | Orígenes | PR, KW, AE | Igual |
| Igual | Operaciones de propiedad | LV, LA | Igual |
| Igual | Zonas | 13 zonas | Igual, sin agregados |
| Igual | `IND` | Industrial | Igual; no se usa para Bodega o nave |
| Código nuevo | Bodega o nave | Sin código | `BONA` |
| Código nuevo | Consultorio | Sin código | `CMED` |
| Código modificado | — | — | Ninguno: ningún código existente cambia de significado |
| Reinterpretada | Preventa | No definida en la clave | Modalidad comercial en campo propio; produce `LV` |
| Reinterpretada | Operación | Lado que representa Properlia | Igual, y además se separa de la modalidad comercial |
| Fuera de alcance | LC, CR | Operaciones del lado comprador e inquilino | No forman parte del registro de propiedades |
| Nueva regla | Origen | No especificado cómo se captura | Campo obligatorio y explícito |
| Nueva regla | Duplicados | No especificado | Clave base + `-02`, `-03`… con autorización |
| Nueva regla | Permanencia | Clave estable | Explícito: no se reconstruye ante cambios comerciales |

**Conflictos resueltos:** `PRE` contra clave estable (resuelto con D-05 y D-06); `IND` para Bodega o nave contra Industrial (resuelto con D-02 y D-03); "Local" contra "Local comercial" (resuelto: Local comercial); numeración del primer duplicado (D-09); fuente del origen (D-07).

**Documentos a modificar** (ningún cambio se aplica sin autorización):

| Documento | Cambios propuestos | Se conserva | Relación con el catálogo |
| --- | --- | --- | --- |
| Manual institucional de claves | Agregar `BONA` y `CMED`; anexo de modalidad comercial (Preventa → `LV`); reglas de duplicidad y permanencia; origen obligatorio; nota de `IND` reservado; nota de versión del catálogo | Formato, orígenes, LV/LA, zonas y todo lo demás | Sus tablas se copian del catálogo, citando la versión. Se entrega como anexo o nueva versión; el original no se sobrescribe |
| Especificación técnica | Referenciar `KeyCatalog.js` como fuente; reglas de validación y duplicidad; campos separados de la clave | Lo no relacionado con claves | Referencia, no copia |
| Catálogos de tipos, operaciones y zonas | Dejan de ser documentos sueltos | — | Derivados: `docs/CLAVES.md` generado desde el catálogo |
| Reglas de generación y duplicidad | Nuevo documento en el repositorio | — | Derivado: `docs/CLAVES.md` |
| Formulario de registro | Origen como campo obligatorio de lista; Bodega o nave como una opción; zona como lista cerrada de 13; modalidad comercial como campo propio | IDs actuales de las opciones | Sus opciones deben coincidir con el catálogo (se valida cuando haya acceso al formulario) |
| `KeyCatalog.js` | Archivo nuevo (sección E) | — | Fuente |

## D. Ejemplos de claves

Los 14 ejemplos cubren los 3 orígenes, las 2 operaciones, los 7 tipos y las 13 zonas; todos los datos son ficticios.

| # | Origen | Modalidad | Tipo | Zona | Clave |
| --- | --- | --- | --- | --- | --- |
| 1 | Properlia | Venta | Casa | Zavaleta | `PR-LV-CASA-ZAV` |
| 2 | Properlia | Renta | Casa | Zona UDLAP | `PR-LA-CASA-UDL` |
| 3 | Keller Williams | Venta | Terreno | Atlixco | `KW-LV-TER-ATL` |
| 4 | Asesor externo | Renta | Local comercial | Sonata | `AE-LA-LOC-SON` |
| 5 | Properlia | Preventa | Bodega o nave | Cuautlancingo | `PR-LV-BONA-CUAU` |
| 6 | Keller Williams | Venta | Consultorio | Zavaleta | `KW-LV-CMED-ZAV` |
| 7 | Properlia | Preventa | Departamento | Lomas de Angelópolis | `PR-LV-DEP-LMS` |
| 8 | Asesor externo | Venta | Oficina | Centro | `AE-LV-OF-CEN` |
| 9 | Keller Williams | Renta | Departamento | Angelópolis | `KW-LA-DEP-ANG` |
| 10 | Asesor externo | Venta | Terreno | San Andrés Cholula | `AE-LV-TER-SACH` |
| 11 | Properlia | Renta | Oficina | Cholula | `PR-LA-OF-CHL` |
| 12 | Keller Williams | Venta | Local comercial | Tlaxcalancingo | `KW-LV-LOC-TLAX` |
| 13 | Asesor externo | Renta | Consultorio | El Barreal | `AE-LA-CMED-BAR` |
| 14 | Properlia | Venta | Casa | San José | `PR-LV-CASA-SJO` |

**Duplicados** (combinación Keller Williams · Venta · Casa · Zavaleta):

| Registro | Autorización | Clave |
| --- | --- | --- |
| Primera propiedad | No requiere | `KW-LV-CASA-ZAV` |
| Segunda propiedad | Se muestra la primera y se requiere autorización | `KW-LV-CASA-ZAV-02` |
| Tercera propiedad | Se muestran las existentes y se requiere autorización | `KW-LV-CASA-ZAV-03` |
| Segunda propiedad sin autorización | Rechazada | Ninguna |

**Cambio de Preventa a Venta:** el departamento del ejemplo 7 (Properlia, Lomas de Angelópolis) se registra como Preventa y recibe `PR-LV-DEP-LMS`. Al cambiar su modalidad a Venta solo se actualiza el campo de modalidad comercial; la clave sigue siendo `PR-LV-DEP-LMS`. Lo mismo ocurre si cambian el precio, el asesor, el estatus o la comisión.

## E. Fuente única de verdad: `KeyCatalog.js`

La ruta propuesta encaja en la arquitectura actual: `src/00_config/` ya existe (contiene `Constants.js` y `Config.js`), se sube a Apps Script con clasp y Node puede cargarla en las pruebas con el mismo `gas-loader` de la Fase 2.0. El archivo no se ha creado.

**Estructura conceptual** (ilustrativa, no es el archivo final):

```javascript
var KEY_CATALOG = Object.freeze({
  version: '2026.1',
  approvedOn: '2026-11-26',
  format: {
    segments: ['origin', 'operation', 'type', 'zone'],
    separator: '-',
    suffix: { pattern: '-NN', firstDuplicate: 2, requiresAuthorization: true }
  },
  origins: [
    { code: 'PR', name: 'Properlia', formValue: 'Properlia' },
    { code: 'KW', name: 'Keller Williams', formValue: 'Keller Williams' },
    { code: 'AE', name: 'Asesor externo', formValue: 'Asesor externo' }
  ],
  operations: [
    { code: 'LV', name: 'Lado vendedor / venta' },
    { code: 'LA', name: 'Lado arrendador / renta' }
  ],
  modalities: [ // campo comercial independiente; no forma parte de la clave
    { name: 'Preventa', operation: 'LV' },
    { name: 'Venta', operation: 'LV' },
    { name: 'Renta', operation: 'LA' }
  ],
  excludedOperations: ['LC', 'CR'],
  types: [
    { code: 'DEP', name: 'Departamento', formOptionId: 'POR_CONFIRMAR' },
    { code: 'BONA', name: 'Bodega o nave', formOptionId: 'POR_CONFIRMAR', since: '2026.1' },
    { code: 'CMED', name: 'Consultorio', formOptionId: 'POR_CONFIRMAR', since: '2026.1' }
    // ... CASA, TER, LOC, OF
  ],
  reservedTypeCodes: [{ code: 'IND', name: 'Industrial', note: 'No asignado a opciones del formulario' }],
  zones: [
    { code: 'ZAV', name: 'Zavaleta' },
    { code: 'UDL', name: 'Zona UDLAP' }
    // ... las 13 del Manual
  ],
  keyIgnoredFields: ['precio', 'fecha', 'anio', 'estatus', 'asesor', 'comision',
                     'prioridad', 'etapa', 'modalidad', 'exclusividad', 'propietario']
});
```

**Reglas del archivo:**

- Solo datos, sin lógica; el generador y el validador lo leen.
- Cada cambio aumenta `version` y requiere autorización.
- `formOptionId` guarda los IDs actuales del formulario sin cambiarlos (pendiente G-4).
- Una prueba verifica que no haya códigos repetidos, que `IND` no esté asignado a ninguna opción y que cada modalidad apunte a una operación existente.

**Derivados del catálogo:**

| Derivado | Cómo |
| --- | --- |
| `docs/CLAVES.md` | Generado por `scripts/build-key-docs.js`; una prueba falla si no coincide con el catálogo |
| Tablas del Manual | Copiadas de `docs/CLAVES.md`, citando la versión |
| Opciones del formulario | Deben coincidir con el catálogo; verificación cuando haya acceso al formulario |
| Especificación técnica | Referencia al archivo, sin copiar códigos |

## F. Plan de implementación de la Fase 2.1

Cinco tareas locales y puras: ninguna toca Drive, Sheets ni Apps Script remoto, y cada una termina con `npm test` en verde. La persistencia y el bloqueo ante ejecuciones simultáneas quedan para la fase que conecte el registro (ver nota).

| Tarea | Archivos | Cambios | Pruebas | Criterio de aceptación | Riesgos |
| --- | --- | --- | --- | --- | --- |
| T1. Catálogo | `src/00_config/KeyCatalog.js`, `tests/unit/key-catalog.test.js` | Catálogo de la sección E con versión 2026.1 | Códigos únicos; 3 orígenes, 2 operaciones, 7 tipos, 13 zonas; `IND` sin asignar; LC/CR fuera; cada modalidad apunta a LV o LA | Coincide 1:1 con la sección A | Error al transcribir: revisión línea por línea contra la sección A |
| T2. Generador | `src/04_services/PropertyKey.js`, `tests/unit/key-generate.test.js` | `generatePropertyKey(data)`: normaliza, valida y devuelve `{ok, key, components, errors, warnings, catalogVersion}` | Cada origen, modalidad, tipo y zona; campos faltantes; LC/CR; tipo, zona u origen desconocidos; cambiar precio, fecha, asesor, estatus o modalidad Preventa→Venta no altera la clave | Ninguna entrada inválida produce clave | Normalización demasiado permisiva: solo mayúsculas, acentos y espacios, sin sinónimos |
| T3. Validador | mismos archivos, `tests/unit/key-validate.test.js` | `validatePropertyKey(key)`: descompone, verifica y reconstruye; acepta sufijo `-02` a `-99` | Válidas e inválidas; segmentos de más o de menos; `-01` rechazado para claves nuevas; ida y vuelta generar → validar → reconstruir | Ida y vuelta idéntica en todos los ejemplos de la sección D | Claves históricas con otro formato: se reportan, no se corrigen (G-5) |
| T4. Duplicados y sufijo | mismos archivos, `tests/unit/key-duplicates.test.js` | `resolveDuplicate(baseKey, existingKeys, authorization)`: detecta, devuelve las existentes y, solo con autorización, el siguiente sufijo | Sin duplicado; duplicado sin autorización bloqueado; con autorización `-02`, `-03`; huecos en la numeración | Nunca devuelve sufijo sin autorización | Regla de huecos sin definir (G-2) |
| T5. Documentación derivada | `scripts/build-key-docs.js`, `docs/CLAVES.md`, `tests/unit/key-docs.test.js`, propuesta de anexo al Manual | Generar `CLAVES.md` desde el catálogo; redactar el anexo del Manual | La prueba falla si `CLAVES.md` no coincide con el catálogo | Documentación y catálogo idénticos | El anexo necesita el Manual original (G-3) |

**Nota sobre ejecuciones simultáneas:** el cálculo del sufijo es puro, pero la protección real requiere bloquear el registro mientras se lee y se escribe (`LockService` de Apps Script). Eso pertenece a la fase que escriba en la Hoja de registro; en la Fase 2.1 se deja documentado y la función se diseña para ejecutarse dentro de ese bloqueo.

## G. Pendientes restantes

No quedan decisiones abiertas: G-1 y G-2 se resolvieron como D-12 y D-13. Quedan tres insumos, y ninguno impide implementar T1 a T4.

| ID | Tipo | Pendiente | Estado | Bloquea |
| --- | --- | --- | --- | --- |
| G-1 | Decisión | Cambio de Venta a Renta y oferta simultánea | Resuelta: D-12 | — |
| G-2 | Decisión | Huecos en la numeración de sufijos | Resuelta: D-13 | — |
| G-3 | Insumo | Archivo original del Manual institucional | Pendiente | T5 (solo el anexo del Manual) |
| G-4 | Insumo | IDs actuales de las opciones del formulario y dónde vive el formulario | Pendiente | Verificación formulario ↔ catálogo |
| G-5 | Insumo | Claves históricas en producción y su formato | Pendiente | Fase de conexión con el registro, no la 2.1 |

Con la aprobación de este documento, la Fase 2.1 puede iniciar implementación por T1.

## H. Resolución de G-3, G-4 y G-5 y diseño de cambios

G-3 queda resuelto con el Anexo actualizado del Manual; G-4 requiere un cambio de catálogo (versión 2026.2) que agrega los IDs del formulario, pendiente de aprobación; G-5 queda pospuesto. No se ha modificado código.

**Estado de la implementación:** T1 a T5 ya están implementadas en el repositorio (89 pruebas en verde). Los cambios de esta sección son ajustes sobre ese código y esperan aprobación.

### H.1 G-4: IDs del formulario

| Opción | ID documentado | Revisión del formato |
| --- | --- | --- |
| Departamento | `0221da24-d7df-4052-a63d-2d16501ec360` | UUID v4 válido |
| Casa | `6431658b-1ebc-4805-ac61-97bf39699353` | UUID v4 válido |
| Terreno | `23d3905f-a5c1-4372-995e-362b2c10f77f` | UUID v4 válido |
| Local comercial | `044af3c1-7cea-4ec5-86e7-07b10afdb147` | UUID v4 válido |
| Bodega o nave | `37beb05a-ff6a-4138-8959-c2c9be60e6f5` | UUID v4 válido |
| Consultorio | `7f91886c-4822-4a9d-9f44-867c8702951b` | UUID v4 válido |
| Oficina | `1b89a6d4-83e3-4c55-9852-64f33060d034` | UUID v4 válido |
| Preventa | `a7f8e2d1-3c4b-5a6e-9f8d-7c1b2a3e4f5d` | Formato UUID; ver observación |
| Venta | `b8e9f3d2-4c5a-6b7e-0f9e-8d2c3b4e5f6a` | Variante no estándar; ver observación |
| Renta | `c9f0e4d3-5c6b-7a8e-1f0e-9d3c4b5e6f7b` | Variante no estándar; ver observación |

**Observación:** los IDs de las tres modalidades siguen un patrón secuencial (cada carácter avanza uno entre Preventa, Venta y Renta) y dos no cumplen la variante estándar de UUID. Parecen marcadores escritos a mano, no IDs generados por el formulario. Se usan como referencia documental, pero deben verificarse contra el formulario real antes de fijarlos.

**Verificación contra el formulario real:** no fue posible. El repositorio de la Fase 2.0 no contiene la configuración del formulario y esta sesión no tiene acceso a la especificación ni al formulario.

**IDs no documentados:** el campo Origen (nuevo y obligatorio por D-07; puede no existir aún en el formulario) y el campo Zona.

### H.2 Catálogo consolidado propuesto: versión 2026.2

Los códigos no cambian; solo se agregan metadatos.

| Cambio | Detalle |
| --- | --- |
| `version` | `2026.1` → `2026.2` |
| `types[].formOptionId` | Los 7 IDs de la tabla H.1 (hoy `null`) |
| `modalities[].formOptionId` | Campo nuevo con los 3 IDs, marcado `verified: false` hasta verificarlos |
| `origins[].formOptionId`, `zones[].formOptionId` | Campo nuevo con `null` hasta que se documenten |
| `changelog` | Nueva lista con 2026.1 (catálogo inicial) y 2026.2 (IDs del formulario) |

### H.3 Diseño de implementación

| Tarea | Archivos | Cambio | Pruebas | Criterio de aceptación | Riesgo |
| --- | --- | --- | --- | --- | --- |
| T6. IDs en el catálogo | `KeyCatalog.js`, `key-catalog.test.js` | Versión 2026.2 con los cambios de H.2 | Cada ID coincide con H.1; formato UUID; IDs únicos; ningún ID cambia sin nueva versión | Las 7 + 3 asignaciones exactas | Fijar los IDs de modalidad sin verificarlos: quedan marcados `verified: false` |
| T7. Entrada por ID | `PropertyKey.js`, `key-generate.test.js` | `generatePropertyKey` acepta también el ID de la opción de tipo y de modalidad | Cada ID produce su código; un ID desconocido se rechaza | Mismo resultado por texto, código o ID | Ninguno nuevo |
| T8. Caso del ejemplo -06 | `key-duplicates.test.js` | Prueba con base, `-02`, `-03` y `-05` → `-06` | 1 prueba | Pasa sin cambiar código (la lógica ya cumple) | Ninguno |
| T9. Documentación | `build-key-docs.js`, `docs/CLAVES.md` | Mostrar IDs y el historial de versiones | Prueba de sincronización existente | `docs:check` en verde | Ninguno |

### H.4 Pendientes

| ID | Pendiente | Estado |
| --- | --- | --- |
| G-3 | Anexo del Manual | Resuelto: Anexo actualizado del Manual, aprobado el 26 nov 2026 |
| G-4 | IDs del formulario | Resuelto: IDs de tipos de la especificación, de modalidades confirmados por el usuario, y consecutivos para origen (origen-01 a 03) y zona (zona-01 a 13). Implementado en el catálogo 2026.2 (T6 a T9, 104 pruebas) |
| G-5 | Claves históricas | Pospuesto por decisión del usuario |
| G-6 | Qué modalidad se elige al registrar una propiedad ofrecida en venta y renta a la vez (define `LV` o `LA`) | Resuelto: se registra como Venta (LV); implementado |
