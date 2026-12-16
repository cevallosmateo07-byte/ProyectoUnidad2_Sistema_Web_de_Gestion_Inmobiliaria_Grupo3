'use strict';

// Única conexión a PostgreSQL. Los modelos reciben un cliente para participar en transacciones.

const { Pool, types } = require('pg');
const { secretos } = require('../config');
const { registrar } = require('./errores');

// DATE (OID 1082) llega como texto AAAA-MM-DD: convertirlo a Date lo desplazaría según la zona horaria
// del contenedor. Las fechas del negocio se comparan como texto ISO con la de utils/fecha.js.
types.setTypeParser(1082, (valor) => valor);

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
    try {
      await cliente.query('COMMIT');
    } catch (error) {
      // Si la conexión se corta durante el COMMIT, no se sabe si la base lo confirmó: quien llama no debe
      // deshacer efectos externos (archivos) como si fuera un ROLLBACK seguro.
      error.enCommit = true;
      throw error;
    }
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
