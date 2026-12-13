'use strict';

// Único módulo que lee variables de entorno. Separa valores públicos de secretos.

const entorno = process.env.NODE_ENV || 'development';
const esPrueba = entorno === 'test';

/**
 * Devuelve una variable obligatoria o detiene el arranque sin revelar su valor.
 * @param {string} nombre
 * @returns {string}
 */
function requerida(nombre) {
  const valor = process.env[nombre];
  if (!valor) {
    throw new Error(`Falta la variable de entorno ${nombre}.`);
  }
  return valor;
}

function listaDeOrigenes(texto) {
  return texto
    .split(',')
    .map((origen) => origen.trim())
    .filter((origen) => origen.length > 0);
}

const secretoSesion = requerida('SESSION_SECRET');
if (secretoSesion.length < 32) {
  throw new Error('SESSION_SECRET debe tener al menos 32 caracteres.');
}

const MINUTO = 60 * 1000;
const BASE_DE_PRUEBAS = 'inmobiliaria_test';

const publico = Object.freeze({
  nombreProducto: 'Gestión Inmobiliaria',
  entorno,
  esPrueba,
  puerto: 3000,
  zonaHoraria: 'America/Guayaquil',
  origenesPermitidos: Object.freeze(listaDeOrigenes(process.env.ORIGEN_PERMITIDO || 'http://localhost:8080')),
  httpsActivo: process.env.HTTPS_ACTIVO === 'true',
  limiteCuerpoJson: '100kb',
  sesion: Object.freeze({
    nombreCookie: 'gi_sesion',
    inactividadMs: 120 * MINUTO,
    limpiezaMs: 15 * MINUTO,
  }),
  intentosLogin: Object.freeze({ ventanaMs: 15 * MINUTO, maximoFallidos: 5, maximoPorCuenta: 10, maximoPorIp: 20 }),
  peticionesApi: Object.freeze({ ventanaMs: MINUTO, maximo: 300 }),
  contrasena: Object.freeze({ costoBcrypt: 12, longitudMinima: 12, bytesMaximos: 72 }),
  paginacion: Object.freeze({ tamano: 50 }),
  baseDePruebas: BASE_DE_PRUEBAS,
  rutaEsquema: '/app/db/schema.sql',
  rutaSemilla: '/app/db/seed_sintetico.sql',
});

const secretos = Object.freeze({
  sesion: secretoSesion,
  db: Object.freeze({
    host: process.env.DB_HOST || 'db',
    port: 5432,
    // Rol de privilegios mínimos (db/init/05_rol_aplicacion.sh), nunca el superusuario.
    user: requerida('APP_DB_USER'),
    password: requerida('APP_DB_PASSWORD'),
    database: esPrueba ? BASE_DE_PRUEBAS : requerida('POSTGRES_DB'),
  }),
});

module.exports = { publico, secretos };
