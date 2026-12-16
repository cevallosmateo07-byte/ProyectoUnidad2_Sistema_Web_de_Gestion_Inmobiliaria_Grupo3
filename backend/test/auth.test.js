'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { prepararBase, crearUsuario, iniciarServidor, Cliente, CONTRASENA_PRUEBA, db } = require('./ayudantes/entorno');
const { MENSAJE_CREDENCIALES } = require('../src/controllers/auth');
const { MENSAJE_LIMITE } = require('../src/routes/auth');

/** Intento de inicio de sesión desde una IP simulada (trust proxy 1 toma X-Forwarded-For). */
function entrarDesde(url, ip, usuario, contrasena = CONTRASENA_PRUEBA) {
  return new Cliente(url).pedir('POST', '/api/auth/login', { usuario, contrasena }, {
    cabeceras: { 'X-Forwarded-For': ip },
  });
}

describe('Inicio y cierre de sesión (API-01, RF-32, RF-33)', () => {
  let servidor;

  before(async () => {
    await prepararBase();
    await crearUsuario('ADMINISTRADOR', 'admin.prueba');
    await crearUsuario('CONTADOR', 'contador.prueba');
    await crearUsuario('PROPIETARIO', 'limite.prueba');
    await crearUsuario('PROPIETARIO', 'otro.prueba');
    await crearUsuario('PROPIETARIO', 'variante.prueba');
    await crearUsuario('PROPIETARIO', 'cuenta.prueba');
    servidor = await iniciarServidor();
  });

  after(async () => {
    await servidor.cerrar();
    await db.cerrar();
  });

  it('inicia sesión con credenciales válidas y devuelve solo nombre y rol', async () => {
    const cliente = new Cliente(servidor.url);
    const r = await cliente.entrar('admin.prueba');
    assert.equal(r.estado, 200);
    assert.deepEqual(Object.keys(r.datos.sesion).sort(), ['nombre', 'rol']);
    assert.equal(r.datos.sesion.rol, 'ADMINISTRADOR');
  });

  it('la cookie de sesión es HttpOnly, SameSite=Strict y tiene caducidad', async () => {
    const cliente = new Cliente(servidor.url);
    await cliente.entrar('admin.prueba');
    const cookie = cliente.ultimaSetCookie;
    assert.match(cookie, /^gi_sesion=/);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Strict/i);
    assert.match(cookie, /Expires=/i);
  });

  it('el usuario no distingue mayúsculas al iniciar sesión', async () => {
    const r = await new Cliente(servidor.url).entrar('ADMIN.Prueba');
    assert.equal(r.estado, 200);
  });

  it('regenera el identificador de sesión al iniciar sesión (sin fijación)', async () => {
    const cliente = new Cliente(servidor.url);
    cliente.cookie = 'gi_sesion=s%3Aidentificador-forzado.firmafalsa';
    await cliente.entrar('admin.prueba');
    assert.ok(cliente.cookie);
    assert.notEqual(cliente.cookie, 'gi_sesion=s%3Aidentificador-forzado.firmafalsa');
    const r = await cliente.pedir('GET', '/api/auth/sesion');
    assert.equal(r.estado, 200);
  });

  it('un login con una sesión válida previa cambia el id e invalida el anterior', async () => {
    const cliente = new Cliente(servidor.url);
    await cliente.entrar('contador.prueba');
    const anterior = cliente.cookie;
    await cliente.entrar('admin.prueba');
    assert.notEqual(cliente.cookie, anterior);
    const viejo = new Cliente(servidor.url);
    viejo.cookie = anterior;
    assert.equal((await viejo.pedir('GET', '/api/auth/sesion')).estado, 401);
  });

  it('un usuario inexistente también pasa por bcrypt y nunca resulta válido', async () => {
    const contrasenas = require('../src/utils/contrasenas');
    assert.equal(await contrasenas.verificar(CONTRASENA_PRUEBA, null), false);
  });

  it('un inicio fallido no revela si el usuario existe', async () => {
    const existente = await new Cliente(servidor.url).entrar('contador.prueba', 'contrasena-incorrecta-1');
    const inexistente = await new Cliente(servidor.url).entrar('nadie.existe', 'contrasena-incorrecta-1');
    assert.equal(existente.estado, 401);
    assert.equal(inexistente.estado, 401);
    assert.deepEqual(existente.datos, inexistente.datos);
    assert.equal(existente.datos.error, MENSAJE_CREDENCIALES);
  });

  it('el rol enviado en el cuerpo se ignora: la sesión toma el rol de la base', async () => {
    const cliente = new Cliente(servidor.url);
    const r = await cliente.pedir('POST', '/api/auth/login', {
      usuario: 'contador.prueba', contrasena: CONTRASENA_PRUEBA, rol: 'ADMINISTRADOR', idPersona: 1,
    });
    assert.equal(r.estado, 200);
    assert.equal(r.datos.sesion.rol, 'CONTADOR');
    const usuarios = await cliente.pedir('GET', '/api/usuarios');
    assert.equal(usuarios.estado, 403);
  });

  it('GET /api/auth/sesion devuelve la persona de la sesión sin datos sensibles', async () => {
    const cliente = new Cliente(servidor.url);
    await cliente.entrar('contador.prueba');
    const r = await cliente.pedir('GET', '/api/auth/sesion');
    assert.equal(r.estado, 200);
    assert.equal(r.datos.sesion.rol, 'CONTADOR');
    assert.ok(!JSON.stringify(r.datos).includes('$2'));
  });

  it('el cierre de sesión la destruye en el servidor', async () => {
    const cliente = new Cliente(servidor.url);
    await cliente.entrar('admin.prueba');
    const cookieAnterior = cliente.cookie;
    const r = await cliente.pedir('POST', '/api/auth/logout');
    assert.equal(r.estado, 204);
    cliente.cookie = cookieAnterior; // reutilizar la cookie vieja no debe servir
    const despues = await cliente.pedir('GET', '/api/auth/sesion');
    assert.equal(despues.estado, 401);
  });

  it('el límite de intentos bloquea tras 5 fallos, incluso con la contraseña correcta', async () => {
    for (let i = 0; i < 5; i += 1) {
      const r = await new Cliente(servidor.url).entrar('limite.prueba', 'contrasena-incorrecta-1');
      assert.equal(r.estado, 401);
    }
    const bloqueado = await new Cliente(servidor.url).entrar('limite.prueba');
    assert.equal(bloqueado.estado, 429);
    assert.equal(bloqueado.datos.error, MENSAJE_LIMITE);
  });

  it('el límite es por IP y usuario: otro usuario sigue pudiendo entrar', async () => {
    const r = await new Cliente(servidor.url).entrar('otro.prueba');
    assert.equal(r.estado, 200);
  });

  it('variar mayúsculas o espacios del usuario no multiplica los intentos', async () => {
    const variantes = ['variante.prueba', 'VARIANTE.prueba', ' Variante.Prueba ', 'vArIaNtE.pRuEbA', 'VARIANTE.PRUEBA'];
    for (const usuario of variantes) {
      assert.equal((await new Cliente(servidor.url).entrar(usuario, 'contrasena-incorrecta-1')).estado, 401);
    }
    assert.equal((await new Cliente(servidor.url).entrar('Variante.PRUEBA')).estado, 429);
  });

  it('límite por cuenta: 10 fallos desde IP distintas bloquean la cuenta en cualquier IP', async () => {
    const variantes = ['cuenta.prueba', 'CUENTA.prueba', ' Cuenta.Prueba '];
    for (let i = 1; i <= 10; i += 1) {
      const r = await entrarDesde(servidor.url, `198.51.100.${i}`, variantes[i % variantes.length], 'contrasena-incorrecta-1');
      assert.equal(r.estado, 401, `intento ${i}`);
    }
    const bloqueado = await entrarDesde(servidor.url, '198.51.100.11', 'cuenta.prueba');
    assert.equal(bloqueado.estado, 429);
    assert.equal(bloqueado.datos.error, MENSAJE_LIMITE);
  });

  it('límite por cuenta: el bloqueo de una cuenta no afecta a otra desde la misma IP', async () => {
    assert.equal((await entrarDesde(servidor.url, '198.51.100.11', 'otro.prueba')).estado, 200);
  });

  it('límite por IP: 20 fallos contra usuarios distintos bloquean esa IP', async () => {
    for (let i = 1; i <= 20; i += 1) {
      const r = await entrarDesde(servidor.url, '203.0.113.50', `no.existe.${i}`, 'contrasena-incorrecta-1');
      assert.equal(r.estado, 401, `intento ${i}`);
    }
    const bloqueado = await entrarDesde(servidor.url, '203.0.113.50', 'otro.prueba');
    assert.equal(bloqueado.estado, 429);
    assert.equal(bloqueado.datos.error, MENSAJE_LIMITE);
  });

  it('límite por IP: otra IP sigue pudiendo entrar', async () => {
    assert.equal((await entrarDesde(servidor.url, '203.0.113.51', 'otro.prueba')).estado, 200);
  });

  it('las peticiones rechazadas por validación (400) no consumen intentos', async () => {
    for (let i = 0; i < 25; i += 1) {
      const r = await new Cliente(servidor.url).pedir('POST', '/api/auth/login', { usuario: 'otro.prueba' }, {
        cabeceras: { 'X-Forwarded-For': '203.0.113.80' },
      });
      assert.equal(r.estado, 400);
    }
    assert.equal((await entrarDesde(servidor.url, '203.0.113.80', 'otro.prueba')).estado, 200);
  });
});
