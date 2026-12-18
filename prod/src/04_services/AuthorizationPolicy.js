/**
 * Política de autorización de la Fase 2.2 (P-01).
 * Lee dos listas independientes de Script Properties:
 * REGISTRAR_EMAILS y DUPLICATE_APPROVER_EMAILS.
 * Los permisos de registrar y aprobar duplicados son independientes.
 * Identity exige REGISTRAR_EMAILS para entrar a la app (P-08); canAccessApp
 * (unión de ambas listas) se conserva por compatibilidad y no decide el acceso.
 * Las listas se configuran manualmente. Ante ausencia o error, falla cerrado.
 */
var AuthorizationPolicy = (function () {
  var EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

  function normalizeEmail(email) {
    if (typeof email !== 'string') return '';
    var normalized = email.trim().toLowerCase();
    return EMAIL_RE.test(normalized) ? normalized : '';
  }

  function parseEmailList(value) {
    if (typeof value !== 'string' || !value.trim()) return [];
    var seen = {};
    return value.split(/[,;\n\r]+/).map(function (item) {
      return normalizeEmail(item);
    }).filter(function (email) {
      if (!email || seen[email]) return false;
      seen[email] = true;
      return true;
    });
  }

  function create(deps) {
    deps = deps || {};
    var config = deps.config || (typeof Config !== 'undefined' ? Config : null);

    function emailsFor(propertyName) {
      if (!config || typeof config.get !== 'function') return [];
      try { return parseEmailList(config.get(propertyName)); }
      catch (e) { return []; } // Fallo cerrado.
    }

    function isAllowed(email, propertyName) {
      var normalized = normalizeEmail(email);
      return !!normalized && emailsFor(propertyName).indexOf(normalized) !== -1;
    }

    return Object.freeze({
      canAccessApp: function (email) {
        return isAllowed(email, 'REGISTRAR_EMAILS') || isAllowed(email, 'DUPLICATE_APPROVER_EMAILS');
      },
      canRegister: function (email) { return isAllowed(email, 'REGISTRAR_EMAILS'); },
      canApproveDuplicate: function (email) { return isAllowed(email, 'DUPLICATE_APPROVER_EMAILS'); }
    });
  }

  return Object.freeze({ create: create, normalizeEmail: normalizeEmail, parseEmailList: parseEmailList });
})();
