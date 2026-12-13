'use strict';

// Modelo de persona y sus subtipos. SQL parametrizado y columnas explícitas; nunca conoce req ni res.

const { consultar } = require('../utils/db');

/**
 * Credenciales para el inicio de sesión. Única consulta que lee `contrasena_hash`.
 * @param {string} nombreUsuario
 */
async function buscarCredenciales(nombreUsuario) {
  const { rows } = await consultar(
    `SELECT id_persona, nombre, rol, contrasena_hash
       FROM persona
      WHERE nombre_usuario = $1`,
    [nombreUsuario],
  );
  return rows[0] || null;
}

/**
 * Lista personas sin datos de credenciales sensibles; `tipo` se deriva de los subtipos.
 * Con `tipo`, solo las de ese tipo (CR-12 propuesto: selección en propiedades y contratos).
 * @param {{ limite: number, desplazamiento: number, tipo?: string | null }} opciones
 */
async function listar({ limite, desplazamiento, tipo = null }) {
  const { rows } = await consultar(
    `SELECT id_persona, nombre, cedula, correo, telefono, nombre_usuario, rol, tipo
       FROM (
         SELECT p.id_persona, p.nombre, p.cedula, p.correo, p.telefono, p.nombre_usuario, p.rol,
                CASE
                  WHEN p.rol IS NOT NULL THEN p.rol
                  WHEN pr.id_persona IS NOT NULL THEN 'PROPIETARIO'
                  WHEN i.id_persona IS NOT NULL THEN 'INQUILINO'
                  WHEN ae.id_persona IS NOT NULL THEN 'ADMINISTRADOR_EXTERNO'
                  ELSE 'SIN_TIPO'
                END AS tipo
           FROM persona p
           LEFT JOIN propietario pr ON pr.id_persona = p.id_persona
           LEFT JOIN inquilino i ON i.id_persona = p.id_persona
           LEFT JOIN administrador_externo ae ON ae.id_persona = p.id_persona
       ) AS personas
      WHERE $3::text IS NULL OR tipo = $3
      ORDER BY nombre, id_persona
      LIMIT $1 OFFSET $2`,
    [limite, desplazamiento, tipo],
  );
  return rows;
}

/**
 * @param {import('pg').PoolClient} cliente
 * @param {{ nombre: string, cedula: string, correo: string | null, telefono: string | null,
 *           nombreUsuario: string | null, contrasenaHash: string | null, rol: string | null }} datos
 * @returns {Promise<number>} id_persona
 */
async function crear(cliente, datos) {
  const { rows } = await consultar(
    `INSERT INTO persona (nombre, cedula, correo, telefono, nombre_usuario, contrasena_hash, rol)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id_persona`,
    [datos.nombre, datos.cedula, datos.correo, datos.telefono, datos.nombreUsuario, datos.contrasenaHash, datos.rol],
    cliente,
  );
  return rows[0].id_persona;
}

/** @param {import('pg').PoolClient} cliente @param {number} idPersona */
async function crearPropietario(cliente, idPersona) {
  await consultar('INSERT INTO propietario (id_persona) VALUES ($1)', [idPersona], cliente);
}

/** @param {import('pg').PoolClient} cliente @param {number} idPersona @param {string | null} ocupacion */
async function crearInquilino(cliente, idPersona, ocupacion) {
  await consultar('INSERT INTO inquilino (id_persona, ocupacion) VALUES ($1, $2)', [idPersona, ocupacion], cliente);
}

/** @param {import('pg').PoolClient} cliente @param {number} idPersona @param {string | null} empresa */
async function crearAdministradorExterno(cliente, idPersona, empresa) {
  await consultar(
    'INSERT INTO administrador_externo (id_persona, empresa) VALUES ($1, $2)',
    [idPersona, empresa],
    cliente,
  );
}

/**
 * Cambia el hash solo si la persona tiene acceso al sistema.
 * @returns {Promise<boolean>} si se actualizó
 */
async function actualizarContrasena(idPersona, contrasenaHash) {
  const { rowCount } = await consultar(
    `UPDATE persona
        SET contrasena_hash = $2
      WHERE id_persona = $1
        AND nombre_usuario IS NOT NULL`,
    [idPersona, contrasenaHash],
  );
  return rowCount === 1;
}

/** @param {string} nombreUsuario */
async function existeUsuario(nombreUsuario) {
  const { rowCount } = await consultar('SELECT 1 FROM persona WHERE nombre_usuario = $1', [nombreUsuario]);
  return rowCount > 0;
}

module.exports = {
  buscarCredenciales,
  listar,
  crear,
  crearPropietario,
  crearInquilino,
  crearAdministradorExterno,
  actualizarContrasena,
  existeUsuario,
};
