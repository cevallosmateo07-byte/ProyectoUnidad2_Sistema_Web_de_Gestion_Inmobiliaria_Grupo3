'use strict';

// Detalle de la propiedad con historial de contratos y de modalidades (RF-02, RF-05), con reloj fijo.

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const {
  prepararBase, crearUsuario, crearPersona, crearPropiedad, insertarContrato, iniciarServidor, Cliente, db,
} = require('./ayudantes/entorno');
const fecha = require('../src/utils/fecha');

describe('Historial de contratos y modalidades en el detalle de la propiedad', () => {
  let servidor;
  let propA;
  let propB;
  let idPropiedad;

  before(async () => {
    await prepararBase();
    fecha.fijarReloj(() => new Date('2026-12-19T15:00:00Z'));
    const idA = await crearUsuario('PROPIETARIO', 'propietario.a');
    await crearUsuario('PROPIETARIO', 'propietario.b');
    const inquilino = await crearPersona('INQUILINO', 'Inquilino Historial', 'inquilino.h@ejemplo.com');
    const administrador = await crearPersona('ADMINISTRADOR_EXTERNO', 'Administradora Historial');
    idPropiedad = await crearPropiedad(idA, { nombre: 'Casa Historial', modalidad: 'TEMPORAL' });
    await insertarContrato({ idPropiedad, tipo: 'Arrendamiento', inicio: '2024-01-01', vencimiento: '2025-06-30', idInquilino: inquilino, estado: 'VIGENTE' });
    await insertarContrato({ idPropiedad, tipo: 'Arrendamiento', inicio: '2025-07-01', vencimiento: '2026-03-31', idInquilino: inquilino, estado: 'TERMINADO' });
    await insertarContrato({ idPropiedad, tipo: 'Administración', inicio: '2026-04-01', vencimiento: '2027-03-31', idAdministrador: administrador });
    servidor = await iniciarServidor();
    propA = new Cliente(servidor.url);
    propB = new Cliente(servidor.url);
    await propA.entrar('propietario.a');
    await propB.entrar('propietario.b');
  });

  after(async () => {
    fecha.restaurarReloj();
    await servidor.cerrar();
    await db.cerrar();
  });

  it('el propietario ve sus contratos con el estado calculado por fecha, del más reciente al más antiguo', async () => {
    const r = await propA.pedir('GET', `/api/propiedades/${idPropiedad}`);
    assert.equal(r.estado, 200);
    const resumen = r.datos.contratos.map((c) => [c.tipo, c.modalidad, c.estado, c.fecha_inicio]);
    assert.deepEqual(resumen, [
      ['Administración', 'TEMPORAL', 'VIGENTE', '2026-04-01'],
      ['Arrendamiento', 'TRADICIONAL', 'TERMINADO', '2025-07-01'],
      ['Arrendamiento', 'TRADICIONAL', 'VENCIDO', '2024-01-01'],
    ]);
    assert.equal(r.datos.contratos[0].parte, 'Administradora Historial');
    assert.ok(!('archivo_pdf' in r.datos.contratos[0]), 'la ruta del archivo no sale de la API');
  });

  it('el historial de modalidades sale de los contratos, con sus fechas', async () => {
    const r = await propA.pedir('GET', `/api/propiedades/${idPropiedad}`);
    assert.deepEqual(r.datos.modalidades.map((m) => [m.modalidad, m.desde, m.hasta]), [
      ['TRADICIONAL', '2024-01-01', '2026-03-31'],
      ['TEMPORAL', '2026-04-01', '2027-03-31'],
    ]);
  });

  it('propietario B no ve el historial de A', async () => {
    const r = await propB.pedir('GET', `/api/propiedades/${idPropiedad}`);
    assert.equal(r.estado, 403);
    assert.ok(!JSON.stringify(r.datos).includes('Historial'));
  });

  it('una propiedad sin contratos devuelve historiales vacíos', async () => {
    const lista = await propB.pedir('GET', '/api/propiedades');
    assert.equal(lista.datos.propiedades.length, 0);
    const nueva = await propB.pedir('POST', '/api/propiedades', {
      nombre: 'Sin contratos', id_tipo_propiedad: 2, ubicacion: 'Calle Uno', metros_cuadrados: '50',
      costo_total: '1000', anio_adquisicion: 2020, modalidad: 'TRADICIONAL',
    });
    const r = await propB.pedir('GET', `/api/propiedades/${nueva.datos.propiedad.id_propiedad}`);
    assert.deepEqual(r.datos.contratos, []);
    assert.deepEqual(r.datos.modalidades, []);
  });
});
