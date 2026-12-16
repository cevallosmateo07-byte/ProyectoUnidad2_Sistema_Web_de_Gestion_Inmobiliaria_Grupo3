'use strict';

// Único módulo que lee variables de entorno. Separa valores públicos de secretos.

const os = require('node:os');
const path = require('node:path');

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
const MEGABYTE = 1024 * 1024;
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
  // Subidas por persona (contratos y comprobantes juntos); cuenta cada intento, también los rechazados.
  subidas: Object.freeze({ ventanaMs: 15 * MINUTO, maximo: 20 }),
  contrasena: Object.freeze({ costoBcrypt: 12, longitudMinima: 12, bytesMaximos: 72 }),
  paginacion: Object.freeze({ tamano: 50 }),
  // Archivos subidos (SECURITY.md §20.6, RNF-06): volumen fuera de toda raíz pública. Las pruebas usan una
  // carpeta temporal para no tocar el volumen real del contenedor.
  archivos: Object.freeze({
    directorio: esPrueba ? path.join(os.tmpdir(), 'gi-archivos-prueba') : '/app/archivos',
    carpetaContratos: 'contratos',
    carpetaComprobantes: 'comprobantes',
    tamanoMaximoPdf: 10 * MEGABYTE,
    tamanoMaximoComprobante: 10 * MEGABYTE,
  }),
  // Avisos de vencimiento (RF-11, RN-15): siete días antes. La tarea revisa cada hora y envía una sola vez
  // por contrato mientras la API siga encendida (registro en memoria; riesgo aceptado en DECISIONS).
  avisos: Object.freeze({ diasAntes: 7, intervaloMs: 60 * MINUTO, primeraRevisionMs: 30 * 1000 }),
  correo: Object.freeze({ smtpActivo: Boolean(process.env.SMTP_HOST) && !esPrueba }),
  baseDePruebas: BASE_DE_PRUEBAS,
  rutaEsquema: '/app/db/schema.sql',
  rutaSemilla: '/app/db/seed_sintetico.sql',
});

/**
 * SMTP solo si se configura SMTP_HOST (fuera de pruebas); entonces el resto es obligatorio y se exige TLS.
 * Sin SMTP_HOST, los correos van al registro interno (desarrollo).
 */
function configuracionSmtp() {
  if (!process.env.SMTP_HOST || esPrueba) return null;
  const puerto = Number(process.env.SMTP_PUERTO || 587);
  if (!Number.isInteger(puerto) || puerto < 1 || puerto > 65535) throw new Error('SMTP_PUERTO no es válido.');
  return Object.freeze({
    host: process.env.SMTP_HOST,
    puerto,
    usuario: requerida('SMTP_USUARIO'),
    contrasena: requerida('SMTP_CONTRASENA'),
    remitente: requerida('SMTP_REMITENTE'),
  });
}

const secretos = Object.freeze({
  sesion: secretoSesion,
  smtp: configuracionSmtp(),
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
