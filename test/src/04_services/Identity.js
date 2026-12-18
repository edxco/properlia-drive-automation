/**
 * Identidad del usuario que ejecuta y control de acceso multiusuario (P-08).
 *
 * - La identidad sale SIEMPRE de Session en el servidor; nunca del cliente.
 * - Con la Web App en USER_ACCESSING, usuario activo y efectivo son la misma cuenta.
 *   La identidad solo es verificable si ambos correos existen, son válidos y coinciden;
 *   en cualquier otro caso se niega el acceso (IDENTITY_UNVERIFIED).
 * - Acceso a la app: identidad verificada E incluida en REGISTRAR_EMAILS (ACCESS_DENIED si no).
 * - Aprobar duplicados: además, incluida en DUPLICATE_APPROVER_EMAILS.
 * - ALLOWED_USER_EMAIL es una propiedad heredada y no participa en ninguna decisión.
 */
var Identity = (function () {
  var MSG_DENIED = 'Tu cuenta no está autorizada para utilizar Properlia en este entorno.';

  function activeEmail() {
    try { return Session.getActiveUser().getEmail() || ''; } catch (e) { return ''; }
  }
  function effectiveEmail() {
    try { return Session.getEffectiveUser().getEmail() || ''; } catch (e) { return ''; }
  }

  /** Correo verificado y normalizado del usuario que accede, o IDENTITY_UNVERIFIED. */
  function requireVerifiedUser() {
    var active = AuthorizationPolicy.normalizeEmail(activeEmail());
    var effective = AuthorizationPolicy.normalizeEmail(effectiveEmail());
    // Ambos deben existir y coincidir. Un efectivo vacío o distinto indica que el script
    // no corre como el visitante (p. ej. USER_DEPLOYING) y su correo no es confiable.
    if (!active || !effective || effective !== active) {
      throw new ProperliaError('IDENTITY_UNVERIFIED', MSG_DENIED);
    }
    return active;
  }

  /** Acceso a la app: identidad verificada e incluida en REGISTRAR_EMAILS. */
  function assertAuthorized() {
    var email = requireVerifiedUser();
    if (!AuthorizationPolicy.create().canRegister(email)) {
      throw new ProperliaError('ACCESS_DENIED', MSG_DENIED);
    }
    return email;
  }

  /** Alias explícito para los endpoints de registro: el acceso ya exige REGISTRAR_EMAILS. */
  function assertCanRegister() {
    return assertAuthorized();
  }

  function assertCanApproveDuplicates() {
    var email = assertAuthorized();
    if (!AuthorizationPolicy.create().canApproveDuplicate(email)) {
      throw new ProperliaError('PERMISO_DENEGADO', 'Tu cuenta no tiene permiso para autorizar duplicados.');
    }
    return email;
  }

  return {
    activeEmail: activeEmail,
    effectiveEmail: effectiveEmail,
    requireVerifiedUser: requireVerifiedUser,
    assertAuthorized: assertAuthorized,
    assertCanRegister: assertCanRegister,
    assertCanApproveDuplicates: assertCanApproveDuplicates
  };
})();
