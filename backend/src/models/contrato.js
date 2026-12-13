'use strict';

// Modelo de contratos (COMP-04). SQL parametrizado y columnas explícitas; nunca conoce req ni res.
// El estado se calcula por fechas con el fragmento de utils/contratos.js (la columna solo cuenta para TERMINADO).
// La ruta del archivo (`archivo_pdf`) nunca sale en las columnas de respuesta: solo la lee `archivoVisible`.

const { consultar } = require('../utils/db');
const { sqlEstado } = require('../utils/contratos');

const COLUMNAS = `
  c.id_contrato, c.id_propiedad, c.fecha_firma, c.fecha_inicio, c.fecha_vencimiento,
  c.canon_mensual, c.garantia, c.porcentaje_comision, t.nombre AS tipo,
  COALESCE(inq.nombre, adm.nombre) AS parte,
  c.id_inquilino, c.id_administrador`;

const DESDE = `
  FROM contratos c
  JOIN tipo_contrato t ON t.id_tipo_contrato = c.id_tipo_contrato
  LEFT JOIN persona inq ON inq.id_persona = c.id_inquilino
  LEFT JOIN persona adm ON adm.id_persona = c.id_administrador`;

/**
 * Contratos de una propiedad, del más reciente al más antiguo (historial, RNF-14).
 * El llamador ya comprobó que la propiedad está en el alcance del usuario.
 * @param {number} idPropiedad
 * @param {string} hoy AAAA-MM-DD
 * @param {import('pg').PoolClient} [cliente]
 */
async function listarPorPropiedad(idPropiedad, hoy, cliente) {
  const { rows } = await consultar(
    `SELECT ${COLUMNAS}, ${sqlEstado('c', '$2')} AS estado
       ${DESDE}
      WHERE c.id_propiedad = $1
      ORDER BY c.fecha_inicio DESC, c.id_contrato DESC`,
    [idPropiedad, hoy],
    cliente,
  );
  return rows;
}

/**
 * Lista principal de contratos por estado (por defecto, solo vigentes: RNF-14). Solo administrador.
 * @param {{ estado: string, hoy: string, limite: number, desplazamiento: number }} opciones
 */
async function listar({ estado, hoy, limite, desplazamiento }) {
  const { rows } = await consultar(
    `SELECT ${COLUMNAS}, ${sqlEstado('c', '$4')} AS estado, p.nombre AS propiedad
       ${DESDE}
       JOIN propiedades p ON p.id_propiedad = c.id_propiedad
      WHERE ${sqlEstado('c', '$4')} = $3
      ORDER BY c.fecha_vencimiento, c.id_contrato
      LIMIT $1 OFFSET $2`,
    [limite, desplazamiento, estado, hoy],
  );
  return rows;
}

/**
 * Un contrato con su estado y el nombre de la propiedad (respuestas del administrador).
 * @param {number} id
 * @param {string} hoy
 * @param {import('pg').PoolClient} [cliente]
 */
async function buscar(id, hoy, cliente) {
  const { rows } = await consultar(
    `SELECT ${COLUMNAS}, ${sqlEstado('c', '$2')} AS estado, p.nombre AS propiedad
       ${DESDE}
       JOIN propiedades p ON p.id_propiedad = c.id_propiedad
      WHERE c.id_contrato = $1`,
    [id, hoy],
    cliente,
  );
  return rows[0] || null;
}

/**
 * Bloquea la propiedad durante la transacción: dos registros simultáneos sobre la misma propiedad
 * se hacen uno tras otro (sin superposiciones por carrera, SECURITY.md §16).
 * @param {import('pg').PoolClient} cliente
 * @param {number} idPropiedad
 */
async function bloquearPropiedad(cliente, idPropiedad) {
  const { rows } = await consultar(
    'SELECT id_propiedad, modalidad FROM propiedades WHERE id_propiedad = $1 FOR UPDATE',
    [idPropiedad],
    cliente,
  );
  return rows[0] || null;
}

/** @param {string} nombre nombre en `tipo_contrato` */
async function idTipoContrato(nombre, cliente) {
  const { rows } = await consultar('SELECT id_tipo_contrato FROM tipo_contrato WHERE nombre = $1', [nombre], cliente);
  return rows[0] ? rows[0].id_tipo_contrato : null;
}

/** Inquilino con su correo (RF-08 exige nombre y correo), o null si no es inquilino. */
async function buscarInquilino(idPersona, cliente) {
  const { rows } = await consultar(
    `SELECT p.id_persona, p.nombre, p.correo
       FROM inquilino i
       JOIN persona p ON p.id_persona = i.id_persona
      WHERE i.id_persona = $1`,
    [idPersona],
    cliente,
  );
  return rows[0] || null;
}

/** @param {number} idPersona */
async function existeAdministradorExterno(idPersona, cliente) {
  const { rowCount } = await consultar(
    'SELECT 1 FROM administrador_externo WHERE id_persona = $1',
    [idPersona],
    cliente,
  );
  return rowCount > 0;
}

/**
 * @param {import('pg').PoolClient} cliente
 * @param {{ fecha_firma: string, fecha_inicio: string, fecha_vencimiento: string, garantia: string | null,
 *           canon_mensual: string | null, porcentaje_comision: string | null, estado: string, archivo_pdf: string,
 *           id_propiedad: number, id_tipo_contrato: number, id_inquilino: number | null,
 *           id_administrador: number | null }} datos
 * @returns {Promise<number>}
 */
async function crear(cliente, datos) {
  const { rows } = await consultar(
    `INSERT INTO contratos (fecha_firma, fecha_inicio, fecha_vencimiento, garantia, canon_mensual,
                            porcentaje_comision, estado, archivo_pdf, id_propiedad, id_tipo_contrato,
                            id_inquilino, id_administrador)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     RETURNING id_contrato`,
    [datos.fecha_firma, datos.fecha_inicio, datos.fecha_vencimiento, datos.garantia, datos.canon_mensual,
      datos.porcentaje_comision, datos.estado, datos.archivo_pdf, datos.id_propiedad, datos.id_tipo_contrato,
      datos.id_inquilino, datos.id_administrador],
    cliente,
  );
  return rows[0].id_contrato;
}

/**
 * Pasa a TERMINADO los contratos indicados (UC-09 5a y terminación por el administrador).
 * @param {import('pg').PoolClient} cliente
 * @param {number[]} ids
 */
async function terminar(cliente, ids) {
  if (ids.length === 0) return;
  await consultar(
    "UPDATE contratos SET estado = 'TERMINADO' WHERE id_contrato = ANY($1::int[])",
    [ids],
    cliente,
  );
}

/**
 * Bloquea un contrato para cambiar su estado y devuelve su estado actual.
 * @param {import('pg').PoolClient} cliente
 * @param {number} id
 * @param {string} hoy
 */
async function bloquearContrato(cliente, id, hoy) {
  const { rows } = await consultar(
    `SELECT c.id_contrato, ${sqlEstado('c', '$2')} AS estado
       FROM contratos c
      WHERE c.id_contrato = $1
      FOR UPDATE`,
    [id, hoy],
    cliente,
  );
  return rows[0] || null;
}

/**
 * Ruta del PDF de un contrato dentro del alcance (RF-12, RNF-01): el administrador (idPropietario null)
 * o el propietario de la propiedad del contrato, filtrado en el propio SQL. null si no existe o es ajeno.
 * @param {number} id
 * @param {number | null} idPropietario
 */
async function archivoVisible(id, idPropietario) {
  const { rows } = await consultar(
    `SELECT c.id_contrato, c.archivo_pdf
       FROM contratos c
       JOIN propiedades p ON p.id_propiedad = c.id_propiedad
      WHERE c.id_contrato = $1
        AND ($2::int IS NULL OR p.id_propietario = $2)`,
    [id, idPropietario],
  );
  return rows[0] || null;
}

/**
 * Contratos que vencen entre hoy y hoy + `dias` (aviso en la plataforma, RF-11), sin los Terminados.
 * `idPropietario` null = todos (administrador); un número = solo los de sus propiedades (filtro en el SQL).
 * @param {{ hoy: string, dias: number, idPropietario: number | null }} opciones
 */
async function porVencer({ hoy, dias, idPropietario }) {
  const { rows } = await consultar(
    `SELECT c.id_contrato, c.id_propiedad, p.nombre AS propiedad, t.nombre AS tipo, c.fecha_vencimiento,
            (c.fecha_vencimiento - $1::date) AS dias_restantes
       FROM contratos c
       JOIN propiedades p ON p.id_propiedad = c.id_propiedad
       JOIN tipo_contrato t ON t.id_tipo_contrato = c.id_tipo_contrato
      WHERE c.fecha_vencimiento BETWEEN $1::date AND $1::date + $2::int
        AND ${sqlEstado('c', '$1')} IN ('VIGENTE', 'POR_INICIAR')
        AND ($3::int IS NULL OR p.id_propietario = $3)
      ORDER BY c.fecha_vencimiento, c.id_contrato`,
    [hoy, dias, idPropietario],
  );
  return rows;
}

/**
 * Arrendamientos que vencen justo en hoy + `dias`, con el inquilino y su correo (correo de RF-11).
 * Sin Terminados ni contratos de administración (no tienen inquilino).
 * @param {{ hoy: string, dias: number }} opciones
 */
async function paraAvisoPorCorreo({ hoy, dias }) {
  const { rows } = await consultar(
    `SELECT c.id_contrato, c.fecha_vencimiento, p.nombre AS propiedad, inq.nombre AS inquilino, inq.correo
       FROM contratos c
       JOIN propiedades p ON p.id_propiedad = c.id_propiedad
       JOIN persona inq ON inq.id_persona = c.id_inquilino
      WHERE c.fecha_vencimiento = $1::date + $2::int
        AND ${sqlEstado('c', '$1')} IN ('VIGENTE', 'POR_INICIAR')
        AND inq.correo IS NOT NULL
      ORDER BY c.id_contrato`,
    [hoy, dias],
  );
  return rows;
}

/** Solo dice si el contrato existe (para distinguir 403 de 404). */
async function existe(id) {
  const { rowCount } = await consultar('SELECT 1 FROM contratos WHERE id_contrato = $1', [id]);
  return rowCount > 0;
}

module.exports = {
  listarPorPropiedad,
  listar,
  buscar,
  bloquearPropiedad,
  idTipoContrato,
  buscarInquilino,
  existeAdministradorExterno,
  crear,
  terminar,
  bloquearContrato,
  archivoVisible,
  porVencer,
  paraAvisoPorCorreo,
  existe,
};
