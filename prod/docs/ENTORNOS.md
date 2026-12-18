# Entornos Properlia

Se mantienen dos proyectos Apps Script separados:

- `Properlia [TEST]`: entorno de desarrollo existente; no modificar en esta preparación.
- `Properlia`: entorno de producción, preparado por este paquete y aún pendiente de crear/configurar.

Cada proyecto tiene su propio Script ID, Script Properties, recursos y despliegue. Nunca compartir `.clasp.json` ni IDs de un entorno con el otro.

El código de este paquete permite únicamente `ENV=PROD` y valida los IDs exactos definidos en `src/00_config/Constants.js`. Los placeholders actuales bloquean la operación hasta que se creen los recursos reales.
