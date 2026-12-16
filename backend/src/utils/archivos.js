'use strict';

// Archivos subidos (SECURITY.md §12 y §20.6; RNF-01, RNF-06, RNF-13). Reglas:
// - tamaño máximo y un solo archivo por petición, con límites también para los campos de texto;
// - tipo comprobado por el contenido (firma de PDF, JPG o PNG), nunca por la extensión ni por el MIME del cliente;
// - nombre regenerado (UUID): el nombre original no se usa ni se guarda;
// - guardados en el volumen, fuera de toda raíz pública; se entregan solo por la API tras validar permiso.

// Solo para el tipo de retorno documentado de abrir().
/** @typedef {import('node:fs').ReadStream} ReadStream */
const fsp = require('node:fs/promises');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { randomUUID } = require('node:crypto');
const multer = require('multer');

const { publico } = require('../config');
const { crearError, registrar } = require('./errores');

const { carpetaContratos, carpetaComprobantes } = publico.archivos;
const megas = (bytes) => Math.round(bytes / (1024 * 1024));
const FORMULARIO_INVALIDO = 'El formulario enviado no es válido. Recarga la página e inténtalo de nuevo.';

// Contrato firmado (RF-07): solo PDF.
const MENSAJES = Object.freeze({
  noEsPdf: 'El archivo debe ser PDF. Elige otro archivo.',
  falta: 'Adjunta el contrato firmado en PDF.',
  grande: `El archivo supera ${megas(publico.archivos.tamanoMaximoPdf)} MB. Elige un PDF más liviano.`,
  uno: 'Adjunta un solo archivo PDF en el campo del contrato.',
  formulario: FORMULARIO_INVALIDO,
});

// Comprobante de un egreso (RF-19, RNF-13): PDF, JPG o PNG.
const MENSAJES_COMPROBANTE = Object.freeze({
  noValido: 'El comprobante debe ser PDF, JPG o PNG. Elige otro archivo.',
  falta: 'Adjunta el comprobante en PDF, JPG o PNG.',
  grande: `El comprobante supera ${megas(publico.archivos.tamanoMaximoComprobante)} MB. Elige un archivo más liviano.`,
  uno: 'Adjunta un solo archivo en el campo del comprobante.',
  formulario: FORMULARIO_INVALIDO,
});

/** Tipo que se envía al entregar cada formato (fijo: nunca el que mandó el cliente). */
const TIPOS_MIME = Object.freeze({ pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' });

const FIRMA_PDF = Buffer.from('%PDF-', 'latin1');
const FIN_PDF = Buffer.from('%%EOF', 'latin1');
const FIRMA_JPG = Buffer.from([0xff, 0xd8, 0xff]);
const FIN_JPG = Buffer.from([0xff, 0xd9]);
const FIRMA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CABECERA_PNG = Buffer.from('IHDR', 'latin1');
const FIN_PNG = Buffer.from([0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]); // fragmento IEND con su CRC
const ZONA_FIN = 1024; // el marcador de fin va al final; se tolera relleno o saltos de línea posteriores

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const NOMBRE_GUARDADO = new RegExp(
  `^(?:${carpetaContratos}/${UUID}\\.pdf|${carpetaComprobantes}/${UUID}\\.(?:pdf|jpg|png))$`,
);

/** Nombre de campo que se puede devolver en `campos` sin reflejar texto arbitrario del cliente. */
const CAMPO_SEGURO = /^[a-z_]{1,50}$/;

/**
 * Crea un middleware que recibe un formulario multipart con, a lo sumo, un archivo en el campo `archivo`.
 * Traduce los errores de la librería a respuestas claras (413 por tamaño; 400 en lo demás).
 * @param {number} tamanoMaximo bytes
 * @param {{ grande: string, uno: string, formulario: string }} mensajes
 */
function crearReceptor(tamanoMaximo, mensajes) {
  const subida = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: tamanoMaximo,
      files: 1,
      fields: 20,
      fieldNameSize: 50,
      fieldSize: 10 * 1024,
      parts: 21,
      headerPairs: 50,
    },
  }).single('archivo');

  return function recibirArchivo(req, res, next) {
    subida(req, res, (error) => {
      if (!error) {
        next();
        return;
      }
      if (error instanceof multer.MulterError) {
        if (error.code === 'LIMIT_FILE_SIZE') {
          next(crearError.demasiadoGrande(mensajes.grande));
          return;
        }
        const delArchivo = ['LIMIT_FILE_COUNT', 'LIMIT_UNEXPECTED_FILE'].includes(error.code);
        const mensaje = delArchivo ? mensajes.uno : mensajes.formulario;
        const campo = !delArchivo && typeof error.field === 'string' && CAMPO_SEGURO.test(error.field)
          ? error.field
          : 'archivo';
        next(crearError.datos({ [campo]: mensaje }, mensaje));
        return;
      }
      // Cualquier otro fallo al leer el formulario (multipart cortado o mal formado, límites del analizador)
      // es un problema de la petición: 400 sin detalles, nunca un 500.
      registrar('info', 'Formulario multipart rechazado', { motivo: error?.name ?? 'desconocido' });
      next(crearError.datos({ archivo: mensajes.formulario }, mensajes.formulario));
    });
  };
}

const recibirPdf = crearReceptor(publico.archivos.tamanoMaximoPdf, MENSAJES);
const recibirComprobante = crearReceptor(publico.archivos.tamanoMaximoComprobante, MENSAJES_COMPROBANTE);

const empiezaCon = (contenido, firma) => contenido.subarray(0, firma.length).equals(firma);
const terminaCerca = (contenido, fin) => contenido.subarray(Math.max(0, contenido.length - ZONA_FIN)).includes(fin);

/**
 * ¿El contenido es un PDF? Empieza con `%PDF-` y tiene el marcador `%%EOF` al final.
 * Un HTML, un SVG o un ejecutable renombrado a .pdf no cumplen.
 * @param {Buffer | undefined} contenido
 */
function esPdf(contenido) {
  if (!Buffer.isBuffer(contenido) || contenido.length < FIRMA_PDF.length + FIN_PDF.length) return false;
  return empiezaCon(contenido, FIRMA_PDF) && terminaCerca(contenido, FIN_PDF);
}

/** JPG: empieza con el marcador SOI (FF D8 FF) y termina con EOI (FF D9). */
function esJpg(contenido) {
  if (contenido.length < FIRMA_JPG.length + FIN_JPG.length) return false;
  return empiezaCon(contenido, FIRMA_JPG) && terminaCerca(contenido, FIN_JPG);
}

/** PNG: firma de 8 bytes, el primer fragmento es IHDR y el archivo termina exactamente en el fragmento IEND. */
function esPng(contenido) {
  if (contenido.length < FIRMA_PNG.length + 8 + FIN_PNG.length) return false;
  return empiezaCon(contenido, FIRMA_PNG)
    && contenido.subarray(12, 16).equals(CABECERA_PNG)
    && contenido.subarray(contenido.length - FIN_PNG.length).equals(FIN_PNG);
}

/**
 * Formato del comprobante según su contenido; null si no es PDF, JPG ni PNG.
 * @param {Buffer | undefined} contenido
 * @returns {'pdf' | 'jpg' | 'png' | null}
 */
function formatoDelComprobante(contenido) {
  if (!Buffer.isBuffer(contenido)) return null;
  if (esPdf(contenido)) return 'pdf';
  if (esJpg(contenido)) return 'jpg';
  if (esPng(contenido)) return 'png';
  return null;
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
 * Error por campo si el comprobante falta o no es PDF, JPG ni PNG; null si es válido.
 * @param {{ buffer: Buffer } | undefined} archivo
 * @returns {string | null}
 */
function problemaDelComprobante(archivo) {
  if (!archivo) return MENSAJES_COMPROBANTE.falta;
  return formatoDelComprobante(archivo.buffer) ? null : MENSAJES_COMPROBANTE.noValido;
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
 * Guarda un archivo ya comprobado con un nombre nuevo. Devuelve la ruta relativa que va a la base.
 * @param {Buffer} contenido
 * @param {string} carpeta
 * @param {'pdf' | 'jpg' | 'png'} formato
 * @returns {Promise<string>}
 */
async function guardar(contenido, carpeta, formato) {
  const relativa = `${carpeta}/${randomUUID()}.${formato}`;
  const completa = rutaSegura(relativa);
  await fsp.mkdir(path.dirname(completa), { recursive: true, mode: 0o750 });
  try {
    await fsp.writeFile(completa, contenido, { flag: 'wx', mode: 0o640 });
  } catch (error) {
    // Si la escritura se cortó (disco lleno, permisos), no queda un archivo a medias en el volumen.
    if (error.code !== 'EEXIST') {
      await fsp.unlink(completa).catch((fallo) => {
        registrar('error', 'No se pudo borrar un archivo escrito a medias', { archivo: relativa, codigo: fallo.code });
      });
    }
    throw error;
  }
  return relativa;
}

/**
 * Guarda el PDF de un contrato ya comprobado.
 * @param {Buffer} contenido
 */
function guardarPdf(contenido) {
  return guardar(contenido, carpetaContratos, 'pdf');
}

/**
 * Guarda un comprobante con la extensión de su formato real (comprobado por contenido).
 * @param {Buffer} contenido
 */
function guardarComprobante(contenido) {
  const formato = formatoDelComprobante(contenido);
  if (!formato) throw new Error('Comprobante sin formato válido.');
  return guardar(contenido, carpetaComprobantes, formato);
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
 * @returns {Promise<{ flujo: ReadStream, tamano: number, formato: 'pdf' | 'jpg' | 'png' }
 *   | { problema: 'ruta' | 'falta' }>}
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
    // La extensión la fijó guardar() tras comprobar el contenido, y rutaSegura() solo admite pdf, jpg o png.
    const formato = /** @type {'pdf' | 'jpg' | 'png'} */ (path.extname(completa).slice(1));
    return { flujo: manejador.createReadStream({ autoClose: true }), tamano: datos.size, formato };
  } catch (error) {
    await manejador.close().catch(() => {});
    throw error;
  }
}

/**
 * Envía un archivo ya abierto para verlo en el navegador (`inline`), con tipo fijo según su formato real,
 * `nosniff` y un nombre genérico. Si la descarga se corta, solo se deja constancia: las cabeceras ya salieron.
 * @param {import('express').Response} res
 * @param {{ flujo: ReadStream, tamano: number, formato: 'pdf' | 'jpg' | 'png' }} abierto
 * @param {string} nombreBase nombre sin extensión, solo letras, números y guiones (p. ej. `contrato-4`)
 * @param {Record<string, unknown>} contexto datos para el registro (identificadores, nunca contenidos)
 */
async function enviar(res, abierto, nombreBase, contexto) {
  res.set({
    'Content-Type': TIPOS_MIME[abierto.formato],
    'Content-Length': String(abierto.tamano),
    'Content-Disposition': `inline; filename="${nombreBase}.${abierto.formato}"`,
    'X-Content-Type-Options': 'nosniff',
  });
  try {
    await pipeline(abierto.flujo, res);
  } catch (error) {
    if (!res.headersSent) {
      // Falló la lectura antes de enviar nada: se quitan las cabeceras del archivo y responde el manejador central.
      for (const cabecera of ['Content-Type', 'Content-Length', 'Content-Disposition']) res.removeHeader(cabecera);
      abierto.flujo.destroy();
      throw error;
    }
    if (error.code === 'ERR_STREAM_PREMATURE_CLOSE') {
      registrar('info', 'El cliente cerró la descarga antes de terminar', contexto);
    } else {
      registrar('error', 'Falló el envío de un archivo', { ...contexto, codigo: error.code });
    }
    abierto.flujo.destroy();
    if (!res.writableEnded) res.destroy();
  }
}

module.exports = {
  enviar,
  recibirPdf,
  recibirComprobante,
  esPdf,
  formatoDelComprobante,
  problemaDelPdf,
  problemaDelComprobante,
  guardarPdf,
  guardarComprobante,
  borrar,
  abrir,
  rutaSegura,
  MENSAJES,
  MENSAJES_COMPROBANTE,
  TIPOS_MIME,
};
