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
    /** @type {Record<string, unknown> | undefined} datos extra solo para el registro interno (nunca se responden) */
    this.registro = undefined;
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
 * Destino de las líneas del registro. En pruebas solo se escriben los errores; las pruebas pueden reemplazar
 * `escribir` para leer lo que se registra.
 */
const salida = {
  /**
   * @param {'info' | 'aviso' | 'error'} nivel
   * @param {string} linea
   */
  escribir(nivel, linea) {
    if (process.env.NODE_ENV === 'test' && nivel !== 'error') return;
    if (nivel === 'error') console.error(linea);
    else if (nivel === 'aviso') console.warn(linea);
    else console.log(linea);
  },
};

/**
 * Registro interno en una línea JSON. Nunca recibe contraseñas, hashes, cookies ni cuerpos completos.
 * @param {'info' | 'aviso' | 'error'} nivel
 * @param {string} mensaje
 * @param {Record<string, unknown>} [datos]
 */
function registrar(nivel, mensaje, datos = {}) {
  // Los campos base van después: un dato extra no puede pisar la fecha, el nivel ni el mensaje.
  // El registro nunca debe cambiar la respuesta: si algo falla al escribirlo, se avisa por stderr y se sigue.
  let linea;
  try {
    linea = JSON.stringify({ ...datos, fecha: new Date().toISOString(), nivel, mensaje });
  } catch (fallo) {
    linea = JSON.stringify({
      fecha: new Date().toISOString(), nivel: 'error', mensaje: 'Registro no serializable', original: mensaje,
      motivo: fallo && fallo.name,
    });
  }
  try {
    salida.escribir(nivel, linea);
  } catch {
    process.stderr.write(`${linea}\n`);
  }
}

/** Ruta sin la consulta y con tope de longitud (la ruta la escribe el cliente). */
const rutaParaRegistro = (req) => String(req.originalUrl || req.url || '').split('?')[0].slice(0, 200);

/**
 * Evento de seguridad (SECURITY.md §17): quién (persona de la sesión; null si el control va antes de leerla,
 * como el origen o el límite general), qué ruta y desde qué IP. Nunca recibe contraseñas, cookies ni cuerpos.
 * @param {string} evento
 * @param {import('express').Request} req
 * @param {Record<string, unknown>} [datos] datos extra; no pueden pisar los campos base
 * @param {'aviso' | 'error'} [nivel]
 */
function registrarSeguridad(evento, req, datos = {}, nivel = 'aviso') {
  const usuario = req.session && req.session.usuario;
  registrar(nivel, evento, {
    ...datos,
    seguridad: true,
    persona: usuario && Number.isInteger(usuario.idPersona) ? usuario.idPersona : null,
    metodo: req.method,
    ruta: rutaParaRegistro(req),
    ip: req.ip || null,
  });
}

/**
 * Manejador para los límites de peticiones (express-rate-limit): responde 429 con el mensaje dado y registra el
 * evento **una vez por clave y ventana**, para que una ráfaga no llene el registro (cada 429 escribiría una línea).
 * @param {string | ((req: import('express').Request) => string)} mensaje
 * @param {string} limite nombre del límite alcanzado
 */
function responderLimite(mensaje, limite) {
  /** @type {Map<string, number>} clave → fin de la ventana ya registrada (ms); identifica la ventana */
  const registradas = new Map();
  return function limiteAlcanzado(req, res) {
    const info = req.rateLimit;
    const ahora = Date.now();
    const clave = info && typeof info.key === 'string' ? info.key : '';
    const fin = info && info.resetTime instanceof Date ? info.resetTime.getTime() : ahora + 60 * 1000;
    if (registradas.get(clave) !== fin) {
      for (const [otra, finOtra] of registradas) if (finOtra <= ahora) registradas.delete(otra);
      registradas.set(clave, fin);
      registrarSeguridad('Límite de peticiones alcanzado', req, { estado: 429, limite });
    }
    res.status(429).json({ error: typeof mensaje === 'function' ? mensaje(req) : mensaje });
  };
}

/** Error de PostgreSQL: trae un código SQLSTATE de cinco caracteres y una gravedad. */
const esErrorDeBase = (error) => Boolean(error) && typeof error.severity === 'string'
  && typeof error.code === 'string' && /^[0-9A-Z]{5}$/.test(error.code);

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
    if (error.estado === 403) {
      // Un rechazo por origen suele ser un ORIGEN_PERMITIDO mal configurado: va como error para que se vea.
      const porOrigen = error.registro && error.registro.motivo === 'origen';
      registrarSeguridad(porOrigen ? 'Escritura rechazada por origen' : 'Acceso denegado', req,
        { estado: 403, ...error.registro }, porOrigen ? 'error' : 'aviso');
    }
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
  // El mensaje de PostgreSQL puede citar valores que escribió el usuario: de la base solo se guardan el código,
  // la restricción y los campos estructurados que nunca llevan valores (tabla, columna, tipo, rutina, gravedad).
  const deBase = esErrorDeBase(error);
  const esError = error instanceof Error;
  registrar('error', 'Error no controlado', {
    metodo: req.method,
    ruta: rutaParaRegistro(req),
    nombre: esError ? error.name : typeof error,
    codigo: error && error.code,
    ...(deBase
      ? {
        restriccion: error.constraint ?? null,
        tabla: error.table ?? null,
        columna: error.column ?? null,
        tipoDato: error.dataType ?? null,
        rutina: error.routine ?? null,
        gravedad: error.severity,
      }
      : {
        detalle: esError ? error.message : null,
        // Solo las primeras líneas de la pila: archivo y línea, para diagnosticar.
        pila: esError && error.stack ? error.stack.split('\n').slice(1, 6).map((l) => l.trim()).join(' | ') : null,
      }),
  });
  res.status(500).json({ error: MENSAJES.interno });
}

module.exports = {
  ErrorHttp, crearError, registrar, registrarSeguridad, responderLimite, salida, rutaNoEncontrada, manejadorErrores,
  MENSAJES,
};
