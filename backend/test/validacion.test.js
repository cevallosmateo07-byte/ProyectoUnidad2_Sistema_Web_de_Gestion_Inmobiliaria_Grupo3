'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { validar, validarValor, esquemas } = require('../src/utils/validacion');
const { ErrorHttp } = require('../src/utils/errores');
const fecha = require('../src/utils/fecha');
const { alcancePropiedades } = require('../src/middlewares/duenio');

const errorDe = (fn) => {
  try { fn(); } catch (e) { return e; }
  return null;
};

describe('Borde de validación', () => {
  it('decimal: hasta 2 decimales, sin signos ni notación científica; se devuelve como texto', () => {
    const regla = { tipo: 'decimal', requerido: true, mayorQue: 0, max: 999999.99, mensaje: 'x' };
    assert.deepEqual(validarValor(regla, '72.5'), { valor: '72.5' });
    assert.deepEqual(validarValor(regla, 72.5), { valor: '72.5' });
    for (const malo of ['0', '0.00', '-1', '1e3', '1.234', '1,5', 'NaN', 'Infinity', '1000000', true, {}]) {
      assert.ok('error' in validarValor(regla, malo), String(malo));
    }
  });

  it('booleano: solo true o false (también como texto, para formularios multipart)', () => {
    const regla = { tipo: 'booleano', porDefecto: false, mensaje: 'x' };
    assert.deepEqual(validarValor(regla, true), { valor: true });
    assert.deepEqual(validarValor(regla, 'false'), { valor: false });
    assert.deepEqual(validarValor(regla, undefined), { valor: false });
    for (const malo of ['si', 1, 0, 'TRUE', []]) assert.ok('error' in validarValor(regla, malo), String(malo));
  });

  it('texto multilínea: admite saltos de línea y tabuladores, no otros caracteres de control', () => {
    const regla = { tipo: 'texto', multilinea: true, max: 50, mensaje: 'x' };
    assert.deepEqual(validarValor(regla, 'a\nb\tc'), { valor: 'a\nb\tc' });
    for (const malo of ['a\u0000b', 'a\u0007b', 'a\u001Bb', 'a\u007Fb']) assert.ok('error' in validarValor(regla, malo));
  });

  it('texto: rechaza controles C1, controles de dirección y caracteres de ancho cero (una o varias líneas)', () => {
    const invisibles = [
      'a\u0085b', 'a\u009Bb', // controles C1
      'factura\u202Efdp.exe', 'a\u202Ab', 'a\u2066b', 'a\u2069b', 'a\u200Eb', 'a\u200Fb', 'a\u061Cb', // dirección
      'a\u200Bb', 'a\u200Cb', 'a\u200Db', 'a\u2060b', 'a\uFEFFb', // ancho cero y marca de orden de bytes
      'a\u0080b', 'a\u009Fb', 'a\u202Bb', 'a\u202Db', 'a\u2064b', 'a\u2067b', 'a\u2068b', // extremos de rangos
      'a\u00ADb', 'a\u180Eb', 'a\u2028b', 'a\u2029b', 'a\u{E0041}b', 'a\u{E007F}b', // guion blando, separadores, etiquetas
    ];
    for (const multilinea of [false, true]) {
      const regla = { tipo: 'texto', multilinea, max: 50, mensaje: 'x' };
      for (const malo of invisibles) {
        assert.ok('error' in validarValor(regla, malo), `${multilinea} ${JSON.stringify(malo)}`);
      }
      // Tildes, eñes, comillas tipográficas y emojis simples siguen permitidos.
      // También los vecinos de los rangos: espacio duro, guion, superíndice cero y espacio estrecho.
      for (const bueno of ['Peña Ñandú', 'Calle “Los Álamos” nº 5', 'Vista al mar 🌊', 'a\u00A0b', 'a\u2010b', 'a\u2070b', 'a\u202Fb']) {
        assert.deepEqual(validarValor(regla, bueno), { valor: bueno });
      }
    }
  });

  it('descarta los campos que no están en el esquema', () => {
    const r = validar(esquemas.login, { usuario: 'Ana.Ejemplo', contrasena: 'x', rol: 'ADMINISTRADOR' });
    assert.deepEqual(r, { usuario: 'ana.ejemplo', contrasena: 'x' });
  });

  it('una entrada que no es objeto se trata como vacía', () => {
    for (const entrada of [null, undefined, 'texto', 42, ['a']]) {
      const e = errorDe(() => validar(esquemas.login, entrada));
      assert.ok(e instanceof ErrorHttp);
      assert.equal(e.estado, 400);
    }
  });

  it('valida la cédula de 10 dígitos', () => {
    const base = { tipo: 'INQUILINO', nombre: 'Ana Ejemplo' };
    assert.equal(validar(esquemas.personaNueva, { ...base, cedula: '9900000001' }).cedula, '9900000001');
    for (const cedula of ['123', '99000000011', '99000000a1', ' ']) {
      assert.ok(errorDe(() => validar(esquemas.personaNueva, { ...base, cedula })).campos.cedula);
    }
  });

  it('los opcionales vacíos quedan en null', () => {
    const r = validar(esquemas.personaNueva, { tipo: 'INQUILINO', nombre: 'Ana Ejemplo', cedula: '9900000001', correo: '  ' });
    assert.equal(r.correo, null);
    assert.equal(r.telefono, null);
  });

  it('normaliza el correo y el usuario a minúsculas', () => {
    const r = validar(esquemas.credenciales, { nombre_usuario: 'Ana.Ejemplo', contrasena: 'clave-de-12-caracteres' });
    assert.equal(r.nombre_usuario, 'ana.ejemplo');
  });

  it('la contraseña no se recorta y exige al menos 12 caracteres', () => {
    const r = validar(esquemas.contrasenaNueva, { contrasena: '  doce-chars  ' });
    assert.equal(r.contrasena, '  doce-chars  ');
    assert.ok(errorDe(() => validar(esquemas.contrasenaNueva, { contrasena: 'once-chars!' })));
  });

  it('identificador: solo enteros positivos dentro del rango de INTEGER', () => {
    assert.equal(validar(esquemas.idRuta, { id: '15' }).id, 15);
    for (const id of ['0', '-3', '2147483648', '1.5', '1e3']) {
      assert.ok(errorDe(() => validar(esquemas.idRuta, { id })));
    }
  });
});

describe('Reloj inyectable', () => {
  it('fija la fecha de hoy en pruebas y la restaura', () => {
    fecha.fijarReloj(() => new Date('2026-12-18T15:00:00Z'));
    assert.equal(fecha.hoyISO(), '2026-12-18');
    fecha.fijarReloj(() => new Date('2026-12-19T03:00:00Z')); // 22:00 del 18 en Ecuador (UTC-5)
    assert.equal(fecha.hoyISO(), '2026-12-18');
    fecha.restaurarReloj();
    assert.match(fecha.hoyISO(), /^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('Alcance por dueño', () => {
  const req = (usuario) => ({ session: usuario ? { usuario } : {} });
  it('administrador ve todo; propietario solo lo suyo; contador y sin sesión, nada', () => {
    assert.deepEqual(alcancePropiedades(req({ idPersona: 1, rol: 'ADMINISTRADOR' })), { todo: true });
    assert.deepEqual(alcancePropiedades(req({ idPersona: 7, rol: 'PROPIETARIO' })), { idPropietario: 7 });
    assert.equal(alcancePropiedades(req({ idPersona: 3, rol: 'CONTADOR' })), null);
    assert.equal(alcancePropiedades(req(null)), null);
  });
});
