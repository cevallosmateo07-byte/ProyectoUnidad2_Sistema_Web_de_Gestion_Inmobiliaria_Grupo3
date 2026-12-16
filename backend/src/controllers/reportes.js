'use strict';

// Movimientos del mes (COMP-07; RF-20; PANT-05). En el Incremento 1, GET /api/reportes (API-09) devuelve solo
// los ingresos y egresos de una propiedad en un mes con sus totales; la comisión y la utilidad son del
// Incremento 2. Los totales se suman en PostgreSQL como NUMERIC (RNF-02).

const reporte = require('../models/reporte');
const egreso = require('../models/egreso');
const { alcanceMovimientos, propietarioDelAlcance, propiedadEnAlcance } = require('../middlewares/duenio');
const { validar, esquemas } = require('../utils/validacion');

async function movimientos(req, res) {
  const { propiedad: id, mes, anio } = validar(esquemas.consultaMes, req.query);
  const idPropietario = propietarioDelAlcance(alcanceMovimientos(req));
  const propiedad = await propiedadEnAlcance(id, idPropietario);

  const [delMes, egresos, totales] = await Promise.all([
    reporte.delMes(id, anio, mes),
    egreso.delMes(id, anio, mes),
    egreso.totalesDelMes(id, anio, mes),
  ]);
  const { estado_cierre: cerrado = false, ...ingreso } = delMes || {};

  res.json({
    // El contador solo recibe el nombre y la modalidad (la necesita para el formulario del ingreso).
    propiedad: { id_propiedad: propiedad.id_propiedad, nombre: propiedad.nombre, modalidad: propiedad.modalidad },
    mes,
    anio,
    cerrado,
    ingreso: delMes ? ingreso : null,
    egresos,
    totales: {
      ingresos: delMes ? delMes.ingreso : '0.00',
      egresos: totales.total,
      egresos_pendientes: totales.pendiente,
    },
  });
}

module.exports = { movimientos };
