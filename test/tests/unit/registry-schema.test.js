// Fase 2.2 · T2 — Esquema y conversiones puras del Registro Central.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadGas } = require('../helpers/gas-loader');

const Schema = loadGas(['00_config/RegistrySchema.js']).RegistrySchema;

function property(overrides = {}) {
  return {
    id: 'property-uuid', key: 'KW-LV-CASA-ZAV', origin: 'KW', operation: 'LV',
    type: 'CASA', zone: 'ZAV', modalidades: ['Venta', 'Renta'], estatus: 'Activa',
    titulo: 'Casa ficticia', direccion: 'Calle Ficticia 1', ciudad: 'Puebla',
    propietarios: 'Ana Ficticia; Bruno Ficticio', linkComercial: '', linkJuridico: '',
    folderIds: { comercial: 'folder-1', juridico: null },
    createdAt: '2026-12-10T12:00:00.000Z', updatedAt: '2026-12-10T12:00:00.000Z',
    createdBy: 'registrador@example.com', updatedBy: 'registrador@example.com',
    technicalState: 'REGISTRADA', baseKey: 'KW-LV-CASA-ZAV', operationId: 'operation-uuid',
    catalogVersion: '2026.2', authorizationId: '', expediente: 'Incompleto',
    terrenoM2: 164, construccionM2: 176, precio: 3150000, moneda: 'MXN',
    ...overrides
  };
}

function owner(overrides = {}) {
  return {
    id: 'owner-uuid', propertyId: 'property-uuid', order: 1,
    nombreCompleto: 'Ana Ficticia', telefono: '5550000000',
    correo: 'ana@example.com', estadoCivil: 'Casado(a)', ...overrides
  };
}

function documentRecord(overrides = {}) {
  return {
    id: 'document-uuid', ownerId: 'owner-uuid', tipo: 'Identificación oficial',
    etiqueta: '', detalle: 'INE', estado: 'Pendiente', archivo: '', ...overrides
  };
}

test('define las cuatro pestañas aprobadas y sus encabezados estables', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(Schema.sheetNames())), ['Propiedades', 'Propietarios', 'Documentos', 'Auditoria']);
  assert.deepEqual(JSON.parse(JSON.stringify(Schema.headers('Propietarios'))), [
    'ID de propietario', 'ID interno de la propiedad', 'Orden', 'Nombre completo',
    'Teléfono', 'Correo electrónico', 'Estado civil'
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(Schema.headers('Documentos'))), [
    'ID de documento', 'ID de propietario', 'Tipo', 'Etiqueta', 'Detalle', 'Estado', 'Archivo'
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(Schema.headers('Auditoria'))), [
    'Fecha', 'Entorno', 'Evento', 'operationId', 'Usuario', 'Clave base',
    'Clave asignada', 'ID interno', 'Resultado', 'Detalle (JSON breve)'
  ]);
  assert.ok(Schema.headers('Propiedades').includes('operationId'));
  assert.ok(Schema.headers('Propiedades').includes('Estado del expediente'));
  assert.deepEqual(JSON.parse(JSON.stringify(Schema.headers('Propiedades').slice(-4))), ['Terreno (m²)', 'Construcción (m²)', 'Precio', 'Moneda']);
});

test('Propiedades convierte modalidades y folderIds ida y vuelta', () => {
  const input = property();
  const row = Schema.toRow('Propiedades', input);
  const output = Schema.fromRow('Propiedades', row);
  assert.equal(row.length, Schema.headers('Propiedades').length);
  assert.equal(JSON.stringify(output), JSON.stringify(input));
  assert.equal(output.terrenoM2, 164);
  assert.equal(output.construccionM2, 176);
  assert.equal(output.precio, 3150000);
  assert.equal(output.moneda, 'MXN');
});

test('Propietarios y Documentos conservan sus campos y el orden numérico', () => {
  const ownerInput = owner();
  const ownerOutput = Schema.fromRow('Propietarios', Schema.toRow('Propietarios', ownerInput));
  assert.equal(JSON.stringify(ownerOutput), JSON.stringify(ownerInput));
  assert.equal(typeof ownerOutput.order, 'number');

  const documentInput = documentRecord();
  assert.equal(
    JSON.stringify(Schema.fromRow('Documentos', Schema.toRow('Documentos', documentInput))),
    JSON.stringify(documentInput)
  );
});

test('Auditoria serializa el detalle estructurado sin incluir campos personales', () => {
  const event = {
    fecha: '2026-12-10T12:00:00.000Z', entorno: 'TEST', evento: 'REGISTRO_CREADO',
    operationId: 'operation-uuid', usuario: 'registrador@example.com',
    claveBase: 'KW-LV-CASA-ZAV', claveAsignada: 'KW-LV-CASA-ZAV',
    idInterno: 'property-uuid', resultado: 'OK', detalle: { catalogVersion: '2026.2' }
  };
  const output = Schema.fromRow('Auditoria', Schema.toRow('Auditoria', event));
  assert.equal(JSON.stringify(output), JSON.stringify(event));
  assert.ok(!Schema.headers('Auditoria').includes('Teléfono'));
  assert.ok(!Schema.headers('Auditoria').includes('Correo electrónico'));
  assert.ok(!Schema.headers('Auditoria').includes('Nombre completo'));
});

test('valida campos obligatorios y tipos antes de convertir una fila', () => {
  const result = Schema.validateRecord('Propiedades', property({ key: '' }));
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.field === 'key'));
  assert.throws(() => Schema.toRow('Propiedades', property({ modalidades: 'Venta' })), {
    code: 'INVALID_REGISTRY_RECORD'
  });
  assert.throws(() => Schema.fromRow('Documentos', ['solo-una-columna']), /INVALID_REGISTRY_ROW_LENGTH/);
  assert.equal(Schema.validateRecord('Propiedades', property({ precio: -1 })).ok, false);
  assert.equal(Schema.validateRecord('Propiedades', property({ terrenoM2: '164' })).ok, false);
  assert.equal(Schema.validateRecord('Propiedades', property({ moneda: 'USD' })).ok, false);
});

test('rechaza nombres de pestaña desconocidos y JSON corrupto', () => {
  assert.throws(() => Schema.headers('Registro'), /UNKNOWN_REGISTRY_SHEET/);
  const row = Schema.toRow('Auditoria', {
    fecha: '2026-12-10', entorno: 'TEST', evento: 'X', resultado: 'OK', detalle: { a: 1 }
  });
  row[9] = '{corrupto';
  assert.throws(() => Schema.fromRow('Auditoria', row), /INVALID_JSON_FIELD/);
});
