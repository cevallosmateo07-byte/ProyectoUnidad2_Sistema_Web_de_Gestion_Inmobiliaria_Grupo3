'use strict';

// Único borde de validación: toda entrada externa (cuerpo, parámetros, consulta, variables del script)
// pasa por un esquema antes de llegar a la lógica. Los campos que no están en el esquema se descartan.

const { publico } = require('../config');
const { ErrorHttp, crearError } = require('./errores');

const CONTROL = /[\u0000-\u001F\u007F]/;
// En textos de varias líneas se permiten tabulador y saltos de línea; el resto de controles, no.
const CONTROL_MULTILINEA = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const PATRONES = Object.freeze({
  nombre: /^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u,
  cedula: /^\d{10}$/,
  correo: /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[A-Za-z]{2,}$/,
  telefono: /^[0-9+ -]{7,15}$/,
  nombreUsuario: /^[a-z0-9._-]{3,40}$/,
  entero: /^\d{1,10}$/,
  decimal: /^\d{1,10}(\.\d{1,2})?$/,
  fecha: /^(\d{4})-(\d{2})-(\d{2})$/,
});

const ROLES = Object.freeze(['ADMINISTRADOR', 'PROPIETARIO', 'CONTADOR']);
const TIPOS_PERSONA = Object.freeze([...ROLES, 'INQUILINO', 'ADMINISTRADOR_EXTERNO']);
const MODALIDADES = Object.freeze(['TRADICIONAL', 'TEMPORAL']);
const ANIO_MINIMO = 1900;
const TIPOS_CONTRATO = Object.freeze(['ARRENDAMIENTO', 'ADMINISTRACION']);
const ESTADOS_CONTRATO = Object.freeze(['POR_INICIAR', 'VIGENTE', 'VENCIDO', 'TERMINADO']);
const PORCENTAJES_COMISION = Object.freeze(['20', '25', '30']);
const reglaId = (mensaje, requerido = true) => ({ tipo: 'entero', requerido, min: 1, max: 2147483647, mensaje });

/**
 * @typedef {object} Regla
 * @property {'texto' | 'contrasena' | 'entero' | 'decimal' | 'booleano' | 'fecha' | 'enumeracion'} tipo
 * @property {boolean} [requerido]
 * @property {number} [min] longitud mínima (texto) o valor mínimo (entero, decimal)
 * @property {number} [max] longitud máxima (texto) o valor máximo (entero, decimal)
 * @property {number} [mayorQue] valor que el decimal debe superar (límite exclusivo)
 * @property {RegExp} [patron]
 * @property {readonly string[]} [valores] valores permitidos (enumeracion)
 * @property {boolean} [minusculas]
 * @property {boolean} [multilinea]
 * @property {string} mensaje mensaje para el usuario si el valor no es válido
 * @property {string | number | boolean | null} [porDefecto]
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
      if ((regla.multilinea ? CONTROL_MULTILINEA : CONTROL).test(valor)) return { error: regla.mensaje };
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
    case 'decimal': {
      // Importes y medidas: hasta 2 decimales, sin notación científica ni signos. Se devuelve como texto
      // para que PostgreSQL lo guarde en NUMERIC sin redondeos de coma flotante (RNF-02).
      const texto = typeof entrada === 'number' ? String(entrada) : entrada;
      if (typeof texto !== 'string' || !PATRONES.decimal.test(texto.trim())) return { error: regla.mensaje };
      const limpio = texto.trim();
      const valor = Number(limpio);
      if (regla.mayorQue !== undefined && !(valor > regla.mayorQue)) return { error: regla.mensaje };
      if (regla.min !== undefined && valor < regla.min) return { error: regla.mensaje };
      if (regla.max !== undefined && valor > regla.max) return { error: regla.mensaje };
      return { valor: limpio };
    }
    case 'fecha': {
      // Fecha del calendario AAAA-MM-DD (sin hora ni zona); se rechazan días que no existen (2026-02-30).
      if (typeof entrada !== 'string') return { error: regla.mensaje };
      const partes = PATRONES.fecha.exec(entrada.trim());
      if (!partes) return { error: regla.mensaje };
      const [anio, mes, dia] = partes.slice(1).map(Number);
      const calendario = new Date(Date.UTC(anio, mes - 1, dia));
      const existe = calendario.getUTCFullYear() === anio && calendario.getUTCMonth() === mes - 1
        && calendario.getUTCDate() === dia;
      if (!existe || anio < ANIO_MINIMO || anio > 2100) return { error: regla.mensaje };
      return { valor: entrada.trim() };
    }
    case 'booleano': {
      if (entrada === true || entrada === 'true') return { valor: true };
      if (entrada === false || entrada === 'false') return { valor: false };
      return { error: regla.mensaje };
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

/**
 * Valida varios esquemas y junta todos los errores por campo en una sola respuesta 400.
 * @param {Array<[Record<string, Regla>, unknown]>} pares
 * @returns {Record<string, any>}
 */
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

  // CR-12 propuesto: filtro por tipo en GET /api/usuarios (selección de propietario, inquilino o administrador externo).
  listaPersonas: Object.freeze({
    pagina: { tipo: 'entero', min: 1, max: 100000, porDefecto: 1, mensaje: 'La página no es válida.' },
    tipo: { tipo: 'enumeracion', valores: TIPOS_PERSONA, mensaje: 'El tipo de persona no es válido.' },
  }),

  // Propiedad (RF-01, RF-03; RN-03). `id_propietario` solo lo usa el administrador; el año máximo
  // (el actual) lo comprueba el controlador con la fecha de utils/fecha.js.
  propiedad: Object.freeze({
    nombre: { tipo: 'texto', requerido: true, min: 2, max: 100, mensaje: 'Escribe el nombre de la propiedad (de 2 a 100 caracteres).' },
    id_tipo_propiedad: { tipo: 'entero', requerido: true, min: 1, max: 2147483647, mensaje: 'Elige el tipo de propiedad.' },
    ubicacion: { tipo: 'texto', requerido: true, min: 3, max: 200, mensaje: 'Escribe la ubicación (de 3 a 200 caracteres).' },
    metros_cuadrados: {
      tipo: 'decimal', requerido: true, mayorQue: 0, max: 999999.99,
      mensaje: 'Escribe los metros cuadrados: un número mayor que 0, con hasta 2 decimales.',
    },
    costo_total: {
      tipo: 'decimal', requerido: true, min: 0, max: 9999999999.99,
      mensaje: 'Escribe el costo total en dólares: 0 o más, con hasta 2 decimales.',
    },
    anio_adquisicion: {
      tipo: 'entero', requerido: true, min: ANIO_MINIMO, max: 9999,
      mensaje: `Escribe el año de adquisición (desde ${ANIO_MINIMO} hasta el año actual).`,
    },
    modalidad: { tipo: 'enumeracion', requerido: true, valores: MODALIDADES, mensaje: 'Elige la modalidad de renta.' },
    amoblada: { tipo: 'booleano', porDefecto: false, mensaje: 'Indica si la propiedad está amoblada.' },
    caracteristicas: {
      tipo: 'texto', max: 2000, multilinea: true,
      mensaje: 'Las características admiten hasta 2000 caracteres.',
    },
  }),

  // Contrato (RF-07 a RF-09; API-03). Llega como multipart: todo es texto. Los datos propios del tipo
  // van en esquemas aparte; el controlador responde 422 si faltan (DADS §7) y 400 si están mal escritos.
  contrato: Object.freeze({
    id_propiedad: reglaId('Elige la propiedad.'),
    tipo: { tipo: 'enumeracion', requerido: true, valores: TIPOS_CONTRATO, mensaje: 'Elige el tipo de contrato.' },
    fecha_firma: { tipo: 'fecha', requerido: true, mensaje: 'Escribe la fecha de firma (dd/mm/aaaa).' },
    fecha_inicio: { tipo: 'fecha', requerido: true, mensaje: 'Escribe la fecha de inicio (dd/mm/aaaa).' },
    fecha_vencimiento: { tipo: 'fecha', requerido: true, mensaje: 'Escribe la fecha de vencimiento (dd/mm/aaaa).' },
  }),

  contratoArrendamiento: Object.freeze({
    id_inquilino: reglaId('Elige el inquilino.'),
    canon_mensual: {
      tipo: 'decimal', requerido: true, mayorQue: 0, max: 9999999999.99,
      mensaje: 'Escribe el canon mensual en dólares: mayor que 0, con hasta 2 decimales.',
    },
    garantia: {
      tipo: 'decimal', requerido: true, min: 0, max: 9999999999.99,
      mensaje: 'Escribe la garantía en dólares: 0 o más, con hasta 2 decimales.',
    },
  }),

  contratoAdministracion: Object.freeze({
    id_administrador: reglaId('Elige el administrador externo.'),
    porcentaje_comision: {
      tipo: 'enumeracion', requerido: true, valores: PORCENTAJES_COMISION,
      mensaje: 'Elige el porcentaje del administrador: 20 %, 25 % o 30 %.',
    },
  }),

  listaContratos: Object.freeze({
    pagina: { tipo: 'entero', min: 1, max: 100000, porDefecto: 1, mensaje: 'La página no es válida.' },
    estado: {
      tipo: 'enumeracion', valores: ESTADOS_CONTRATO, porDefecto: 'VIGENTE',
      mensaje: 'El estado del contrato no es válido.',
    },
  }),

  propietarioDeLaPropiedad: Object.freeze({
    id_propietario: { tipo: 'entero', requerido: true, min: 1, max: 2147483647, mensaje: 'Elige el propietario.' },
  }),
});

module.exports = {
  validar, validarVarios, validarValor, vacio, esquemas, ROLES, TIPOS_PERSONA, MODALIDADES, ANIO_MINIMO, PATRONES,
};
