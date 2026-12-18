#!/usr/bin/env node
// Activa exclusivamente PROD. El archivo config/clasp.prod.json se crea solo
// después de crear y verificar el proyecto Apps Script definitivo.
const fs = require('fs');
const path = require('path');
const env = (process.argv[2] || '').toLowerCase();
if (env !== 'prod') {
  console.error('[use-env] Este repositorio de producción solo admite PROD.');
  process.exit(1);
}
const root = path.resolve(__dirname, '..');
const src = path.join(root, 'config', 'clasp.prod.json');
const dest = path.join(root, '.clasp.json');
if (!fs.existsSync(src)) {
  console.error('[use-env] Falta config/clasp.prod.json. No se puede sincronizar hasta registrar el Script ID real.');
  process.exit(1);
}
const cfg = JSON.parse(fs.readFileSync(src, 'utf8'));
if (!cfg.scriptId || /REEMPLAZAR|NO_CONFIGURADO|PENDIENTE/.test(cfg.scriptId)) {
  console.error('[use-env] scriptId sin configurar.'); process.exit(1);
}
if (cfg.rootDir !== 'src') { console.error('[use-env] rootDir debe ser src.'); process.exit(1); }
fs.writeFileSync(dest, JSON.stringify({scriptId: cfg.scriptId, rootDir: 'src'}, null, 2) + '\n');
console.log('[use-env] Entorno PROD activado.');
