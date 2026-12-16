'use strict';

// Inicio y cierre de sesión (API-01, RF-32, RF-33; SECURITY.md §20.3 y §20.4).

const { publico } = require('../config');
const persona = require('../models/persona');
const contrasenas = require('../utils/contrasenas');
const { validar, esquemas } = require('../utils/validacion');
const { crearError, registrar, registrarSeguridad } = require('../utils/errores');

const MENSAJE_CREDENCIALES = 'Usuario o contraseña incorrectos.';

const promesa = (sesion, metodo) => new Promise((resolver, rechazar) => {
  sesion[metodo]((error) => (error ? rechazar(error) : resolver()));
});

function datosPublicos(usuario) {
  return { nombre: usuario.nombre, rol: usuario.rol };
}

async function iniciarSesion(req, res) {
  // Solo se leen usuario y contraseña; cualquier otro campo (por ejemplo, rol) se descarta.
  const { usuario, contrasena } = validar(esquemas.login, req.body);
  const encontrada = await persona.buscarCredenciales(usuario);
  const valida = await contrasenas.verificar(contrasena, encontrada ? encontrada.contrasena_hash : null);
  if (!encontrada || !valida) {
    // Se registran la IP y el usuario solo si la cuenta existe: si no, lo escrito podría ser una contraseña
    // tecleada en el campo equivocado, y de eso solo se guarda la longitud.
    registrarSeguridad('Inicio de sesión fallido', req, encontrada
      ? { estado: 401, cuentaExiste: true, usuario }
      : { estado: 401, cuentaExiste: false, usuario: null, longitudUsuario: [...usuario].length });
    throw crearError.credenciales(MENSAJE_CREDENCIALES);
  }

  // Identificador nuevo al iniciar sesión (evita la fijación de sesión).
  await promesa(req.session, 'regenerate');
  req.session.usuario = { idPersona: encontrada.id_persona, nombre: encontrada.nombre, rol: encontrada.rol };
  await promesa(req.session, 'save');

  registrar('info', 'Inicio de sesión', { idPersona: encontrada.id_persona, ip: req.ip || null });
  res.json({ sesion: datosPublicos(req.session.usuario) });
}

async function cerrarSesion(req, res) {
  const idPersona = req.session.usuario.idPersona;
  await promesa(req.session, 'destroy');
  res.clearCookie(publico.sesion.nombreCookie, {
    httpOnly: true,
    sameSite: 'strict',
    secure: publico.httpsActivo,
    path: '/',
  });
  registrar('info', 'Cierre de sesión', { idPersona });
  res.status(204).end();
}

function sesionActual(req, res) {
  res.json({ sesion: datosPublicos(req.session.usuario) });
}

module.exports = { iniciarSesion, cerrarSesion, sesionActual, MENSAJE_CREDENCIALES };
