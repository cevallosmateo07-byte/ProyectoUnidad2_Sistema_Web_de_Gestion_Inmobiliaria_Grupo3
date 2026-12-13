'use strict';

// Propiedades (API-02; RF-01 a RF-03): alcance por dueño, rol, campos prohibidos y validación.

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { prepararBase, crearUsuario, iniciarServidor, Cliente, db } = require('./ayudantes/entorno');

const propiedadValida = (extra = {}) => ({
  nombre: 'Departamento Prueba 1A',
  id_tipo_propiedad: 1,
  ubicacion: 'Calle Ficticia 1 y Avenida Ejemplo',
  metros_cuadrados: '72.50',
  costo_total: '85000.00',
  anio_adquisicion: 2019,
  modalidad: 'TRADICIONAL',
  amoblada: true,
  caracteristicas: 'Dos dormitorios\nUn baño',
  ...extra,
});

describe('Propiedades: alcance por dueño y rol (API-02, SECURITY.md §20.2)', () => {
  let servidor;
  let admin;
  let propA;
  let propB;
  let contador;
  let idA;
  let idB;
  let idPropiedadA;

  before(async () => {
    await prepararBase();
    await crearUsuario('ADMINISTRADOR', 'admin.prueba');
    idA = await crearUsuario('PROPIETARIO', 'propietario.a');
    idB = await crearUsuario('PROPIETARIO', 'propietario.b');
    await crearUsuario('CONTADOR', 'contador.prueba');
    servidor = await iniciarServidor();
    admin = new Cliente(servidor.url);
    propA = new Cliente(servidor.url);
    propB = new Cliente(servidor.url);
    contador = new Cliente(servidor.url);
    assert.equal((await admin.entrar('admin.prueba')).estado, 200);
    assert.equal((await propA.entrar('propietario.a')).estado, 200);
    assert.equal((await propB.entrar('propietario.b')).estado, 200);
    assert.equal((await contador.entrar('contador.prueba')).estado, 200);
  });

  after(async () => {
    await servidor.cerrar();
    await db.cerrar();
  });

  it('el propietario registra una propiedad y el dueño lo fija el servidor (id_propietario ajeno se ignora)', async () => {
    const r = await propA.pedir('POST', '/api/propiedades', propiedadValida({ id_propietario: idB }));
    assert.equal(r.estado, 201);
    assert.equal(r.datos.propiedad.id_propietario, idA);
    assert.equal(r.datos.propiedad.metros_cuadrados, '72.50');
    assert.equal(r.datos.propiedad.amoblada, true);
    idPropiedadA = r.datos.propiedad.id_propiedad;
  });

  it('el administrador registra una propiedad para un propietario elegido', async () => {
    const r = await admin.pedir('POST', '/api/propiedades', propiedadValida({ nombre: 'Casa de B', id_propietario: idB }));
    assert.equal(r.estado, 201);
    assert.equal(r.datos.propiedad.id_propietario, idB);
  });

  it('el administrador debe elegir un propietario que exista', async () => {
    const sin = await admin.pedir('POST', '/api/propiedades', propiedadValida());
    assert.equal(sin.estado, 400);
    assert.ok(sin.datos.campos.id_propietario);
    const inexistente = await admin.pedir('POST', '/api/propiedades', propiedadValida({ id_propietario: 999999 }));
    assert.equal(inexistente.estado, 400);
    assert.ok(inexistente.datos.campos.id_propietario);
  });

  it('cada propietario solo lista sus propiedades; el administrador ve todas', async () => {
    const a = await propA.pedir('GET', '/api/propiedades');
    assert.equal(a.estado, 200);
    assert.ok(a.datos.propiedades.length >= 1);
    assert.ok(a.datos.propiedades.every((p) => p.id_propietario === idA));
    const b = await propB.pedir('GET', '/api/propiedades');
    assert.ok(b.datos.propiedades.every((p) => p.id_propietario === idB));
    const todas = await admin.pedir('GET', '/api/propiedades');
    const duenos = new Set(todas.datos.propiedades.map((p) => p.id_propietario));
    assert.ok(duenos.has(idA) && duenos.has(idB));
  });

  it('propietario B recibe 403 al leer o editar la propiedad de A, y no cambia nada', async () => {
    const leer = await propB.pedir('GET', `/api/propiedades/${idPropiedadA}`);
    assert.equal(leer.estado, 403);
    assert.ok(!JSON.stringify(leer.datos).includes('Departamento Prueba'));
    const editar = await propB.pedir('PUT', `/api/propiedades/${idPropiedadA}`, propiedadValida({ nombre: 'Robada' }));
    assert.equal(editar.estado, 403);
    const sigue = await propA.pedir('GET', `/api/propiedades/${idPropiedadA}`);
    assert.equal(sigue.datos.propiedad.nombre, 'Departamento Prueba 1A');
  });

  it('una propiedad que no existe responde 404', async () => {
    assert.equal((await propA.pedir('GET', '/api/propiedades/999999')).estado, 404);
    assert.equal((await admin.pedir('PUT', '/api/propiedades/999999', propiedadValida({ id_propietario: idA }))).estado, 404);
  });

  it('el contador solo recibe id y nombre en el listado, y 403 en lo demás', async () => {
    const lista = await contador.pedir('GET', '/api/propiedades');
    assert.equal(lista.estado, 200);
    assert.ok(lista.datos.propiedades.length >= 2);
    for (const p of lista.datos.propiedades) assert.deepEqual(Object.keys(p).sort(), ['id_propiedad', 'nombre']);
    assert.equal((await contador.pedir('GET', `/api/propiedades/${idPropiedadA}`)).estado, 403);
    assert.equal((await contador.pedir('POST', '/api/propiedades', propiedadValida())).estado, 403);
    assert.equal((await contador.pedir('PUT', `/api/propiedades/${idPropiedadA}`, propiedadValida())).estado, 403);
    assert.equal((await contador.pedir('GET', '/api/propiedades/tipos')).estado, 403);
  });

  it('el propietario edita la suya (incluida la modalidad) sin poder cambiar el dueño', async () => {
    const r = await propA.pedir('PUT', `/api/propiedades/${idPropiedadA}`,
      propiedadValida({ modalidad: 'TEMPORAL', id_propietario: idB }));
    assert.equal(r.estado, 200);
    assert.equal(r.datos.propiedad.modalidad, 'TEMPORAL');
    assert.equal(r.datos.propiedad.id_propietario, idA);
  });

  it('solo el administrador cambia el dueño de una propiedad', async () => {
    const creada = await admin.pedir('POST', '/api/propiedades', propiedadValida({ nombre: 'Local Traspaso', id_propietario: idA }));
    const id = creada.datos.propiedad.id_propiedad;
    const r = await admin.pedir('PUT', `/api/propiedades/${id}`, propiedadValida({ nombre: 'Local Traspaso', id_propietario: idB }));
    assert.equal(r.estado, 200);
    assert.equal(r.datos.propiedad.id_propietario, idB);
    assert.equal((await propA.pedir('GET', `/api/propiedades/${id}`)).estado, 403);
  });

  it('valida rangos y catálogos con errores por campo', async () => {
    const casos = [
      [{ metros_cuadrados: '0' }, 'metros_cuadrados'],
      [{ metros_cuadrados: '-5' }, 'metros_cuadrados'],
      [{ metros_cuadrados: '1e3' }, 'metros_cuadrados'],
      [{ costo_total: '-1' }, 'costo_total'],
      [{ costo_total: '10.555' }, 'costo_total'],
      [{ anio_adquisicion: 1800 }, 'anio_adquisicion'],
      [{ anio_adquisicion: 2999 }, 'anio_adquisicion'],
      [{ modalidad: 'MIXTA' }, 'modalidad'],
      [{ id_tipo_propiedad: 999 }, 'id_tipo_propiedad'],
      [{ amoblada: 'quizas' }, 'amoblada'],
      [{ nombre: '' }, 'nombre'],
      [{ ubicacion: 'a\u0000b' }, 'ubicacion'],
      [{ caracteristicas: 'x'.repeat(2001) }, 'caracteristicas'],
      [{ caracteristicas: 'con \u0007 campana' }, 'caracteristicas'],
    ];
    for (const [extra, campo] of casos) {
      const r = await propA.pedir('POST', '/api/propiedades', propiedadValida(extra));
      assert.equal(r.estado, 400, `${campo}: ${JSON.stringify(extra)}`);
      assert.ok(r.datos.campos[campo], `falta el error de ${campo}`);
    }
  });

  it('el costo 0 y la propiedad sin amoblar ni características se aceptan', async () => {
    const r = await propA.pedir('POST', '/api/propiedades',
      propiedadValida({ nombre: 'Herencia', costo_total: 0, amoblada: undefined, caracteristicas: '' }));
    assert.equal(r.estado, 201);
    assert.equal(r.datos.propiedad.costo_total, '0.00');
    assert.equal(r.datos.propiedad.amoblada, false);
    assert.equal(r.datos.propiedad.caracteristicas, null);
  });

  it('HTML y SQL en textos libres se guardan como texto, sin efecto', async () => {
    const nombre = '<img src=x onerror=alert(1)>';
    const ubicacion = "Calle'; DROP TABLE propiedades; --";
    const r = await propA.pedir('POST', '/api/propiedades', propiedadValida({ nombre, ubicacion }));
    assert.equal(r.estado, 201);
    assert.equal(r.datos.propiedad.nombre, nombre);
    assert.equal(r.datos.propiedad.ubicacion, ubicacion);
    assert.equal((await admin.pedir('GET', '/api/propiedades')).estado, 200);
  });

  it('identificadores manipulados en la ruta: 400', async () => {
    for (const id of ['abc', '-1', '0', '1.5', '99999999999', '..%2F..%2Fetc']) {
      const r = await propA.pedir('GET', `/api/propiedades/${id}`);
      assert.equal(r.estado, 400, id);
    }
  });

  it('el catálogo de tipos de propiedad está disponible para el formulario', async () => {
    const r = await propA.pedir('GET', '/api/propiedades/tipos');
    assert.equal(r.estado, 200);
    assert.deepEqual(r.datos.tipos.map((t) => t.nombre).sort(), ['Casa', 'Departamento', 'Local comercial']);
  });

  it('GET /api/usuarios filtra por tipo para elegir propietarios (CR-12)', async () => {
    const r = await admin.pedir('GET', '/api/usuarios?tipo=PROPIETARIO');
    assert.equal(r.estado, 200);
    assert.ok(r.datos.personas.length >= 2);
    assert.ok(r.datos.personas.every((p) => p.tipo === 'PROPIETARIO'));
    assert.equal((await admin.pedir('GET', '/api/usuarios?tipo=ROOT')).estado, 400);
  });
});
