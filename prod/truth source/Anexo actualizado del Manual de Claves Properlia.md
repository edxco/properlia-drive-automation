# Anexo actualizado del Manual de Claves Properlia

Nov 26, 2026 · @Lalo

Este anexo establece las reglas vigentes de las claves institucionales de propiedades a partir de las decisiones aprobadas en la Fase 2.1 (catálogo versión 2026.2). Aprobado por el usuario el 26 de noviembre de 2026. Todos los ejemplos usan datos ficticios.

## 1. Propósito, vigencia y fuente de verdad

La clave institucional identifica de forma permanente a cada inmueble registrado por Properlia. Este anexo fija sus reglas vigentes.

- **Base:** las decisiones aprobadas en la Fase 2.1 (26 de noviembre de 2026). Como el Manual original ha tenido modificaciones, no se toma automáticamente como versión vigente; de él se conservan solo las reglas confirmadas como vigentes.
- **Prevalencia:** en caso de diferencia entre este anexo y versiones anteriores del Manual, prevalece este anexo.
- **Fuente única de verdad:** el catálogo versionado del sistema (`KeyCatalog.js`, versión 2026.2). Las tablas de este anexo reproducen ese catálogo; si difieren, prevalece el catálogo y el anexo se corrige.
- **Alcance:** claves de propiedades captadas para venta o renta. No cubre registros del lado comprador ni del lado inquilino.

## 2. Estructura de la clave

La clave tiene cuatro segmentos obligatorios separados por guion y, solo en duplicados autorizados, un sufijo de dos dígitos.

`[ORIGEN]-[OPERACIÓN]-[TIPO]-[ZONA]` · duplicado autorizado: `[ORIGEN]-[OPERACIÓN]-[TIPO]-[ZONA]-NN`

| Segmento | Qué indica | Ejemplo ficticio |
| --- | --- | --- |
| Origen | Quién captó la propiedad | `PR` |
| Operación | Lado que se representó al registrarla | `LV` |
| Tipo | Tipo de inmueble | `CASA` |
| Zona | Zona del catálogo institucional | `ZAV` |
| Sufijo (opcional) | Número de registro de una combinación repetida, desde 02 | `-02` |

Reglas de escritura: solo letras mayúsculas, dígitos y guion; sin espacios, acentos ni otros separadores. Cada segmento debe existir en el catálogo; no se permiten abreviaturas libres.

La clave **no contiene** precio, fecha, año, estatus, asesor, comisión, prioridad, exclusividad, etapa comercial, modalidad comercial ni datos del propietario.

## 3. Catálogos

Catálogo versión 2026.2: 3 orígenes, 2 operaciones, 7 tipos y 13 zonas.

### 3.1 Origen

Campo obligatorio y explícito al registrar. No se deduce del asesor, del correo, de la exclusividad ni de ningún otro dato.

| Código | Origen |
| --- | --- |
| PR | Properlia |
| KW | Keller Williams |
| AE | Asesor externo |

### 3.2 Operación

| Código | Significado |
| --- | --- |
| LV | Lado vendedor / venta |
| LA | Lado arrendador / renta |

`LC` (lado comprador) y `CR` (inquilino) no forman parte de las claves de propiedades. Preventa no es código de clave (ver sección 4).

### 3.3 Tipo de propiedad

| Código | Tipo | Estado |
| --- | --- | --- |
| DEP | Departamento | Vigente |
| CASA | Casa | Vigente |
| TER | Terreno | Vigente |
| LOC | Local comercial | Vigente |
| BONA | Bodega o nave | **Nuevo** (una sola opción combinada) |
| CMED | Consultorio | **Nuevo** |
| OF | Oficina | Vigente |

`IND` (Industrial) permanece reservado según el Manual y no se asigna a Bodega o nave ni a ninguna otra opción del formulario de registro.

### 3.4 Zona

Solo las zonas del catálogo institucional. Una zona no catalogada bloquea el registro hasta que se incorpore formalmente (sección 8).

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

## 4. Operación original y modalidad comercial vigente

Son dos datos distintos: la **operación** queda fija en la clave desde el registro; la **modalidad comercial** es un campo propio que puede cambiar sin tocar la clave.

|  | Operación de la clave | Modalidad comercial |
| --- | --- | --- |
| Valores | `LV`, `LA` | Preventa, Venta, Renta |
| Dónde vive | Dentro de la clave | Campo independiente del registro |
| Cuándo se fija | Al registrar la propiedad, una sola vez | Al registrar, y se actualiza cuando cambia |
| ¿Puede cambiar? | No | Sí |

**Correspondencia al registrar:** Preventa → `LV` · Venta → `LV` · Renta → `LA`.

**Casos** (datos ficticios):

| Caso | Al registrar | Después | Clave | Modalidad vigente |
| --- | --- | --- | --- | --- |
| Venta | Venta | — | `PR-LV-CASA-ZAV` | Venta |
| Renta | Renta | — | `PR-LA-DEP-UDL` | Renta |
| Preventa que pasa a venta | Preventa | Termina la preventa | `PR-LV-DEP-LMS` (sin cambio) | Preventa → Venta |
| Venta que pasa a renta | Venta | Se decide rentar | `KW-LV-CASA-ATL` (sin cambio; conserva `LV`) | Venta → Renta |
| Renta que pasa a venta | Renta | Se decide vender | `AE-LA-OF-CEN` (sin cambio; conserva `LA`) | Renta → Venta |
| Comercialización simultánea | Se ofrece en venta y renta a la vez | — | Una sola clave, registrada como Venta: `PR-LV-CASA-SJO` | Ambas, en el campo de modalidad |

En la comercialización simultánea la propiedad se registra **una sola vez**: no se crean dos claves para el mismo inmueble.

**Regla de registro simultáneo:** cuando una propiedad se ofrece en venta y en renta a la vez, se registra como **Venta**, por lo que su clave lleva `LV`. La renta queda anotada en el campo de modalidad comercial.

## 5. Permanencia e inmutabilidad

Una clave asignada no se modifica, no se reasigna y no se vuelve a calcular.

- Se asigna una sola vez, al registrar la propiedad.
- No cambia cuando cambian la modalidad comercial, el estatus (Activa, Suspendida, Vendida, Rentada), el precio, el asesor, la exclusividad, la comisión, la prioridad, la fecha ni los datos del propietario o comerciales.
- No se sobrescribe ni se modifica una propiedad existente al registrar otra.
- Las claves históricas no se renombran, tampoco para agregarles `-01`.

## 6. Duplicados y sufijos

Dos propiedades con la misma combinación de origen, operación, tipo y zona solo pueden coexistir con autorización explícita, y la segunda en adelante lleva sufijo secuencial.

**Procedimiento:**

1. Al registrar, se busca la clave base en el registro de propiedades.
2. Si existe, se muestran las propiedades existentes con sus claves.
3. La creación queda bloqueada; no se asigna sufijo automáticamente.
4. Solo con autorización explícita, que identifique a quien autoriza y reconozca todas las propiedades existentes de esa combinación, se asigna el siguiente sufijo.
5. La asignación se hace protegida contra registros simultáneos, para que dos personas no obtengan el mismo sufijo.

**Numeración:**

- La primera propiedad usa la clave base sin sufijo y cuenta como registro 01.
- El siguiente sufijo es siempre el número más alto ya asignado más uno.
- Los números asignados nunca se reutilizan y los huecos no se rellenan.
- Sufijos válidos: de `-02` a `-99`.

| Claves existentes (ficticias) | Siguiente duplicado autorizado |
| --- | --- |
| Ninguna | `KW-LV-CASA-ZAV` (sin sufijo, no requiere autorización) |
| `KW-LV-CASA-ZAV` | `KW-LV-CASA-ZAV-02` |
| Base, `-02` | `KW-LV-CASA-ZAV-03` |
| Base, `-02`, `-03`, `-05` | `KW-LV-CASA-ZAV-06` (el `-04` no se usa) |
| Base, `-02`, …, `-99` | Ninguno: combinación agotada |

## 7. Cambios respecto al sistema anterior

Ninguna regla original confirmada como vigente queda sustituida: los cambios agregan códigos, separan la modalidad comercial y formalizan duplicados y permanencia.

**Reglas originales que se conservan**

| Regla | Estado |
| --- | --- |
| Formato `[ORIGEN]-[OPERACIÓN]-[TIPO]-[ZONA]` | Se conserva |
| Orígenes PR, KW, AE | Se conservan |
| Operaciones LV y LA para propiedades | Se conservan |
| `IND` = Industrial | Se conserva; reservado |
| Catálogo de 13 zonas | Se conserva, sin agregados |
| Clave estable, sin precio ni fecha | Se conserva y se amplía (sección 5) |

**Reglas que se incorporan**

| Regla | Detalle |
| --- | --- |
| Código `BONA` | Bodega o nave, una sola opción |
| Código `CMED` | Consultorio |
| Modalidad comercial independiente | Preventa, Venta y Renta fuera de la clave; Preventa produce `LV` |
| Operación original permanente | Se conserva aunque cambie la modalidad |
| Registro único en comercialización simultánea | Una sola clave por inmueble, registrada como Venta (`LV`) |
| Origen obligatorio y explícito | Nunca se infiere |
| Duplicados y sufijos | Bloqueo, autorización, `-02` en adelante, más alto + 1, sin reutilizar |
| Zona no catalogada | Bloquea el registro; se solicita su incorporación |
| Fuente única de verdad | Catálogo versionado del sistema |

**Reglas aclaradas o reinterpretadas**

| Regla | Antes | Ahora |
| --- | --- | --- |
| Preventa | Sin tratamiento definido en la clave | Modalidad comercial; la clave usa `LV` |
| Local | Citado como "Local" y como "Local comercial" | "Local comercial" → `LOC` |
| LC y CR | Operaciones del Manual | Siguen existiendo, pero fuera del registro de propiedades |

**Propuestas descartadas durante la Fase 2.1** (no vigentes; se registran para trazabilidad): `PRE` como código de operación e `IND` para Bodega o nave.

**Pendiente de confirmar contra el Manual vigente:** si existe alguna otra regla original, no mencionada en la Fase 2.1, que deba conservarse o que este anexo sustituya.

## 8. Proceso de cambio del catálogo

Cualquier código nuevo o modificado sigue el mismo camino, sin excepciones.

1. Solicitud del cambio (por ejemplo, una zona no catalogada detectada al registrar).
2. Autorización explícita del responsable del catálogo.
3. Actualización del catálogo del sistema con una nueva versión.
4. Pruebas automáticas del sistema.
5. Regeneración de las tablas de este anexo a partir del catálogo.

No se escriben abreviaturas libres en el formulario ni se agregan códigos directamente en documentos o en el formulario.
