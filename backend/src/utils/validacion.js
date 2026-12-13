'use strict';

// Único borde de validación: toda entrada externa (cuerpo, parámetros, consulta, variables del script)
// pasa por un esquema antes de llegar a la lógica. Los campos que no están en el esquema se descartan.

const { publico } = require('../config');
const { crearError } = require('./errores');

const CONTROL = /[\u0000-\u001F\u007F]/;
const PATRONES = Object.freeze({
  nombre: /^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u,
  cedula: /^\d{10}$/,
  correo: /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[A-Za-z]{2,}$/,
  telefono: /^[0-9+ -]{7,15}$/,
  nombreUsuario: /^[a-z0-9._-]{3,40}$/,
  entero: /^\d{1,10}$/,
});

const ROLES = Object.freeze(['ADMINISTRADOR', 'PROPIETARIO', 'CONTADOR']);
const TIPOS_PERSONA = Object.freeze([...ROLES, 'INQUILINO', 'ADMINISTRADOR_EXTERNO']);

/**
 * @typedef {object} Regla
 * @property {'texto' | 'contrasena' | 'entero' | 'enumeracion'} tipo
 * @property {boolean} [requerido]
 * @property {number} [min] longitud mínima (texto) o valor mínimo (entero)
 * @property {number} [max] longitud máxima (texto) o valor máximo (entero)
 * @property {RegExp} [patron]
 * @property {readonly string[]} [valores] valores permitidos (enumeracion)
 * @property {boolean} [minusculas]
 * @property {boolean} [multilinea]
 * @property {string} mensaje mensaje para el usuario si el valor no es válido
 * @property {string | number | null} [porDefecto]
 */

const vacio = (valor) => valor === undefined || valor === null || (typeof valor === 'string' && valor.trim() === '');

/**
 * Valida un valor con su regla. Devuelve { valor } o { error }.
 * @param {Regla} regla
 * @param {unknown} entrada
 */
function validarValor(regla, entrada) {
  if (vacio(entrada)) {
    if (regla.requerido) return { error: regla.mensaje };
    return { valor: regla.porDefecto ?? null };
  }

  switch (regla.tipo) {
    case 'texto': {
      if (typeof entrada !== 'string') return { error: regla.mensaje };
      let valor = entrada.trim();
      if (regla.minusculas) valor = valor.toLowerCase();
      if (!regla.multilinea && CONTROL.test(valor)) return { error: regla.mensaje };
      if (regla.min !== undefined && [...valor].length < regla.min) return { error: regla.mensaje };
      if (regla.max !== undefined && [...valor].length > regla.max) return { error: regla.mensaje };
      if (regla.patron && !regla.patron.test(valor)) return { error: regla.mensaje };
      return { valor };
    }
    case 'contrasena': {
      // Sin recortar espacios: forman parte de la contraseña.
      if (typeof entrada !== 'string' || CONTROL.test(entrada)) return { error: regla.mensaje };
      if (regla.min !== undefined && [...entrada].length < regla.min) return { error: regla.mensaje };
      if (Buffer.byteLength(entrada, 'utf8') > (regla.max ?? publico.contrasena.bytesMaximos)) {
        return { error: regla.mensaje };
      }
      return { valor: entrada };
    }
    case 'entero': {
      const texto = typeof entrada === 'number' ? String(entrada) : entrada;
      if (typeof texto !== 'string' || !PATRONES.entero.test(texto)) return { error: regla.mensaje };
      const valor = Number(texto);
      if (regla.min !== undefined && valor < regla.min) return { error: regla.mensaje };
      if (regla.max !== undefined && valor > regla.max) return { error: regla.mensaje };
      return { valor };
    }
    case 'enumeracion': {
      if (typeof entrada !== 'string' || !regla.valores.includes(entrada)) return { error: regla.mensaje };
      return { valor: entrada };
    }
    default:
      return { error: regla.mensaje };
  }
}

/**
 * Valida un objeto con un esquema. Devuelve solo los campos del esquema; lanza 400 con los errores por campo.
 * @param {Record<string, Regla>} esquema
 * @param {unknown} entrada
 * @returns {Record<string, any>}
 */
function validar(esquema, entrada) {
  const origen = entrada !== null && typeof entrada === 'object' && !Array.isArray(entrada) ? entrada : {};
  const valores = {};
  const campos = {};
  for (const [campo, regla] of Object.entries(esquema)) {
    const resultado = validarValor(regla, Object.hasOwn(origen, campo) ? origen[campo] : undefined);
    if ('error' in resultado) campos[campo] = resultado.error;
    else valores[campo] = resultado.valor;
  }
  if (Object.keys(campos).length > 0) throw crearError.datos(campos);
  return valores;
}

const reglaContrasena = Object.freeze({
  tipo: 'contrasena',
  requerido: true,
  min: publico.contrasena.longitudMinima,
  max: publico.contrasena.bytesMaximos,
  mensaje: `La contraseña debe tener al menos ${publico.contrasena.longitudMinima} caracteres y no más de ${publico.contrasena.bytesMaximos} bytes.`,
});

const esquemas = Object.freeze({
  login: Object.freeze({
    usuario: { tipo: 'texto', requerido: true, max: 40, minusculas: true, mensaje: 'Escribe tu usuario.' },
    contrasena: { tipo: 'contrasena', requerido: true, max: 200, mensaje: 'Escribe tu contraseña.' },
  }),

  personaNueva: Object.freeze({
    tipo: {
      tipo: 'enumeracion', requerido: true, valores: TIPOS_PERSONA,
      mensaje: 'Elige el tipo de persona.',
    },
    nombre: {
      tipo: 'texto', requerido: true, min: 2, max: 120, patron: PATRONES.nombre,
      mensaje: 'Escribe el nombre completo (solo letras, espacios, puntos, apóstrofos y guiones).',
    },
    cedula: {
      tipo: 'texto', requerido: true, patron: PATRONES.cedula,
      mensaje: 'La cédula debe tener 10 dígitos.',
    },
    correo: {
      tipo: 'texto', max: 120, minusculas: true, patron: PATRONES.correo,
      mensaje: 'Escribe un correo válido, por ejemplo nombre@ejemplo.com.',
    },
    telefono: {
      tipo: 'texto', patron: PATRONES.telefono,
      mensaje: 'El teléfono debe tener entre 7 y 15 dígitos (se permiten +, espacios y guiones).',
    },
    ocupacion: { tipo: 'texto', max: 80, mensaje: 'La ocupación admite hasta 80 caracteres.' },
    empresa: { tipo: 'texto', max: 120, mensaje: 'La empresa admite hasta 120 caracteres.' },
  }),

  credenciales: Object.freeze({
    nombre_usuario: {
      tipo: 'texto', requerido: true, minusculas: true, patron: PATRONES.nombreUsuario,
      mensaje: 'El usuario debe tener de 3 a 40 caracteres: letras minúsculas, números, punto, guion o guion bajo.',
    },
    contrasena: reglaContrasena,
  }),

  contrasenaNueva: Object.freeze({ contrasena: reglaContrasena }),

  idRuta: Object.freeze({
    id: { tipo: 'entero', requerido: true, min: 1, max: 2147483647, mensaje: 'El identificador no es válido.' },
  }),

  paginacion: Object.freeze({
    pagina: { tipo: 'entero', min: 1, max: 100000, porDefecto: 1, mensaje: 'La página no es válida.' },
  }),
});

module.exports = { validar, validarValor, esquemas, ROLES, TIPOS_PERSONA, PATRONES };
