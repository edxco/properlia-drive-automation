# Properlia · Automatización documental (Google Apps Script)

Herramienta interna de Properlia para organizar expedientes de propiedades en Google Drive / Sheets.

**Estado:** Fase 2.2 — migración T7/T7b validada en vivo (6/6). P-08 implementado localmente con ajustes finales de seguridad (249/249 pruebas). `config/clasp.test.json` ya apunta al proyecto `Properlia [TEST]`; pendiente autenticación local de clasp, revisión de diferencias remotas, sincronización, compartir Registro Central y prueba multiusuario. La Web App aún no está desplegada.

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
| `docs/AUTORIZACIONES.md` | Acciones que requieren autorización, riesgos y decisiones pendientes |

## Reglas del proyecto

- No se usan propiedades reales ni datos de clientes en TEST.
- El código no borra, no mueve archivos y no cambia permisos (no existen funciones para ello).
- Scope de Drive: `drive.file` (solo archivos creados por la app). Ampliarlo requiere justificación y autorización.
- La Web App está configurada para `USER_ACCESSING` y `ANYONE`; el código restringe el acceso a las listas explícitas de registradores y aprobadores. No desplegar una versión pública de TEST sin autorización explícita.
