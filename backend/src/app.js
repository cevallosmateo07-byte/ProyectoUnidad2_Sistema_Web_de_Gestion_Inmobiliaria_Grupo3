'use strict';

// Middlewares y rutas. Orden: cabeceras → límite general → origen → cuerpo → sesión → rutas públicas
// → exigir sesión (todo lo que sigue es privado por defecto) → rutas privadas → 404 → errores.

const express = require('express');
const session = require('express-session');
const createMemoryStore = require('memorystore');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');

const { publico, secretos } = require('./config');
const db = require('./utils/db');
const contrasenas = require('./utils/contrasenas');
const { rutaNoEncontrada, manejadorErrores, registrar } = require('./utils/errores');
const { verificarOrigen } = require('./middlewares/origen');
const { requiereSesion } = require('./middlewares/sesion');
const { crearRutasAuth } = require('./routes/auth');
const { crearRutasUsuarios } = require('./routes/usuarios');
const { crearRutasPropiedades } = require('./routes/propiedades');
const { crearRutasContratos } = require('./routes/contratos');
const { crearRutasNotificaciones } = require('./routes/notificaciones');

const MemoryStore = createMemoryStore(session);

async function salud(req, res) {
  try {
    await db.consultar('SELECT 1');
    res.json({ estado: 'ok' });
  } catch (error) {
    registrar('error', 'Salud: base de datos no disponible', { codigo: error.code });
    res.status(503).json({ estado: 'sin base de datos' });
  }
}

function crearApp() {
  const app = express();
  app.disable('x-powered-by');
  // Una sola capa de proxy (Nginx), que fija X-Forwarded-For.
  app.set('trust proxy', 1);

  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    },
    strictTransportSecurity: publico.httpsActivo,
  }));

  // Uso interno (healthcheck del contenedor). Está fuera de /api: Nginx solo reenvía /api/, así que no se expone.
  app.get('/salud', salud);

  // Las respuestas de la API son privadas: ni el navegador ni un proxy las guardan.
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.use('/api', rateLimit({
    windowMs: publico.peticionesApi.ventanaMs,
    limit: publico.peticionesApi.maximo,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ error: 'Demasiadas solicitudes. Espera un momento.' }),
  }));
  app.use('/api', verificarOrigen);
  app.use(express.json({ limit: publico.limiteCuerpoJson }));

  const almacen = new MemoryStore({ checkPeriod: publico.sesion.limpiezaMs });
  app.use('/api', session({
    name: publico.sesion.nombreCookie,
    secret: secretos.sesion,
    store: almacen,
    resave: false,
    saveUninitialized: false,
    rolling: true, // la caducidad cuenta desde la última petición (inactividad)
    cookie: {
      httpOnly: true,
      sameSite: 'strict',
      secure: publico.httpsActivo,
      maxAge: publico.sesion.inactividadMs,
      path: '/',
    },
  }));

  app.use('/api/auth', crearRutasAuth());

  app.use('/api', requiereSesion);
  app.use('/api/usuarios', crearRutasUsuarios({ almacen }));
  app.use('/api/propiedades', crearRutasPropiedades());
  app.use('/api/contratos', crearRutasContratos());
  app.use('/api/notificaciones', crearRutasNotificaciones());

  app.use(rutaNoEncontrada);
  app.use(manejadorErrores);

  contrasenas.precalentar();
  return { app, almacen };
}

module.exports = { crearApp };
