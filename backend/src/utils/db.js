'use strict';

// Única conexión a PostgreSQL. Los modelos reciben un cliente para participar en transacciones.

const { Pool } = require('pg');
const { secretos } = require('../config');
const { registrar } = require('./errores');

const pool = new Pool({
  ...secretos.db,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (error) => {
  registrar('error', 'Error inesperado en una conexión inactiva de PostgreSQL', { codigo: error.code });
});

/**
 * Consulta parametrizada ($1, $2…). Nunca concatenar datos en `texto`.
 * @param {string} texto
 * @param {unknown[]} [valores]
 * @param {import('pg').Pool | import('pg').PoolClient} [cliente]
 */
function consultar(texto, valores = [], cliente = pool) {
  return cliente.query(texto, valores);
}

/**
 * Ejecuta `trabajo(cliente)` dentro de una transacción; deshace todo si falla.
 * @template T
 * @param {(cliente: import('pg').PoolClient) => Promise<T>} trabajo
 * @returns {Promise<T>}
 */
async function transaccion(trabajo) {
  const cliente = await pool.connect();
  let errorRollback;
  try {
    await cliente.query('BEGIN');
    const resultado = await trabajo(cliente);
    await cliente.query('COMMIT');
    return resultado;
  } catch (error) {
    try {
      await cliente.query('ROLLBACK');
    } catch (fallo) {
      errorRollback = fallo;
      registrar('error', 'Falló el ROLLBACK; se descarta la conexión', { codigo: fallo.code });
    }
    throw error;
  } finally {
    // Con un error, el pool destruye la conexión en lugar de reutilizarla en mal estado.
    cliente.release(errorRollback);
  }
}

/**
 * Ejecuta un script SQL de confianza del repositorio (esquema o semilla), sin parámetros.
 * Solo lo usan las pruebas; nunca recibe datos externos.
 * @param {string} sql
 */
function ejecutarScript(sql) {
  return pool.query(sql);
}

function cerrar() {
  return pool.end();
}

module.exports = { consultar, transaccion, ejecutarScript, cerrar };
