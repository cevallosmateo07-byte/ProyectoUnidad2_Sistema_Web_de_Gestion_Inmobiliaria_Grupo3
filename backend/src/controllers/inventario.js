'use strict';

// Inventario (COMP-05; API-08; RF-13 a RF-15). Solo el administrador y el propietario de la propiedad (la ruta
// exige el rol; el SQL filtra por dueño). Solo propiedades amobladas (RN-13): 422 en otro caso.
// La reposición de un ítem (RF-16) se registra como egreso de tipo REPOSICION (controllers/egresos.js).

const inventario = require('../models/inventario');
const { alcancePropiedades, propietarioDelAlcance, propiedadEnAlcance } = require('../middlewares/duenio');
const { transaccion } = require('../utils/db');
const { hoyISO } = require('../utils/fecha');
const { validar, esquemas } = require('../utils/validacion');
const { crearError, registrar } = require('../utils/errores');

const NO_AMOBLADA = 'El inventario solo se lleva en propiedades amobladas.';

/**
 * Propiedad amoblada dentro del alcance. 404 si no existe, 403 si es ajena y 422 si no está amoblada.
 * @param {number} id
 * @param {number | null} idPropietario
 * @param {{ cliente?: import('pg').PoolClient, bloquear?: boolean }} [opciones]
 */
async function propiedadDelInventario(id, idPropietario, opciones) {
  const encontrada = await propiedadEnAlcance(id, idPropietario, opciones);
  if (!encontrada.amoblada) throw crearError.regla(NO_AMOBLADA, { id_propiedad: NO_AMOBLADA });
  return { id_propiedad: encontrada.id_propiedad, nombre: encontrada.nombre };
}

async function listar(req, res) {
  const { propiedad: id } = validar(esquemas.consultaPropiedad, req.query);
  const idPropietario = propietarioDelAlcance(alcancePropiedades(req));
  const datosPropiedad = await propiedadDelInventario(id, idPropietario);
  const [items, valor] = await Promise.all([inventario.listar(id), inventario.valorActivo(id)]);
  res.json({ propiedad: datosPropiedad, items, valor_activo: valor });
}

async function crear(req, res) {
  const datos = validar(esquemas.itemInventario, req.body);
  const hoy = hoyISO();
  if (datos.fecha && datos.fecha > hoy) {
    throw crearError.datos({ fecha: 'La fecha del ítem no puede ser posterior a hoy.' });
  }
  const idPropietario = propietarioDelAlcance(alcancePropiedades(req));

  // En una transacción: si el cálculo del valor falla, el ítem no queda guardado (un reintento no lo duplica).
  const { item, valor } = await transaccion(async (cliente) => {
    await propiedadDelInventario(datos.id_propiedad, idPropietario, { cliente, bloquear: true });
    const nuevo = await inventario.crear({ ...datos, fecha: datos.fecha || hoy }, cliente);
    return { item: nuevo, valor: await inventario.valorActivo(datos.id_propiedad, cliente) };
  });
  registrar('info', 'Ítem de inventario registrado', { idItem: item.id_objetos, por: req.session.usuario.idPersona });
  res.status(201).json({ item, valor_activo: valor });
}

/** RF-15: el cambio de estado actualiza la fecha (hoy) y las observaciones. Un ítem dado de baja ya no cambia. */
async function cambiarEstado(req, res) {
  const { id } = validar(esquemas.idRuta, req.params);
  const idPropietario = propietarioDelAlcance(alcancePropiedades(req));

  const resultado = await transaccion(async (cliente) => {
    const actual = await inventario.bloquear(cliente, id, idPropietario);
    // Primero el permiso y después el cuerpo: de un ítem ajeno no se revela nada.
    if (!actual) {
      throw (await inventario.existe(id, cliente)) ? crearError.sinPermiso() : crearError.noExiste('El ítem no existe.');
    }
    const cambio = validar(esquemas.estadoItem, req.body);
    if (actual.estado === 'DADO_DE_BAJA') {
      throw crearError.regla('Este ítem ya está dado de baja y no cambia de estado. Si lo repusiste, registra la reposición como egreso.');
    }
    const item = await inventario.cambiarEstado(cliente, id, { ...cambio, fecha: hoyISO() });
    return { item, valor: await inventario.valorActivo(item.id_propiedad, cliente) };
  });

  registrar('info', 'Estado de ítem cambiado', {
    idItem: id, estado: resultado.item.estado, por: req.session.usuario.idPersona,
  });
  res.json({ item: resultado.item, valor_activo: resultado.valor });
}

module.exports = { listar, crear, cambiarEstado };
