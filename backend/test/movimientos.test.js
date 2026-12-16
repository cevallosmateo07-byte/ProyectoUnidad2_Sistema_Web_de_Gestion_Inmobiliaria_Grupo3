'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const {
  prepararBase, crearUsuario, crearPropiedad, iniciarServidor, Cliente, db,
} = require('./ayudantes/entorno');

async function insertarEgreso(idPropiedad, tipo, monto, emision, estado = 'PAGADO') {
  await db.consultar(
    `INSERT INTO servicio_basico (tipo, monto, fecha_emision, fecha_vencimiento, estado_pago, id_propiedad)
     VALUES ($1, $2, $3, $3, $4, $5)`,
    [tipo, monto, emision, estado, idPropiedad],
  );
}

describe('Movimientos del mes (API-09 parcial; RF-20; PANT-05; RNF-02)', () => {
  let servidor;
  let admin;
  let propietarioB;
  let contador;
  let casaA;

  before(async () => {
    await prepararBase();
    await crearUsuario('ADMINISTRADOR', 'admin.mov');
    const idA = await crearUsuario('PROPIETARIO', 'duenio.a.mov');
    await crearUsuario('PROPIETARIO', 'duenio.b.mov');
    await crearUsuario('CONTADOR', 'contador.mov');
    casaA = await crearPropiedad(idA, { nombre: 'Departamento Centro 2B' });
    // Los valores de la figura PANT-05: octubre de 2026.
    await db.consultar(
      "INSERT INTO reporte (fecha, ingreso, id_propiedad) VALUES ('2026-10-05', 450.00, $1)", [casaA],
    );
    await insertarEgreso(casaA, 'LUZ', '38.20', '2026-10-08');
    await insertarEgreso(casaA, 'AGUA', '14.50', '2026-10-10', 'PENDIENTE');
    await insertarEgreso(casaA, 'INTERNET', '30.00', '2026-10-15');
    // Fuera de octubre: no cuentan.
    await insertarEgreso(casaA, 'LUZ', '99.99', '2026-09-30');
    await insertarEgreso(casaA, 'LUZ', '88.88', '2026-11-01');
    // Septiembre: importes que en coma flotante no suman exacto (0,10 + 0,20).
    await insertarEgreso(casaA, 'AGUA', '0.10', '2026-08-03');
    await insertarEgreso(casaA, 'AGUA', '0.20', '2026-08-04');
    servidor = await iniciarServidor();
    admin = new Cliente(servidor.url);
    propietarioB = new Cliente(servidor.url);
    contador = new Cliente(servidor.url);
    await admin.entrar('admin.mov');
    await propietarioB.entrar('duenio.b.mov');
    await contador.entrar('contador.mov');
  });

  after(async () => {
    await servidor.cerrar();
  });

  it('devuelve los ingresos y egresos del mes con totales conocidos (450,00 y 82,70)', async () => {
    const respuesta = await admin.pedir('GET', `/api/reportes?propiedad=${casaA}&mes=10&anio=2026`);
    assert.equal(respuesta.estado, 200);
    const datos = respuesta.datos;
    assert.equal(datos.cerrado, false);
    assert.equal(datos.ingreso.ingreso, '450.00');
    assert.equal(datos.ingreso.fecha, '2026-10-05');
    assert.deepEqual(datos.egresos.map((e) => [e.tipo, e.monto, e.estado_pago]), [
      ['LUZ', '38.20', 'PAGADO'], ['AGUA', '14.50', 'PENDIENTE'], ['INTERNET', '30.00', 'PAGADO'],
    ]);
    assert.deepEqual(datos.totales, { ingresos: '450.00', egresos: '82.70', egresos_pendientes: '14.50' });
    assert.ok(!('estado_cierre' in datos.ingreso));
  });

  it('suma sin errores de redondeo (0,10 + 0,20 = 0,30)', async () => {
    const respuesta = await admin.pedir('GET', `/api/reportes?propiedad=${casaA}&mes=8&anio=2026`);
    assert.equal(respuesta.datos.totales.egresos, '0.30');
    assert.equal(respuesta.datos.totales.ingresos, '0.00');
    assert.equal(respuesta.datos.ingreso, null);
  });

  it('un mes sin movimientos devuelve listas vacías y totales en 0,00', async () => {
    const respuesta = await admin.pedir('GET', `/api/reportes?propiedad=${casaA}&mes=1&anio=2026`);
    assert.equal(respuesta.estado, 200);
    assert.deepEqual(respuesta.datos.egresos, []);
    assert.deepEqual(respuesta.datos.totales, { ingresos: '0.00', egresos: '0.00', egresos_pendientes: '0.00' });
  });

  it('el contador ve los movimientos, y de la propiedad solo el nombre y la modalidad', async () => {
    const respuesta = await contador.pedir('GET', `/api/reportes?propiedad=${casaA}&mes=10&anio=2026`);
    assert.equal(respuesta.estado, 200);
    assert.deepEqual(respuesta.datos.propiedad, {
      id_propiedad: casaA, nombre: 'Departamento Centro 2B', modalidad: 'TRADICIONAL',
    });
  });

  it('el propietario B no ve los movimientos de A (403); inexistente 404; consulta mal formada 400', async () => {
    assert.equal((await propietarioB.pedir('GET', `/api/reportes?propiedad=${casaA}&mes=10&anio=2026`)).estado, 403);
    assert.equal((await admin.pedir('GET', '/api/reportes?propiedad=99999&mes=10&anio=2026')).estado, 404);
    for (const consulta of ['mes=13&anio=2026', 'mes=0&anio=2026', 'mes=10', 'mes=10&anio=abc']) {
      const respuesta = await admin.pedir('GET', `/api/reportes?propiedad=${casaA}&${consulta}`);
      assert.equal(respuesta.estado, 400, consulta);
    }
  });
});

describe('Mes cerrado con los datos de prueba (RNF-03; octubre de 2026 de Casa Norte)', () => {
  let servidor;
  let admin;
  let casaNorte;
  let luzOctubre;

  const estadoDeLaBase = async () => ({
    reportes: (await db.consultar('SELECT * FROM reporte WHERE id_propiedad = $1 ORDER BY id_reporte', [casaNorte])).rows,
    egresos: (await db.consultar('SELECT * FROM servicio_basico WHERE id_propiedad = $1 ORDER BY id_servicio', [casaNorte])).rows,
  });

  before(async () => {
    await prepararBase({ conSemilla: true });
    await crearUsuario('ADMINISTRADOR', 'admin.cierre');
    casaNorte = (await db.consultar("SELECT id_propiedad FROM propiedades WHERE nombre = 'Casa Norte'")).rows[0].id_propiedad;
    luzOctubre = (await db.consultar(
      "SELECT id_servicio FROM servicio_basico WHERE id_propiedad = $1 AND tipo = 'LUZ' AND fecha_emision = '2026-10-02'",
      [casaNorte],
    )).rows[0].id_servicio;
    servidor = await iniciarServidor();
    admin = new Cliente(servidor.url);
    await admin.entrar('admin.cierre');
  });

  after(async () => {
    await servidor.cerrar();
  });

  it('la consulta marca el mes como cerrado y suma sus movimientos', async () => {
    const respuesta = await admin.pedir('GET', `/api/reportes?propiedad=${casaNorte}&mes=10&anio=2026`);
    assert.equal(respuesta.datos.cerrado, true);
    assert.deepEqual(respuesta.datos.totales, { ingresos: '450.00', egresos: '59.55', egresos_pendientes: '0.00' });
  });

  it('toda escritura de ingresos y egresos de ese mes responde 409 y la base no cambia', async () => {
    const antes = await estadoDeLaBase();
    const ingreso = await admin.pedir('POST', '/api/ingresos', {
      id_propiedad: casaNorte, fecha: '2026-10-28', ingreso: '1.00',
    });
    assert.equal(ingreso.estado, 409);
    const nuevoEgreso = await admin.enviarFormulario('POST', '/api/egresos', {
      id_propiedad: casaNorte, tipo: 'AGUA', monto: '5.00', fecha_emision: '2026-10-30', fecha_vencimiento: '2026-11-10',
    }, [{ nombre: 'f.pdf', contenido: Buffer.from('%PDF-1.4\n%%EOF\n', 'latin1') }]);
    assert.equal(nuevoEgreso.estado, 409);
    const pago = await admin.pedir('PATCH', `/api/egresos/${luzOctubre}/pago`, { estado_pago: 'PENDIENTE' });
    assert.equal(pago.estado, 409);
    assert.deepEqual(await estadoDeLaBase(), antes);
  });

  it('el mes siguiente sigue abierto', async () => {
    const respuesta = await admin.pedir('GET', `/api/reportes?propiedad=${casaNorte}&mes=11&anio=2026`);
    assert.equal(respuesta.datos.cerrado, false);
    const egreso = await admin.enviarFormulario('POST', '/api/egresos', {
      id_propiedad: casaNorte, tipo: 'AGUA', monto: '5.00', fecha_emision: '2026-11-30', fecha_vencimiento: '2026-12-10',
    }, [{ nombre: 'f.pdf', contenido: Buffer.from('%PDF-1.4\n%%EOF\n', 'latin1') }]);
    assert.equal(egreso.estado, 201);
  });
});
