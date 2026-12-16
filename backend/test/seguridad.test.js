'use strict';

// Controles transversales de seguridad: límite de subidas por persona, registro de eventos de seguridad,
// cookie de sesión manipulada, caracteres invisibles en los textos y registro sin valores de la base.

const { describe, it, before, beforeEach, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const {
  prepararBase, crearUsuario, crearPropiedad, iniciarServidor, Cliente, CONTRASENA_PRUEBA, db,
  pdfDePrueba, archivosGuardados,
} = require('./ayudantes/entorno');
const { publico } = require('../src/config');
const { salida, manejadorErrores, registrar } = require('../src/utils/errores');
const { fijarReloj, restaurarReloj } = require('../src/utils/fecha');

const IP = '203.0.113.7';
const COMPROBANTES = publico.archivos.carpetaComprobantes;

/** Respuesta mínima para llamar al manejador de errores sin servidor. */
function respuestaFalsa() {
  return {
    headersSent: false,
    estado: null,
    cuerpo: null,
    status(estado) { this.estado = estado; return this; },
    json(cuerpo) { this.cuerpo = cuerpo; return this; },
  };
}

describe('Controles transversales de seguridad (SECURITY.md §12, §17, §20)', () => {
  let servidor;
  let admin;
  let contador;
  let idAdmin;
  let idContador;
  let casa;
  let idPropietario;
  let lineas;
  const escribirOriginal = salida.escribir;

  const leidas = () => lineas.map((linea) => JSON.parse(linea));
  const egreso = () => ({
    id_propiedad: casa, tipo: 'LUZ', monto: '38.20', fecha_emision: '2026-12-08', fecha_vencimiento: '2026-12-20',
  });

  before(async () => {
    fijarReloj(() => new Date('2026-12-16T15:00:00Z'));
    await prepararBase();
    idAdmin = await crearUsuario('ADMINISTRADOR', 'admin.seg');
    await crearUsuario('ADMINISTRADOR', 'admin2.seg');
    idContador = await crearUsuario('CONTADOR', 'contador.seg');
    idPropietario = await crearUsuario('PROPIETARIO', 'duenio.seg');
    casa = await crearPropiedad(idPropietario, { nombre: 'Casa Seguridad' });
    servidor = await iniciarServidor();
    admin = new Cliente(servidor.url);
    contador = new Cliente(servidor.url);
    await admin.entrar('admin.seg');
    await contador.entrar('contador.seg');
  });

  beforeEach(() => {
    servidor.reiniciarSubidas();
    lineas = [];
    salida.escribir = (nivel, linea) => lineas.push(linea);
  });

  afterEach(() => {
    salida.escribir = escribirOriginal;
  });

  after(async () => {
    restaurarReloj();
    await servidor.cerrar();
    await db.cerrar();
  });

  describe('Límite de subidas por persona', () => {
    it('20 subidas en 15 minutos entre contratos y comprobantes; la 21 recibe 429 y no guarda nada', async () => {
      // Cada intento cuenta, aunque el formulario sea rechazado: el límite protege la lectura del archivo.
      for (let i = 0; i < publico.subidas.maximo; i += 1) {
        const ruta = i % 2 === 0 ? '/api/contratos' : '/api/egresos';
        const r = await admin.enviarFormulario('POST', ruta, {});
        assert.equal(r.estado, 400, `intento ${i + 1}`);
      }
      const antes = archivosGuardados(COMPROBANTES).length;
      const r = await admin.enviarFormulario('POST', '/api/egresos', egreso(), [
        { nombre: 'factura.pdf', contenido: pdfDePrueba('Factura') },
      ]);
      assert.equal(r.estado, 429);
      assert.match(r.datos.error, /máximo de 20 intentos de subir archivos en 15 minutos\. Vuelve a intentarlo en 15 minutos\./);
      assert.equal(archivosGuardados(COMPROBANTES).length, antes);
      const contrato = await admin.enviarFormulario('POST', '/api/contratos', {});
      assert.equal(contrato.estado, 429, 'el límite se comparte con los contratos');
      // El resto de la API sigue disponible para la misma persona.
      assert.equal((await admin.pedir('GET', '/api/propiedades')).estado, 200);
    });

    it('las subidas correctas también cuentan', async () => {
      for (let i = 0; i < publico.subidas.maximo - 1; i += 1) await admin.enviarFormulario('POST', '/api/egresos', {});
      const valida = await admin.enviarFormulario('POST', '/api/egresos', egreso(), [
        { nombre: 'factura.pdf', contenido: pdfDePrueba('Factura') },
      ]);
      assert.equal(valida.estado, 201);
      assert.equal((await admin.enviarFormulario('POST', '/api/egresos', egreso(), [
        { nombre: 'factura.pdf', contenido: pdfDePrueba('Factura') },
      ])).estado, 429);
    });

    it('el límite se comprueba antes de leer el archivo: un archivo demasiado grande recibe 429, no 413', async () => {
      for (let i = 0; i < publico.subidas.maximo; i += 1) await admin.enviarFormulario('POST', '/api/egresos', {});
      const grande = Buffer.alloc(publico.archivos.tamanoMaximoComprobante + 1, 0x20);
      const r = await admin.enviarFormulario('POST', '/api/egresos', egreso(), [{ nombre: 'grande.pdf', contenido: grande }]);
      assert.equal(r.estado, 429);
    });

    it('el límite es de cada persona: otra cuenta sigue pudiendo subir', async () => {
      for (let i = 0; i < publico.subidas.maximo; i += 1) await admin.enviarFormulario('POST', '/api/egresos', {});
      assert.equal((await admin.enviarFormulario('POST', '/api/egresos', {})).estado, 429);
      const otro = new Cliente(servidor.url);
      await otro.entrar('admin2.seg');
      const r = await otro.enviarFormulario('POST', '/api/egresos', egreso(), [
        { nombre: 'factura.pdf', contenido: pdfDePrueba('Factura') },
      ]);
      assert.equal(r.estado, 201);
    });

    it('un rol sin permiso recibe 403 sin consumir subidas', async () => {
      for (let i = 0; i < publico.subidas.maximo + 2; i += 1) {
        assert.equal((await contador.enviarFormulario('POST', '/api/contratos', {})).estado, 403);
      }
      assert.equal((await contador.enviarFormulario('POST', '/api/egresos', {})).estado, 400);
    });
  });

  describe('Registro de eventos de seguridad', () => {
    it('inicio de sesión fallido: usuario e IP, nunca la contraseña', async () => {
      const contrasena = 'contrasena-incorrecta-registro-9';
      const r = await new Cliente(servidor.url).pedir('POST', '/api/auth/login', { usuario: 'Admin.SEG', contrasena }, {
        cabeceras: { 'X-Forwarded-For': IP },
      });
      assert.equal(r.estado, 401);
      assert.ok(lineas.every((linea) => !linea.includes(contrasena)), 'la contraseña no aparece en el registro');
      const evento = leidas().find((l) => l.mensaje === 'Inicio de sesión fallido');
      assert.ok(evento);
      assert.equal(evento.nivel, 'aviso');
      assert.equal(evento.seguridad, true);
      assert.equal(evento.usuario, 'admin.seg');
      assert.equal(evento.ip, IP);
      assert.equal(evento.cuentaExiste, true);
      assert.equal(evento.persona, null);
    });

    it('inicio de sesión fallido con una cuenta que no existe: no se guarda lo escrito, solo su longitud', async () => {
      // Lo escrito en el campo de usuario podría ser una contraseña tecleada en el campo equivocado.
      const escrito = 'mi-clave-secreta-tecleada';
      const r = await new Cliente(servidor.url).pedir('POST', '/api/auth/login', {
        usuario: escrito, contrasena: 'otra-contrasena-cualquiera',
      }, { cabeceras: { 'X-Forwarded-For': '198.51.100.20' } });
      assert.equal(r.estado, 401);
      assert.ok(lineas.every((linea) => !linea.includes(escrito)));
      const evento = leidas().find((l) => l.mensaje === 'Inicio de sesión fallido');
      assert.ok(evento, 'falta el evento');
      assert.deepEqual(
        [evento.cuentaExiste, evento.usuario, evento.longitudUsuario, evento.ip],
        [false, null, escrito.length, '198.51.100.20'],
      );
    });

    it('429 del inicio de sesión: un solo evento por ventana, sin la contraseña', async () => {
      const contrasena = 'contrasena-de-fuerza-bruta-1';
      const intento = () => new Cliente(servidor.url).pedir('POST', '/api/auth/login', { usuario: 'admin.seg', contrasena }, {
        cabeceras: { 'X-Forwarded-For': '198.51.100.200' },
      });
      for (let i = 0; i < publico.intentosLogin.maximoFallidos; i += 1) assert.equal((await intento()).estado, 401);
      assert.equal((await intento()).estado, 429);
      assert.equal((await intento()).estado, 429);
      assert.equal((await intento()).estado, 429);
      const eventos = leidas().filter((l) => l.mensaje === 'Límite de peticiones alcanzado');
      assert.equal(eventos.length, 1, 'una ráfaga de 429 deja un solo evento');
      assert.deepEqual(
        [eventos[0].limite, eventos[0].ruta, eventos[0].ip, eventos[0].persona],
        ['login-ip-cuenta', '/api/auth/login', '198.51.100.200', null],
      );
      // Los intentos bloqueados no llegan al controlador: solo hay tantos fallos como intentos permitidos.
      assert.equal(leidas().filter((l) => l.mensaje === 'Inicio de sesión fallido').length, publico.intentosLogin.maximoFallidos);
      assert.ok(lineas.every((linea) => !linea.includes(contrasena)));
    });

    it('inicio de sesión correcto: queda la persona y la IP', async () => {
      const r = await new Cliente(servidor.url).pedir('POST', '/api/auth/login', {
        usuario: 'contador.seg', contrasena: CONTRASENA_PRUEBA,
      }, { cabeceras: { 'X-Forwarded-For': IP } });
      assert.equal(r.estado, 200);
      assert.ok(lineas.every((linea) => !linea.includes(CONTRASENA_PRUEBA)));
      const evento = leidas().find((l) => l.mensaje === 'Inicio de sesión');
      assert.ok(evento, 'falta el evento');
      assert.deepEqual([evento.idPersona, evento.ip], [idContador, IP]);
    });

    it('403: persona, ruta (sin la consulta) e IP', async () => {
      const r = await contador.pedir('GET', '/api/contratos?estado=VIGENTE', undefined, {
        cabeceras: { 'X-Forwarded-For': IP },
      });
      assert.equal(r.estado, 403);
      const evento = leidas().find((l) => l.mensaje === 'Acceso denegado');
      assert.ok(evento);
      assert.deepEqual(
        [evento.estado, evento.persona, evento.metodo, evento.ruta, evento.ip],
        [403, idContador, 'GET', '/api/contratos', IP],
      );
    });

    it('403 por origen: se registra como error (suele ser configuración), con el Origin rechazado', async () => {
      const r = await admin.pedir('POST', '/api/propiedades', {}, { origen: 'https://sitio-ajeno.example' });
      assert.equal(r.estado, 403);
      const evento = leidas().find((l) => l.mensaje === 'Escritura rechazada por origen');
      assert.ok(evento, 'falta el evento');
      assert.equal(evento.nivel, 'error');
      // El origen se comprueba antes de leer la sesión: la persona no se conoce todavía.
      assert.deepEqual(
        [evento.persona, evento.ruta, evento.motivo, evento.origen],
        [null, '/api/propiedades', 'origen', 'https://sitio-ajeno.example'],
      );
    });

    it('429: persona, ruta, IP y el límite alcanzado; un solo evento por ventana', async () => {
      for (let i = 0; i < publico.subidas.maximo; i += 1) await admin.enviarFormulario('POST', '/api/egresos', {});
      lineas = [];
      for (let i = 0; i < 3; i += 1) assert.equal((await admin.enviarFormulario('POST', '/api/egresos', {})).estado, 429);
      const eventos = leidas().filter((l) => l.mensaje === 'Límite de peticiones alcanzado');
      assert.equal(eventos.length, 1);
      const [evento] = eventos;
      assert.deepEqual(
        [evento.estado, evento.persona, evento.ruta, evento.limite],
        [429, idAdmin, '/api/egresos', 'subidas'],
      );
      assert.ok(evento.ip);
    });
  });

  describe('Cookie de sesión manipulada', () => {
    it('una cookie con la firma alterada recibe 401 en rutas privadas', async () => {
      const cliente = new Cliente(servidor.url);
      await cliente.entrar('admin.seg');
      const original = cliente.cookie;
      assert.equal((await cliente.pedir('GET', '/api/propiedades')).estado, 200);

      // gi_sesion=s%3A<id>.<firma>: se cambia el último carácter de la firma.
      const ultimo = original.at(-1);
      cliente.cookie = original.slice(0, -1) + (ultimo === 'A' ? 'B' : 'A');
      for (const ruta of ['/api/propiedades', '/api/auth/sesion', '/api/usuarios']) {
        assert.equal((await cliente.pedir('GET', ruta)).estado, 401, ruta);
      }

      // El identificador real sin firma, o con la firma de otro identificador, tampoco sirve.
      const [nombre, valor] = original.split('=');
      const [id, firma] = decodeURIComponent(valor).slice(2).split('.');
      for (const falsa of [`${nombre}=${id}`, `${nombre}=${encodeURIComponent(`s:${id}x.${firma}`)}`]) {
        cliente.cookie = falsa;
        assert.equal((await cliente.pedir('GET', '/api/propiedades')).estado, 401, falsa);
      }

      // La cookie original sigue siendo válida: el rechazo se debe solo a la manipulación.
      cliente.cookie = original;
      assert.equal((await cliente.pedir('GET', '/api/propiedades')).estado, 200);
    });
  });

  describe('Caracteres invisibles o engañosos', () => {
    it('la API rechaza con 400 un texto con control de dirección o de ancho cero', async () => {
      const base = {
        nombre: 'Casa Norte', id_tipo_propiedad: 1, ubicacion: 'Calle Ficticia 2', metros_cuadrados: '80',
        costo_total: '1000', anio_adquisicion: 2020, modalidad: 'TRADICIONAL', id_propietario: idPropietario,
      };
      const propiedades = await db.consultar('SELECT count(*)::int AS n FROM propiedades');
      for (const [campo, valor] of [['nombre', 'Casa\u202Eetron'], ['caracteristicas', 'Patio\u200B grande']]) {
        const r = await admin.pedir('POST', '/api/propiedades', { ...base, [campo]: valor });
        assert.equal(r.estado, 400, campo);
        assert.ok(r.datos.campos[campo], campo);
      }
      assert.equal((await db.consultar('SELECT count(*)::int AS n FROM propiedades')).rows[0].n, propiedades.rows[0].n);
    });
  });

  describe('Registro interno sin valores del usuario', () => {
    it('ante un error de la base se guardan el código y la restricción, no el mensaje', async () => {
      const valor = 'valor-escrito-por-el-usuario';
      let error;
      try {
        await db.consultar('SELECT $1::int', [valor]);
      } catch (e) {
        error = e;
      }
      assert.ok(error && error.code === '22P02', 'PostgreSQL rechaza el valor');
      assert.ok(error.message.includes(valor), 'el mensaje de PostgreSQL sí cita el valor');

      const res = respuestaFalsa();
      manejadorErrores(error, { method: 'POST', originalUrl: '/api/egresos?x=1' }, res, () => {});
      assert.equal(res.estado, 500);
      assert.ok(!JSON.stringify(res.cuerpo).includes(valor));
      assert.equal(lineas.length, 1);
      assert.ok(!lineas[0].includes(valor), 'el valor no llega al registro');
      const linea = JSON.parse(lineas[0]);
      assert.equal(linea.codigo, '22P02');
      assert.equal(linea.ruta, '/api/egresos');
      assert.ok(!('detalle' in linea));
      assert.ok('restriccion' in linea);
      // Sí quedan los campos estructurados, que nunca llevan valores.
      assert.equal(linea.gravedad, 'ERROR');
      assert.equal(typeof linea.rutina, 'string');
    });

    it('un error que no es de la base conserva su detalle para diagnosticar', () => {
      const res = respuestaFalsa();
      manejadorErrores(new TypeError('x no es una función'), { method: 'GET', originalUrl: '/api/reportes' }, res, () => {});
      assert.equal(res.estado, 500);
      assert.equal(lineas.length, 1);
      const linea = JSON.parse(lineas[0]);
      assert.equal(linea.detalle, 'x no es una función');
      assert.match(linea.pila, /seguridad\.test\.js/);
    });
  });

  describe('El registro nunca cambia la respuesta', () => {
    it('si escribir el registro falla, el login fallido sigue siendo 401 (y cuenta para el límite)', async () => {
      const stderrOriginal = process.stderr.write;
      const deRespaldo = [];
      salida.escribir = () => { throw new Error('disco lleno'); };
      process.stderr.write = (texto) => { deRespaldo.push(String(texto)); return true; };
      let r;
      try {
        r = await new Cliente(servidor.url).pedir('POST', '/api/auth/login', {
          usuario: 'admin.seg', contrasena: 'contrasena-incorrecta-respaldo',
        }, { cabeceras: { 'X-Forwarded-For': '198.51.100.30' } });
      } finally {
        process.stderr.write = stderrOriginal;
      }
      assert.equal(r.estado, 401);
      assert.ok(deRespaldo.some((texto) => texto.includes('Inicio de sesión fallido')), 'la línea sale por stderr');
    });

    it('un dato que no se puede serializar deja una línea de error, no una excepción', () => {
      registrar('aviso', 'Prueba', { valor: 10n });
      assert.equal(lineas.length, 1);
      const linea = JSON.parse(lineas[0]);
      assert.deepEqual([linea.nivel, linea.mensaje, linea.original], ['error', 'Registro no serializable', 'Prueba']);
    });

    it('los datos extra no pisan los campos base del evento', async () => {
      registrar('info', 'Base', { nivel: 'falso', mensaje: 'falso', fecha: 'falsa' });
      const linea = JSON.parse(lineas[0]);
      assert.deepEqual([linea.nivel, linea.mensaje], ['info', 'Base']);
      assert.notEqual(linea.fecha, 'falsa');
    });
  });
});
