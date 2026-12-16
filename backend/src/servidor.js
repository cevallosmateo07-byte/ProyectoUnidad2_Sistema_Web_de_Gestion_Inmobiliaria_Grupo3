'use strict';

const { publico } = require('./config');
const { crearApp } = require('./app');
const db = require('./utils/db');
const { registrar } = require('./utils/errores');
const { iniciarAvisosProgramados } = require('./utils/avisos');
const correo = require('./utils/correo');

const { app } = crearApp();

const servidor = app.listen(publico.puerto, (error) => {
  if (error) {
    registrar('error', 'No se pudo abrir el puerto de la API', { puerto: publico.puerto, codigo: error.code });
    process.exit(1);
  }
  registrar('info', 'API en marcha', { puerto: publico.puerto, entorno: publico.entorno, correo: correo.modo() });
  iniciarAvisosProgramados();
});

function detener(senal) {
  registrar('info', 'Deteniendo la API', { senal });
  servidor.close(() => {
    db.cerrar().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGTERM', () => detener('SIGTERM'));
process.on('SIGINT', () => detener('SIGINT'));
