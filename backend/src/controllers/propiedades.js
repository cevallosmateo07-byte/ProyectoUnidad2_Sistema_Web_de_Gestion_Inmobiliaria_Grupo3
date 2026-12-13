'use strict';

// Propiedades (COMP-03; API-02; RF-01 a RF-04). La ruta ya exigió sesión y rol; aquí se aplica
// el alcance por dueño en cada operación (SECURITY.md §20.2).

const { publico } = require('../config');
const propiedad = require('../models/propiedad');
const contrato = require('../models/contrato');
const { MODALIDAD_POR_TIPO, historialModalidades } = require('../utils/contratos');
const { alcancePropiedades } = require('../middlewares/duenio');
const { hoyISO } = require('../utils/fecha');
const { validar, validarVarios, esquemas } = require('../utils/validacion');
const { crearError, registrar } = require('../utils/errores');

/** @param {import('express').Request} req */
function idPropietarioDelAlcance(req) {
  const alcance = alcancePropiedades(req);
  if (!alcance) throw crearError.sinPermiso();
  return 'todo' in alcance ? null : alcance.idPropietario;
}

const esAdministrador = (req) => req.session.usuario.rol === 'ADMINISTRADOR';

/**
 * Valida el cuerpo de una propiedad. El dueño solo se lee si escribe el administrador; si lo envía un
 * propietario, se descarta (campo prohibido) y el servidor fija el de la sesión.
 * @param {import('express').Request} req
 */
async function validarPropiedad(req) {
  const admin = esAdministrador(req);
  const pares = [[esquemas.propiedad, req.body]];
  if (admin) pares.push([esquemas.propietarioDeLaPropiedad, req.body]);
  const datos = validarVarios(pares);

  // Reglas que dependen de la fecha o de la base: también se devuelven como errores por campo.
  const campos = {};
  const anioActual = Number(hoyISO().slice(0, 4));
  if (datos.anio_adquisicion > anioActual) {
    campos.anio_adquisicion = esquemas.propiedad.anio_adquisicion.mensaje;
  }
  if (!(await propiedad.existeTipo(datos.id_tipo_propiedad))) {
    campos.id_tipo_propiedad = esquemas.propiedad.id_tipo_propiedad.mensaje;
  }
  if (admin && !(await propiedad.existePropietario(datos.id_propietario))) {
    campos.id_propietario = 'El propietario elegido no existe. Elige otro.';
  }
  if (Object.keys(campos).length > 0) throw crearError.datos(campos);

  return { datos, idPropietario: admin ? datos.id_propietario : req.session.usuario.idPersona };
}

/**
 * 403 si la propiedad existe pero es ajena; 404 si no existe (DADS §7, API-02).
 * @param {number} id
 */
async function errorDeAcceso(id) {
  return (await propiedad.existe(id)) ? crearError.sinPermiso() : crearError.noExiste('La propiedad no existe.');
}

async function listar(req, res) {
  const { pagina } = validar(esquemas.paginacion, req.query);
  const tamano = publico.paginacion.tamano;
  const opciones = { limite: tamano + 1, desplazamiento: (pagina - 1) * tamano };

  // El contador solo recibe el nombre de cada propiedad para elegirla (RN-01).
  const filas = req.session.usuario.rol === 'CONTADOR'
    ? await propiedad.listarNombres(opciones)
    : await propiedad.listar({ ...opciones, idPropietario: idPropietarioDelAlcance(req) });

  res.json({ propiedades: filas.slice(0, tamano), pagina, hayMas: filas.length > tamano });
}

/**
 * Detalle con el historial de contratos y de modalidades (RF-02, RF-05). El propietario ve aquí sus
 * contratos (estado, historial y PDF); la lista de contratos de API-03 es solo del administrador.
 */
async function detalle(req, res) {
  const { id } = validar(esquemas.idRuta, req.params);
  const encontrada = await propiedad.buscarVisible(id, idPropietarioDelAlcance(req));
  if (!encontrada) throw await errorDeAcceso(id);
  const contratos = (await contrato.listarPorPropiedad(id, hoyISO()))
    .map((c) => ({ ...c, modalidad: MODALIDAD_POR_TIPO[c.tipo] }));
  res.json({ propiedad: encontrada, contratos, modalidades: historialModalidades(contratos) });
}

async function crear(req, res) {
  idPropietarioDelAlcance(req);
  const { datos, idPropietario } = await validarPropiedad(req);
  const id = await propiedad.crear(datos, idPropietario);
  registrar('info', 'Propiedad creada', { idPropiedad: id, por: req.session.usuario.idPersona });
  res.status(201).json({ propiedad: await propiedad.buscarVisible(id, null) });
}

async function actualizar(req, res) {
  const { id } = validar(esquemas.idRuta, req.params);
  const alcance = idPropietarioDelAlcance(req);
  // Antes de validar el cuerpo: una propiedad ajena o inexistente no revela qué campos fallarían.
  if (!(await propiedad.buscarVisible(id, alcance))) throw await errorDeAcceso(id);

  const { datos, idPropietario } = await validarPropiedad(req);
  const nuevoPropietario = esAdministrador(req) ? idPropietario : null;
  const actualizada = await propiedad.actualizar(id, datos, { idPropietario: alcance, nuevoPropietario });
  if (!actualizada) throw await errorDeAcceso(id);
  registrar('info', 'Propiedad actualizada', { idPropiedad: id, por: req.session.usuario.idPersona });
  res.json({ propiedad: await propiedad.buscarVisible(id, alcance) });
}

async function tipos(req, res) {
  res.json({ tipos: await propiedad.listarTipos() });
}

module.exports = { listar, detalle, crear, actualizar, tipos };
