'use strict';

const express = require('express');
const controlador = require('../controllers/ingresos');
const { requiereRol } = require('../middlewares/rol');

/**
 * Rutas de ingresos (API-06). La sesión ya se exigió antes. Los tres roles; el propietario, solo en sus
 * propiedades (lo filtra el SQL).
 */
function crearRutasIngresos() {
  const rutas = express.Router();
  rutas.post('/', requiereRol('ADMINISTRADOR', 'PROPIETARIO', 'CONTADOR'), controlador.registrarIngreso);
  return rutas;
}

module.exports = { crearRutasIngresos };
