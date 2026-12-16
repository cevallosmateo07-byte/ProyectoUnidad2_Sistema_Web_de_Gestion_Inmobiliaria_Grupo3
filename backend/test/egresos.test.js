'use strict';

const { describe, it, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const {
  prepararBase, crearUsuario, crearPropiedad, iniciarServidor, Cliente, db,
  pdfDePrueba, jpgDePrueba, pngDePrueba, archivosGuardados,
} = require('./ayudantes/entorno');
const { publico } = require('../src/config');
const { fijarReloj, restaurarReloj } = require('../src/utils/fecha');

const HOY = '2026-12-16';
const COMPROBANTES = publico.archivos.carpetaComprobantes;

const contarEgresos = async () => (await db.consultar('SELECT count(*)::int AS n FROM servicio_basico')).rows[0].n;

describe('Egresos y comprobantes (API-07, CR-13; RF-16, RF-19; RNF-01, RNF-03, RNF-13)', () => {
  let servidor;
  let admin;
  let propietarioA;
  let propietarioB;
  let contador;
  let casaA;
  let casaB;
  let egresoCerrado;
  let egresoSinComprobante;

  const egreso = (extra = {}) => ({
    id_propiedad: casaA,
    tipo: 'LUZ',
    monto: '38.20',
    fecha_emision: '2026-11-08',
    fecha_vencimiento: '2026-11-20',
    ...extra,
  });
  const adjunto = (contenido, nombre = 'factura.pdf', tipo = 'application/pdf') => [{ nombre, contenido, tipo }];

  before(async () => {
    fijarReloj(() => new Date(`${HOY}T15:00:00Z`));
    await prepararBase();
    await crearUsuario('ADMINISTRADOR', 'admin.egr');
    const idA = await crearUsuario('PROPIETARIO', 'duenio.a.egr');
    const idB = await crearUsuario('PROPIETARIO', 'duenio.b.egr');
    await crearUsuario('CONTADOR', 'contador.egr');
    casaA = await crearPropiedad(idA, { nombre: 'Casa A' });
    casaB = await crearPropiedad(idB, { nombre: 'Casa B' });
    // Octubre de 2026 de la Casa A queda cerrado, con un egreso de ese mes ya registrado.
    await db.consultar(
      `INSERT INTO reporte (fecha, ingreso, estado_cierre, id_propiedad, cerrado_por, fecha_cierre)
       VALUES ('2026-10-05', 450.00, TRUE, $1, $2, '2026-11-03 10:00:00')`,
      [casaA, idA],
    );
    egresoCerrado = (await db.consultar(
      `INSERT INTO servicio_basico (tipo, monto, fecha_emision, fecha_vencimiento, estado_pago, id_propiedad)
       VALUES ('AGUA', 21.15, '2026-10-03', '2026-10-22', 'PENDIENTE', $1) RETURNING id_servicio`,
      [casaA],
    )).rows[0].id_servicio;
    egresoSinComprobante = (await db.consultar(
      `INSERT INTO servicio_basico (tipo, monto, fecha_emision, fecha_vencimiento, estado_pago, id_propiedad)
       VALUES ('ALICUOTA', 55.00, '2026-11-01', '2026-11-15', 'PENDIENTE', $1) RETURNING id_servicio`,
      [casaA],
    )).rows[0].id_servicio;
    servidor = await iniciarServidor();
    admin = new Cliente(servidor.url);
    propietarioA = new Cliente(servidor.url);
    propietarioB = new Cliente(servidor.url);
    contador = new Cliente(servidor.url);
    await admin.entrar('admin.egr');
    await propietarioA.entrar('duenio.a.egr');
    await propietarioB.entrar('duenio.b.egr');
    await contador.entrar('contador.egr');
  });

  // Cada caso parte del límite de subidas vacío; el límite en sí se prueba en seguridad.test.js.
  beforeEach(() => servidor.reiniciarSubidas());

  after(async () => {
    restaurarReloj();
    await servidor.cerrar();
  });

  it('acepta comprobantes PDF, JPG y PNG comprobados por contenido (201)', async () => {
    const antes = archivosGuardados(COMPROBANTES).length;
    const casos = [
      [pdfDePrueba('Factura'), 'factura.pdf', 'PDF'],
      [jpgDePrueba(), 'foto.jpg', 'JPG'],
      [pngDePrueba(), 'captura.png', 'PNG'],
    ];
    for (const [contenido, nombre, formato] of casos) {
      const respuesta = await contador.enviarFormulario('POST', '/api/egresos', egreso(), adjunto(contenido, nombre));
      assert.equal(respuesta.estado, 201, nombre);
      assert.equal(respuesta.datos.egreso.formato, formato);
      assert.equal(respuesta.datos.egreso.tiene_comprobante, true);
      assert.equal(respuesta.datos.egreso.estado_pago, 'PENDIENTE', 'por defecto, pendiente');
      assert.equal(respuesta.datos.egreso.monto, '38.20');
      assert.ok(!('comprobante' in respuesta.datos.egreso), 'la ruta del archivo no sale en la respuesta');
    }
    const guardados = archivosGuardados(COMPROBANTES);
    assert.equal(guardados.length, antes + 3);
    for (const nombre of guardados) {
      assert.match(nombre, /^[0-9a-f-]{36}\.(pdf|jpg|png)$/, 'nombre regenerado, nunca el original');
    }
  });

  it('el formato se decide por el contenido, no por la extensión ni el tipo enviado', async () => {
    const respuesta = await admin.enviarFormulario(
      'POST', '/api/egresos', egreso(), adjunto(pngDePrueba(), 'factura.pdf', 'application/pdf'),
    );
    assert.equal(respuesta.estado, 201);
    assert.equal(respuesta.datos.egreso.formato, 'PNG');
  });

  it('rechaza comprobantes de otro formato o disfrazados, sin guardar nada (400)', async () => {
    const antesFilas = await contarEgresos();
    const antesArchivos = archivosGuardados(COMPROBANTES).length;
    const hostiles = [
      [Buffer.from('MZ\x90\x00 ejecutable', 'latin1'), 'virus.png', 'image/png'],
      [Buffer.from('<html><script>alert(1)</script></html>'), 'factura.jpg', 'image/jpeg'],
      [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'logo.png', 'image/png'],
      [Buffer.from('GIF89a......', 'latin1'), 'anim.gif', 'image/gif'],
      [Buffer.alloc(0), 'vacio.pdf', 'application/pdf'],
      // PNG con contenido añadido después del fragmento final (archivo políglota).
      [Buffer.concat([pngDePrueba(), Buffer.from('<script>alert(1)</script>')]), 'doble.png', 'image/png'],
      // JPG cortado: sin el marcador de fin.
      [jpgDePrueba().subarray(0, 20), 'cortado.jpg', 'image/jpeg'],
    ];
    for (const [contenido, nombre, tipo] of hostiles) {
      const respuesta = await admin.enviarFormulario('POST', '/api/egresos', egreso(), adjunto(contenido, nombre, tipo));
      assert.equal(respuesta.estado, 400, nombre);
      assert.equal(respuesta.datos.campos.archivo, 'El comprobante debe ser PDF, JPG o PNG. Elige otro archivo.');
    }
    const sinArchivo = await admin.enviarFormulario('POST', '/api/egresos', egreso());
    assert.equal(sinArchivo.estado, 400);
    assert.equal(sinArchivo.datos.campos.archivo, 'Adjunta el comprobante en PDF, JPG o PNG.');

    const dos = await admin.enviarFormulario('POST', '/api/egresos', egreso(), [
      { nombre: 'a.pdf', contenido: pdfDePrueba() }, { nombre: 'b.pdf', contenido: pdfDePrueba() },
    ]);
    assert.equal(dos.estado, 400);

    assert.equal(await contarEgresos(), antesFilas);
    assert.equal(archivosGuardados(COMPROBANTES).length, antesArchivos);
  });

  it('rechaza un comprobante de más de 10 MB (413)', async () => {
    const grande = Buffer.concat([pdfDePrueba(), Buffer.alloc(publico.archivos.tamanoMaximoComprobante, 0x20)]);
    const respuesta = await admin.enviarFormulario('POST', '/api/egresos', egreso(), adjunto(grande));
    assert.equal(respuesta.estado, 413);
    assert.match(respuesta.datos.error, /10 MB/);
  });

  it('valida monto, tipo y fechas, con todos los errores a la vez (400)', async () => {
    const respuesta = await admin.enviarFormulario('POST', '/api/egresos', egreso({
      monto: '0', tipo: 'IMPUESTO', fecha_emision: '2026-11-20', fecha_vencimiento: '2026-11-01',
    }), adjunto(Buffer.from('no es pdf')));
    assert.equal(respuesta.estado, 400);
    assert.deepEqual(Object.keys(respuesta.datos.campos).sort(), ['archivo', 'fecha_vencimiento', 'monto', 'tipo']);
    for (const monto of ['-5', '10.123', '1e2']) {
      const otro = await admin.enviarFormulario('POST', '/api/egresos', egreso({ monto }), adjunto(pdfDePrueba()));
      assert.equal(otro.estado, 400, monto);
      assert.ok(otro.datos.campos.monto);
    }
  });

  it('un egreso emitido en un mes cerrado responde 409, sin fila ni archivo (RNF-03)', async () => {
    const antesFilas = await contarEgresos();
    const antesArchivos = archivosGuardados(COMPROBANTES).length;
    const respuesta = await admin.enviarFormulario('POST', '/api/egresos', egreso({
      fecha_emision: '2026-10-15', fecha_vencimiento: '2026-11-30',
    }), adjunto(pdfDePrueba()));
    assert.equal(respuesta.estado, 409);
    assert.match(respuesta.datos.error, /Mes cerrado/);
    assert.equal(await contarEgresos(), antesFilas);
    assert.equal(archivosGuardados(COMPROBANTES).length, antesArchivos);
  });

  it('el propietario B no registra egresos en propiedades de A (403), sin fila ni archivo', async () => {
    const antesFilas = await contarEgresos();
    const antesArchivos = archivosGuardados(COMPROBANTES).length;
    const respuesta = await propietarioB.enviarFormulario('POST', '/api/egresos', egreso(), adjunto(pdfDePrueba()));
    assert.equal(respuesta.estado, 403);
    assert.equal(await contarEgresos(), antesFilas);
    assert.equal(archivosGuardados(COMPROBANTES).length, antesArchivos);
    // En la suya sí, y la reposición de un ítem es un egreso de tipo REPOSICION (RF-16).
    const propia = await propietarioB.enviarFormulario('POST', '/api/egresos', egreso({
      id_propiedad: casaB, tipo: 'REPOSICION', monto: '60.00', estado_pago: 'PAGADO',
    }), adjunto(jpgDePrueba(), 'recibo.jpg', 'image/jpeg'));
    assert.equal(propia.estado, 201);
    assert.equal(propia.datos.egreso.tipo, 'REPOSICION');
    assert.equal(propia.datos.egreso.estado_pago, 'PAGADO');
  });

  it('el comprobante solo se abre por la API, con tipo fijo y nosniff, según el alcance', async () => {
    const creado = await propietarioA.enviarFormulario(
      'POST', '/api/egresos', egreso({ tipo: 'INTERNET' }), adjunto(pngDePrueba(), 'plan.png', 'image/png'),
    );
    const id = creado.datos.egreso.id_servicio;
    for (const cliente of [admin, propietarioA, contador]) {
      const archivo = await cliente.descargar(`/api/egresos/${id}/comprobante`);
      assert.equal(archivo.estado, 200);
      assert.equal(archivo.cabeceras.get('content-type'), 'image/png');
      assert.equal(archivo.cabeceras.get('x-content-type-options'), 'nosniff');
      assert.equal(archivo.cabeceras.get('content-disposition'), `inline; filename="comprobante-${id}.png"`);
      assert.match(archivo.cabeceras.get('content-security-policy'), /default-src 'none'/);
      assert.ok(archivo.cuerpo.equals(pngDePrueba()));
    }
    assert.equal((await propietarioB.descargar(`/api/egresos/${id}/comprobante`)).estado, 403);
    assert.equal((await admin.descargar('/api/egresos/99999/comprobante')).estado, 404);
    assert.equal((await admin.descargar(`/api/egresos/${egresoSinComprobante}/comprobante`)).estado, 404);
    assert.equal((await admin.descargar('/api/egresos/abc/comprobante')).estado, 400);
  });

  it('una ruta de comprobante manipulada en la base nunca se sigue (404)', async () => {
    await db.consultar("UPDATE servicio_basico SET comprobante = '../../etc/passwd' WHERE id_servicio = $1", [egresoSinComprobante]);
    assert.equal((await admin.descargar(`/api/egresos/${egresoSinComprobante}/comprobante`)).estado, 404);
    await db.consultar('UPDATE servicio_basico SET comprobante = NULL WHERE id_servicio = $1', [egresoSinComprobante]);
  });

  it('cambia el estado de pago (CR-13) según el alcance', async () => {
    const pagado = await contador.pedir('PATCH', `/api/egresos/${egresoSinComprobante}/pago`, { estado_pago: 'PAGADO' });
    assert.equal(pagado.estado, 200);
    assert.equal(pagado.datos.egreso.estado_pago, 'PAGADO');

    assert.equal((await propietarioB.pedir('PATCH', `/api/egresos/${egresoSinComprobante}/pago`, { estado_pago: 'PENDIENTE' })).estado, 403);
    assert.equal((await admin.pedir('PATCH', `/api/egresos/${egresoSinComprobante}/pago`, { estado_pago: 'DEBE' })).estado, 400);
    assert.equal((await admin.pedir('PATCH', '/api/egresos/99999/pago', { estado_pago: 'PAGADO' })).estado, 404);
    const fila = (await db.consultar('SELECT estado_pago FROM servicio_basico WHERE id_servicio = $1', [egresoSinComprobante])).rows[0];
    assert.equal(fila.estado_pago, 'PAGADO');
  });

  it('el propietario dueño cambia el estado de pago de su egreso (200)', async () => {
    const respuesta = await propietarioA.pedir('PATCH', `/api/egresos/${egresoSinComprobante}/pago`, { estado_pago: 'PENDIENTE' });
    assert.equal(respuesta.estado, 200);
    assert.equal(respuesta.datos.egreso.estado_pago, 'PENDIENTE');
  });

  it('de un egreso ajeno no se revela nada: 403 aunque el cuerpo sea inválido o el mes esté cerrado', async () => {
    assert.equal((await propietarioB.pedir('PATCH', `/api/egresos/${egresoSinComprobante}/pago`, { estado_pago: 'DEBE' })).estado, 403);
    assert.equal((await propietarioB.pedir('PATCH', `/api/egresos/${egresoCerrado}/pago`, { estado_pago: 'PAGADO' })).estado, 403);
    assert.equal((await admin.pedir('PATCH', '/api/egresos/99999/pago', { estado_pago: 'DEBE' })).estado, 404);
  });

  it('entrega cada formato con su tipo y extensión (PDF y JPG)', async () => {
    for (const [contenido, nombre, tipo, extension] of [
      [pdfDePrueba('Recibo'), 'recibo.pdf', 'application/pdf', 'pdf'],
      [jpgDePrueba(), 'recibo.jpg', 'image/jpeg', 'jpg'],
    ]) {
      const creado = await admin.enviarFormulario('POST', '/api/egresos', egreso(), adjunto(contenido, nombre, tipo));
      const id = creado.datos.egreso.id_servicio;
      const archivo = await admin.descargar(`/api/egresos/${id}/comprobante`);
      assert.equal(archivo.estado, 200);
      assert.equal(archivo.cabeceras.get('content-type'), tipo);
      assert.equal(archivo.cabeceras.get('content-disposition'), `inline; filename="comprobante-${id}.${extension}"`);
      assert.ok(archivo.cuerpo.equals(contenido));
    }
  });

  it('un JPG con datos después del marcador de fin se acepta y se entrega solo como imagen', async () => {
    // Algunos teléfonos añaden datos tras FF D9; se toleran (decisión del Hito 3). El tipo fijo, nosniff y la CSP
    // impiden que ese contenido se interprete como otra cosa.
    const conCola = Buffer.concat([jpgDePrueba(), Buffer.from('<script>alert(1)</script>')]);
    const creado = await admin.enviarFormulario('POST', '/api/egresos', egreso(), adjunto(conCola, 'foto.jpg', 'image/jpeg'));
    assert.equal(creado.estado, 201);
    const archivo = await admin.descargar(`/api/egresos/${creado.datos.egreso.id_servicio}/comprobante`);
    assert.equal(archivo.cabeceras.get('content-type'), 'image/jpeg');
    assert.equal(archivo.cabeceras.get('x-content-type-options'), 'nosniff');
  });

  it('una propiedad inexistente responde 404, sin fila ni archivo', async () => {
    const antesFilas = await contarEgresos();
    const antesArchivos = archivosGuardados(COMPROBANTES).length;
    const respuesta = await admin.enviarFormulario('POST', '/api/egresos', egreso({ id_propiedad: 99999 }), adjunto(pdfDePrueba()));
    assert.equal(respuesta.estado, 404);
    assert.equal(await contarEgresos(), antesFilas);
    assert.equal(archivosGuardados(COMPROBANTES).length, antesArchivos);
  });

  it('si la base rechaza el egreso, el comprobante guardado se borra (sin huérfanos)', async () => {
    const antesFilas = await contarEgresos();
    const antesArchivos = archivosGuardados(COMPROBANTES).length;
    await db.consultar('ALTER TABLE servicio_basico ADD CONSTRAINT prueba_falla CHECK (monto <> 123.45)');
    try {
      const respuesta = await admin.enviarFormulario('POST', '/api/egresos', egreso({ monto: '123.45' }), adjunto(pdfDePrueba()));
      assert.equal(respuesta.estado, 500);
      assert.ok(!JSON.stringify(respuesta.datos).includes('prueba_falla'), 'sin detalles internos');
    } finally {
      await db.consultar('ALTER TABLE servicio_basico DROP CONSTRAINT prueba_falla');
    }
    assert.equal(await contarEgresos(), antesFilas);
    assert.equal(archivosGuardados(COMPROBANTES).length, antesArchivos);
  });

  it('no cambia el estado de pago de un egreso de un mes cerrado (409)', async () => {
    const respuesta = await admin.pedir('PATCH', `/api/egresos/${egresoCerrado}/pago`, { estado_pago: 'PAGADO' });
    assert.equal(respuesta.estado, 409);
    const fila = (await db.consultar('SELECT estado_pago FROM servicio_basico WHERE id_servicio = $1', [egresoCerrado])).rows[0];
    assert.equal(fila.estado_pago, 'PENDIENTE');
  });
});
