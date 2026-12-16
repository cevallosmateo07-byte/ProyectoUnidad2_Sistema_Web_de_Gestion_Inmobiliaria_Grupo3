'use strict';

// Modelo de egresos (COMP-07; RF-19; tabla `servicio_basico`). SQL parametrizado y columnas explícitas.
// El mes de un egreso es el de su fecha de emisión. La ruta del comprobante nunca sale en las respuestas:
// solo la lee `archivoVisible`; se informa si hay comprobante y su formato.

const { consultar } = require('../utils/db');

const COLUMNAS = `
  s.id_servicio, s.id_propiedad, s.tipo, s.monto, s.fecha_emision, s.fecha_vencimiento, s.estado_pago,
  (s.comprobante IS NOT NULL) AS tiene_comprobante,
  upper(substring(s.comprobante FROM '\\.(pdf|jpg|png)$')) AS formato`;
const MES_DEL_EGRESO = "date_trunc('month', s.fecha_emision::timestamp)";

/**
 * @param {import('pg').PoolClient} cliente
 * @param {{ id_propiedad: number, tipo: string, monto: string, fecha_emision: string, fecha_vencimiento: string,
 *           estado_pago: string, comprobante: string }} datos
 */
async function crear(cliente, datos) {
  const { rows } = await consultar(
    `INSERT INTO servicio_basico AS s (tipo, monto, fecha_emision, fecha_vencimiento, estado_pago, comprobante,
                                       id_propiedad)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING ${COLUMNAS}`,
    [datos.tipo, datos.monto, datos.fecha_emision, datos.fecha_vencimiento, datos.estado_pago, datos.comprobante,
      datos.id_propiedad],
    cliente,
  );
  return rows[0];
}

/**
 * Egresos de una propiedad en un mes (RF-20), por fecha de emisión.
 * @param {number} idPropiedad
 * @param {number} anio
 * @param {number} mes
 */
async function delMes(idPropiedad, anio, mes) {
  const { rows } = await consultar(
    `SELECT ${COLUMNAS}
       FROM servicio_basico s
      WHERE s.id_propiedad = $1
        AND ${MES_DEL_EGRESO} = make_date($2, $3, 1)::timestamp
      ORDER BY s.fecha_emision, s.id_servicio`,
    [idPropiedad, anio, mes],
  );
  return rows;
}

/**
 * Totales de egresos del mes, sumados en la base (RNF-02): todos y solo los pendientes de pago.
 * @param {number} idPropiedad
 * @param {number} anio
 * @param {number} mes
 * @returns {Promise<{ total: string, pendiente: string }>}
 */
async function totalesDelMes(idPropiedad, anio, mes) {
  const { rows } = await consultar(
    `SELECT COALESCE(SUM(s.monto), 0)::numeric(20,2) AS total,
            COALESCE(SUM(s.monto) FILTER (WHERE s.estado_pago = 'PENDIENTE'), 0)::numeric(20,2) AS pendiente
       FROM servicio_basico s
      WHERE s.id_propiedad = $1
        AND ${MES_DEL_EGRESO} = make_date($2, $3, 1)::timestamp`,
    [idPropiedad, anio, mes],
  );
  return rows[0];
}

/**
 * Bloquea un egreso dentro del alcance hasta el fin de la transacción; null si no existe o es de una propiedad ajena.
 * @param {import('pg').PoolClient} cliente
 * @param {number} id
 * @param {number | null} idPropietario
 */
async function bloquear(cliente, id, idPropietario) {
  const { rows } = await consultar(
    `SELECT ${COLUMNAS}
       FROM servicio_basico s
       JOIN propiedades p ON p.id_propiedad = s.id_propiedad
      WHERE s.id_servicio = $1
        AND ($2::int IS NULL OR p.id_propietario = $2)
      FOR UPDATE OF s`,
    [id, idPropietario],
    cliente,
  );
  return rows[0] || null;
}

/**
 * @param {number} id
 * @param {import('pg').PoolClient} [cliente] el de la transacción en curso, si la hay
 */
async function existe(id, cliente) {
  const { rowCount } = await consultar('SELECT 1 FROM servicio_basico WHERE id_servicio = $1', [id], cliente);
  return rowCount > 0;
}

/**
 * @param {import('pg').PoolClient} cliente
 * @param {number} id
 * @param {string} estadoPago
 */
async function cambiarPago(cliente, id, estadoPago) {
  const { rows } = await consultar(
    `UPDATE servicio_basico AS s
        SET estado_pago = $2
      WHERE s.id_servicio = $1
      RETURNING ${COLUMNAS}`,
    [id, estadoPago],
    cliente,
  );
  return rows[0];
}

/**
 * Ruta del comprobante si el egreso está en el alcance; null si no existe o es ajeno.
 * @param {number} id
 * @param {number | null} idPropietario
 * @returns {Promise<{ comprobante: string | null } | null>}
 */
async function archivoVisible(id, idPropietario) {
  const { rows } = await consultar(
    `SELECT s.comprobante
       FROM servicio_basico s
       JOIN propiedades p ON p.id_propiedad = s.id_propiedad
      WHERE s.id_servicio = $1
        AND ($2::int IS NULL OR p.id_propietario = $2)`,
    [id, idPropietario],
  );
  return rows[0] || null;
}

module.exports = { crear, delMes, totalesDelMes, bloquear, existe, cambiarPago, archivoVisible };
