# Checklist de integración (copiar en el registro de cada ejecución)

Fecha: ____  Usuario: ____  Commit: ____

- [ ] I-1 showStatus sin propiedades → error ENV
- [ ] I-2 showStatus con ENV=TEST → sin inicializar
- [ ] I-3 setupTestEnvironment → carpeta y registro creados
- [ ] I-4 setupTestEnvironment otra vez → sin cambios
- [ ] I-5 runIntegrationTest → 6/6 (solo lectura; sin crear ni escribir)
- [ ] I-6 showStatus → conexión OK
- [ ] N-1 ENV=PROD → rechazado (restaurar)
- [ ] N-2 usuario no autorizado → rechazado (restaurar)
- [ ] N-3 scope amplio → push bloqueado
- [ ] N-4 use-env prod → rechazado
- [ ] W-1…W-4 Web App versionada TEST (no usar /dev para usuarios no editores)
- [ ] Ningún archivo fuera de [TEST] Properlia modificado

## Ciclo documental (solo datos y archivos ficticios)

Fecha: ____  Usuario: ____  Commit: ____

Antes: copia de respaldo del Registro Central TEST; confirmar `ENV`, `REGISTRAR_EMAILS`, `ROOT_FOLDER_ID` y `REGISTRY_SHEET_ID`.

- [ ] C-1 Registrar una propiedad nueva con dos propietarios, uno Casado(a)
- [ ] C-2 «Abrir expediente» → Preparar estructura → abren Expediente Comercial y Jurídico
- [ ] C-3 Recargar y consultar la misma clave → no hay carpetas duplicadas
- [ ] C-4 Cargar un PDF de Predial, Contrato de servicio e Identificación de un propietario → cada uno cae en su carpeta
- [ ] C-5 Rechazar uno con motivo y cargar la versión corregida
- [ ] C-6 Marcar «No aplica» un opcional
- [ ] C-7 Cargar y verificar todos los obligatorios → Expediente Completo
- [ ] C-8 Con una segunda cuenta: abrir y verificar un archivo cargado por la primera
- [ ] C-9 Suspender y reactivar → las carpetas no se mueven
- [ ] C-10 Finalizar por venta → ambos expedientes quedan en PROPIEDADES FINALIZADAS/[CLAVE] y el expediente en solo lectura
- [ ] C-11 La propiedad anterior (PR-LV-CASA-CHL, estructura v1) se puede preparar sin perder sus documentos
