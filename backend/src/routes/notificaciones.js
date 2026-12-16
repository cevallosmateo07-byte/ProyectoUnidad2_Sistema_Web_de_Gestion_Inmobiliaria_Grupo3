'use strict';

const express = require('express');
const controlador = require('../controllers/notificaciones');
const { requiereRol } = require('../middlewares/rol');

/** Rutas de notificaciones (API-12). La sesión ya se exigió antes; el alcance lo aplica el controlador. */
function crearRutasNotificaciones() {
  const rutas = express.Router();
  rutas.get('/', requiereRol('ADMINISTRADOR', 'PROPIETARIO', 'CONTADOR'), controlador.listar);
  return rutas;
}

module.exports = { crearRutasNotificaciones };
