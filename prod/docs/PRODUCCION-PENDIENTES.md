# Properlia · Estado de preparación PROD

## Recursos confirmados

Cuenta propietaria: `leslie.cabrera@kwmexico.mx`

- Apps Script `Properlia`: `14OKqhWxQXMWopUn168zJ-XZyzzWOAEzXfVTKnSYkSb5pl4sCPyom_vgu`
- Carpeta `Properlia - Expedientes`: `1RdvIxLmTCLJMAgJZDeLJ3lmLCs5ugdzF`
- Registro Central `Properlia - Registro Central`: `1JRgm8qoNZv-BBhVn3lJw4yRJEkJPzatuxVh_siIZDmA`

## Script Properties confirmadas manualmente en Apps Script

- `ENV=PROD`
- `REGISTRAR_EMAILS=leslie.cabrera@kwmexico.mx,eduardon.baeza@gmail.com,eduardo.baeza@yahoo.com`
- `DUPLICATE_APPROVER_EMAILS=leslie.cabrera@kwmexico.mx`
- `ROOT_FOLDER_ID=1RdvIxLmTCLJMAgJZDeLJ3lmLCs5ugdzF`
- `REGISTRY_SHEET_ID=1JRgm8qoNZv-BBhVn3lJw4yRJEkJPzatuxVh_siIZDmA`

## Código local

- `src/00_config/Constants.js` limita el proyecto a `PROD` y autoriza exclusivamente los IDs de carpeta y hoja anteriores.
- `config/clasp.prod.json` apunta al Script ID definitivo.
- La lista P-08 contiene los tres correos confirmados; Leslie es la única autorizadora de duplicados.
- `npm test`: 249 pruebas aprobadas.
- `npm run check:prod:ready`: sintaxis, manifiesto, IDs y configuración PROD aprobados.

## Pendiente (no ejecutar sin autorización expresa)

1. Revisar `clasp status` contra el Script ID de producción.
2. Autorizar expresamente la primera sincronización `clasp push`.
3. Ejecutar las verificaciones de solo lectura desde Apps Script y validar conexión real.
4. Probar identidad y permisos de los tres usuarios y una cuenta externa.
5. Aprobar por separado cualquier compartición o despliegue `/exec`.

## Seguridad

No sincronizado, no desplegado, no compartido. No modificar `Properlia [TEST]`.
