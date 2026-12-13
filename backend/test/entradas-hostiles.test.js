'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { prepararBase, crearUsuario, iniciarServidor, Cliente, db } = require('./ayudantes/entorno');

const base = (extra) => ({
  tipo: 'INQUILINO', nombre: 'Persona Hostil Ejemplo', cedula: '9600000001', ...extra,
});

describe('Entradas hostiles (SECURITY.md §14)', () => {
  let servidor;
  let admin;

  before(async () => {
    await prepararBase();
    await crearUsuario('ADMINISTRADOR', 'admin.prueba');
    servidor = await iniciarServidor();
    admin = new Cliente(servidor.url);
    await admin.entrar('admin.prueba');
  });

  after(async () => {
    await servidor.cerrar();
    await db.cerrar();
  });

  it('inyección SQL en el usuario del login: 401 genérico, sin error 500', async () => {
    const r = await new Cliente(servidor.url).entrar("' OR 1=1 --", "' OR '1'='1");
    assert.equal(r.estado, 401);
  });

  it('login con tipos inesperados (objeto, número, arreglo): 400', async () => {
    for (const usuario of [{ $ne: null }, 12345, ['admin.prueba']]) {
      const r = await new Cliente(servidor.url).pedir('POST', '/api/auth/login', { usuario, contrasena: 'x' });
      assert.equal(r.estado, 400);
    }
  });

  it('campos vacíos o solo espacios: 400 con el error junto a cada campo', async () => {
    const r = await new Cliente(servidor.url).pedir('POST', '/api/auth/login', { usuario: '   ', contrasena: '' });
    assert.equal(r.estado, 400);
    assert.ok(r.datos.campos.usuario);
    assert.ok(r.datos.campos.contrasena);
  });

  it('cuerpo de más de 1 MB: 413 sin procesarlo', async () => {
    const r = await admin.pedir('POST', '/api/usuarios', base({ nombre: 'a'.repeat(1024 * 1024 + 10) }));
    assert.equal(r.estado, 413);
  });

  it('cuerpo justo por encima del límite configurado (100 KB): 413', async () => {
    const r = await admin.pedir('POST', '/api/usuarios', base({ ocupacion: 'a'.repeat(101 * 1024) }));
    assert.equal(r.estado, 413);
  });

  it('caracteres de control en campos sin patrón (ocupación, empresa, usuario del login): 400', async () => {
    for (const ocupacion of ['Chef\u0000', 'Chef\r\nX-Inyectada: 1', 'Chef\u001B[31m']) {
      const r = await admin.pedir('POST', '/api/usuarios', base({ cedula: '9600000009', ocupacion }));
      assert.equal(r.estado, 400);
      assert.ok(r.datos.campos.ocupacion);
    }
    const externo = await admin.pedir('POST', '/api/usuarios', {
      tipo: 'ADMINISTRADOR_EXTERNO', nombre: 'Externo Ejemplo', cedula: '9600000008', empresa: 'Empresa\u0000',
    });
    assert.equal(externo.estado, 400);
    assert.ok(externo.datos.campos.empresa);
    const login = await new Cliente(servidor.url).entrar('admin.prueba\u0000', 'cualquier-cosa-123');
    assert.equal(login.estado, 400);
  });

  it('login sin cuerpo o con otro Content-Type: 400, nunca 500', async () => {
    const sinCuerpo = await new Cliente(servidor.url).pedir('POST', '/api/auth/login');
    assert.equal(sinCuerpo.estado, 400);
    const texto = await new Cliente(servidor.url).pedir('POST', '/api/auth/login', undefined, {
      cuerpoCrudo: 'usuario=admin.prueba', cabeceras: { 'Content-Type': 'text/plain' },
    });
    assert.equal(texto.estado, 400);
  });

  it('JSON mal formado: 400', async () => {
    const r = await admin.pedir('POST', '/api/usuarios', undefined, { cuerpoCrudo: '{"tipo": "INQUILINO",' });
    assert.equal(r.estado, 400);
  });

  it('HTML y scripts en el nombre: se rechazan y no se guardan', async () => {
    for (const nombre of ['<script>alert(1)</script>', '<img src=x onerror=alert(1)>']) {
      const r = await admin.pedir('POST', '/api/usuarios', base({ nombre }));
      assert.equal(r.estado, 400);
      assert.ok(r.datos.campos.nombre);
    }
    const { rowCount } = await db.consultar("SELECT 1 FROM persona WHERE nombre LIKE '%<%'");
    assert.equal(rowCount, 0);
  });

  it('caracteres de control y emojis en el nombre: 400', async () => {
    for (const nombre of ['Nombre\u0000Nulo', 'Nombre\nCon salto', 'Nombre 😀']) {
      const r = await admin.pedir('POST', '/api/usuarios', base({ nombre }));
      assert.equal(r.estado, 400);
    }
  });

  it('SQL en un campo de texto libre se guarda como texto, sin efecto', async () => {
    const ocupacion = "x'); DROP TABLE persona; --";
    const r = await admin.pedir('POST', '/api/usuarios', base({ ocupacion }));
    assert.equal(r.estado, 201);
    const { rows } = await db.consultar(
      'SELECT i.ocupacion FROM inquilino i JOIN persona p ON p.id_persona = i.id_persona WHERE p.cedula = $1',
      ['9600000001'],
    );
    assert.equal(rows[0].ocupacion, ocupacion);
  });

  it('nombres con tildes, eñe y apóstrofos se aceptan', async () => {
    const r = await admin.pedir('POST', '/api/usuarios', base({ nombre: "José Peña O'Neill", cedula: '9600000002' }));
    assert.equal(r.estado, 201);
  });

  it('rutas manipuladas en el identificador (../, texto, negativos, desbordes): 400', async () => {
    for (const id of ['..%2F..%2Fetc', 'abc', '-1', '0', '99999999999', '1;DROP']) {
      const r = await admin.pedir('PUT', `/api/usuarios/${id}/contrasena`, { contrasena: 'clave-valida-12345' });
      assert.equal(r.estado, 400, `id ${id} devolvió ${r.estado}`);
    }
  });

  it('paginación con valores hostiles: 400', async () => {
    for (const pagina of ['-1', 'abc', '1e9', "1' OR '1'='1"]) {
      const r = await admin.pedir('GET', `/api/usuarios?pagina=${encodeURIComponent(pagina)}`);
      assert.equal(r.estado, 400);
    }
  });

  it('contraseña corta o de más de 72 bytes: 400', async () => {
    for (const contrasena of ['corta', 'ñ'.repeat(40)]) {
      const r = await admin.pedir('POST', '/api/usuarios', {
        tipo: 'CONTADOR', nombre: 'Contador Ejemplo', cedula: '9600000003',
        nombre_usuario: 'contador.hostil', contrasena,
      });
      assert.equal(r.estado, 400);
      assert.ok(r.datos.campos.contrasena);
    }
  });
});
