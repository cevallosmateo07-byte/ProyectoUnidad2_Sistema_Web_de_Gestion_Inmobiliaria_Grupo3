'use strict';

// Correo de vencimiento al inquilino siete días antes (RF-11, RN-15; COMP-11). Una tarea dentro de la API
// revisa cada hora; cada contrato recibe un solo correo por fecha de vencimiento mientras el proceso siga
// vivo (registro en memoria). El correo sale solo el día exacto (siete días antes); un envío fallido se
// reintenta en cada revisión de ese mismo día. Riesgos aceptados: si la API está apagada todo ese día o el
// servidor de correo falla todo el día, el aviso no sale; un reinicio el mismo día puede repetirlo.

const { publico } = require('../config');
const contrato = require('../models/contrato');
const correo = require('./correo');
const { hoyISO } = require('./fecha');
const { registrar } = require('./errores');

const fechaLegible = (iso) => iso.split('-').reverse().join('/');

/** @param {{ inquilino: string, propiedad: string, fecha_vencimiento: string }} fila */
function mensajeDeVencimiento(fila) {
  const fecha = fechaLegible(fila.fecha_vencimiento);
  return {
    asunto: `Su contrato de arrendamiento vence el ${fecha}`,
    texto: [
      `Hola, ${fila.inquilino}:`,
      '',
      `Le recordamos que su contrato de arrendamiento de la propiedad «${fila.propiedad}» vence el ${fecha}.`,
      'Si desea renovarlo, comuníquese con el administrador de la propiedad.',
      '',
      `Este es un aviso automático de ${publico.nombreProducto}.`,
    ].join('\n'),
  };
}

/**
 * Envía los correos del día que falten. Un fallo de envío no detiene los demás y se reintenta en la
 * siguiente revisión (no se marca como enviado).
 * @param {Set<string>} enviados claves `idContrato:fechaVencimiento` ya enviadas
 * @returns {Promise<{ enviados: number, fallidos: number }>}
 */
async function procesarAvisos(enviados) {
  const filas = await contrato.paraAvisoPorCorreo({ hoy: hoyISO(), dias: publico.avisos.diasAntes });
  let enviadosAhora = 0;
  let fallidos = 0;
  for (const fila of filas) {
    const clave = `${fila.id_contrato}:${fila.fecha_vencimiento}`;
    if (enviados.has(clave)) continue;
    const { asunto, texto } = mensajeDeVencimiento(fila);
    try {
      await correo.enviar({ para: fila.correo, asunto, texto });
      enviados.add(clave);
      enviadosAhora += 1;
      registrar('info', 'Aviso de vencimiento enviado', { idContrato: fila.id_contrato, modo: correo.modo() });
    } catch (error) {
      fallidos += 1;
      // Sin el mensaje del servidor de correo: puede incluir la dirección del destinatario.
      registrar('error', 'No se pudo enviar un aviso de vencimiento', {
        idContrato: fila.id_contrato,
        error: error.name,
        codigo: error.code,
        respuestaSmtp: error.responseCode,
        comando: error.command,
      });
    }
  }
  if (fallidos > 0) {
    registrar('error', 'Revisión de avisos con envíos fallidos; se reintentan en la próxima revisión de hoy', {
      enviados: enviadosAhora, fallidos,
    });
  }
  return { enviados: enviadosAhora, fallidos };
}

/**
 * Quita del registro las claves cuya fecha de vencimiento ya pasó: ya no pueden volver a enviarse.
 * @param {Set<string>} enviados
 * @param {string} hoy
 */
function olvidarVencidos(enviados, hoy) {
  for (const clave of enviados) {
    if (clave.slice(clave.indexOf(':') + 1) < hoy) enviados.delete(clave);
  }
}

/** Arranca la revisión periódica (solo la llama servidor.js; las pruebas usan procesarAvisos). */
function iniciarAvisosProgramados() {
  const enviados = new Set();
  let enCurso = false;
  const revisar = async () => {
    // Si una revisión lenta (SMTP sin responder) sigue activa, no se lanza otra encima: evitaría duplicados.
    if (enCurso) return;
    enCurso = true;
    try {
      olvidarVencidos(enviados, hoyISO());
      await procesarAvisos(enviados);
    } catch (error) {
      registrar('error', 'Falló la revisión de avisos de vencimiento', { error: error.name, codigo: error.code });
    } finally {
      enCurso = false;
    }
  };
  setTimeout(revisar, publico.avisos.primeraRevisionMs).unref();
  setInterval(revisar, publico.avisos.intervaloMs).unref();
}

module.exports = { procesarAvisos, olvidarVencidos, iniciarAvisosProgramados, mensajeDeVencimiento };
