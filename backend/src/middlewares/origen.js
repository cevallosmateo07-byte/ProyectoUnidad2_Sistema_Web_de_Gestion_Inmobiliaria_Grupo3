'use strict';

// Protección CSRF complementaria a SameSite=Strict (SECURITY.md §20.5): toda petición que escribe
// debe traer una cabecera Origin de la lista permitida. Sin Origin, se rechaza (fallar cerrado).

const { publico } = require('../config');
const { crearError, registrar } = require('../utils/errores');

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
  // Se registra para diagnosticar un ORIGEN_PERMITIDO mal configurado (el Origin es una cabecera pública).
  registrar('error', 'Escritura rechazada por origen', {
    metodo: req.method,
    ruta: req.path,
    origen: typeof origen === 'string' ? origen.slice(0, 200) : null,
  });
  next(crearError.sinPermiso());
}

module.exports = { verificarOrigen };
