'use strict';

const express = require('express');
const controlador = require('../controllers/usuarios');
const { requiereRol } = require('../middlewares/rol');

/** Rutas de personas y usuarios: solo ADMINISTRADOR (RN-01, RF-34). La sesión ya se exigió antes. */
function crearRutasUsuarios({ almacen }) {
  const rutas = express.Router();
  rutas.use(requiereRol('ADMINISTRADOR'));
  rutas.get('/', controlador.listar);
  rutas.post('/', controlador.crear);
  rutas.put('/:id/contrasena', controlador.crearRestablecer(almacen));
  return rutas;
}

module.exports = { crearRutasUsuarios };
