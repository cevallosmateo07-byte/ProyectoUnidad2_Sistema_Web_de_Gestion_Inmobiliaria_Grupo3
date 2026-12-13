'use strict';

// Lógica pura de contratos (RF-05, RF-10) y su equivalente SQL, con reloj fijo y fechas límite.

const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { prepararBase, db } = require('./ayudantes/entorno');
const fecha = require('../src/utils/fecha');
const { estadoContrato, sqlEstado, historialModalidades, ESTADOS } = require('../src/utils/contratos');

const HOY = '2026-12-19';
const CASOS = [
  // [descripción, contrato, estado esperado]
  ['inicio mañana: Por iniciar', { estado: 'POR_INICIAR', fecha_inicio: '2026-12-20', fecha_vencimiento: '2027-12-20' }, 'POR_INICIAR'],
  ['inicio hoy: Vigente', { estado: 'POR_INICIAR', fecha_inicio: HOY, fecha_vencimiento: '2027-12-19' }, 'VIGENTE'],
  ['vence hoy: Vigente', { estado: 'VIGENTE', fecha_inicio: '2025-12-19', fecha_vencimiento: HOY }, 'VIGENTE'],
  ['inicio y vencimiento hoy: Vigente', { estado: 'POR_INICIAR', fecha_inicio: HOY, fecha_vencimiento: HOY }, 'VIGENTE'],
  ['venció ayer: Vencido', { estado: 'VIGENTE', fecha_inicio: '2025-12-18', fecha_vencimiento: '2026-12-18' }, 'VENCIDO'],
  ['terminado aunque las fechas digan vigente', { estado: 'TERMINADO', fecha_inicio: '2026-01-01', fecha_vencimiento: '2027-01-01' }, 'TERMINADO'],
  ['terminado antes de iniciar', { estado: 'TERMINADO', fecha_inicio: '2027-01-01', fecha_vencimiento: '2028-01-01' }, 'TERMINADO'],
  ['la columna desactualizada no cuenta (dice VIGENTE, ya venció)', { estado: 'VIGENTE', fecha_inicio: '2020-01-01', fecha_vencimiento: '2021-01-01' }, 'VENCIDO'],
];

describe('Estados del contrato por fecha (RF-10)', () => {
  afterEach(() => fecha.restaurarReloj());

  for (const [descripcion, contrato, esperado] of CASOS) {
    it(descripcion, () => assert.equal(estadoContrato(contrato, HOY), esperado));
  }

  it('a las 20:00 de Ecuador del día del vencimiento (01:00 UTC del día siguiente) sigue Vigente', () => {
    fecha.fijarReloj(() => new Date('2026-12-20T01:00:00Z'));
    assert.equal(fecha.hoyISO(), '2026-12-19');
    const contrato = { estado: 'VIGENTE', fecha_inicio: '2025-12-19', fecha_vencimiento: '2026-12-19' };
    assert.equal(estadoContrato(contrato, fecha.hoyISO()), ESTADOS.VIGENTE);
  });

  it('a las 00:30 de Ecuador del día siguiente ya está Vencido', () => {
    fecha.fijarReloj(() => new Date('2026-12-20T05:30:00Z'));
    assert.equal(fecha.hoyISO(), '2026-12-20');
    const contrato = { estado: 'VIGENTE', fecha_inicio: '2025-12-19', fecha_vencimiento: '2026-12-19' };
    assert.equal(estadoContrato(contrato, fecha.hoyISO()), ESTADOS.VENCIDO);
  });

  it('sqlEstado solo admite un alias y un parámetro fijos', () => {
    assert.throws(() => sqlEstado("c; DROP TABLE contratos; --", '$1'));
    assert.throws(() => sqlEstado('c', "'2026-01-01'"));
    assert.throws(() => sqlEstado('C', '$1'));
  });
});

describe('El fragmento SQL da lo mismo que la función en las fechas límite', () => {
  before(async () => prepararBase());
  after(async () => db.cerrar());

  it('cada caso sale igual en PostgreSQL y en JavaScript', async () => {
    for (const [descripcion, contrato] of CASOS) {
      const { rows } = await db.consultar(
        `SELECT ${sqlEstado('c', '$4')} AS estado
           FROM (SELECT $1::varchar AS estado, $2::date AS fecha_inicio, $3::date AS fecha_vencimiento) AS c`,
        [contrato.estado, contrato.fecha_inicio, contrato.fecha_vencimiento, HOY],
      );
      assert.equal(rows[0].estado, estadoContrato(contrato, HOY), descripcion);
    }
  });

  it('las fechas DATE llegan como texto AAAA-MM-DD, sin desfase de zona horaria', async () => {
    const { rows } = await db.consultar("SELECT DATE '2026-12-19' AS d");
    assert.equal(rows[0].d, '2026-12-19');
  });
});

describe('Historial de modalidades (RF-05)', () => {
  it('ordena por inicio y une los contratos consecutivos de la misma modalidad', () => {
    const historial = historialModalidades([
      { id_contrato: 3, modalidad: 'TEMPORAL', fecha_inicio: '2025-06-01', fecha_vencimiento: '2026-05-31' },
      { id_contrato: 1, modalidad: 'TRADICIONAL', fecha_inicio: '2023-01-01', fecha_vencimiento: '2023-12-31' },
      { id_contrato: 2, modalidad: 'TRADICIONAL', fecha_inicio: '2024-01-01', fecha_vencimiento: '2025-05-31' },
      { id_contrato: 4, modalidad: 'TRADICIONAL', fecha_inicio: '2026-06-01', fecha_vencimiento: '2027-05-31' },
    ]);
    assert.deepEqual(historial, [
      { modalidad: 'TRADICIONAL', desde: '2023-01-01', hasta: '2025-05-31', contratos: [1, 2] },
      { modalidad: 'TEMPORAL', desde: '2025-06-01', hasta: '2026-05-31', contratos: [3] },
      { modalidad: 'TRADICIONAL', desde: '2026-06-01', hasta: '2027-05-31', contratos: [4] },
    ]);
  });

  it('sin contratos, el historial está vacío', () => assert.deepEqual(historialModalidades([]), []));
});
