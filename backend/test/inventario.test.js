'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const {
  prepararBase, crearUsuario, crearPropiedad, iniciarServidor, Cliente, db,
} = require('./ayudantes/entorno');
const { fijarReloj, restaurarReloj } = require('../src/utils/fecha');

const HOY = '2026-12-16';

describe('Inventario (API-08; RF-13 a RF-15; HU-09)', () => {
  let servidor;
  let admin;
  let propietarioA;
  let propietarioB;
  let contador;
  let amobladaA;
  let sinAmoblarA;
  let amobladaB;
  let idPrimero;

  const item = (extra = {}) => ({
    id_propiedad: amobladaA,
    descripcion: 'Silla de comedor',
    categoria: 'Muebles',
    cantidad: 2,
    precio_unitario: '150.00',
    ...extra,
  });

  before(async () => {
    fijarReloj(() => new Date(`${HOY}T15:00:00Z`));
    await prepararBase();
    await crearUsuario('ADMINISTRADOR', 'admin.inv');
    const idA = await crearUsuario('PROPIETARIO', 'duenio.a.inv');
    const idB = await crearUsuario('PROPIETARIO', 'duenio.b.inv');
    await crearUsuario('CONTADOR', 'contador.inv');
    amobladaA = await crearPropiedad(idA, { nombre: 'Suite A', modalidad: 'TEMPORAL', amoblada: true });
    sinAmoblarA = await crearPropiedad(idA, { nombre: 'Casa A' });
    amobladaB = await crearPropiedad(idB, { nombre: 'Suite B', modalidad: 'TEMPORAL', amoblada: true });
    servidor = await iniciarServidor();
    admin = new Cliente(servidor.url);
    propietarioA = new Cliente(servidor.url);
    propietarioB = new Cliente(servidor.url);
    contador = new Cliente(servidor.url);
    await admin.entrar('admin.inv');
    await propietarioA.entrar('duenio.a.inv');
    await propietarioB.entrar('duenio.b.inv');
    await contador.entrar('contador.inv');
  });

  after(async () => {
    restaurarReloj();
    await servidor.cerrar();
  });

  it('suma el valor del equipamiento activo con valores conocidos: 2 × 150,00 + 400,00 = 700,00', async () => {
    const primero = await propietarioA.pedir('POST', '/api/inventario/items', item());
    assert.equal(primero.estado, 201);
    assert.equal(primero.datos.item.estado, 'NUEVO');
    assert.equal(primero.datos.item.fecha, HOY, 'sin fecha, el ítem toma la de hoy');
    assert.equal(primero.datos.valor_activo, '300.00');
    idPrimero = primero.datos.item.id_objetos;

    const segundo = await admin.pedir('POST', '/api/inventario/items', item({
      descripcion: 'Refrigeradora', categoria: 'Electrodomésticos', cantidad: 1, precio_unitario: '400.00',
      estado: 'BUENO', fecha: '2026-11-02',
    }));
    assert.equal(segundo.estado, 201);
    assert.equal(segundo.datos.valor_activo, '700.00');

    const lista = await propietarioA.pedir('GET', `/api/inventario?propiedad=${amobladaA}`);
    assert.equal(lista.estado, 200);
    assert.equal(lista.datos.items.length, 2);
    assert.equal(lista.datos.valor_activo, '700.00');
    assert.deepEqual(lista.datos.propiedad, { id_propiedad: amobladaA, nombre: 'Suite A' });
  });

  it('suma sin errores de redondeo (3 × 0,10 = 0,30)', async () => {
    const otra = await crearPropiedad(
      (await db.consultar("SELECT id_persona FROM persona WHERE nombre_usuario = 'duenio.a.inv'")).rows[0].id_persona,
      { nombre: 'Suite redondeo', modalidad: 'TEMPORAL', amoblada: true },
    );
    const respuesta = await admin.pedir('POST', '/api/inventario/items', item({
      id_propiedad: otra, cantidad: 3, precio_unitario: '0.10',
    }));
    assert.equal(respuesta.estado, 201);
    assert.equal(respuesta.datos.valor_activo, '0.30');
  });

  it('«Dado de baja» actualiza fecha y observaciones, sale del valor activo y ya no cambia', async () => {
    const creado = await propietarioA.pedir('POST', '/api/inventario/items', item({
      descripcion: 'Lámpara', categoria: 'Decoración', cantidad: 1, precio_unitario: '25.50', fecha: '2026-01-05',
    }));
    const id = creado.datos.item.id_objetos;
    assert.equal(creado.datos.valor_activo, '725.50');

    const baja = await propietarioA.pedir('PATCH', `/api/inventario/items/${id}/estado`, {
      estado: 'DADO_DE_BAJA', observaciones: 'Pantalla rota',
    });
    assert.equal(baja.estado, 200);
    assert.equal(baja.datos.item.estado, 'DADO_DE_BAJA');
    assert.equal(baja.datos.item.fecha, HOY, 'el cambio de estado actualiza la fecha (RF-15)');
    assert.equal(baja.datos.item.observaciones, 'Pantalla rota');
    assert.equal(baja.datos.valor_activo, '700.00');

    const otraVez = await admin.pedir('PATCH', `/api/inventario/items/${id}/estado`, { estado: 'BUENO' });
    assert.equal(otraVez.estado, 422);
    const fila = (await db.consultar('SELECT estado FROM objetos_inventario WHERE id_objetos = $1', [id])).rows[0];
    assert.equal(fila.estado, 'DADO_DE_BAJA');
  });

  it('un cambio a «Dañado» conserva el ítem en el valor activo', async () => {
    const creado = await admin.pedir('POST', '/api/inventario/items', item({
      descripcion: 'Microondas', categoria: 'Electrodomésticos', cantidad: 1, precio_unitario: '100.00',
    }));
    const id = creado.datos.item.id_objetos;
    const danado = await admin.pedir('PATCH', `/api/inventario/items/${id}/estado`, { estado: 'DANADO' });
    assert.equal(danado.estado, 200);
    assert.equal(danado.datos.item.observaciones, null);
    assert.equal(danado.datos.valor_activo, '800.00');
  });

  it('el contador no tiene acceso al inventario (403)', async () => {
    const lista = await contador.pedir('GET', `/api/inventario?propiedad=${amobladaA}`);
    assert.equal(lista.estado, 403);
    assert.equal((await contador.pedir('POST', '/api/inventario/items', item())).estado, 403);
    assert.equal((await contador.pedir('PATCH', '/api/inventario/items/1/estado', { estado: 'BUENO' })).estado, 403);
  });

  it('el propietario B no ve ni escribe en el inventario de A, y la base no cambia', async () => {
    const antes = (await db.consultar('SELECT count(*)::int AS n FROM objetos_inventario')).rows[0].n;
    assert.equal((await propietarioB.pedir('GET', `/api/inventario?propiedad=${amobladaA}`)).estado, 403);
    assert.equal((await propietarioB.pedir('POST', '/api/inventario/items', item())).estado, 403);
    const cambio = await propietarioB.pedir('PATCH', `/api/inventario/items/${idPrimero}/estado`, { estado: 'DADO_DE_BAJA' });
    // Con un cuerpo inválido, también 403: primero el permiso, después el cuerpo.
    assert.equal((await propietarioB.pedir('PATCH', `/api/inventario/items/${idPrimero}/estado`, { estado: 'ROTO' })).estado, 403);
    assert.equal(cambio.estado, 403);
    assert.equal((await db.consultar('SELECT count(*)::int AS n FROM objetos_inventario')).rows[0].n, antes);
    const primero = (await db.consultar('SELECT estado FROM objetos_inventario WHERE id_objetos = $1', [idPrimero])).rows[0];
    assert.equal(primero.estado, 'NUEVO');
    // Su propia propiedad sí.
    assert.equal((await propietarioB.pedir('GET', `/api/inventario?propiedad=${amobladaB}`)).estado, 200);
  });

  it('una propiedad sin amoblar no lleva inventario (422)', async () => {
    const lista = await propietarioA.pedir('GET', `/api/inventario?propiedad=${sinAmoblarA}`);
    assert.equal(lista.estado, 422);
    const alta = await propietarioA.pedir('POST', '/api/inventario/items', item({ id_propiedad: sinAmoblarA }));
    assert.equal(alta.estado, 422);
    assert.ok(alta.datos.campos.id_propiedad);
  });

  it('propiedad o ítem inexistente → 404', async () => {
    assert.equal((await admin.pedir('GET', '/api/inventario?propiedad=99999')).estado, 404);
    assert.equal((await admin.pedir('POST', '/api/inventario/items', item({ id_propiedad: 99999 }))).estado, 404);
    assert.equal((await admin.pedir('PATCH', '/api/inventario/items/99999/estado', { estado: 'BUENO' })).estado, 404);
  });

  it('rechaza datos no válidos con errores por campo (400)', async () => {
    const casos = [
      [{ cantidad: 0 }, 'cantidad'],
      [{ cantidad: '1.5' }, 'cantidad'],
      [{ precio_unitario: '-5' }, 'precio_unitario'],
      [{ precio_unitario: '10.123' }, 'precio_unitario'],
      [{ precio_unitario: '1e3' }, 'precio_unitario'],
      [{ estado: 'DADO_DE_BAJA' }, 'estado'],
      [{ descripcion: '' }, 'descripcion'],
      [{ fecha: '2026-02-30' }, 'fecha'],
      [{ fecha: '2026-12-17' }, 'fecha'],
    ];
    for (const [cambio, campo] of casos) {
      const respuesta = await admin.pedir('POST', '/api/inventario/items', item(cambio));
      assert.equal(respuesta.estado, 400, JSON.stringify(cambio));
      assert.ok(respuesta.datos.campos[campo], `${JSON.stringify(cambio)} marca ${campo}`);
    }
    const estado = await admin.pedir('PATCH', `/api/inventario/items/${idPrimero}/estado`, { estado: 'ROTO' });
    assert.equal(estado.estado, 400);
  });

  it('ignora campos que no están en el formulario (id, propiedad del ítem)', async () => {
    const respuesta = await admin.pedir('POST', '/api/inventario/items', item({ id_objetos: 1, estado_cierre: true }));
    assert.equal(respuesta.estado, 201);
    assert.notEqual(respuesta.datos.item.id_objetos, idPrimero);
  });
});
