'use strict';

// Envío de correo (COMP-11; RF-11; SECURITY.md §20.9). Con SMTP configurado se exige TLS y las credenciales
// vienen solo de variables de entorno; sin SMTP, el correo queda en el registro interno (desarrollo).
// Solo texto plano (sin HTML); asunto sin saltos de línea ni caracteres de control; destinatario validado.

const nodemailer = require('nodemailer');
const { publico, secretos } = require('../config');
const { PATRONES } = require('./validacion');
const { registrar } = require('./errores');

const CONTROL = /[\u0000-\u001F\u007F]/g;
const MAX_ASUNTO = 150;

/** Oculta parte del correo en los registros: "ana@ejemplo.com" → "a***@ejemplo.com". */
function enmascarar(correo) {
  const [usuario, dominio] = String(correo).split('@');
  return `${(usuario || '').slice(0, 1)}***@${dominio || ''}`;
}

/** Quita caracteres de control (impide inyectar cabeceras con \r\n) y acota la longitud. */
function limpiarAsunto(asunto) {
  return String(asunto).replace(CONTROL, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_ASUNTO);
}

function crearTransporteSmtp(smtp) {
  const transporte = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.puerto,
    secure: smtp.puerto === 465,
    requireTLS: true,
    auth: { user: smtp.usuario, pass: smtp.contrasena },
    tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
  });
  return (mensaje) => transporte.sendMail({ from: smtp.remitente, ...mensaje });
}

/** En desarrollo y pruebas: el correo queda en el registro interno, con el destinatario enmascarado. */
async function transporteRegistro(mensaje) {
  registrar('info', 'Correo (registro interno, sin SMTP)', { para: enmascarar(mensaje.to), asunto: mensaje.subject });
}

/** @type {(mensaje: { to: string, subject: string, text: string }) => Promise<unknown>} */
let transporte = publico.correo.smtpActivo && secretos.smtp ? crearTransporteSmtp(secretos.smtp) : transporteRegistro;

/**
 * Envía un correo de texto plano.
 * @param {{ para: string, asunto: string, texto: string }} mensaje
 */
async function enviar({ para, asunto, texto }) {
  const destinatario = String(para || '').trim().toLowerCase();
  if (!PATRONES.correo.test(destinatario) || destinatario.length > 120) {
    throw new Error('Destinatario de correo no válido.');
  }
  await transporte({ to: destinatario, subject: limpiarAsunto(asunto), text: String(texto) });
}

/**
 * Solo para pruebas: reemplaza el transporte (por ejemplo, para capturar los mensajes).
 * @param {typeof transporte} nuevo
 */
function fijarTransporte(nuevo) {
  if (!publico.esPrueba) throw new Error('El transporte de correo solo se puede cambiar en pruebas.');
  transporte = nuevo;
}

module.exports = { enviar, enmascarar, limpiarAsunto, fijarTransporte, modo: () => (transporte === transporteRegistro ? 'registro' : 'smtp') };
