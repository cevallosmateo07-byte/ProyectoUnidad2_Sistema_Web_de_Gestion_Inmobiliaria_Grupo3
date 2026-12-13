'use strict';

// Única fuente de la fecha de hoy. El reloj se puede fijar en las pruebas (estados y avisos de contratos).

const { publico } = require('../config');

/** @type {() => Date} */
let reloj = () => new Date();

const formatoISO = new Intl.DateTimeFormat('en-CA', {
  timeZone: publico.zonaHoraria,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** @returns {Date} */
function ahora() {
  return reloj();
}

/** Fecha de hoy en la zona horaria del negocio, como `AAAA-MM-DD`. */
function hoyISO() {
  return formatoISO.format(reloj());
}

/**
 * Solo para pruebas: fija el reloj.
 * @param {() => Date} nuevoReloj
 */
function fijarReloj(nuevoReloj) {
  if (!publico.esPrueba) throw new Error('El reloj solo se puede fijar en pruebas.');
  reloj = nuevoReloj;
}

function restaurarReloj() {
  reloj = () => new Date();
}

module.exports = { ahora, hoyISO, fijarReloj, restaurarReloj };
