'use strict';

// Modelo del reporte mensual (COMP-07; RF-17, RF-18; RN-12). Un reporte por propiedad y mes: su `fecha` define
// el mes (índice único `ux_reporte_mes`). SQL parametrizado; los importes salen como texto NUMERIC (RNF-02).

const { consultar } = require('../utils/db');

const COLUMNAS = 'id_reporte, id_propiedad, fecha, ingreso, reservas, noches_ocupadas, noches_libres';
// Mismo cálculo que el índice único, para que la búsqueda del mes lo aproveche.
const MES_DEL_REPORTE = "date_trunc('month', fecha::timestamp)";

/**
 * ¿El mes de `fecha` está cerrado para la propiedad? (RNF-03: `estado_cierre` del reporte de ese mes).
 * `FOR SHARE` bloquea el reporte del mes (cerrado o no) hasta el fin de la transacción: un cierre simultáneo,
 * que actualiza esa fila, espera a que termine la escritura en curso; o la escritura ve el cierre y responde 409.
 * @param {import('pg').PoolClient} cliente
 * @param {number} idPropiedad
 * @param {string} fecha AAAA-MM-DD de cualquier día del mes
 */
async function mesCerrado(cliente, idPropiedad, fecha) {
  const { rows } = await consultar(
    `SELECT estado_cierre
       FROM reporte
      WHERE id_propiedad = $1
        AND ${MES_DEL_REPORTE} = date_trunc('month', $2::date::timestamp)
      FOR SHARE`,
    [idPropiedad, fecha],
    cliente,
  );
  return rows.some((fila) => fila.estado_cierre);
}

/**
 * Reporte del mes de `fecha`, bloqueado hasta el fin de la transacción; null si aún no hay.
 * @param {import('pg').PoolClient} cliente
 * @param {number} idPropiedad
 * @param {string} fecha
 */
async function bloquearDelMes(cliente, idPropiedad, fecha) {
  const { rows } = await consultar(
    `SELECT ${COLUMNAS}, estado_cierre
       FROM reporte
      WHERE id_propiedad = $1
        AND ${MES_DEL_REPORTE} = date_trunc('month', $2::date::timestamp)
      FOR UPDATE`,
    [idPropiedad, fecha],
    cliente,
  );
  return rows[0] || null;
}

/**
 * @typedef {object} DatosIngreso
 * @property {number} id_propiedad
 * @property {string} fecha
 * @property {string} ingreso
 * @property {number | null} reservas
 * @property {number | null} noches_ocupadas
 * @property {number | null} noches_libres
 */

/**
 * @param {import('pg').PoolClient} cliente
 * @param {DatosIngreso} datos
 */
async function crear(cliente, datos) {
  const { rows } = await consultar(
    `INSERT INTO reporte (fecha, ingreso, reservas, noches_ocupadas, noches_libres, id_propiedad)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING ${COLUMNAS}`,
    [datos.fecha, datos.ingreso, datos.reservas, datos.noches_ocupadas, datos.noches_libres, datos.id_propiedad],
    cliente,
  );
  return rows[0];
}

/**
 * Corrige el ingreso de un mes abierto. La condición `NOT estado_cierre` repite en la base la regla del mes cerrado.
 * @param {import('pg').PoolClient} cliente
 * @param {number} idReporte
 * @param {DatosIngreso} datos
 */
async function corregir(cliente, idReporte, datos) {
  const { rows } = await consultar(
    `UPDATE reporte
        SET fecha = $2, ingreso = $3, reservas = $4, noches_ocupadas = $5, noches_libres = $6
      WHERE id_reporte = $1 AND NOT estado_cierre
      RETURNING ${COLUMNAS}`,
    [idReporte, datos.fecha, datos.ingreso, datos.reservas, datos.noches_ocupadas, datos.noches_libres],
    cliente,
  );
  return rows[0] || null;
}

/**
 * Reporte de una propiedad en un mes (movimientos, RF-20); null si no hay.
 * @param {number} idPropiedad
 * @param {number} anio
 * @param {number} mes 1 a 12
 */
async function delMes(idPropiedad, anio, mes) {
  const { rows } = await consultar(
    `SELECT ${COLUMNAS}, estado_cierre
       FROM reporte
      WHERE id_propiedad = $1
        AND ${MES_DEL_REPORTE} = make_date($2, $3, 1)::timestamp`,
    [idPropiedad, anio, mes],
  );
  return rows[0] || null;
}

module.exports = { mesCerrado, bloquearDelMes, crear, corregir, delMes };
