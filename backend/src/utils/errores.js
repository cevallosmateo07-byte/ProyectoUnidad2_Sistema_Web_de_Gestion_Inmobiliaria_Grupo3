'use strict';

// Errores centralizados: mensaje claro y genérico al usuario; detalle solo en el registro interno.

const MENSAJES = Object.freeze({
  datos: 'Revisa los datos marcados e inténtalo de nuevo.',
  sinSesion: 'Inicia sesión para continuar.',
  sinPermiso: 'No tienes permiso para esta acción.',
  noExiste: 'No se encontró lo que buscas.',
  conflicto: 'Ya existe un registro con esos datos.',
  demasiadoGrande: 'La solicitud es demasiado grande.',
  interno: 'Ocurrió un error inesperado. Inténtalo de nuevo en unos minutos.',
});

// Restricciones UNIQUE de db/schema.sql → campo del formulario y mensaje.
const CONFLICTOS = Object.freeze({
  persona_cedula_key: { campo: 'cedula', mensaje: 'Ya existe una persona con esa cédula.' },
  persona_nombre_usuario_key: { campo: 'nombre_usuario', mensaje: 'Ese usuario ya está en uso. Elige otro.' },
});

class ErrorHttp extends Error {
  /**
   * @param {number} estado
   * @param {string} mensaje
   * @param {Record<string, string>} [campos] errores por campo
   */
  constructor(estado, mensaje, campos) {
    super(mensaje);
    this.estado = estado;
    this.campos = campos;
  }
}

const crearError = Object.freeze({
  datos: (campos, mensaje = MENSAJES.datos) => new ErrorHttp(400, mensaje, campos),
  sinSesion: () => new ErrorHttp(401, MENSAJES.sinSesion),
  credenciales: (mensaje) => new ErrorHttp(401, mensaje),
  sinPermiso: () => new ErrorHttp(403, MENSAJES.sinPermiso),
  noExiste: (mensaje = MENSAJES.noExiste) => new ErrorHttp(404, mensaje),
  conflicto: (mensaje = MENSAJES.conflicto) => new ErrorHttp(409, mensaje),
  regla: (mensaje, campos) => new ErrorHttp(422, mensaje, campos),
  demasiadoGrande: (mensaje = MENSAJES.demasiadoGrande) => new ErrorHttp(413, mensaje),
});

/**
 * Registro interno en una línea JSON. Nunca recibe contraseñas, hashes, cookies ni cuerpos completos.
 * @param {'info' | 'error'} nivel
 * @param {string} mensaje
 * @param {Record<string, unknown>} [datos]
 */
function registrar(nivel, mensaje, datos = {}) {
  if (process.env.NODE_ENV === 'test' && nivel === 'info') return;
  const linea = JSON.stringify({ fecha: new Date().toISOString(), nivel, mensaje, ...datos });
  if (nivel === 'error') console.error(linea);
  else console.log(linea);
}

function rutaNoEncontrada(req, res) {
  res.status(404).json({ error: MENSAJES.noExiste });
}

// Express reconoce el manejador de errores por sus cuatro parámetros (next no se usa).
function manejadorErrores(error, req, res, next) {
  // Si la respuesta ya empezó (por ejemplo, un archivo a medio enviar), Express cierra la conexión.
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error instanceof ErrorHttp) {
    const cuerpo = { error: error.message };
    if (error.campos) cuerpo.campos = error.campos;
    res.status(error.estado).json(cuerpo);
    return;
  }
  if (error && error.type === 'entity.parse.failed') {
    res.status(400).json({ error: MENSAJES.datos });
    return;
  }
  if (error && error.type === 'entity.too.large') {
    res.status(413).json({ error: MENSAJES.demasiadoGrande });
    return;
  }
  if (error && error.code === '23505') {
    // Se indica qué campo choca, sin exponer nombres internos ni el valor (error.detail no se usa).
    const conflicto = CONFLICTOS[error.constraint];
    registrar('info', 'Registro duplicado', { restriccion: error.constraint });
    res.status(409).json(conflicto
      ? { error: MENSAJES.conflicto, campos: { [conflicto.campo]: conflicto.mensaje } }
      : { error: MENSAJES.conflicto });
    return;
  }
  registrar('error', 'Error no controlado', {
    metodo: req.method,
    ruta: req.path,
    nombre: error && error.name,
    codigo: error && error.code,
    detalle: error && error.message,
  });
  res.status(500).json({ error: MENSAJES.interno });
}

module.exports = { ErrorHttp, crearError, registrar, rutaNoEncontrada, manejadorErrores, MENSAJES };
