'use strict';

// Ingresos (COMP-07; API-06; RF-17, RF-18). Lo registran el administrador, el contador y el propietario (solo en
// sus propiedades). Un reporte por propiedad y mes: si el mes ya tiene ingreso y sigue abierto, se corrige
// (decisión del Hito 3); si está cerrado, 409 (RNF-03).
// Renta tradicional: canon cobrado con fecha y monto. Renta temporal: reservas, noches e ingreso bruto del mes.

const reporte = require('../models/reporte');
const { alcanceMovimientos, propietarioDelAlcance, propiedadEnAlcance } = require('../middlewares/duenio');
const { exigirMesAbierto, MENSAJE_MES_CERRADO } = require('../middlewares/mesCerrado');
const { transaccion } = require('../utils/db');
const { hoyISO } = require('../utils/fecha');
const { validar, esquemas } = require('../utils/validacion');
const { crearError, registrar } = require('../utils/errores');

/** Días del mes de una fecha AAAA-MM-DD. */
function diasDelMes(fecha) {
  const [anio, mes] = fecha.split('-').map(Number);
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
}

/**
 * Datos del ingreso según la modalidad de la propiedad. Errores de formato → 400 por campo.
 * @param {string} modalidad
 * @param {{ fecha: string, ingreso: string }} comunes
 * @param {unknown} cuerpo
 */
function datosDeLaModalidad(modalidad, comunes, cuerpo) {
  if (modalidad === 'TRADICIONAL') {
    if (!(Number(comunes.ingreso) > 0)) {
      throw crearError.datos({ ingreso: 'Escribe el canon cobrado en dólares: mayor que 0, con hasta 2 decimales.' });
    }
    return { reservas: null, noches_ocupadas: null, noches_libres: null };
  }
  const temporal = validar(esquemas.ingresoTemporal, cuerpo);
  const dias = diasDelMes(comunes.fecha);
  if (temporal.noches_ocupadas + temporal.noches_libres > dias) {
    throw crearError.datos({
      noches_libres: `Las noches ocupadas y libres suman más que los días del mes (${dias}).`,
    });
  }
  return temporal;
}

async function registrarIngreso(req, res) {
  const comunes = validar(esquemas.ingreso, req.body);
  if (comunes.fecha > hoyISO()) {
    throw crearError.datos({ fecha: 'La fecha no puede ser posterior a hoy.' });
  }
  const idPropietario = propietarioDelAlcance(alcanceMovimientos(req));

  const resultado = await transaccion(async (cliente) => {
    const propiedad = await propiedadEnAlcance(comunes.id_propiedad, idPropietario, { cliente, bloquear: true });
    const datos = { ...comunes, ...datosDeLaModalidad(propiedad.modalidad, comunes, req.body) };
    await exigirMesAbierto(cliente, propiedad.id_propiedad, datos.fecha);

    const existente = await reporte.bloquearDelMes(cliente, propiedad.id_propiedad, datos.fecha);
    if (!existente) return { fila: await reporte.crear(cliente, datos), corregido: false };
    const fila = await reporte.corregir(cliente, existente.id_reporte, datos);
    // Con la propiedad bloqueada y el mes comprobado no debería pasar; si pasa, se trata como mes cerrado.
    if (!fila) {
      registrar('error', 'Corrección de ingreso sin fila pese a mes abierto', { idReporte: existente.id_reporte });
      throw crearError.conflicto(MENSAJE_MES_CERRADO);
    }
    return { fila, corregido: true };
  });

  registrar('info', resultado.corregido ? 'Ingreso del mes corregido' : 'Ingreso del mes registrado', {
    idReporte: resultado.fila.id_reporte, por: req.session.usuario.idPersona,
  });
  res.status(resultado.corregido ? 200 : 201).json({ reporte: resultado.fila, corregido: resultado.corregido });
}

module.exports = { registrarIngreso, diasDelMes };
