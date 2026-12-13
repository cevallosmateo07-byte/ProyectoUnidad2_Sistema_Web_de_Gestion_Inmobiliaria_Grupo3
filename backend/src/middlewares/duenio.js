'use strict';

// Alcance por dueño (SECURITY.md §20.2): un propietario solo ve sus propiedades.
// Los modelos de los módulos siguientes filtran por `idPropietario` en el propio SQL.

/**
 * Devuelve el alcance de datos de la sesión: el administrador ve todo; el propietario, solo lo suyo.
 * Los demás roles no tienen alcance sobre propiedades (null = sin acceso).
 * @param {import('express').Request} req
 * @returns {{ todo: true } | { idPropietario: number } | null}
 */
function alcancePropiedades(req) {
  const usuario = req.session && req.session.usuario;
  if (!usuario) return null;
  if (usuario.rol === 'ADMINISTRADOR') return { todo: true };
  if (usuario.rol === 'PROPIETARIO') return { idPropietario: usuario.idPersona };
  return null;
}

module.exports = { alcancePropiedades };
