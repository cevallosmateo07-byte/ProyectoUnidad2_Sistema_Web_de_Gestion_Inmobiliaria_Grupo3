'use strict';

// Lógica pura de contratos (RF-05, RF-10; RN-05, RN-06). Sin red, sin disco y sin base de datos.
// Es la única definición de los estados por fecha: la función para JavaScript y el fragmento SQL
// equivalente viven juntos aquí, y una prueba comprueba que dan lo mismo en las fechas límite.
// Las fechas son texto AAAA-MM-DD (se comparan como texto ISO); "hoy" sale de utils/fecha.js.

const ESTADOS = Object.freeze({
  POR_INICIAR: 'POR_INICIAR',
  VIGENTE: 'VIGENTE',
  VENCIDO: 'VENCIDO',
  TERMINADO: 'TERMINADO',
});

/** Tipo de contrato (nombre en `tipo_contrato`) que corresponde a cada modalidad (RN-06). */
const TIPO_POR_MODALIDAD = Object.freeze({
  TRADICIONAL: 'Arrendamiento',
  TEMPORAL: 'Administración',
});

/** Tipo de contrato que elige el actor en PANT-03: su nombre en `tipo_contrato` y la modalidad que exige. */
const TIPOS_CONTRATO = Object.freeze({
  ARRENDAMIENTO: Object.freeze({ nombre: TIPO_POR_MODALIDAD.TRADICIONAL, modalidad: 'TRADICIONAL' }),
  ADMINISTRACION: Object.freeze({ nombre: TIPO_POR_MODALIDAD.TEMPORAL, modalidad: 'TEMPORAL' }),
});

const MODALIDAD_POR_TIPO = Object.freeze(
  Object.fromEntries(Object.entries(TIPO_POR_MODALIDAD).map(([modalidad, tipo]) => [tipo, modalidad])),
);

/**
 * Estado de un contrato en la fecha `hoy` (RF-10). La columna `estado` solo cuenta para TERMINADO.
 * @param {{ estado: string, fecha_inicio: string, fecha_vencimiento: string }} contrato
 * @param {string} hoy AAAA-MM-DD
 * @returns {keyof typeof ESTADOS}
 */
function estadoContrato(contrato, hoy) {
  if (contrato.estado === ESTADOS.TERMINADO) return ESTADOS.TERMINADO;
  if (contrato.fecha_inicio > hoy) return ESTADOS.POR_INICIAR;
  if (hoy <= contrato.fecha_vencimiento) return ESTADOS.VIGENTE;
  return ESTADOS.VENCIDO;
}

const IDENTIFICADOR_SQL = /^[a-z_][a-z0-9_]*$/;
const PARAMETRO_SQL = /^\$\d{1,2}$/;

/**
 * Fragmento SQL equivalente a `estadoContrato`, para filtrar y ordenar en la base.
 * Solo recibe nombres fijos del código (alias de tabla y número de parámetro), nunca datos externos.
 * @param {string} alias alias de la tabla contratos, por ejemplo 'c'
 * @param {string} parametroHoy parámetro con la fecha de hoy, por ejemplo '$2'
 */
function sqlEstado(alias, parametroHoy) {
  if (!IDENTIFICADOR_SQL.test(alias) || !PARAMETRO_SQL.test(parametroHoy)) {
    throw new Error('sqlEstado solo admite un alias y un parámetro fijos.');
  }
  return `(CASE
      WHEN ${alias}.estado = '${ESTADOS.TERMINADO}' THEN '${ESTADOS.TERMINADO}'
      WHEN ${alias}.fecha_inicio > ${parametroHoy}::date THEN '${ESTADOS.POR_INICIAR}'
      WHEN ${parametroHoy}::date <= ${alias}.fecha_vencimiento THEN '${ESTADOS.VIGENTE}'
      ELSE '${ESTADOS.VENCIDO}'
    END)`;
}

/**
 * Dos periodos [inicio, vencimiento] (fechas incluidas) se superponen si comparten al menos un día.
 * @param {{ inicio: string, vencimiento: string }} a
 * @param {{ inicio: string, vencimiento: string }} b
 */
function seSuperponen(a, b) {
  return a.inicio <= b.vencimiento && b.inicio <= a.vencimiento;
}

/**
 * Historial de modalidades de una propiedad a partir de sus contratos (RF-05, RN-05): los contratos se
 * ordenan por fecha de inicio y los consecutivos de la misma modalidad forman un solo periodo.
 * @param {Array<{ id_contrato: number, modalidad: string, fecha_inicio: string, fecha_vencimiento: string }>} contratos
 * @returns {Array<{ modalidad: string, desde: string, hasta: string, contratos: number[] }>}
 */
function historialModalidades(contratos) {
  const ordenados = [...contratos].sort((a, b) => (
    a.fecha_inicio === b.fecha_inicio ? a.id_contrato - b.id_contrato : (a.fecha_inicio < b.fecha_inicio ? -1 : 1)
  ));
  const periodos = [];
  for (const contrato of ordenados) {
    const ultimo = periodos[periodos.length - 1];
    if (ultimo && ultimo.modalidad === contrato.modalidad) {
      if (contrato.fecha_vencimiento > ultimo.hasta) ultimo.hasta = contrato.fecha_vencimiento;
      ultimo.contratos.push(contrato.id_contrato);
    } else {
      periodos.push({
        modalidad: contrato.modalidad,
        desde: contrato.fecha_inicio,
        hasta: contrato.fecha_vencimiento,
        contratos: [contrato.id_contrato],
      });
    }
  }
  return periodos;
}

module.exports = {
  ESTADOS,
  TIPO_POR_MODALIDAD,
  TIPOS_CONTRATO,
  MODALIDAD_POR_TIPO,
  seSuperponen,
  estadoContrato,
  sqlEstado,
  historialModalidades,
};
