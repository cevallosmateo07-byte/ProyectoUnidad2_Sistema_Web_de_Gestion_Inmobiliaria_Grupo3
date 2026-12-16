'use strict';

const express = require('express');
const controlador = require('../controllers/propiedades');
const { requiereRol } = require('../middlewares/rol');

/**
 * Rutas de propiedades (API-02, sin visitas). La sesión ya se exigió antes.
 * El listado admite a los tres roles (el contador solo recibe nombres); el resto, administrador y propietario.
 */
function crearRutasPropiedades() {
  const rutas = express.Router();
  const gestion = requiereRol('ADMINISTRADOR', 'PROPIETARIO');
  rutas.get('/', requiereRol('ADMINISTRADOR', 'PROPIETARIO', 'CONTADOR'), controlador.listar);
  rutas.get('/tipos', gestion, controlador.tipos);
  rutas.post('/', gestion, controlador.crear);
  rutas.get('/:id', gestion, controlador.detalle);
  rutas.put('/:id', gestion, controlador.actualizar);
  return rutas;
}

module.exports = { crearRutasPropiedades };
