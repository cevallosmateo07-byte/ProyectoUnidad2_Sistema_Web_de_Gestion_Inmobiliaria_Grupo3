'use strict';

const express = require('express');
const controlador = require('../controllers/contratos');
const { requiereRol } = require('../middlewares/rol');
const { recibirPdf } = require('../utils/archivos');

/**
 * Rutas de contratos (API-03, API-04). La sesión ya se exigió antes. Registrar, listar y terminar son solo del
 * administrador; el rol y el límite de subidas se comprueban antes de leer el archivo, para no procesar subidas
 * de quien no puede.
 * @param {{ limiteSubidas: import('express').RequestHandler }} opciones límite compartido con los comprobantes
 */
function crearRutasContratos({ limiteSubidas }) {
  const rutas = express.Router();
  const soloAdministrador = requiereRol('ADMINISTRADOR');
  rutas.get('/', soloAdministrador, controlador.listar);
  rutas.post('/', soloAdministrador, limiteSubidas, recibirPdf, controlador.registrarContrato);
  rutas.patch('/:id/terminar', soloAdministrador, controlador.terminar);
  // API-04: el propietario también abre el PDF, pero solo de los contratos de sus propiedades (lo filtra el SQL).
  rutas.get('/:id/pdf', requiereRol('ADMINISTRADOR', 'PROPIETARIO'), controlador.pdf);
  return rutas;
}

module.exports = { crearRutasContratos };
