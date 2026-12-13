'use strict';

// Avisos en la plataforma (API-12; RF-11): contratos que vencen en los próximos siete días, calculados al
// consultar. Cada usuario ve solo los suyos: el propietario, los de sus propiedades; el administrador, todos;
// el contador no tiene avisos de contratos.

const { publico } = require('../config');
const contrato = require('../models/contrato');
const { alcancePropiedades } = require('../middlewares/duenio');
const { hoyISO } = require('../utils/fecha');

async function listar(req, res) {
  const alcance = alcancePropiedades(req);
  if (!alcance) {
    res.json({ notificaciones: [] });
    return;
  }
  const filas = await contrato.porVencer({
    hoy: hoyISO(),
    dias: publico.avisos.diasAntes,
    idPropietario: 'todo' in alcance ? null : alcance.idPropietario,
  });
  res.json({ notificaciones: filas });
}

module.exports = { listar };
