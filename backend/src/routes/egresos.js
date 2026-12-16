'use strict';

const express = require('express');
const controlador = require('../controllers/egresos');
const { requiereRol } = require('../middlewares/rol');
const { recibirComprobante } = require('../utils/archivos');

/**
 * Rutas de egresos (API-07 y CR-13 propuesto). La sesión ya se exigió antes. Los tres roles; el propietario,
 * solo en sus propiedades (lo filtra el SQL). El rol y el límite de subidas se comprueban antes de leer el archivo.
 * @param {{ limiteSubidas: import('express').RequestHandler }} opciones límite compartido con los contratos
 */
function crearRutasEgresos({ limiteSubidas }) {
  const rutas = express.Router();
  const movimientos = requiereRol('ADMINISTRADOR', 'PROPIETARIO', 'CONTADOR');
  rutas.post('/', movimientos, limiteSubidas, recibirComprobante, controlador.registrarEgreso);
  rutas.patch('/:id/pago', movimientos, controlador.cambiarPago);
  rutas.get('/:id/comprobante', movimientos, controlador.comprobante);
  return rutas;
}

module.exports = { crearRutasEgresos };
