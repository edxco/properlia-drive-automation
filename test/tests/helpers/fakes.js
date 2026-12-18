// Fase 2.2 · T1 — Dobles en memoria de las dependencias del servicio de registro.
// Implementan las interfaces de la sección C.5 del análisis, sin Google:
//   repositorio, bloqueo, reloj, generador de IDs, auditoría y política de permisos.
// Permiten simular fallos de escritura, timeouts y ejecuciones simultáneas.

const clone = (v) => JSON.parse(JSON.stringify(v));

function codedError(code, message) {
  const e = new Error(`[${code}] ${message}`);
  e.code = code;
  return e;
}

/**
 * Registro Central en memoria: pestañas Propiedades, Propietarios, Documentos y Auditoria.
 * insertWithAudit es atómica: escribe todo o nada, como spreadsheets.batchUpdate.
 */
class InMemoryRegistry {
  constructor(properties = []) {
    this.tabs = { properties: clone(properties), owners: [], documents: [], audit: [] };
    this.reads = 0;
    this.writes = 0;
    this._failNext = null;
    this._onRead = null;
  }

  /** La próxima escritura falla con este error y no deja nada escrito. */
  failNextWrite(error) { this._failNext = error || codedError('WRITE_FAILED', 'Fallo simulado de escritura'); }

  /** Gancho que corre en cada lectura (para intercalar otra solicitud y probar concurrencia). */
  onRead(fn) { this._onRead = fn; }

  _read() {
    this.reads += 1;
    if (this._onRead) { const fn = this._onRead; this._onRead = null; fn(); }
  }

  /** Filas de la combinación: por Clave base, o por la clave si la fila histórica no tiene base. */
  findByBaseKey(baseKey) {
    this._read();
    const re = new RegExp('^' + baseKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:-\\d{2})?$');
    return clone(this.tabs.properties.filter((p) => p.baseKey === baseKey || (!p.baseKey && re.test(p.key))));
  }

  findById(id) {
    this._read();
    const p = this.tabs.properties.find((x) => x.id === id);
    return p ? clone(p) : null;
  }

  findByOperationId(operationId) {
    this._read();
    const p = this.tabs.properties.find((x) => x.operationId === operationId);
    return p ? clone(p) : null;
  }

  listKeys() {
    this._read();
    return this.tabs.properties.map((p) => p.key);
  }

  /** Escritura atómica: propiedad + propietarios + documentos + eventos de auditoría. */
  insertWithAudit({ property, owners = [], documents = [], audit = [] }) {
    if (this._failNext) {
      const e = this._failNext; this._failNext = null;
      throw e;
    }
    if (this.tabs.properties.some((p) => p.key === property.key)) {
      throw codedError('KEY_ALREADY_EXISTS', `La clave ${property.key} ya existe en el registro.`);
    }
    this.writes += 1;
    this.tabs.properties.push(clone(property));
    owners.forEach((o) => this.tabs.owners.push(clone(o)));
    documents.forEach((d) => this.tabs.documents.push(clone(d)));
    audit.forEach((a) => this.tabs.audit.push(clone(a)));
    return clone(property);
  }

  /** Eventos que no van ligados a una escritura (rechazos, bloqueos); fuera del bloqueo. */
  appendAudit(event) {
    this.tabs.audit.push(clone(event));
  }

  snapshot() { return clone(this.tabs); }
}

/**
 * Bloqueo de script simulado. Si ya está tomado (por otra "ejecución" o de forma anidada),
 * se comporta como un tryLock que vence: lanza LOCK_TIMEOUT sin ejecutar la función.
 */
class FakeLock {
  constructor() {
    this.held = false;
    this.acquisitions = 0;
    this.timeouts = 0;
    this.lastTimeoutMs = null;
  }

  /** Simula que otra ejecución tiene el bloqueo. */
  holdExternally() { this.held = true; }
  releaseExternal() { this.held = false; }

  withLock(timeoutMs, fn) {
    this.lastTimeoutMs = timeoutMs;
    if (this.held) {
      this.timeouts += 1;
      throw codedError('LOCK_TIMEOUT', `No se obtuvo el bloqueo en ${timeoutMs} ms.`);
    }
    this.held = true;
    this.acquisitions += 1;
    try {
      return fn();
    } finally {
      this.held = false;
    }
  }
}

/** Reloj determinista: cada now() avanza un segundo desde la fecha inicial. */
class FakeClock {
  constructor(startIso = '2026-12-09T10:00:00.000Z') {
    this.t = Date.parse(startIso);
  }
  now() {
    const iso = new Date(this.t).toISOString();
    this.t += 1000;
    return iso;
  }
}

/** Generador de IDs determinista con forma de UUID v4. */
class FakeIds {
  constructor(start = 1) { this.n = start; }
  newId() {
    const id = `00000000-0000-4000-8000-${String(this.n).padStart(12, '0')}`;
    this.n += 1;
    return id;
  }
}

/** Política de permisos a partir de dos listas (P-01). Compara correos sin mayúsculas ni espacios. */
class FakePolicy {
  constructor({ registrars = [], duplicateApprovers = [] } = {}) {
    const norm = (l) => l.map((e) => String(e).trim().toLowerCase());
    this.registrars = norm(registrars);
    this.approvers = norm(duplicateApprovers);
  }
  _has(list, email) { return !!email && list.includes(String(email).trim().toLowerCase()); }
  canRegister(email) { return this._has(this.registrars, email); }
  canApproveDuplicate(email) { return this._has(this.approvers, email); }
}

/**
 * Revisa que un valor (evento, mensaje) no contenga datos personales de propietarios.
 * Devuelve la lista de textos encontrados.
 */
function findPersonalData(value, owners) {
  const text = JSON.stringify(value);
  const leaks = [];
  for (const o of owners) {
    for (const field of ['nombreCompleto', 'telefono', 'correo']) {
      if (o[field] && text.includes(o[field])) leaks.push(`${field}: ${o[field]}`);
    }
  }
  return leaks;
}

module.exports = { InMemoryRegistry, FakeLock, FakeClock, FakeIds, FakePolicy, findPersonalData, codedError, clone };
