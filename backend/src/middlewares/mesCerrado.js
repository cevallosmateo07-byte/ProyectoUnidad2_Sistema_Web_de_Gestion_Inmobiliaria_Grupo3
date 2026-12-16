'use strict';

// Mes cerrado (RNF-03, RN-12; SECURITY.md §20.7): toda alta o edición de ingresos y egresos de un mes con
// `estado_cierre` se rechaza con 409 antes de escribir. Se llama dentro de la misma transacción que la escritura,
// con la propiedad o el egreso ya bloqueados: entre la comprobación y la escritura no cabe otro cambio.
// No es un middleware de Express porque el mes sale de datos ya validados (cuerpo) o guardados (egreso existente).

const reporte = require('../models/reporte');
const { crearError } = require('../utils/errores');

const MENSAJE_MES_CERRADO = 'Mes cerrado: solo consulta. No se pueden registrar ni cambiar ingresos o egresos de ese mes.';

/**
 * Lanza 409 si el mes de `fecha` está cerrado para la propiedad.
 * @param {import('pg').PoolClient} cliente
 * @param {number} idPropiedad
 * @param {string} fecha AAAA-MM-DD
 */
async function exigirMesAbierto(cliente, idPropiedad, fecha) {
  if (await reporte.mesCerrado(cliente, idPropiedad, fecha)) throw crearError.conflicto(MENSAJE_MES_CERRADO);
}

module.exports = { exigirMesAbierto, MENSAJE_MES_CERRADO };
