'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { prepararBase, crearUsuario, iniciarServidor, Cliente, db } = require('./ayudantes/entorno');

const NO_PUBLICOS = [
  ['GET', '/api/auth/sesion'],
  ['POST', '/api/auth/logout'],
  ['GET', '/api/usuarios'],
  ['POST', '/api/usuarios'],
  ['PUT', '/api/usuarios/1/contrasena'],
  ['GET', '/api/propiedades'],
  ['GET', '/api/propiedades/tipos'],
  ['GET', '/api/propiedades/1'],
  ['POST', '/api/propiedades'],
  ['PUT', '/api/propiedades/1'],
  ['GET', '/api/contratos'],
  ['POST', '/api/contratos'],
  ['PATCH', '/api/contratos/1/terminar'],
  ['GET', '/api/contratos/1/pdf'],
  ['GET', '/api/notificaciones'],
  ['GET', '/api/inventario?propiedad=1'],
  ['POST', '/api/inventario/items'],
  ['PATCH', '/api/inventario/items/1/estado'],
  ['POST', '/api/ingresos'],
  ['POST', '/api/egresos'],
  ['PATCH', '/api/egresos/1/pago'],
  ['GET', '/api/egresos/1/comprobante'],
  ['GET', '/api/reportes?propiedad=1&mes=10&anio=2026'],
  ['GET', '/api/ruta-inexistente'],
  ['GET', '/api/salud'],
  ['GET', '/api/SALUD'],
];

const SOLO_ADMIN = [
  ['GET', '/api/usuarios'],
  ['POST', '/api/usuarios'],
  ['PUT', '/api/usuarios/1/contrasena'],
];

const contadorNuevo = (sufijo, extra = {}) => ({
  tipo: 'CONTADOR',
  nombre: 'Contadora Nueva Ejemplo',
  cedula: `97000000${sufijo}`,
  correo: `contadora${sufijo}@ejemplo.com`,
  nombre_usuario: `contadora${sufijo}`,
  contrasena: 'otra-clave-segura-123',
  ...extra,
});

describe('Autorización: sesión, rol y campos prohibidos (SECURITY.md §14)', () => {
  let servidor;
  let admin;
  let idAdmin;

  before(async () => {
    await prepararBase();
    idAdmin = await crearUsuario('ADMINISTRADOR', 'admin.prueba');
    await crearUsuario('CONTADOR', 'contador.prueba');
    await crearUsuario('PROPIETARIO', 'propietario.prueba');
    servidor = await iniciarServidor();
    admin = new Cliente(servidor.url);
    assert.equal((await admin.entrar('admin.prueba')).estado, 200);
  });

  after(async () => {
    await servidor.cerrar();
    await db.cerrar();
  });

  for (const [metodo, ruta] of NO_PUBLICOS) {
    it(`sin sesión: ${metodo} ${ruta} responde 401`, async () => {
      const r = await new Cliente(servidor.url).pedir(metodo, ruta, metodo === 'GET' ? undefined : {});
      assert.equal(r.estado, 401);
    });
  }

  for (const rol of ['contador', 'propietario']) {
    for (const [metodo, ruta] of SOLO_ADMIN) {
      it(`rol insuficiente: ${rol} recibe 403 en ${metodo} ${ruta}`, async () => {
        const cliente = new Cliente(servidor.url);
        await cliente.entrar(`${rol}.prueba`);
        const r = await cliente.pedir(metodo, ruta, metodo === 'GET' ? undefined : contadorNuevo('90'));
        assert.equal(r.estado, 403);
      });
    }
  }

  it('el administrador lista personas sin hashes ni contraseñas', async () => {
    const r = await admin.pedir('GET', '/api/usuarios');
    assert.equal(r.estado, 200);
    assert.ok(r.datos.personas.length >= 3);
    const texto = JSON.stringify(r.datos);
    assert.ok(!texto.includes('contrasena'));
    assert.ok(!texto.includes('$2'));
  });

  it('el administrador crea un contador; los campos extra se ignoran', async () => {
    const r = await admin.pedir('POST', '/api/usuarios', contadorNuevo('01', {
      rol: 'ADMINISTRADOR', contrasena_hash: 'hash-inyectado', id_persona: 1,
    }));
    assert.equal(r.estado, 201);
    assert.equal(r.datos.persona.rol, 'CONTADOR');
    const { rows } = await db.consultar(
      'SELECT rol, contrasena_hash FROM persona WHERE nombre_usuario = $1', ['contadora01'],
    );
    assert.equal(rows[0].rol, 'CONTADOR');
    assert.match(rows[0].contrasena_hash, /^\$2[aby]\$12\$/);
    assert.notEqual(rows[0].contrasena_hash, 'hash-inyectado');
  });

  it('el contador creado puede iniciar sesión con su rol', async () => {
    const r = await new Cliente(servidor.url).entrar('contadora01', 'otra-clave-segura-123');
    assert.equal(r.estado, 200);
    assert.equal(r.datos.sesion.rol, 'CONTADOR');
  });

  it('crear un propietario inserta también su fila en propietario (misma transacción)', async () => {
    const r = await admin.pedir('POST', '/api/usuarios', {
      ...contadorNuevo('02'), tipo: 'PROPIETARIO', nombre_usuario: 'propietaria02',
    });
    assert.equal(r.estado, 201);
    const { rowCount } = await db.consultar(
      'SELECT 1 FROM propietario WHERE id_persona = $1', [r.datos.persona.id_persona],
    );
    assert.equal(rowCount, 1);
  });

  it('una persona sin acceso (inquilino) se crea sin credenciales aunque las envíen', async () => {
    const r = await admin.pedir('POST', '/api/usuarios', {
      tipo: 'INQUILINO', nombre: 'Inquilino Nuevo Ejemplo', cedula: '9700000003', ocupacion: 'Chef',
      nombre_usuario: 'intruso', contrasena: 'clave-que-no-debe-guardarse', rol: 'ADMINISTRADOR',
    });
    assert.equal(r.estado, 201);
    const { rows } = await db.consultar(
      'SELECT nombre_usuario, contrasena_hash, rol FROM persona WHERE cedula = $1', ['9700000003'],
    );
    assert.deepEqual(rows[0], { nombre_usuario: null, contrasena_hash: null, rol: null });
  });

  it('una cédula repetida responde 409 sin detalles internos', async () => {
    const r = await admin.pedir('POST', '/api/usuarios', contadorNuevo('01', { nombre_usuario: 'otro01' }));
    assert.equal(r.estado, 409);
    assert.ok(r.datos.campos.cedula);
    assert.ok(!JSON.stringify(r.datos).toLowerCase().includes('persona_'));
    assert.ok(!JSON.stringify(r.datos).includes('9700000001'));
  });

  it('restablecer contraseña: la vieja deja de servir, la nueva sirve y se cierran sus sesiones', async () => {
    const victima = new Cliente(servidor.url);
    await victima.entrar('contadora01', 'otra-clave-segura-123');
    const { rows } = await db.consultar('SELECT id_persona FROM persona WHERE nombre_usuario = $1', ['contadora01']);
    const r = await admin.pedir('PUT', `/api/usuarios/${rows[0].id_persona}/contrasena`, {
      contrasena: 'clave-restablecida-456',
    });
    assert.equal(r.estado, 204);
    assert.equal((await victima.pedir('GET', '/api/auth/sesion')).estado, 401);
    assert.equal((await new Cliente(servidor.url).entrar('contadora01', 'otra-clave-segura-123')).estado, 401);
    assert.equal((await new Cliente(servidor.url).entrar('contadora01', 'clave-restablecida-456')).estado, 200);
  });

  it('restablecer contraseña de una persona sin acceso responde 404', async () => {
    const { rows } = await db.consultar('SELECT id_persona FROM persona WHERE cedula = $1', ['9700000003']);
    const r = await admin.pedir('PUT', `/api/usuarios/${rows[0].id_persona}/contrasena`, {
      contrasena: 'clave-restablecida-456',
    });
    assert.equal(r.estado, 404);
  });

  it('restablecer la propia contraseña mantiene la sesión actual', async () => {
    const r = await admin.pedir('PUT', `/api/usuarios/${idAdmin}/contrasena`, { contrasena: 'clave-admin-nueva-789' });
    assert.equal(r.estado, 204);
    assert.equal((await admin.pedir('GET', '/api/auth/sesion')).estado, 200);
  });

  it('origen ajeno: una escritura con Origin de otro dominio recibe 403 y no cambia nada', async () => {
    const r = await admin.pedir('POST', '/api/usuarios', contadorNuevo('04'), { origen: 'https://sitio-ajeno.ejemplo' });
    assert.equal(r.estado, 403);
    const { rowCount } = await db.consultar('SELECT 1 FROM persona WHERE cedula = $1', ['9700000004']);
    assert.equal(rowCount, 0);
  });

  it('orígenes engañosos no pueden restablecer una contraseña (CSRF de toma de cuenta)', async () => {
    const idContador = await crearUsuario('CONTADOR', 'contador.csrf');
    const enganosos = [
      'http://localhost:8080.atacante.ejemplo', 'http://localhost:8080@atacante.ejemplo',
      'http://localhost:80800', 'https://localhost:8080', 'null', 'HTTP://LOCALHOST:8080',
    ];
    for (const origen of enganosos) {
      const r = await admin.pedir('PUT', `/api/usuarios/${idContador}/contrasena`, { contrasena: 'clave-csrf-123456' }, { origen });
      assert.equal(r.estado, 403, origen);
    }
    assert.equal((await new Cliente(servidor.url).entrar('contador.csrf')).estado, 200);
    assert.equal((await new Cliente(servidor.url).entrar('contador.csrf', 'clave-csrf-123456')).estado, 401);
  });

  it('PATCH y DELETE también pasan por el control de origen', async () => {
    for (const metodo of ['PATCH', 'DELETE']) {
      const r = await admin.pedir(metodo, '/api/usuarios/1', {}, { origen: 'https://sitio-ajeno.ejemplo' });
      assert.equal(r.estado, 403, metodo);
    }
  });

  it('una escritura denegada por rol no cambia nada', async () => {
    const contador = new Cliente(servidor.url);
    await contador.entrar('contador.prueba');
    await contador.pedir('PUT', `/api/usuarios/${idAdmin}/contrasena`, { contrasena: 'clave-robada-12345' });
    assert.equal((await new Cliente(servidor.url).entrar('admin.prueba', 'clave-robada-12345')).estado, 401);
  });

  it('origen ausente: una escritura sin cabecera Origin recibe 403', async () => {
    const r = await admin.pedir('POST', '/api/usuarios', contadorNuevo('05'), { origen: null });
    assert.equal(r.estado, 403);
  });

  it('origen ausente también bloquea el inicio de sesión (CSRF de login)', async () => {
    const r = await new Cliente(servidor.url).pedir(
      'POST', '/api/auth/login', { usuario: 'contador.prueba', contrasena: 'clave-de-prueba-segura-1' }, { origen: null },
    );
    assert.equal(r.estado, 403);
  });

  it('las respuestas de la API llevan cabeceras de seguridad', async () => {
    const r = await admin.pedir('GET', '/api/auth/sesion');
    assert.equal(r.cabeceras.get('x-content-type-options'), 'nosniff');
    assert.match(r.cabeceras.get('content-security-policy'), /default-src 'none'/);
    assert.equal(r.cabeceras.get('x-powered-by'), null);
    assert.equal(r.cabeceras.get('cache-control'), 'no-store');
  });
});
