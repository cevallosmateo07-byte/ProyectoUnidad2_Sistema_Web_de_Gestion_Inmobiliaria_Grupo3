// Único punto de llamada al backend (mismo origen, /api). Maneja errores y la sesión vencida.

import { RUTAS } from './config.js';

const MENSAJE_RED = 'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.';
const MENSAJE_INESPERADO = 'Ocurrió un error inesperado. Inténtalo de nuevo en unos minutos.';
// Si el proxy corta la subida antes de llegar a la API, la respuesta 413 no trae nuestro JSON.
const MENSAJE_DEMASIADO_GRANDE = 'El archivo es demasiado grande. Elige un PDF de 10 MB o menos.';

export class ErrorApi extends Error {
  /**
   * @param {number} estado código HTTP (0 si no hubo respuesta)
   * @param {string} mensaje texto para el usuario
   * @param {Record<string, string>} [campos] errores por campo
   */
  constructor(estado, mensaje, campos = {}) {
    super(mensaje);
    this.estado = estado;
    this.campos = campos;
  }
}

/**
 * @param {'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'} metodo
 * @param {string} ruta ruta bajo /api, por ejemplo '/auth/sesion'
 * @param {unknown} [cuerpo] objeto JSON, o FormData para formularios con archivos
 * @param {{ redirigirSiNoHaySesion?: boolean }} [opciones]
 */
export async function solicitar(metodo, ruta, cuerpo, opciones = {}) {
  const redirigir = opciones.redirigirSiNoHaySesion !== false;
  const init = {
    method: metodo,
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  };
  if (cuerpo instanceof FormData) {
    init.body = cuerpo; // el navegador pone el Content-Type multipart con su separador
  } else if (cuerpo !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(cuerpo);
  }

  let respuesta;
  try {
    respuesta = await fetch(`/api${ruta}`, init);
  } catch {
    throw new ErrorApi(0, MENSAJE_RED);
  }

  if (respuesta.status === 401 && redirigir) {
    window.location.assign(RUTAS.acceso);
    throw new ErrorApi(401, 'Tu sesión terminó. Vuelve a iniciar sesión.');
  }

  if (respuesta.status === 204) return null;

  let datos = null;
  try {
    datos = await respuesta.json();
  } catch {
    datos = null;
  }

  if (!respuesta.ok) {
    const respaldo = respuesta.status === 413 ? MENSAJE_DEMASIADO_GRANDE : MENSAJE_INESPERADO;
    const mensaje = datos && typeof datos.error === 'string' ? datos.error : respaldo;
    const campos = datos && datos.campos && typeof datos.campos === 'object' ? datos.campos : {};
    throw new ErrorApi(respuesta.status, mensaje, campos);
  }
  if (datos === null) throw new ErrorApi(respuesta.status, MENSAJE_INESPERADO);
  return datos;
}

/**
 * Texto seguro para mostrar: el mensaje de la API, o uno genérico si el error es de programación.
 * @param {unknown} error
 */
export function mensajeParaUsuario(error) {
  if (error instanceof ErrorApi) return error.message;
  console.error(error);
  return MENSAJE_INESPERADO;
}

export const api = Object.freeze({
  get: (ruta, opciones) => solicitar('GET', ruta, undefined, opciones),
  post: (ruta, cuerpo, opciones) => solicitar('POST', ruta, cuerpo, opciones),
  put: (ruta, cuerpo, opciones) => solicitar('PUT', ruta, cuerpo, opciones),
  patch: (ruta, cuerpo, opciones) => solicitar('PATCH', ruta, cuerpo, opciones),
});
