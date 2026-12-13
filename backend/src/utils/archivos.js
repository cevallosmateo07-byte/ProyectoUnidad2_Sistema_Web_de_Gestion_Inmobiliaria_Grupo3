'use strict';

// Archivos subidos (SECURITY.md §12 y §20.6; RNF-01, RNF-06, RNF-13). Reglas:
// - tamaño máximo y un solo archivo por petición, con límites también para los campos de texto;
// - tipo comprobado por el contenido (firma del PDF), nunca por la extensión ni por el MIME que manda el cliente;
// - nombre regenerado (UUID): el nombre original no se usa ni se guarda;
// - guardados en el volumen, fuera de toda raíz pública; se entregan solo por la API tras validar permiso.

// Solo para el tipo de retorno documentado de abrir().
/** @typedef {import('node:fs').ReadStream} ReadStream */
const fsp = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const multer = require('multer');

const { publico } = require('../config');
const { crearError, registrar } = require('./errores');

const MEGAS = Math.round(publico.archivos.tamanoMaximoPdf / (1024 * 1024));
const MENSAJES = Object.freeze({
  noEsPdf: 'El archivo debe ser PDF. Elige otro archivo.',
  falta: 'Adjunta el contrato firmado en PDF.',
  grande: `El archivo supera ${MEGAS} MB. Elige un PDF más liviano.`,
  uno: 'Adjunta un solo archivo PDF en el campo del contrato.',
  formulario: 'El formulario enviado no es válido. Recarga la página e inténtalo de nuevo.',
});

const FIRMA_PDF = Buffer.from('%PDF-', 'latin1');
const FIN_PDF = Buffer.from('%%EOF', 'latin1');
const ZONA_FIN = 1024; // el marcador de fin va al final; se tolera relleno o saltos de línea posteriores
const NOMBRE_GUARDADO = /^contratos\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/;

const subida = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: publico.archivos.tamanoMaximoPdf,
    files: 1,
    fields: 20,
    fieldNameSize: 50,
    fieldSize: 10 * 1024,
    parts: 21,
    headerPairs: 50,
  },
}).single('archivo');

/** Nombre de campo que se puede devolver en `campos` sin reflejar texto arbitrario del cliente. */
const CAMPO_SEGURO = /^[a-z_]{1,50}$/;

/**
 * Middleware: recibe un formulario multipart con, a lo sumo, un PDF en el campo `archivo`.
 * Traduce los errores de la librería a respuestas claras (413 por tamaño; 400 en lo demás).
 */
function recibirPdf(req, res, next) {
  subida(req, res, (error) => {
    if (!error) {
      next();
      return;
    }
    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        next(crearError.demasiadoGrande(MENSAJES.grande));
        return;
      }
      const delArchivo = ['LIMIT_FILE_COUNT', 'LIMIT_UNEXPECTED_FILE'].includes(error.code);
      const mensaje = delArchivo ? MENSAJES.uno : MENSAJES.formulario;
      const campo = !delArchivo && typeof error.field === 'string' && CAMPO_SEGURO.test(error.field)
        ? error.field
        : 'archivo';
      next(crearError.datos({ [campo]: mensaje }, mensaje));
      return;
    }
    // Cualquier otro fallo al leer el formulario (multipart cortado o mal formado, límites del analizador)
    // es un problema de la petición: 400 sin detalles, nunca un 500.
    registrar('info', 'Formulario multipart rechazado', { motivo: error?.name ?? 'desconocido' });
    next(crearError.datos({ archivo: MENSAJES.formulario }, MENSAJES.formulario));
  });
}

/**
 * ¿El contenido es un PDF? Empieza con `%PDF-` y tiene el marcador `%%EOF` al final.
 * Un HTML, un SVG o un ejecutable renombrado a .pdf no cumplen.
 * @param {Buffer | undefined} contenido
 */
function esPdf(contenido) {
  if (!Buffer.isBuffer(contenido) || contenido.length < FIRMA_PDF.length + FIN_PDF.length) return false;
  if (!contenido.subarray(0, FIRMA_PDF.length).equals(FIRMA_PDF)) return false;
  return contenido.subarray(Math.max(0, contenido.length - ZONA_FIN)).includes(FIN_PDF);
}

/**
 * Error por campo si el archivo falta o no es PDF; null si es válido.
 * @param {{ buffer: Buffer } | undefined} archivo
 * @returns {string | null}
 */
function problemaDelPdf(archivo) {
  if (!archivo) return MENSAJES.falta;
  return esPdf(archivo.buffer) ? null : MENSAJES.noEsPdf;
}

/**
 * Ruta absoluta dentro del volumen para un nombre guardado. Rechaza cualquier otra forma (../, absolutas…).
 * @param {string} relativa
 */
function rutaSegura(relativa) {
  if (typeof relativa !== 'string' || !NOMBRE_GUARDADO.test(relativa)) {
    throw new Error('Ruta de archivo no válida.');
  }
  const base = path.resolve(publico.archivos.directorio);
  const completa = path.resolve(base, relativa);
  if (!completa.startsWith(base + path.sep)) throw new Error('Ruta de archivo fuera del volumen.');
  return completa;
}

/**
 * Guarda un PDF ya comprobado con un nombre nuevo. Devuelve la ruta relativa que va a la base.
 * @param {Buffer} contenido
 * @returns {Promise<string>}
 */
async function guardarPdf(contenido) {
  const relativa = `${publico.archivos.carpetaContratos}/${randomUUID()}.pdf`;
  const completa = rutaSegura(relativa);
  await fsp.mkdir(path.dirname(completa), { recursive: true, mode: 0o750 });
  try {
    await fsp.writeFile(completa, contenido, { flag: 'wx', mode: 0o640 });
  } catch (error) {
    // Si la escritura se cortó (disco lleno, permisos), no queda un archivo a medias en el volumen.
    if (error.code !== 'EEXIST') await fsp.unlink(completa).catch(() => {});
    throw error;
  }
  return relativa;
}

/**
 * Borra un archivo guardado (por ejemplo, si falló el registro en la base). No falla si ya no existe.
 * @param {string} relativa
 */
async function borrar(relativa) {
  try {
    await fsp.unlink(rutaSegura(relativa));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

/**
 * Abre un archivo guardado para enviarlo. El archivo se abre antes de responder, así cualquier fallo
 * de lectura ocurre antes de enviar las cabeceras.
 * Devuelve `{ problema }` si la ruta guardada no es válida (`'ruta'`) o el archivo no está (`'falta'`);
 * quien llama registra el problema con su contexto.
 * @param {string} relativa
 * @returns {Promise<{ flujo: ReadStream, tamano: number } | { problema: 'ruta' | 'falta' }>}
 */
async function abrir(relativa) {
  let completa;
  try {
    completa = rutaSegura(relativa);
  } catch {
    // Una ruta guardada con otra forma no se sigue nunca (posible manipulación de la base).
    return { problema: 'ruta' };
  }
  let manejador;
  try {
    manejador = await fsp.open(completa, 'r');
  } catch (error) {
    if (error.code === 'ENOENT') return { problema: 'falta' };
    throw error;
  }
  try {
    const datos = await manejador.stat();
    if (!datos.isFile()) {
      await manejador.close();
      return { problema: 'falta' };
    }
    return { flujo: manejador.createReadStream({ autoClose: true }), tamano: datos.size };
  } catch (error) {
    await manejador.close().catch(() => {});
    throw error;
  }
}

module.exports = { recibirPdf, esPdf, problemaDelPdf, guardarPdf, borrar, abrir, rutaSegura, MENSAJES };
