'use strict';

// Alcance por dueño (SECURITY.md §20.2): un propietario solo ve sus propiedades.
// Los modelos de los módulos siguientes filtran por `idPropietario` en el propio SQL.

const propiedad = require('../models/propiedad');
const { crearError } = require('../utils/errores');

/**
 * Devuelve el alcance de datos de la sesión: el administrador ve todo; el propietario, solo lo suyo.
 * Los demás roles no tienen alcance sobre propiedades (null = sin acceso).
 * @param {import('express').Request} req
 * @returns {{ todo: true } | { idPropietario: number } | null}
 */
function alcancePropiedades(req) {
  const usuario = req.session && req.session.usuario;
  if (!usuario) return null;
  if (usuario.rol === 'ADMINISTRADOR') return { todo: true };
  if (usuario.rol === 'PROPIETARIO') return { idPropietario: usuario.idPersona };
  return null;
}

/**
 * Alcance para ingresos, egresos y comprobantes (DOMAIN.md §2): el administrador y el contador ven todas las
 * propiedades; el propietario, solo las suyas.
 * @param {import('express').Request} req
 * @returns {{ todo: true } | { idPropietario: number } | null}
 */
function alcanceMovimientos(req) {
  const usuario = req.session && req.session.usuario;
  if (usuario && usuario.rol === 'CONTADOR') return { todo: true };
  return alcancePropiedades(req);
}

/**
 * Propietario por el que se filtra en el SQL: null = sin filtro; 403 si el rol no tiene alcance.
 * @param {{ todo: true } | { idPropietario: number } | null} alcance
 * @returns {number | null}
 */
function propietarioDelAlcance(alcance) {
  if (!alcance) throw crearError.sinPermiso();
  return 'todo' in alcance ? null : alcance.idPropietario;
}

/**
 * Datos mínimos de una propiedad dentro del alcance. 404 si no existe y 403 si es ajena (DADS §7).
 * @param {number} id
 * @param {number | null} idPropietario
 * @param {{ cliente?: import('pg').PoolClient, bloquear?: boolean }} [opciones]
 */
async function propiedadEnAlcance(id, idPropietario, opciones) {
  const encontrada = await propiedad.resumenVisible(id, idPropietario, opciones);
  if (encontrada) return encontrada;
  const cliente = opciones && opciones.cliente;
  throw (await propiedad.existe(id, cliente)) ? crearError.sinPermiso() : crearError.noExiste('La propiedad no existe.');
}

module.exports = { alcancePropiedades, alcanceMovimientos, propietarioDelAlcance, propiedadEnAlcance };
