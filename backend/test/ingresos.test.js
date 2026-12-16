'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const {
  prepararBase, crearUsuario, crearPropiedad, iniciarServidor, Cliente, db,
} = require('./ayudantes/entorno');
const { fijarReloj, restaurarReloj } = require('../src/utils/fecha');

const HOY = '2026-12-16';

async function reportesDe(idPropiedad) {
  const { rows } = await db.consultar(
    `SELECT fecha, ingreso, reservas, noches_ocupadas, noches_libres, estado_cierre
       FROM reporte WHERE id_propiedad = $1 ORDER BY fecha`,
    [idPropiedad],
  );
  return rows;
}

describe('Ingresos (API-06; RF-17, RF-18; RNF-03)', () => {
  let servidor;
  let admin;
  let propietarioA;
  let propietarioB;
  let contador;
  let tradicionalA;
  let temporalA;
  let propiedadB;

  before(async () => {
    fijarReloj(() => new Date(`${HOY}T15:00:00Z`));
    await prepararBase();
    await crearUsuario('ADMINISTRADOR', 'admin.ing');
    const idA = await crearUsuario('PROPIETARIO', 'duenio.a.ing');
    const idB = await crearUsuario('PROPIETARIO', 'duenio.b.ing');
    await crearUsuario('CONTADOR', 'contador.ing');
    tradicionalA = await crearPropiedad(idA, { nombre: 'Casa A' });
    temporalA = await crearPropiedad(idA, { nombre: 'Suite A', modalidad: 'TEMPORAL', amoblada: true });
    propiedadB = await crearPropiedad(idB, { nombre: 'Casa B' });
    // Octubre de 2026 de la Casa A queda cerrado (RNF-03).
    await db.consultar(
      `INSERT INTO reporte (fecha, ingreso, estado_cierre, id_propiedad, cerrado_por, fecha_cierre)
       VALUES ('2026-10-05', 450.00, TRUE, $1, $2, '2026-11-03 10:00:00')`,
      [tradicionalA, idA],
    );
    servidor = await iniciarServidor();
    admin = new Cliente(servidor.url);
    propietarioA = new Cliente(servidor.url);
    propietarioB = new Cliente(servidor.url);
    contador = new Cliente(servidor.url);
    await admin.entrar('admin.ing');
    await propietarioA.entrar('duenio.a.ing');
    await propietarioB.entrar('duenio.b.ing');
    await contador.entrar('contador.ing');
  });

  after(async () => {
    restaurarReloj();
    await servidor.cerrar();
  });

  it('renta tradicional: el contador registra el canon cobrado con fecha y monto (201)', async () => {
    const respuesta = await contador.pedir('POST', '/api/ingresos', {
      id_propiedad: tradicionalA, fecha: '2026-11-05', ingreso: '450.00', reservas: 9,
    });
    assert.equal(respuesta.estado, 201);
    assert.equal(respuesta.datos.corregido, false);
    assert.equal(respuesta.datos.reporte.ingreso, '450.00');
    assert.equal(respuesta.datos.reporte.fecha, '2026-11-05');
    assert.equal(respuesta.datos.reporte.reservas, null, 'la renta tradicional no guarda reservas');
  });

  it('un segundo registro del mismo mes corrige el ingreso y no crea otro reporte (200)', async () => {
    const respuesta = await propietarioA.pedir('POST', '/api/ingresos', {
      id_propiedad: tradicionalA, fecha: '2026-11-10', ingreso: '460.50',
    });
    assert.equal(respuesta.estado, 200);
    assert.equal(respuesta.datos.corregido, true);
    const noviembre = (await reportesDe(tradicionalA)).filter((r) => r.fecha.startsWith('2026-11'));
    assert.equal(noviembre.length, 1, 'un solo reporte por propiedad y mes');
    assert.equal(noviembre[0].ingreso, '460.50');
    assert.equal(noviembre[0].fecha, '2026-11-10');
  });

  it('renta temporal: reservas, noches ocupadas y libres e ingreso bruto del mes', async () => {
    const respuesta = await propietarioA.pedir('POST', '/api/ingresos', {
      id_propiedad: temporalA, fecha: '2026-11-30', ingreso: '640.00',
      reservas: 4, noches_ocupadas: 16, noches_libres: 14,
    });
    assert.equal(respuesta.estado, 201);
    assert.deepEqual(
      { ...respuesta.datos.reporte, id_reporte: undefined },
      {
        id_reporte: undefined, id_propiedad: temporalA, fecha: '2026-11-30', ingreso: '640.00',
        reservas: 4, noches_ocupadas: 16, noches_libres: 14,
      },
    );
    // Un mes sin reservas es posible: ingreso 0.
    const vacio = await admin.pedir('POST', '/api/ingresos', {
      id_propiedad: temporalA, fecha: '2026-09-30', ingreso: '0', reservas: 0, noches_ocupadas: 0, noches_libres: 30,
    });
    assert.equal(vacio.estado, 201);
  });

  it('renta temporal: faltan datos o las noches superan los días del mes → 400', async () => {
    const sinReservas = await admin.pedir('POST', '/api/ingresos', {
      id_propiedad: temporalA, fecha: '2026-11-30', ingreso: '640.00', noches_ocupadas: 16, noches_libres: 14,
    });
    assert.equal(sinReservas.estado, 400);
    assert.ok(sinReservas.datos.campos.reservas);

    const demasiadas = await admin.pedir('POST', '/api/ingresos', {
      id_propiedad: temporalA, fecha: '2026-11-30', ingreso: '640.00', reservas: 4, noches_ocupadas: 20, noches_libres: 11,
    });
    assert.equal(demasiadas.estado, 400);
    assert.match(demasiadas.datos.campos.noches_libres, /30/);
  });

  it('un mes cerrado responde 409 y no cambia la base (RNF-03)', async () => {
    const antes = await reportesDe(tradicionalA);
    const respuesta = await admin.pedir('POST', '/api/ingresos', {
      id_propiedad: tradicionalA, fecha: '2026-10-20', ingreso: '999.00',
    });
    assert.equal(respuesta.estado, 409);
    assert.match(respuesta.datos.error, /Mes cerrado/);
    assert.deepEqual(await reportesDe(tradicionalA), antes);
  });

  it('dos registros simultáneos del primer ingreso del mes dejan un solo reporte (201 y 200)', async () => {
    const pedir = (dia, monto) => admin.pedir('POST', '/api/ingresos', {
      id_propiedad: tradicionalA, fecha: `2026-07-${dia}`, ingreso: monto,
    });
    const respuestas = await Promise.all([pedir('05', '450.00'), pedir('06', '455.00')]);
    assert.deepEqual(respuestas.map((r) => r.estado).sort(), [200, 201]);
    const julio = (await reportesDe(tradicionalA)).filter((r) => r.fecha.startsWith('2026-07'));
    assert.equal(julio.length, 1);
  });

  it('renta temporal: un segundo registro del mes corrige reservas, noches e ingreso', async () => {
    const respuesta = await admin.pedir('POST', '/api/ingresos', {
      id_propiedad: temporalA, fecha: '2026-11-29', ingreso: '800.00', reservas: 5, noches_ocupadas: 20, noches_libres: 10,
    });
    assert.equal(respuesta.estado, 200);
    assert.equal(respuesta.datos.corregido, true);
    const noviembre = (await reportesDe(temporalA)).filter((r) => r.fecha.startsWith('2026-11'));
    assert.equal(noviembre.length, 1);
    assert.deepEqual(
      [noviembre[0].ingreso, noviembre[0].reservas, noviembre[0].noches_ocupadas, noviembre[0].noches_libres],
      ['800.00', 5, 20, 10],
    );
    const invalida = await admin.pedir('POST', '/api/ingresos', {
      id_propiedad: temporalA, fecha: '2026-11-29', ingreso: '1.00', reservas: 1, noches_ocupadas: 25, noches_libres: 10,
    });
    assert.equal(invalida.estado, 400);
    const despues = (await reportesDe(temporalA)).filter((r) => r.fecha.startsWith('2026-11'));
    assert.deepEqual(despues, noviembre, 'la corrección inválida no toca la fila');
  });

  it('el permiso se comprueba antes que el mes cerrado: un ajeno recibe 403, no 409', async () => {
    const respuesta = await propietarioB.pedir('POST', '/api/ingresos', {
      id_propiedad: tradicionalA, fecha: '2026-10-20', ingreso: '1.00',
    });
    assert.equal(respuesta.estado, 403);
  });

  it('el propietario B no registra ingresos en propiedades de A (403), y al revés tampoco', async () => {
    const antes = await reportesDe(tradicionalA);
    const ajeno = await propietarioB.pedir('POST', '/api/ingresos', {
      id_propiedad: tradicionalA, fecha: '2026-12-05', ingreso: '1.00',
    });
    assert.equal(ajeno.estado, 403);
    assert.deepEqual(await reportesDe(tradicionalA), antes);
    const alReves = await propietarioA.pedir('POST', '/api/ingresos', {
      id_propiedad: propiedadB, fecha: '2026-12-05', ingreso: '1.00',
    });
    assert.equal(alReves.estado, 403);
    assert.deepEqual(await reportesDe(propiedadB), []);
  });

  it('rechaza importes y fechas no válidos (400) y propiedades inexistentes (404)', async () => {
    const casos = [
      [{ ingreso: '-1' }, 'ingreso'],
      [{ ingreso: '10.555' }, 'ingreso'],
      [{ ingreso: 'abc' }, 'ingreso'],
      [{ ingreso: '0' }, 'ingreso'], // el canon cobrado de la renta tradicional es mayor que 0
      [{ fecha: '2026-12-17' }, 'fecha'],
      [{ fecha: '17/12/2026' }, 'fecha'],
    ];
    for (const [cambio, campo] of casos) {
      const respuesta = await admin.pedir('POST', '/api/ingresos', {
        id_propiedad: tradicionalA, fecha: '2026-12-01', ingreso: '450.00', ...cambio,
      });
      assert.equal(respuesta.estado, 400, JSON.stringify(cambio));
      assert.ok(respuesta.datos.campos[campo], `${JSON.stringify(cambio)} marca ${campo}`);
    }
    const inexistente = await admin.pedir('POST', '/api/ingresos', {
      id_propiedad: 99999, fecha: '2026-12-01', ingreso: '1.00',
    });
    assert.equal(inexistente.estado, 404);
  });

  it('no deja cerrar el mes desde el cuerpo (campo prohibido)', async () => {
    const respuesta = await admin.pedir('POST', '/api/ingresos', {
      id_propiedad: propiedadB, fecha: '2026-12-01', ingreso: '300.00', estado_cierre: true, cerrado_por: 1,
    });
    assert.equal(respuesta.estado, 201);
    const [fila] = await reportesDe(propiedadB);
    assert.equal(fila.estado_cierre, false);
  });
});
