'use strict';

// Avisos de vencimiento (API-12; RF-11, RN-15) con fecha simulada: en la plataforma (solo los del usuario)
// y por correo al inquilino siete días antes (registro interno en desarrollo; aquí, transporte capturado).

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const {
  prepararBase, crearUsuario, crearPersona, crearPropiedad, insertarContrato, iniciarServidor, Cliente, db,
} = require('./ayudantes/entorno');
const fecha = require('../src/utils/fecha');
const correo = require('../src/utils/correo');
const { procesarAvisos, olvidarVencidos } = require('../src/utils/avisos');

const fijarHoy = (iso) => fecha.fijarReloj(() => new Date(`${iso}T15:00:00Z`)); // 10:00 en Ecuador

describe('Avisos de vencimiento con fecha simulada', () => {
  let servidor;
  let admin;
  let propA;
  let propB;
  let contador;
  const ids = {};
  /** @type {Array<{ to: string, subject: string, text: string }>} */
  let bandeja = [];

  before(async () => {
    await prepararBase();
    await crearUsuario('ADMINISTRADOR', 'admin.prueba');
    const idA = await crearUsuario('PROPIETARIO', 'propietario.a');
    const idB = await crearUsuario('PROPIETARIO', 'propietario.b');
    await crearUsuario('CONTADOR', 'contador.prueba');
    const inquilino = await crearPersona('INQUILINO', 'Inquilina Aviso', 'inquilina.aviso@ejemplo.com');
    const administrador = await crearPersona('ADMINISTRADOR_EXTERNO', 'Administrador Aviso', 'admin.aviso@ejemplo.com');
    const casaA = await crearPropiedad(idA, { nombre: 'Casa\r\nBcc: intruso@ejemplo.com' });
    const otraA = await crearPropiedad(idA, { nombre: 'Departamento A' });
    const suiteA = await crearPropiedad(idA, { nombre: 'Suite A', modalidad: 'TEMPORAL' });
    const casaB = await crearPropiedad(idB, { nombre: 'Casa B' });
    const base = { tipo: 'Arrendamiento', idInquilino: inquilino, inicio: '2026-01-01' };
    ids.siete = await insertarContrato({ ...base, idPropiedad: casaA, vencimiento: '2026-12-26' });
    ids.ocho = await insertarContrato({ ...base, idPropiedad: otraA, vencimiento: '2026-12-27' });
    ids.hoy = await insertarContrato({ ...base, idPropiedad: otraA, inicio: '2025-12-20', vencimiento: '2026-12-19' });
    ids.vencido = await insertarContrato({ ...base, idPropiedad: otraA, inicio: '2025-12-18', vencimiento: '2026-12-18' });
    ids.terminado = await insertarContrato({ ...base, idPropiedad: casaB, vencimiento: '2026-12-26', estado: 'TERMINADO' });
    ids.administracion = await insertarContrato({ tipo: 'Administración', idAdministrador: administrador, idPropiedad: suiteA, inicio: '2026-01-01', vencimiento: '2026-12-26' });
    ids.deB = await insertarContrato({ ...base, idPropiedad: casaB, inicio: '2026-12-01', vencimiento: '2026-12-21' });
    servidor = await iniciarServidor();
    admin = new Cliente(servidor.url);
    propA = new Cliente(servidor.url);
    propB = new Cliente(servidor.url);
    contador = new Cliente(servidor.url);
    await admin.entrar('admin.prueba');
    await propA.entrar('propietario.a');
    await propB.entrar('propietario.b');
    await contador.entrar('contador.prueba');
  });

  beforeEach(() => {
    fijarHoy('2026-12-19');
    bandeja = [];
    correo.fijarTransporte(async (mensaje) => { bandeja.push(mensaje); });
  });

  after(async () => {
    fecha.restaurarReloj();
    await servidor.cerrar();
    await db.cerrar();
  });

  const idsDe = (r) => r.datos.notificaciones.map((n) => n.id_contrato).sort((a, b) => a - b);

  it('el propietario ve los suyos que vencen en 7 días o menos; no a 8, ni vencidos, ni terminados', async () => {
    const r = await propA.pedir('GET', '/api/notificaciones');
    assert.equal(r.estado, 200);
    assert.deepEqual(idsDe(r), [ids.siete, ids.hoy, ids.administracion].sort((a, b) => a - b));
    const siete = r.datos.notificaciones.find((n) => n.id_contrato === ids.siete);
    assert.equal(siete.dias_restantes, 7);
    assert.equal(siete.fecha_vencimiento, '2026-12-26');
  });

  it('un día antes de la ventana, el de 7 días todavía no aparece (8 días)', async () => {
    fijarHoy('2026-12-18');
    const r = await propA.pedir('GET', '/api/notificaciones');
    assert.ok(!idsDe(r).includes(ids.siete));
    assert.ok(idsDe(r).includes(ids.hoy), 'el que vence en 1 día sí');
  });

  it('cada usuario ve solo sus avisos: B no ve los de A; el administrador ve todos; el contador, ninguno', async () => {
    const b = await propB.pedir('GET', '/api/notificaciones');
    assert.deepEqual(idsDe(b), [ids.deB]);
    const todos = await admin.pedir('GET', '/api/notificaciones');
    assert.deepEqual(idsDe(todos), [ids.siete, ids.hoy, ids.administracion, ids.deB].sort((a, c) => a - c));
    const ninguno = await contador.pedir('GET', '/api/notificaciones');
    assert.equal(ninguno.estado, 200);
    assert.deepEqual(ninguno.datos.notificaciones, []);
  });

  it('correo: solo al inquilino del arrendamiento que vence justo en 7 días, una sola vez', async () => {
    const enviados = new Set();
    const primero = await procesarAvisos(enviados);
    assert.deepEqual(primero, { enviados: 1, fallidos: 0 });
    assert.equal(bandeja.length, 1);
    assert.equal(bandeja[0].to, 'inquilina.aviso@ejemplo.com');
    assert.match(bandeja[0].subject, /26\/12\/2026/);
    assert.match(bandeja[0].text, /Inquilina Aviso/);
    const segundo = await procesarAvisos(enviados);
    assert.deepEqual(segundo, { enviados: 0, fallidos: 0 });
    assert.equal(bandeja.length, 1, 'no se repite en la misma ejecución');
  });

  it('correo: el asunto y los textos de la propiedad no pueden inyectar cabeceras', async () => {
    await procesarAvisos(new Set());
    assert.ok(!/[\r\n]/.test(bandeja[0].subject));
    assert.ok(!bandeja.some((m) => m.to.includes('intruso')));
    assert.equal(correo.limpiarAsunto('Aviso\r\nBcc: intruso@ejemplo.com'), 'Aviso Bcc: intruso@ejemplo.com');
    await assert.rejects(correo.enviar({ para: 'a@ejemplo.com\r\nBcc: intruso@ejemplo.com', asunto: 'x', texto: 'x' }));
    await assert.rejects(correo.enviar({ para: 'no-es-correo', asunto: 'x', texto: 'x' }));
  });

  it('correo: si el envío falla, no se marca como enviado y se reintenta en la siguiente revisión', async () => {
    const enviados = new Set();
    correo.fijarTransporte(async () => { throw Object.assign(new Error('SMTP caído'), { code: 'ECONNREFUSED' }); });
    assert.deepEqual(await procesarAvisos(enviados), { enviados: 0, fallidos: 1 });
    correo.fijarTransporte(async (mensaje) => { bandeja.push(mensaje); });
    assert.deepEqual(await procesarAvisos(enviados), { enviados: 1, fallidos: 0 });
  });

  it('correo: con otra fecha no sale nada (solo el día que faltan 7)', async () => {
    fijarHoy('2026-12-18');
    assert.deepEqual(await procesarAvisos(new Set()), { enviados: 0, fallidos: 0 });
  });

  it('en los registros, el destinatario sale enmascarado', () => {
    assert.equal(correo.enmascarar('inquilina.aviso@ejemplo.com'), 'i***@ejemplo.com');
  });

  it('el registro en memoria olvida los vencimientos ya pasados y conserva los de hoy en adelante', () => {
    const enviados = new Set(['1:2026-12-18', '2:2026-12-19', '3:2026-12-26']);
    olvidarVencidos(enviados, '2026-12-19');
    assert.deepEqual([...enviados].sort(), ['2:2026-12-19', '3:2026-12-26']);
  });
});
