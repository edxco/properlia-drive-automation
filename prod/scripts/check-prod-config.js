#!/usr/bin/env node
// Bloquea cualquier sincronización hasta que existan IDs reales de PROD.
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const constants = fs.readFileSync(path.join(root, 'src/00_config/Constants.js'), 'utf8');
const claspPath = path.join(root, 'config/clasp.prod.json');
let errors = 0;
if (/PENDIENTE_ID_|REEMPLAZAR|NO_CONFIGURADO/.test(constants)) {
  console.error('[prod-check] Constants.js todavía contiene IDs pendientes.'); errors++;
}
if (!fs.existsSync(claspPath)) {
  console.error('[prod-check] Falta config/clasp.prod.json con el Script ID real.'); errors++;
} else {
  const cfg = JSON.parse(fs.readFileSync(claspPath, 'utf8'));
  if (!cfg.scriptId || /PENDIENTE|REEMPLAZAR|NO_CONFIGURADO/.test(cfg.scriptId) || cfg.rootDir !== 'src') {
    console.error('[prod-check] clasp.prod.json no contiene un Script ID válido y rootDir=src.'); errors++;
  }
}
if (errors) process.exit(1);
console.log('[prod-check] IDs y configuración PROD listos.');
