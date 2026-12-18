# Checklist de integración (copiar en el registro de cada ejecución)

Fecha: ____  Usuario: ____  Commit: ____

- [ ] I-1 showStatus sin propiedades → error ENV
- [ ] I-2 showStatus con ENV=TEST → sin inicializar
- [ ] I-3 validateProductionEnvironment → carpeta y registro creados
- [ ] I-4 validateProductionEnvironment otra vez → sin cambios
- [ ] I-5 runIntegrationTest → 6/6 (solo lectura; sin crear ni escribir)
- [ ] I-6 showStatus → conexión OK
- [ ] N-1 ENV=PROD → rechazado (restaurar)
- [ ] N-2 usuario no autorizado → rechazado (restaurar)
- [ ] N-3 scope amplio → push bloqueado
- [ ] N-4 use-env prod → rechazado
- [ ] W-1…W-4 Web App versionada TEST (no usar /dev para usuarios no editores)
- [ ] Ningún archivo fuera de [TEST] Properlia modificado
