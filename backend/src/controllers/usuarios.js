'use strict';

// Personas y usuarios (API-01, RF-34; CR-11 propuesto). Solo el administrador llega aquí (lo exige la ruta).

const { publico } = require('../config');
const persona = require('../models/persona');
const contrasenas = require('../utils/contrasenas');
const { transaccion } = require('../utils/db');
const { validar, esquemas, ROLES } = require('../utils/validacion');
const { ErrorHttp, crearError, registrar } = require('../utils/errores');

/** Valida varios esquemas y junta todos los errores por campo en una sola respuesta 400. */
function validarVarios(pares) {
  const resultado = {};
  let campos = {};
  for (const [esquema, entrada] of pares) {
    try {
      Object.assign(resultado, validar(esquema, entrada));
    } catch (error) {
      if (!(error instanceof ErrorHttp) || error.estado !== 400) throw error;
      campos = { ...campos, ...error.campos };
    }
  }
  if (Object.keys(campos).length > 0) throw crearError.datos(campos);
  return resultado;
}

async function listar(req, res) {
  const { pagina } = validar(esquemas.paginacion, req.query);
  const tamano = publico.paginacion.tamano;
  const filas = await persona.listar({ limite: tamano + 1, desplazamiento: (pagina - 1) * tamano });
  res.json({ personas: filas.slice(0, tamano), pagina, hayMas: filas.length > tamano });
}

async function crear(req, res) {
  const general = validar(esquemas.personaNueva, req.body);
  const esUsuario = ROLES.includes(general.tipo);
  // Las credenciales solo se leen para los tipos con acceso; el rol lo fija `tipo`, nunca un campo `rol`.
  const datos = esUsuario
    ? validarVarios([[esquemas.personaNueva, req.body], [esquemas.credenciales, req.body]])
    : general;

  const contrasenaHash = esUsuario ? await contrasenas.generarHash(datos.contrasena) : null;

  const idPersona = await transaccion(async (cliente) => {
    const id = await persona.crear(cliente, {
      nombre: datos.nombre,
      cedula: datos.cedula,
      correo: datos.correo,
      telefono: datos.telefono,
      nombreUsuario: esUsuario ? datos.nombre_usuario : null,
      contrasenaHash,
      rol: esUsuario ? datos.tipo : null,
    });
    if (datos.tipo === 'PROPIETARIO') await persona.crearPropietario(cliente, id);
    if (datos.tipo === 'INQUILINO') await persona.crearInquilino(cliente, id, datos.ocupacion);
    if (datos.tipo === 'ADMINISTRADOR_EXTERNO') await persona.crearAdministradorExterno(cliente, id, datos.empresa);
    return id;
  });

  registrar('info', 'Persona creada', { idPersona, tipo: datos.tipo, por: req.session.usuario.idPersona });
  res.status(201).json({
    persona: {
      id_persona: idPersona,
      nombre: datos.nombre,
      tipo: datos.tipo,
      rol: esUsuario ? datos.tipo : null,
      nombre_usuario: esUsuario ? datos.nombre_usuario : null,
    },
  });
}

/** Cierra las sesiones abiertas de una persona (menos la actual) tras restablecer su contraseña. */
function cerrarSesionesDe(almacen, idPersona, sesionActual) {
  return new Promise((resolver, rechazar) => {
    almacen.all((error, sesiones) => {
      if (error) {
        rechazar(error);
        return;
      }
      const ids = Object.entries(sesiones || {})
        .filter(([sid, datos]) => sid !== sesionActual && datos.usuario && datos.usuario.idPersona === idPersona)
        .map(([sid]) => sid);
      if (ids.length === 0) {
        resolver();
        return;
      }
      almacen.destroy(ids, (errorBorrado) => (errorBorrado ? rechazar(errorBorrado) : resolver()));
    });
  });
}

function crearRestablecer(almacen) {
  return async function restablecerContrasena(req, res) {
    const { id, contrasena } = validarVarios([[esquemas.idRuta, req.params], [esquemas.contrasenaNueva, req.body]]);
    const hash = await contrasenas.generarHash(contrasena);
    const actualizada = await persona.actualizarContrasena(id, hash);
    if (!actualizada) throw crearError.noExiste('La persona no existe o no tiene acceso al sistema.');
    await cerrarSesionesDe(almacen, id, req.sessionID);
    registrar('info', 'Contraseña restablecida', { idPersona: id, por: req.session.usuario.idPersona });
    res.status(204).end();
  };
}

module.exports = { listar, crear, crearRestablecer };
