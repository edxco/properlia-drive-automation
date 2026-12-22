// Fase 2.2 · T1 — Datos FICTICIOS para probar el Registro Central.
// Reglas: correos solo en example.com (dominio reservado), teléfonos 555, nombres inventados.
// Ningún dato corresponde a personas o propiedades reales.

const USERS = Object.freeze({
  registrador: 'registrador.kw@example.com',
  registradorProperlia: 'registrador.properlia@example.com',
  registradorGmail: 'registrador.gmail@example.com',
  autorizadora: 'autorizadora@example.com',
  ajeno: 'sin.acceso@example.com'
});

// Listas de permisos tal como estarán en Script Properties (P-01, T4).
const POLICY = Object.freeze({
  registrars: [USERS.registrador, USERS.registradorProperlia, USERS.registradorGmail, USERS.autorizadora],
  duplicateApprovers: [USERS.autorizadora]
});

const BASE = 'KW-LV-CASA-ZAV';

let seq = 0;
function fakeUuid(n) {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

/** Propietario ficticio válido. */
function owner(overrides = {}) {
  seq += 1;
  return {
    nombreCompleto: `Propietario Ficticio ${seq}`,
    telefono: `555000${String(seq).padStart(4, '0')}`,
    correo: `propietario${seq}@example.com`,
    estadoCivil: 'Soltero(a)',
    documentosAdicionales: [],
    ...overrides
  };
}

/** Entrada válida del formulario de registro (antes de generar la clave). */
function registrationInput(overrides = {}) {
  return {
    origen: 'Keller Williams',
    modalidad: 'Venta',
    tipo: 'Casa',
    zona: 'Zavaleta',
    titulo: 'Casa ficticia de prueba',
    direccion: 'Calle Ejemplo 123',
    ciudad: 'Ciudad Ficticia',
    terrenoM2: 164, construccionM2: 176, precio: 3150000, moneda: 'MXN',
    linkComercial: '',
    linkJuridico: '',
    propietarios: [owner()],
    ...overrides
  };
}

/** Fila de Propiedades ya registrada (estado del Registro Central). */
function propertyRecord(key, overrides = {}) {
  seq += 1;
  const m = /^(.*?)(?:-(\d{2}))?$/.exec(key);
  const isStandard = /^[A-Z]{2}-[A-Z]{2}-[A-Z]{2,4}-[A-Z]{2,4}(-\d{2})?$/.test(key);
  return {
    id: fakeUuid(1000 + seq),
    key,
    baseKey: isStandard ? m[1] : '',
    origin: 'KW', operation: 'LV', type: 'CASA', zone: 'ZAV',
    modalidades: ['Venta'],
    estatus: 'Activa',
    titulo: `Propiedad ficticia ${seq}`,
    direccion: 'Calle Ejemplo s/n',
    ciudad: 'Ciudad Ficticia',
    propietarios: `Propietario Ficticio ${seq}`,
    linkComercial: '',
    linkJuridico: '',
    folderIds: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    createdBy: USERS.registrador,
    updatedBy: USERS.registrador,
    technicalState: 'REGISTRADA',
    expediente: 'Incompleto',
    operationId: fakeUuid(5000 + seq),
    catalogVersion: '2026.2',
    authorizationId: '',
    terrenoM2: 164, construccionM2: 176, precio: 3150000, moneda: 'MXN',
    ...overrides
  };
}

/** Escenarios de registro existentes para la combinación KW-LV-CASA-ZAV. */
const SCENARIOS = Object.freeze({
  empty: () => [],
  baseOnly: () => [propertyRecord(BASE)],
  baseAnd02: () => [propertyRecord(BASE), propertyRecord(`${BASE}-02`)],
  withGap: () => [BASE, `${BASE}-02`, `${BASE}-03`, `${BASE}-05`].map((k) => propertyRecord(k)),
  exhausted: () => [propertyRecord(BASE), propertyRecord(`${BASE}-99`)],
  // Claves históricas fuera del formato vigente: se reportan, no se corrigen (G-5).
  historical: () => [
    propertyRecord(BASE),
    propertyRecord(`${BASE}-01`, { baseKey: '' }),
    propertyRecord('kw-lv-casa-zav', { baseKey: '' }),
    propertyRecord('KW-LV-CASA-ZAV 2', { baseKey: '' })
  ],
  otherCombinations: () => [
    propertyRecord('KW-LV-CASA-ATL', { zone: 'ATL' }),
    propertyRecord('PR-LV-CASA-ZAV', { origin: 'PR' })
  ]
});

/** Autorización de duplicado ficticia (estructura de resolveDuplicate + motivo, P-02). */
function authorization(existingKeys, overrides = {}) {
  return {
    authorized: true,
    by: USERS.autorizadora,
    baseKey: BASE,
    acknowledgedKeys: existingKeys,
    motivo: 'Segunda casa del mismo desarrollo, revisada',
    ...overrides
  };
}

function historicalOwnerDocument(overrides = {}) {
  return {
    id: fakeUuid(8001), ownerId: fakeUuid(8002), tipo: 'CURP', etiqueta: '', detalle: '',
    estado: 'Pendiente', archivo: '', ...overrides
  };
}

function folderIdsV1(overrides = {}) {
  return {
    version: 1, rootId: 'driveFolderRoot123',
    folders: { JURIDICO: 'driveFolderLegal123', INFORMACION_GENERAL: 'driveFolderGeneral123' },
    ...overrides
  };
}

module.exports = { USERS, POLICY, BASE, fakeUuid, owner, registrationInput, propertyRecord, SCENARIOS, authorization, historicalOwnerDocument, folderIdsV1 };
