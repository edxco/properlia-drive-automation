# Properlia · Automatización documental (Google Apps Script)

Herramienta interna de Properlia para organizar expedientes de propiedades en Google Drive / Sheets.

**Estado:** ciclo documental implementado y probado localmente (carpetas, documentos de propietarios y propiedad, suspensión, reactivación y finalización). La validación en TEST remoto se registra en `tests/integration/CHECKLIST.md`.

## Inicio rápido

```bash
npm test               # sintaxis + manifiesto + pruebas unitarias (Node, sin Google)
npm run push:test      # pruebas + activa TEST + clasp push
npm run pull:test      # trae cambios hechos en el editor web
```

El `scriptId` de TEST ya está configurado en `config/clasp.test.json`. Antes de sincronizar, autenticar clasp con la cuenta autorizada y ejecutar `npm run status:test` para revisar el estado remoto (ver `docs/FLUJO-CLASP.md`).

## Documentación

| Documento | Contenido |
|---|---|
| `docs/ARQUITECTURA.md` | Estructura del repositorio y capas |
| `docs/ENTORNOS.md` | Entorno TEST, aislamiento y Script Properties |
| `docs/FLUJO-CLASP.md` | Conexión con Apps Script, sincronización y Git |
| `docs/PLAN-PRUEBAS.md` | Pruebas unitarias, integración y Web App |
| `docs/CONTRATO-CICLO-DOCUMENTAL.md` | Carpetas, documentos y estados |
| `docs/AUTORIZACIONES.md` | Acciones que requieren autorización, riesgos y decisiones pendientes |

## Reglas del proyecto

- No se usan propiedades reales ni datos de clientes en TEST.
- El código no borra ni cambia permisos. Solo mueve las carpetas de una propiedad al finalizarla.
- Scope de Drive: `drive.file` (solo archivos creados por la app). Ampliarlo requiere justificación y autorización.
- La Web App está configurada para `USER_ACCESSING` y `ANYONE`; el código restringe el acceso a las listas explícitas de registradores y aprobadores. No desplegar una versión pública de TEST sin autorización explícita.
