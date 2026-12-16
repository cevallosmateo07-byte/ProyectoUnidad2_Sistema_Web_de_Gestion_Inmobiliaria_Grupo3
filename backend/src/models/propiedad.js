'use strict';

// Modelo de propiedades (COMP-03). SQL parametrizado y columnas explícitas; nunca conoce req ni res.
// Alcance: `idPropietario` null = sin filtro (administrador); un número = solo las de ese propietario,
// filtrado en el propio SQL (SECURITY.md §20.2).

const { consultar } = require('../utils/db');

const COLUMNAS_DETALLE = `
  p.id_propiedad, p.nombre, p.ubicacion, p.costo_total, p.metros_cuadrados, p.caracteristicas,
  p.amoblada, p.anio_adquisicion, p.modalidad, p.id_tipo_propiedad, t.nombre AS tipo,
  p.id_propietario, dueno.nombre AS propietario`;

const DESDE_DETALLE = `
  FROM propiedades p
  JOIN tipo_propiedad t ON t.id_tipo_propiedad = p.id_tipo_propiedad
  JOIN persona dueno ON dueno.id_persona = p.id_propietario`;

/**
 * Listado con datos generales (administrador o propietario).
 * @param {{ idPropietario: number | null, limite: number, desplazamiento: number }} opciones
 */
async function listar({ idPropietario, limite, desplazamiento }) {
  const { rows } = await consultar(
    `SELECT p.id_propiedad, p.nombre, p.ubicacion, p.modalidad, p.amoblada, t.nombre AS tipo,
            p.id_propietario, dueno.nombre AS propietario
       ${DESDE_DETALLE}
      WHERE $3::int IS NULL OR p.id_propietario = $3
      ORDER BY p.nombre, p.id_propiedad
      LIMIT $1 OFFSET $2`,
    [limite, desplazamiento, idPropietario],
  );
  return rows;
}

/**
 * Solo el nombre de cada propiedad (contador: elige la propiedad sin ver sus datos generales).
 * @param {{ limite: number, desplazamiento: number }} opciones
 */
async function listarNombres({ limite, desplazamiento }) {
  const { rows } = await consultar(
    `SELECT id_propiedad, nombre
       FROM propiedades
      ORDER BY nombre, id_propiedad
      LIMIT $1 OFFSET $2`,
    [limite, desplazamiento],
  );
  return rows;
}

/**
 * Detalle de una propiedad dentro del alcance; null si no existe o es ajena.
 * @param {number} id
 * @param {number | null} idPropietario
 */
async function buscarVisible(id, idPropietario) {
  const { rows } = await consultar(
    `SELECT ${COLUMNAS_DETALLE}
       ${DESDE_DETALLE}
      WHERE p.id_propiedad = $1
        AND ($2::int IS NULL OR p.id_propietario = $2)`,
    [id, idPropietario],
  );
  return rows[0] || null;
}

/**
 * Datos mínimos de una propiedad dentro del alcance (inventario, ingresos y egresos); null si no existe o es ajena.
 * Con `bloquear`, la fila queda bloqueada hasta el fin de la transacción: las escrituras sobre la misma
 * propiedad se hacen una tras otra (SECURITY.md §16). `FOR NO KEY UPDATE` no frena los INSERT que solo
 * comprueban la clave foránea (inventario, contratos).
 * @param {number} id
 * @param {number | null} idPropietario
 * @param {{ cliente?: import('pg').PoolClient, bloquear?: boolean }} [opciones]
 * @returns {Promise<{ id_propiedad: number, nombre: string, modalidad: string, amoblada: boolean } | null>}
 */
async function resumenVisible(id, idPropietario, { cliente, bloquear = false } = {}) {
  const { rows } = await consultar(
    `SELECT id_propiedad, nombre, modalidad, amoblada
       FROM propiedades
      WHERE id_propiedad = $1
        AND ($2::int IS NULL OR id_propietario = $2)
      ${bloquear ? 'FOR NO KEY UPDATE' : ''}`,
    [id, idPropietario],
    cliente,
  );
  return rows[0] || null;
}

/**
 * Solo dice si el identificador existe (para distinguir 403 de 404, DADS §7). No devuelve datos.
 * Dentro de una transacción, usa su `cliente` (no pide otra conexión al pool mientras tiene un bloqueo).
 * @param {number} id
 * @param {import('pg').PoolClient} [cliente]
 */
async function existe(id, cliente) {
  const { rowCount } = await consultar('SELECT 1 FROM propiedades WHERE id_propiedad = $1', [id], cliente);
  return rowCount > 0;
}

/**
 * @typedef {object} DatosPropiedad
 * @property {string} nombre
 * @property {number} id_tipo_propiedad
 * @property {string} ubicacion
 * @property {string} metros_cuadrados
 * @property {string} costo_total
 * @property {number} anio_adquisicion
 * @property {string} modalidad
 * @property {boolean} amoblada
 * @property {string | null} caracteristicas
 */

/**
 * @param {DatosPropiedad} datos
 * @param {number} idPropietario fijado por el servidor
 * @returns {Promise<number>} id_propiedad
 */
async function crear(datos, idPropietario) {
  const { rows } = await consultar(
    `INSERT INTO propiedades (nombre, id_tipo_propiedad, ubicacion, metros_cuadrados, costo_total,
                              anio_adquisicion, modalidad, amoblada, caracteristicas, id_propietario)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING id_propiedad`,
    [datos.nombre, datos.id_tipo_propiedad, datos.ubicacion, datos.metros_cuadrados, datos.costo_total,
      datos.anio_adquisicion, datos.modalidad, datos.amoblada, datos.caracteristicas, idPropietario],
  );
  return rows[0].id_propiedad;
}

/**
 * Actualiza una propiedad dentro del alcance. `nuevoPropietario` null conserva el dueño actual
 * (solo el administrador lo cambia).
 * @param {number} id
 * @param {DatosPropiedad} datos
 * @param {{ idPropietario: number | null, nuevoPropietario: number | null }} opciones
 * @returns {Promise<boolean>} si se actualizó
 */
async function actualizar(id, datos, { idPropietario, nuevoPropietario }) {
  const { rowCount } = await consultar(
    `UPDATE propiedades
        SET nombre = $3, id_tipo_propiedad = $4, ubicacion = $5, metros_cuadrados = $6, costo_total = $7,
            anio_adquisicion = $8, modalidad = $9, amoblada = $10, caracteristicas = $11,
            id_propietario = COALESCE($12, id_propietario)
      WHERE id_propiedad = $1
        AND ($2::int IS NULL OR id_propietario = $2)`,
    [id, idPropietario, datos.nombre, datos.id_tipo_propiedad, datos.ubicacion, datos.metros_cuadrados,
      datos.costo_total, datos.anio_adquisicion, datos.modalidad, datos.amoblada, datos.caracteristicas,
      nuevoPropietario],
  );
  return rowCount === 1;
}

/** Catálogo de tipos de propiedad (CR-12 propuesto). */
async function listarTipos() {
  const { rows } = await consultar(
    'SELECT id_tipo_propiedad, nombre FROM tipo_propiedad ORDER BY nombre',
  );
  return rows;
}

/** @param {number} id */
async function existeTipo(id) {
  const { rowCount } = await consultar('SELECT 1 FROM tipo_propiedad WHERE id_tipo_propiedad = $1', [id]);
  return rowCount > 0;
}

/** @param {number} idPersona */
async function existePropietario(idPersona) {
  const { rowCount } = await consultar('SELECT 1 FROM propietario WHERE id_persona = $1', [idPersona]);
  return rowCount > 0;
}

module.exports = {
  listar,
  listarNombres,
  buscarVisible,
  resumenVisible,
  existe,
  crear,
  actualizar,
  listarTipos,
  existeTipo,
  existePropietario,
};
