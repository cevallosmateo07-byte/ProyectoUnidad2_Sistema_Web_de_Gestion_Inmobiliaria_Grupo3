'use strict';

const { crearError } = require('../utils/errores');

/** Exige una sesión iniciada. Se monta antes de todas las rutas no públicas (denegar por defecto). */
function requiereSesion(req, res, next) {
  if (req.session && req.session.usuario && Number.isInteger(req.session.usuario.idPersona)) {
    next();
    return;
  }
  next(crearError.sinSesion());
}

module.exports = { requiereSesion };
