'use strict';

const express = require('express');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { publico } = require('../config');
const controlador = require('../controllers/auth');
const { requiereSesion } = require('../middlewares/sesion');

const MENSAJE_LIMITE = 'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.';

/** Usuario normalizado (minúsculas, sin espacios, con tope). Se lee del cuerpo sin validar. */
function usuarioIntento(req) {
  return req.body && typeof req.body.usuario === 'string'
    ? req.body.usuario.trim().toLowerCase().slice(0, 40)
    : '';
}

function ipIntento(req) {
  return ipKeyGenerator(req.ip || '');
}

/**
 * Crea un limitador de intentos fallidos de inicio de sesión.
 * Solo cuenta como fallo una respuesta 401 (credenciales incorrectas): ni los 400 de
 * validación ni los 429 de otro limitador consumen intentos.
 */
function limitador(maximo, clave) {
  return rateLimit({
    windowMs: publico.intentosLogin.ventanaMs,
    limit: maximo,
    skipSuccessfulRequests: true,
    requestWasSuccessful: (req, res) => res.statusCode !== 401,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: clave,
    handler: (req, res) => res.status(429).json({ error: MENSAJE_LIMITE }),
  });
}

function crearRutasAuth() {
  const rutas = express.Router();
  const { maximoFallidos, maximoPorCuenta, maximoPorIp } = publico.intentosLogin;

  // Límites nuevos por cada aplicación creada (las pruebas crean una por archivo).
  // Del más específico al más general: un intento bloqueado no llega a los siguientes.
  const limitesLogin = [
    limitador(maximoFallidos, (req) => `${ipIntento(req)}|${usuarioIntento(req)}`),
    limitador(maximoPorCuenta, (req) => `cuenta|${usuarioIntento(req)}`),
    limitador(maximoPorIp, (req) => `ip|${ipIntento(req)}`),
  ];

  rutas.post('/login', ...limitesLogin, controlador.iniciarSesion);
  rutas.post('/logout', requiereSesion, controlador.cerrarSesion);
  rutas.get('/sesion', requiereSesion, controlador.sesionActual);
  return rutas;
}

module.exports = { crearRutasAuth, MENSAJE_LIMITE };
