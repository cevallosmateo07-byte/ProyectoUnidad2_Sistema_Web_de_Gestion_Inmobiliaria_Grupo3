'use strict';

// Protección CSRF complementaria a SameSite=Strict (SECURITY.md §20.5): toda petición que escribe
// debe traer una cabecera Origin de la lista permitida. Sin Origin, se rechaza (fallar cerrado).

const { publico } = require('../config');
const { crearError } = require('../utils/errores');

const METODOS_SEGUROS = new Set(['GET', 'HEAD', 'OPTIONS']);

function verificarOrigen(req, res, next) {
  if (METODOS_SEGUROS.has(req.method)) {
    next();
    return;
  }
  const origen = req.get('origin');
  if (origen && publico.origenesPermitidos.includes(origen)) {
    next();
    return;
  }
  // El manejador central registra el 403 como error (suele ser un ORIGEN_PERMITIDO mal configurado), con el
  // Origin rechazado (es una cabecera pública).
  const error = crearError.sinPermiso();
  error.registro = { motivo: 'origen', origen: typeof origen === 'string' ? origen.slice(0, 200) : null };
  next(error);
}

module.exports = { verificarOrigen };
