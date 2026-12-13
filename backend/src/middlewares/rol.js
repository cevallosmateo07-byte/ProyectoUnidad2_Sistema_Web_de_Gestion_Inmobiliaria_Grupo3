'use strict';

const { crearError } = require('../utils/errores');

/**
 * Permite el paso solo a los roles indicados (RN-01). El rol sale de la sesión, nunca del cliente.
 * @param {...('ADMINISTRADOR' | 'PROPIETARIO' | 'CONTADOR')} roles
 */
function requiereRol(...roles) {
  return function verificarRol(req, res, next) {
    const rol = req.session && req.session.usuario ? req.session.usuario.rol : null;
    if (roles.includes(rol)) {
      next();
      return;
    }
    next(crearError.sinPermiso());
  };
}

module.exports = { requiereRol };
