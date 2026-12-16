'use strict';

// Contratos (API-03; RF-07 a RF-10; UC-09; RNF-13, RNF-14), con reloj fijo en 2026-12-19 (hora de Ecuador).

const { describe, it, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  prepararBase, crearUsuario, crearPersona, crearPropiedad, insertarContrato, iniciarServidor, Cliente, db,
  pdfDePrueba, archivosGuardados,
} = require('./ayudantes/entorno');
const fecha = require('../src/utils/fecha');
const { publico } = require('../src/config');

const PDF = [{ nombre: 'contrato_firmado.pdf', contenido: pdfDePrueba() }];

describe('Contratos: registro, estados, terminación y archivo hostil', () => {
  let servidor;
  let admin;
  let propA;
  let contador;
  let inquilino;
  let inquilinoSinCorreo;
  let administradorExterno;
  let idA;

  const arrendamiento = (idPropiedad, extra = {}) => ({
    id_propiedad: idPropiedad,
    tipo: 'ARRENDAMIENTO',
    fecha_firma: '2026-12-01',
    fecha_inicio: '2026-12-01',
    fecha_vencimiento: '2027-11-30',
    id_inquilino: inquilino,
    canon_mensual: '450.00',
    garantia: '450.00',
    ...extra,
  });

  const administracion = (idPropiedad, extra = {}) => ({
    id_propiedad: idPropiedad,
    tipo: 'ADMINISTRACION',
    fecha_firma: '2026-12-15',
    fecha_inicio: '2026-12-15',
    fecha_vencimiento: '2027-12-14',
    id_administrador: administradorExterno,
    porcentaje_comision: '25',
    ...extra,
  });

  const registrar = (cliente, campos, adjuntos = PDF) => cliente.enviarFormulario('POST', '/api/contratos', campos, adjuntos);

  before(async () => {
    await prepararBase();
    fecha.fijarReloj(() => new Date('2026-12-19T15:00:00Z'));
    await crearUsuario('ADMINISTRADOR', 'admin.prueba');
    idA = await crearUsuario('PROPIETARIO', 'propietario.a');
    await crearUsuario('CONTADOR', 'contador.prueba');
    inquilino = await crearPersona('INQUILINO', 'Inquilino Contrato', 'inquilino.c@ejemplo.com');
    inquilinoSinCorreo = await crearPersona('INQUILINO', 'Inquilino Sin Correo');
    administradorExterno = await crearPersona('ADMINISTRADOR_EXTERNO', 'Administradora Contrato');
    servidor = await iniciarServidor();
    admin = new Cliente(servidor.url);
    propA = new Cliente(servidor.url);
    contador = new Cliente(servidor.url);
    await admin.entrar('admin.prueba');
    await propA.entrar('propietario.a');
    await contador.entrar('contador.prueba');
  });

  // Cada caso parte del límite de subidas vacío; el límite en sí se prueba en seguridad.test.js.
  beforeEach(() => servidor.reiniciarSubidas());

  after(async () => {
    fecha.restaurarReloj();
    await servidor.cerrar();
    await db.cerrar();
  });

  it('el administrador registra un arrendamiento con su PDF: queda Vigente y el archivo en el volumen', async () => {
    const idPropiedad = await crearPropiedad(idA, { nombre: 'Casa Arriendo' });
    const antes = archivosGuardados().length;
    const r = await registrar(admin, arrendamiento(idPropiedad));
    assert.equal(r.estado, 201, JSON.stringify(r.datos));
    assert.equal(r.datos.contrato.estado, 'VIGENTE');
    assert.equal(r.datos.contrato.tipo, 'Arrendamiento');
    assert.equal(r.datos.contrato.canon_mensual, '450.00');
    assert.equal(r.datos.contrato.parte, 'Inquilino Contrato');
    assert.ok(!JSON.stringify(r.datos).includes('archivo_pdf'), 'la ruta del archivo no sale de la API');
    const guardados = archivosGuardados();
    assert.equal(guardados.length, antes + 1);
    assert.ok(guardados.every((n) => /^[0-9a-f-]{36}\.pdf$/.test(n)), 'nombre regenerado, no el original');
    const { rows } = await db.consultar('SELECT archivo_pdf FROM contratos WHERE id_contrato = $1', [r.datos.contrato.id_contrato]);
    const enDisco = fs.readFileSync(path.join(publico.archivos.directorio, rows[0].archivo_pdf));
    assert.ok(enDisco.equals(pdfDePrueba()));
  });

  it('administración: guarda administrador y porcentaje, y descarta la garantía (RF-09)', async () => {
    const idPropiedad = await crearPropiedad(idA, { nombre: 'Suite Temporal', modalidad: 'TEMPORAL' });
    const r = await registrar(admin, administracion(idPropiedad, { garantia: '999', canon_mensual: '999' }));
    assert.equal(r.estado, 201, JSON.stringify(r.datos));
    assert.equal(r.datos.contrato.porcentaje_comision, '25.00');
    assert.equal(r.datos.contrato.garantia, null);
    assert.equal(r.datos.contrato.canon_mensual, null);
    assert.equal(r.datos.contrato.parte, 'Administradora Contrato');
  });

  it('los cuatro estados salen bien en sus fechas límite al registrar', async () => {
    const casos = [
      [{ fecha_inicio: '2026-12-20', fecha_vencimiento: '2027-12-19' }, 'POR_INICIAR'],
      [{ fecha_inicio: '2026-12-19', fecha_vencimiento: '2027-12-18' }, 'VIGENTE'],
      [{ fecha_inicio: '2025-12-20', fecha_vencimiento: '2026-12-19' }, 'VIGENTE'],
      [{ fecha_inicio: '2025-12-19', fecha_vencimiento: '2026-12-18' }, 'VENCIDO'],
    ];
    for (const [fechas, esperado] of casos) {
      const idPropiedad = await crearPropiedad(idA, { nombre: `Estado ${esperado}` });
      const r = await registrar(admin, arrendamiento(idPropiedad, { ...fechas, fecha_firma: fechas.fecha_inicio }));
      assert.equal(r.estado, 201, JSON.stringify(r.datos));
      assert.equal(r.datos.contrato.estado, esperado, JSON.stringify(fechas));
    }
  });

  it('el tipo debe coincidir con la modalidad actual de la propiedad (422)', async () => {
    const idPropiedad = await crearPropiedad(idA, { nombre: 'Tradicional Sin Cambio' });
    const r = await registrar(admin, administracion(idPropiedad));
    assert.equal(r.estado, 422);
    assert.ok(r.datos.campos.tipo);
  });

  it('faltan datos del tipo: 422 con los campos que faltan', async () => {
    const idPropiedad = await crearPropiedad(idA, { nombre: 'Faltan Datos' });
    const r = await registrar(admin, arrendamiento(idPropiedad, { canon_mensual: undefined, garantia: '' }));
    assert.equal(r.estado, 422);
    assert.deepEqual(Object.keys(r.datos.campos).sort(), ['canon_mensual', 'garantia']);
  });

  it('datos mal escritos: 400 con errores por campo', async () => {
    const idPropiedad = await crearPropiedad(idA, { nombre: 'Mal Escrito' });
    const casos = [
      [{ canon_mensual: '0' }, 'canon_mensual'],
      [{ garantia: '-1' }, 'garantia'],
      [{ fecha_inicio: '2026-02-30' }, 'fecha_inicio'],
      [{ fecha_firma: '19/12/2026' }, 'fecha_firma'],
      [{ fecha_vencimiento: '2026-11-30' }, 'fecha_vencimiento'],
      [{ tipo: 'COMODATO' }, 'tipo'],
      [{ id_propiedad: '1 OR 1=1' }, 'id_propiedad'],
      [{ id_inquilino: 'abc' }, 'id_inquilino'],
    ];
    for (const [extra, campo] of casos) {
      const r = await registrar(admin, arrendamiento(idPropiedad, extra));
      assert.equal(r.estado, 400, `${campo}: ${JSON.stringify(r.datos)}`);
      assert.ok(r.datos.campos[campo], `falta el error de ${campo}`);
    }
    const r = await registrar(admin, administracion(idPropiedad, { porcentaje_comision: '15' }));
    assert.equal(r.estado, 400);
    assert.ok(r.datos.campos.porcentaje_comision);
  });

  it('la persona del contrato debe existir, ser del tipo correcto y, si es inquilino, tener correo', async () => {
    const idPropiedad = await crearPropiedad(idA, { nombre: 'Partes' });
    const sinCorreo = await registrar(admin, arrendamiento(idPropiedad, { id_inquilino: inquilinoSinCorreo }));
    assert.equal(sinCorreo.estado, 422);
    assert.ok(sinCorreo.datos.campos.id_inquilino);
    const noEsInquilino = await registrar(admin, arrendamiento(idPropiedad, { id_inquilino: administradorExterno }));
    assert.equal(noEsInquilino.estado, 400);
    const inexistente = await registrar(admin, arrendamiento(idPropiedad, { id_inquilino: 999999 }));
    assert.equal(inexistente.estado, 400);
    const propiedadInexistente = await registrar(admin, arrendamiento(999999));
    assert.equal(propiedadInexistente.estado, 400);
    assert.ok(propiedadInexistente.datos.campos.id_propiedad);
  });

  it('se rechaza la superposición con otro Vigente o Por iniciar de la misma modalidad (422)', async () => {
    const idPropiedad = await crearPropiedad(idA, { nombre: 'Superposicion' });
    assert.equal((await registrar(admin, arrendamiento(idPropiedad))).estado, 201);
    const cruzado = await registrar(admin, arrendamiento(idPropiedad, { fecha_inicio: '2027-11-30', fecha_vencimiento: '2028-11-29' }));
    assert.equal(cruzado.estado, 422);
    assert.ok(cruzado.datos.campos.fecha_inicio);
    const siguiente = await registrar(admin, arrendamiento(idPropiedad, { fecha_inicio: '2027-12-01', fecha_vencimiento: '2028-11-30' }));
    assert.equal(siguiente.estado, 201);
    assert.equal(siguiente.datos.contrato.estado, 'POR_INICIAR');
    const otroCruce = await registrar(admin, arrendamiento(idPropiedad, { fecha_inicio: '2028-06-01', fecha_vencimiento: '2029-05-31' }));
    assert.equal(otroCruce.estado, 422, 'también choca con uno Por iniciar');
  });

  it('un vencido o terminado de la misma modalidad no impide registrar en esas fechas', async () => {
    const idPropiedad = await crearPropiedad(idA, { nombre: 'Historicos' });
    await insertarContrato({ idPropiedad, tipo: 'Arrendamiento', inicio: '2026-01-01', vencimiento: '2027-06-30', idInquilino: inquilino, estado: 'TERMINADO' });
    const r = await registrar(admin, arrendamiento(idPropiedad));
    assert.equal(r.estado, 201);
  });

  it('UC-09 5a: al registrar el de la nueva modalidad, el vigente de la otra pasa a Terminado y se conserva', async () => {
    const idPropiedad = await crearPropiedad(idA, { nombre: 'Cambio Modalidad' });
    const viejo = await registrar(admin, arrendamiento(idPropiedad));
    assert.equal(viejo.datos.contrato.estado, 'VIGENTE');
    const cambio = await propA.pedir('PUT', `/api/propiedades/${idPropiedad}`, {
      nombre: 'Cambio Modalidad', id_tipo_propiedad: 1, ubicacion: 'Calle Ficticia 1', metros_cuadrados: '50',
      costo_total: '1000', anio_adquisicion: 2020, modalidad: 'TEMPORAL',
    });
    assert.equal(cambio.estado, 200);
    const nuevo = await registrar(admin, administracion(idPropiedad));
    assert.equal(nuevo.estado, 201, JSON.stringify(nuevo.datos));
    assert.deepEqual(nuevo.datos.terminados, [viejo.datos.contrato.id_contrato]);
    const detalle = await propA.pedir('GET', `/api/propiedades/${idPropiedad}`);
    assert.deepEqual(detalle.datos.contratos.map((c) => [c.tipo, c.estado]), [
      ['Administración', 'VIGENTE'],
      ['Arrendamiento', 'TERMINADO'],
    ]);
    assert.deepEqual(detalle.datos.modalidades.map((m) => m.modalidad), ['TRADICIONAL', 'TEMPORAL']);
  });

  it('la lista principal muestra solo vigentes; los demás estados, por filtro', async () => {
    const vigentes = await admin.pedir('GET', '/api/contratos');
    assert.equal(vigentes.estado, 200);
    assert.equal(vigentes.datos.estado, 'VIGENTE');
    assert.ok(vigentes.datos.contratos.length >= 3);
    assert.ok(vigentes.datos.contratos.every((c) => c.estado === 'VIGENTE'));
    assert.ok(vigentes.datos.contratos.every((c) => typeof c.propiedad === 'string'));
    const terminados = await admin.pedir('GET', '/api/contratos?estado=TERMINADO');
    assert.ok(terminados.datos.contratos.length >= 1);
    assert.ok(terminados.datos.contratos.every((c) => c.estado === 'TERMINADO'));
    assert.equal((await admin.pedir('GET', '/api/contratos?estado=BORRADO')).estado, 400);
  });

  it('terminar: solo desde Vigente o Por iniciar; 404 si no existe', async () => {
    const idPropiedad = await crearPropiedad(idA, { nombre: 'Terminacion' });
    const creado = await registrar(admin, arrendamiento(idPropiedad));
    const id = creado.datos.contrato.id_contrato;
    const r = await admin.pedir('PATCH', `/api/contratos/${id}/terminar`);
    assert.equal(r.estado, 200);
    assert.equal(r.datos.contrato.estado, 'TERMINADO');
    assert.equal((await admin.pedir('PATCH', `/api/contratos/${id}/terminar`)).estado, 422);
    const vencido = await insertarContrato({ idPropiedad, tipo: 'Arrendamiento', inicio: '2024-01-01', vencimiento: '2025-01-01', idInquilino: inquilino });
    assert.equal((await admin.pedir('PATCH', `/api/contratos/${vencido}/terminar`)).estado, 422);
    assert.equal((await admin.pedir('PATCH', '/api/contratos/999999/terminar')).estado, 404);
    assert.equal((await admin.pedir('PATCH', '/api/contratos/abc/terminar')).estado, 400);
  });

  it('propietario y contador reciben 403 en registrar, listar y terminar, antes de leer el archivo', async () => {
    const idPropiedad = await crearPropiedad(idA, { nombre: 'Roles' });
    const antes = archivosGuardados().length;
    // Un archivo de más de 10 MB daría 413 si el formulario se leyera antes de comprobar el rol.
    const enorme = [{ nombre: 'enorme.pdf', contenido: Buffer.alloc(publico.archivos.tamanoMaximoPdf + 1024, 0x20) }];
    for (const cliente of [propA, contador]) {
      assert.equal((await registrar(cliente, arrendamiento(idPropiedad))).estado, 403);
      assert.equal((await registrar(cliente, arrendamiento(idPropiedad), enorme)).estado, 403);
      assert.equal((await cliente.pedir('GET', '/api/contratos')).estado, 403);
      assert.equal((await cliente.pedir('PATCH', '/api/contratos/1/terminar')).estado, 403);
    }
    assert.equal(archivosGuardados().length, antes);
  });

  it('archivo hostil: HTML, SVG, ejecutable renombrado, solo cabecera o vacío → 400 con mensaje, sin guardar nada', async () => {
    const idPropiedad = await crearPropiedad(idA, { nombre: 'Archivo Hostil' });
    const antes = archivosGuardados().length;
    const hostiles = [
      { nombre: 'contrato.pdf', contenido: '<html><body><script>alert(1)</script></body></html>', tipo: 'application/pdf' },
      { nombre: 'contrato.pdf', contenido: '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>', tipo: 'image/svg+xml' },
      { nombre: 'contrato.pdf', contenido: Buffer.concat([Buffer.from('MZ'), Buffer.alloc(512, 0x90)]), tipo: 'application/pdf' },
      { nombre: 'contrato.pdf', contenido: '%PDF-1.4\n<script>alert(1)</script>', tipo: 'application/pdf' },
      { nombre: 'contrato.pdf', contenido: '', tipo: 'application/pdf' },
    ];
    for (const archivo of hostiles) {
      const r = await registrar(admin, arrendamiento(idPropiedad), [archivo]);
      assert.equal(r.estado, 400, archivo.tipo);
      assert.equal(r.datos.campos.archivo, 'El archivo debe ser PDF. Elige otro archivo.');
    }
    assert.equal(archivosGuardados().length, antes);
  });

  it('sin archivo, con dos archivos o con el archivo en otro campo: 400', async () => {
    const idPropiedad = await crearPropiedad(idA, { nombre: 'Sin Archivo' });
    const sin = await registrar(admin, arrendamiento(idPropiedad), []);
    assert.equal(sin.estado, 400);
    assert.ok(sin.datos.campos.archivo);
    const dos = await registrar(admin, arrendamiento(idPropiedad), [PDF[0], PDF[0]]);
    assert.equal(dos.estado, 400);
    const otroCampo = await registrar(admin, arrendamiento(idPropiedad), [{ ...PDF[0], campo: 'pdf' }]);
    assert.equal(otroCampo.estado, 400);
    const json = await admin.pedir('POST', '/api/contratos', arrendamiento(idPropiedad));
    assert.equal(json.estado, 400);
    assert.ok(json.datos.campos.archivo);
  });

  it('archivo de más de 10 MB: 413 con mensaje; de 10 MB exactos: se acepta', async () => {
    const idPropiedad = await crearPropiedad(idA, { nombre: 'Archivo Grande' });
    const antes = archivosGuardados().length;
    const maximo = publico.archivos.tamanoMaximoPdf;
    const cuerpo = (tamano) => {
      const pdf = Buffer.alloc(tamano, 0x20);
      pdf.write('%PDF-1.4\n', 0, 'latin1');
      pdf.write('%%EOF\n', tamano - 6, 'latin1');
      return pdf;
    };
    const grande = await registrar(admin, arrendamiento(idPropiedad), [{ nombre: 'grande.pdf', contenido: cuerpo(maximo + 1) }]);
    assert.equal(grande.estado, 413);
    assert.match(grande.datos.error, /10 MB/);
    assert.equal(archivosGuardados().length, antes);
    const justo = await registrar(admin, arrendamiento(idPropiedad), [{ nombre: 'justo.pdf', contenido: cuerpo(maximo) }]);
    assert.equal(justo.estado, 201);
  });

  it('carrera: cinco registros simultáneos que se superponen → exactamente uno prospera', async () => {
    const idPropiedad = await crearPropiedad(idA, { nombre: 'Carrera' });
    const antes = archivosGuardados().length;
    const resultados = await Promise.all(Array.from({ length: 5 }, () => registrar(admin, arrendamiento(idPropiedad))));
    assert.deepEqual(resultados.map((r) => r.estado).sort(), [201, 422, 422, 422, 422]);
    assert.equal(archivosGuardados().length, antes + 1, 'los rechazados no dejan archivo');
    const { rows } = await db.consultar('SELECT COUNT(*)::int AS n FROM contratos WHERE id_propiedad = $1', [idPropiedad]);
    assert.equal(rows[0].n, 1);
  });

  it('un fallo de la base tras guardar el archivo no deja archivos huérfanos', async () => {
    const idPropiedad = await crearPropiedad(idA, { nombre: 'Huerfano' });
    const antes = archivosGuardados().length;
    // Restricción temporal que hace fallar el INSERT después de escribir el archivo.
    await db.consultar('ALTER TABLE contratos ADD CONSTRAINT prueba_falla CHECK (canon_mensual <> 123.45)');
    try {
      const r = await registrar(admin, arrendamiento(idPropiedad, { canon_mensual: '123.45' }));
      assert.equal(r.estado, 500);
      assert.ok(!JSON.stringify(r.datos).includes('prueba_falla'), 'sin detalles internos');
    } finally {
      await db.consultar('ALTER TABLE contratos DROP CONSTRAINT prueba_falla');
    }
    assert.equal(archivosGuardados().length, antes);
  });

  it('un PDF válido con nombre hostil se guarda con un nombre nuevo; el original no se usa', async () => {
    const idPropiedad = await crearPropiedad(idA, { nombre: 'Nombre Hostil' });
    const r = await registrar(admin, arrendamiento(idPropiedad), [{ nombre: '../../etc/passwd', contenido: pdfDePrueba() }]);
    assert.equal(r.estado, 201, JSON.stringify(r.datos));
    const { rows } = await db.consultar('SELECT archivo_pdf FROM contratos WHERE id_contrato = $1', [r.datos.contrato.id_contrato]);
    assert.match(rows[0].archivo_pdf, /^contratos\/[0-9a-f-]{36}\.pdf$/);
  });

  it('campos que el cliente no puede fijar (estado, archivo, ids, tipo interno) se ignoran', async () => {
    const idPropiedad = await crearPropiedad(idA, { nombre: 'Campos Prohibidos' });
    const r = await registrar(admin, arrendamiento(idPropiedad, {
      estado: 'TERMINADO', archivo_pdf: '../../etc/passwd', id_contrato: 1, id_tipo_contrato: 2,
    }));
    assert.equal(r.estado, 201, JSON.stringify(r.datos));
    assert.equal(r.datos.contrato.estado, 'VIGENTE');
    assert.equal(r.datos.contrato.tipo, 'Arrendamiento');
    assert.notEqual(r.datos.contrato.id_contrato, 1);
    const { rows } = await db.consultar('SELECT estado, archivo_pdf FROM contratos WHERE id_contrato = $1', [r.datos.contrato.id_contrato]);
    assert.equal(rows[0].estado, 'VIGENTE');
    assert.match(rows[0].archivo_pdf, /^contratos\/[0-9a-f-]{36}\.pdf$/);
  });

  it('administración: el administrador externo debe existir y ser de ese tipo (400)', async () => {
    const idPropiedad = await crearPropiedad(idA, { nombre: 'Admin Externo', modalidad: 'TEMPORAL' });
    const inexistente = await registrar(admin, administracion(idPropiedad, { id_administrador: 999999 }));
    assert.equal(inexistente.estado, 400);
    assert.ok(inexistente.datos.campos.id_administrador);
    const otroTipo = await registrar(admin, administracion(idPropiedad, { id_administrador: inquilino }));
    assert.equal(otroTipo.estado, 400);
    assert.ok(otroTipo.datos.campos.id_administrador);
  });

  it('formulario mal formado o fuera de límites: 400 sin detalles y sin guardar nada', async () => {
    const idPropiedad = await crearPropiedad(idA, { nombre: 'Multipart Raro' });
    const antes = archivosGuardados().length;
    const crudo = async (cuerpo, limite = 'limite123') => {
      const respuesta = await fetch(`${servidor.url}/api/contratos`, {
        method: 'POST',
        headers: {
          Accept: 'application/json', Origin: publico.origenesPermitidos[0], Cookie: admin.cookie,
          'Content-Type': `multipart/form-data; boundary=${limite}`,
        },
        body: cuerpo,
      });
      return { estado: respuesta.status, datos: await respuesta.json() };
    };
    const cortado = await crudo('--limite123\r\nContent-Disposition: form-data; name="archivo"; filename="a.pdf"\r\n\r\n%PDF-1.4');
    assert.equal(cortado.estado, 400);
    assert.ok(cortado.datos.campos.archivo);
    const sinLimite = await crudo('esto no es multipart', 'otro');
    assert.equal(sinLimite.estado, 400);

    const muchos = arrendamiento(idPropiedad);
    for (let i = 0; Object.keys(muchos).length < 21; i += 1) muchos[`extra_${i}`] = 'x';
    const demasiados = await registrar(admin, muchos);
    assert.equal(demasiados.estado, 400);
    const campoLargo = await registrar(admin, arrendamiento(idPropiedad, { garantia: '1'.repeat(11 * 1024) }));
    assert.equal(campoLargo.estado, 400);
    assert.ok(campoLargo.datos.campos.garantia, 'el error apunta al campo demasiado largo');
    for (const r of [cortado, sinLimite, demasiados, campoLargo]) {
      assert.ok(!/busboy|multer|stack/i.test(JSON.stringify(r.datos)), 'sin detalles internos');
    }
    assert.equal(archivosGuardados().length, antes);
  });

  it('un fallo después de guardar el contrato no borra su archivo: el PDF sigue disponible', async () => {
    const idPropiedad = await crearPropiedad(idA, { nombre: 'Fallo Tras Commit' });
    const antes = archivosGuardados().length;
    const modelo = require('../src/models/contrato');
    const original = modelo.buscar;
    modelo.buscar = async () => { throw new Error('fallo simulado tras el COMMIT'); };
    let r;
    try {
      r = await registrar(admin, arrendamiento(idPropiedad));
    } finally {
      modelo.buscar = original;
    }
    assert.equal(r.estado, 500);
    assert.equal(archivosGuardados().length, antes + 1, 'el archivo del contrato guardado sigue en el volumen');
    const { rows } = await db.consultar('SELECT id_contrato FROM contratos WHERE id_propiedad = $1', [idPropiedad]);
    assert.equal(rows.length, 1);
    const pdf = await admin.descargar(`/api/contratos/${rows[0].id_contrato}/pdf`);
    assert.equal(pdf.estado, 200);
  });
});
