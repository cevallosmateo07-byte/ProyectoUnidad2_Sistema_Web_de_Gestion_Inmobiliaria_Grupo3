'use strict';

// Modelo del inventario (COMP-05; RF-13 a RF-15). SQL parametrizado y columnas explícitas; nunca conoce req ni res.
// Los importes salen de PostgreSQL como texto NUMERIC: se suman en la base, sin coma flotante (RNF-02).

const { consultar } = require('../utils/db');

const COLUMNAS = `
  i.id_objetos, i.descripcion, i.categoria, i.cantidad, i.precio_unitario, i.estado, i.fecha, i.observaciones,
  i.id_propiedad`;

/**
 * Ítems de una propiedad: los activos primero y los dados de baja al final.
 * El llamador ya comprobó que la propiedad está en el alcance del usuario.
 * @param {number} idPropiedad
 */
async function listar(idPropiedad) {
  const { rows } = await consultar(
    `SELECT ${COLUMNAS}
       FROM objetos_inventario i
      WHERE i.id_propiedad = $1
      ORDER BY (i.estado = 'DADO_DE_BAJA'), i.descripcion, i.id_objetos`,
    [idPropiedad],
  );
  return rows;
}

/**
 * Valor del equipamiento activo (RF-14): Σ cantidad × precio unitario de los ítems no dados de baja.
 * @param {number} idPropiedad
 * @param {import('pg').PoolClient} [cliente]
 * @returns {Promise<string>} importe con 2 decimales
 */
async function valorActivo(idPropiedad, cliente) {
  const { rows } = await consultar(
    `SELECT COALESCE(SUM(cantidad * precio_unitario), 0)::numeric(20,2) AS valor
       FROM objetos_inventario
      WHERE id_propiedad = $1 AND estado <> 'DADO_DE_BAJA'`,
    [idPropiedad],
    cliente,
  );
  return rows[0].valor;
}

/**
 * @param {{ id_propiedad: number, descripcion: string, categoria: string, cantidad: number,
 *           precio_unitario: string, estado: string, fecha: string, observaciones: string | null }} datos
 * @param {import('pg').PoolClient} [cliente]
 */
async function crear(datos, cliente) {
  const { rows } = await consultar(
    `INSERT INTO objetos_inventario AS i (descripcion, categoria, cantidad, precio_unitario, estado, fecha,
                                          observaciones, id_propiedad)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING ${COLUMNAS}`,
    [datos.descripcion, datos.categoria, datos.cantidad, datos.precio_unitario, datos.estado, datos.fecha,
      datos.observaciones, datos.id_propiedad],
    cliente,
  );
  return rows[0];
}

/**
 * Bloquea un ítem dentro del alcance hasta el fin de la transacción; null si no existe o es de una propiedad ajena.
 * @param {import('pg').PoolClient} cliente
 * @param {number} id
 * @param {number | null} idPropietario
 */
async function bloquear(cliente, id, idPropietario) {
  const { rows } = await consultar(
    `SELECT ${COLUMNAS}
       FROM objetos_inventario i
       JOIN propiedades p ON p.id_propiedad = i.id_propiedad
      WHERE i.id_objetos = $1
        AND ($2::int IS NULL OR p.id_propietario = $2)
      FOR UPDATE OF i`,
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
  const { rowCount } = await consultar('SELECT 1 FROM objetos_inventario WHERE id_objetos = $1', [id], cliente);
  return rowCount > 0;
}

/**
 * Cambia el estado (RF-15): la fecha y las observaciones se reemplazan con las del cambio.
 * @param {import('pg').PoolClient} cliente
 * @param {number} id
 * @param {{ estado: string, fecha: string, observaciones: string | null }} cambio
 */
async function cambiarEstado(cliente, id, { estado, fecha, observaciones }) {
  const { rows } = await consultar(
    `UPDATE objetos_inventario AS i
        SET estado = $2, fecha = $3, observaciones = $4
      WHERE i.id_objetos = $1
      RETURNING ${COLUMNAS}`,
    [id, estado, fecha, observaciones],
    cliente,
  );
  return rows[0];
}

module.exports = { listar, valorActivo, crear, bloquear, existe, cambiarEstado };
