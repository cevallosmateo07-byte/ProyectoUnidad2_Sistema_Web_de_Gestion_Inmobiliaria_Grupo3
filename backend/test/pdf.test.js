'use strict';

// PDF protegido (API-04; RF-12, RNF-01, RNF-06): sin sesión 401; otro rol u otro propietario 403;
// tipo fijo, nosniff, nombre genérico y sin caché; nunca se sigue una ruta manipulada.

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  prepararBase, crearUsuario, crearPersona, crearPropiedad, iniciarServidor, Cliente, db, pdfDePrueba,
} = require('./ayudantes/entorno');
const fecha = require('../src/utils/fecha');
const { publico } = require('../src/config');

describe('PDF de contratos protegido (API-04)', () => {
  let servidor;
  let admin;
  let propA;
  let propB;
  let contador;
  let idContrato;
  const contenido = pdfDePrueba('Contrato protegido');

  before(async () => {
    await prepararBase();
    fecha.fijarReloj(() => new Date('2026-12-19T15:00:00Z'));
    await crearUsuario('ADMINISTRADOR', 'admin.prueba');
    const idA = await crearUsuario('PROPIETARIO', 'propietario.a');
    await crearUsuario('PROPIETARIO', 'propietario.b');
    await crearUsuario('CONTADOR', 'contador.prueba');
    const inquilino = await crearPersona('INQUILINO', 'Inquilino Pdf', 'inquilino.pdf@ejemplo.com');
    const idPropiedad = await crearPropiedad(idA, { nombre: 'Casa Pdf' });
    servidor = await iniciarServidor();
    admin = new Cliente(servidor.url);
    propA = new Cliente(servidor.url);
    propB = new Cliente(servidor.url);
    contador = new Cliente(servidor.url);
    await admin.entrar('admin.prueba');
    await propA.entrar('propietario.a');
    await propB.entrar('propietario.b');
    await contador.entrar('contador.prueba');
    const r = await admin.enviarFormulario('POST', '/api/contratos', {
      id_propiedad: idPropiedad, tipo: 'ARRENDAMIENTO', fecha_firma: '2026-12-01', fecha_inicio: '2026-12-01',
      fecha_vencimiento: '2027-11-30', id_inquilino: inquilino, canon_mensual: '450', garantia: '450',
    }, [{ nombre: 'escaneo original.pdf', contenido }]);
    assert.equal(r.estado, 201, JSON.stringify(r.datos));
    idContrato = r.datos.contrato.id_contrato;
  });

  after(async () => {
    fecha.restaurarReloj();
    await servidor.cerrar();
    await db.cerrar();
  });

  it('sin sesión: 401 y sin contenido del PDF', async () => {
    const r = await new Cliente(servidor.url).descargar(`/api/contratos/${idContrato}/pdf`);
    assert.equal(r.estado, 401);
    assert.ok(!r.cuerpo.includes(Buffer.from('%PDF-')));
  });

  it('el contador recibe 403', async () => {
    const r = await contador.descargar(`/api/contratos/${idContrato}/pdf`);
    assert.equal(r.estado, 403);
    assert.ok(!r.cuerpo.includes(Buffer.from('%PDF-')));
  });

  it('otro propietario (B) recibe 403 sobre el PDF de A', async () => {
    const r = await propB.descargar(`/api/contratos/${idContrato}/pdf`);
    assert.equal(r.estado, 403);
    assert.ok(!r.cuerpo.includes(Buffer.from('%PDF-')));
  });

  it('el propietario de la propiedad abre el PDF con tipo fijo, nosniff, nombre genérico y sin caché', async () => {
    const r = await propA.descargar(`/api/contratos/${idContrato}/pdf`);
    assert.equal(r.estado, 200);
    assert.ok(r.cuerpo.equals(contenido));
    assert.equal(r.cabeceras.get('content-type'), 'application/pdf');
    assert.equal(r.cabeceras.get('x-content-type-options'), 'nosniff');
    assert.equal(r.cabeceras.get('content-disposition'), `inline; filename="contrato-${idContrato}.pdf"`);
    assert.equal(r.cabeceras.get('cache-control'), 'no-store');
    assert.ok(!r.cabeceras.get('content-disposition').includes('escaneo'), 'el nombre original no se usa');
  });

  it('el administrador abre cualquier PDF', async () => {
    const r = await admin.descargar(`/api/contratos/${idContrato}/pdf`);
    assert.equal(r.estado, 200);
    assert.ok(r.cuerpo.equals(contenido));
  });

  it('identificadores manipulados: 404 si no existe; 400 si no es un número', async () => {
    assert.equal((await admin.descargar('/api/contratos/999999/pdf')).estado, 404);
    for (const id of ['abc', '-1', '..%2F..%2Fetc%2Fpasswd', '1%00']) {
      assert.equal((await admin.descargar(`/api/contratos/${id}/pdf`)).estado, 400, id);
    }
  });

  it('una ruta manipulada en la base nunca se sigue: 404 sin revelar nada', async () => {
    const secreto = path.join(publico.archivos.directorio, 'secreto.txt');
    fs.writeFileSync(secreto, 'no debe salir');
    const { rows } = await db.consultar('SELECT archivo_pdf FROM contratos WHERE id_contrato = $1', [idContrato]);
    try {
      for (const manipulada of ['../secreto.txt', '/etc/passwd', 'contratos/../secreto.txt', 'secreto.txt']) {
        await db.consultar('UPDATE contratos SET archivo_pdf = $2 WHERE id_contrato = $1', [idContrato, manipulada]);
        const r = await admin.descargar(`/api/contratos/${idContrato}/pdf`);
        assert.equal(r.estado, 404, manipulada);
        assert.ok(!r.cuerpo.toString().includes('no debe salir'));
        assert.ok(!r.cuerpo.toString().includes('root:'));
      }
    } finally {
      await db.consultar('UPDATE contratos SET archivo_pdf = $2 WHERE id_contrato = $1', [idContrato, rows[0].archivo_pdf]);
    }
  });

  it('si el archivo falta en el volumen: 404 con mensaje claro', async () => {
    const { rows } = await db.consultar('SELECT archivo_pdf FROM contratos WHERE id_contrato = $1', [idContrato]);
    const ruta = path.join(publico.archivos.directorio, rows[0].archivo_pdf);
    const respaldo = `${ruta}.respaldo`;
    fs.renameSync(ruta, respaldo);
    try {
      const r = await admin.pedir('GET', `/api/contratos/${idContrato}/pdf`);
      assert.equal(r.estado, 404);
      assert.match(r.datos.error, /no está disponible/);
    } finally {
      fs.renameSync(respaldo, ruta);
    }
  });
});
