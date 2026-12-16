'use strict';

const express = require('express');
const controlador = require('../controllers/reportes');
const { requiereRol } = require('../middlewares/rol');

/**
 * Rutas de reportes (API-09, en el Incremento 1 solo los movimientos del mes de RF-20). La sesión ya se exigió
 * antes. Los tres roles; el propietario, solo de sus propiedades.
 */
function crearRutasReportes() {
  const rutas = express.Router();
  rutas.get('/', requiereRol('ADMINISTRADOR', 'PROPIETARIO', 'CONTADOR'), controlador.movimientos);
  return rutas;
}

module.exports = { crearRutasReportes };
