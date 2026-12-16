'use strict';

const express = require('express');
const controlador = require('../controllers/inventario');
const { requiereRol } = require('../middlewares/rol');

/**
 * Rutas del inventario (API-08). La sesión ya se exigió antes. Solo administrador y propietario:
 * el contador no tiene acceso al inventario (DOMAIN.md §2).
 */
function crearRutasInventario() {
  const rutas = express.Router();
  const gestion = requiereRol('ADMINISTRADOR', 'PROPIETARIO');
  rutas.get('/', gestion, controlador.listar);
  rutas.post('/items', gestion, controlador.crear);
  rutas.patch('/items/:id/estado', gestion, controlador.cambiarEstado);
  return rutas;
}

module.exports = { crearRutasInventario };
