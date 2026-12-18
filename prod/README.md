# Properlia · Producción (preparación)

Este paquete es una copia independiente del código P-08 adaptada para ejecutarse **solo en PROD**. No modifica ni reemplaza `Properlia [TEST]`.

## Estado

- Código adaptado a `ENV=PROD`.
- Barreras de entorno y recursos configuradas para exigir IDs exactos.
- Autorización P-08 conservada: identidad activa y efectiva deben coincidir.
- Manifiesto conserva `USER_ACCESSING`, `ANYONE`, `userinfo.email`, `drive.file` y `spreadsheets`.
- Los IDs reales de Drive/Sheets y el Script ID ya están incorporados en la configuración local de PROD. La sincronización sigue pendiente de revisión explícita con `clasp status`.
- No se ha sincronizado código con Apps Script, ejecutado funciones remotas, compartido ningún archivo ni desplegado la Web App.

## Verificación local

```bash
npm test
npm run check:prod:ready
```

Este comando valida sintaxis, manifiesto, entorno exclusivo PROD y placeholders de recursos. No se debe ejecutar `push:prod` hasta completar los pasos de `docs/PRODUCCION-PENDIENTES.md` y revisar `clasp status`.

## Usuarios autorizados

Configurar manualmente en Script Properties del proyecto de producción:

`REGISTRAR_EMAILS`:
- leslie.cabrera@kwmexico.mx
- eduardon.baeza@gmail.com
- eduardo.baeza@yahoo.com

`DUPLICATE_APPROVER_EMAILS`:
- leslie.cabrera@kwmexico.mx

No configurar permisos en el proyecto TEST a partir de este documento.
