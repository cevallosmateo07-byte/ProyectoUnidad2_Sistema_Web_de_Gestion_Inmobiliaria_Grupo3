'use strict';

// Hash de contraseñas con bcryptjs (RNF-12, ADR-05; SECURITY.md §20.3). Nunca criptografía propia.

const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { publico } = require('../config');

let hashFicticio = null;

/** @param {string} contrasena */
function generarHash(contrasena) {
  return bcrypt.hash(contrasena, publico.contrasena.costoBcrypt);
}

/**
 * Compara contra el hash guardado o, si el usuario no existe, contra un hash ficticio del mismo costo,
 * para que el tiempo de respuesta no revele qué usuarios existen.
 * @param {string} contrasena
 * @param {string | null} hashGuardado
 */
async function verificar(contrasena, hashGuardado) {
  if (!hashFicticio) hashFicticio = generarHash(crypto.randomBytes(24).toString('hex'));
  const hash = hashGuardado || (await hashFicticio);
  const coincide = await bcrypt.compare(contrasena, hash);
  return Boolean(hashGuardado) && coincide;
}

/** Prepara el hash ficticio al arrancar para que el primer intento no sea más lento. */
function precalentar() {
  if (!hashFicticio) hashFicticio = generarHash(crypto.randomBytes(24).toString('hex'));
  return hashFicticio;
}

module.exports = { generarHash, verificar, precalentar };
