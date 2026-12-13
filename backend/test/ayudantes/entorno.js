'use strict';

// Ayudantes de prueba: base de pruebas limpia, usuarios de prueba, servidor efímero y cliente con cookie.

const fs = require('node:fs');
const { publico, secretos } = require('../../src/config');
const db = require('../../src/utils/db');
const persona = require('../../src/models/persona');
const contrasenas = require('../../src/utils/contrasenas');
const { crearApp } = require('../../src/app');

const CONTRASENA_PRUEBA = 'clave-de-prueba-segura-1';

/** Recrea el esquema en la base de pruebas. Se niega a correr contra cualquier otra base. */
async function prepararBase({ conSemilla = false } = {}) {
  if (!publico.esPrueba || secretos.db.database !== publico.baseDePruebas) {
    throw new Error('Las pruebas solo pueden correr contra la base de pruebas.');
  }
  await db.ejecutarScript('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  await db.ejecutarScript(fs.readFileSync(publico.rutaEsquema, 'utf8'));
  if (conSemilla) await db.ejecutarScript(fs.readFileSync(publico.rutaSemilla, 'utf8'));
}

let contadorCedula = 0;

/** Crea un usuario de prueba directamente en la base (como lo haría el administrador). */
async function crearUsuario(rol, usuario, contrasena = CONTRASENA_PRUEBA) {
  contadorCedula += 1;
  const hash = await contrasenas.generarHash(contrasena);
  return db.transaccion(async (cliente) => {
    const id = await persona.crear(cliente, {
      nombre: `Usuario ${rol.toLowerCase()} prueba`,
      cedula: String(9800000000 + contadorCedula),
      correo: `${usuario}@ejemplo.com`,
      telefono: null,
      nombreUsuario: usuario,
      contrasenaHash: hash,
      rol,
    });
    if (rol === 'PROPIETARIO') await persona.crearPropietario(cliente, id);
    return id;
  });
}

async function iniciarServidor() {
  const { app, almacen } = crearApp();
  const servidor = await new Promise((resolver) => {
    const s = app.listen(0, '127.0.0.1', () => resolver(s));
  });
  const url = `http://127.0.0.1:${servidor.address().port}`;
  return {
    url,
    almacen,
    cerrar: () => new Promise((resolver) => servidor.close(() => resolver())),
  };
}

/** Cliente HTTP mínimo que guarda la cookie de sesión y envía el Origin permitido. */
class Cliente {
  constructor(url) {
    this.url = url;
    this.cookie = null;
    this.ultimaSetCookie = null;
  }

  /**
   * @param {string} metodo
   * @param {string} ruta
   * @param {unknown} [cuerpo]
   * @param {{ origen?: string | null, cuerpoCrudo?: string, cabeceras?: Record<string, string> }} [opciones]
   */
  async pedir(metodo, ruta, cuerpo, opciones = {}) {
    const cabeceras = { Accept: 'application/json', ...(opciones.cabeceras || {}) };
    const origen = opciones.origen === undefined ? publico.origenesPermitidos[0] : opciones.origen;
    if (origen !== null) cabeceras.Origin = origen;
    if (this.cookie) cabeceras.Cookie = this.cookie;
    let body;
    if (opciones.cuerpoCrudo !== undefined) {
      body = opciones.cuerpoCrudo;
      cabeceras['Content-Type'] = 'application/json';
    } else if (cuerpo !== undefined) {
      body = JSON.stringify(cuerpo);
      cabeceras['Content-Type'] = 'application/json';
    }
    const respuesta = await fetch(this.url + ruta, { method: metodo, headers: cabeceras, body });
    const setCookie = respuesta.headers.getSetCookie();
    const deSesion = setCookie.find((c) => c.startsWith(`${publico.sesion.nombreCookie}=`));
    if (deSesion) {
      this.ultimaSetCookie = deSesion;
      const valor = deSesion.split(';')[0];
      this.cookie = valor.endsWith('=') ? null : valor;
    }
    const texto = await respuesta.text();
    let datos = null;
    try { datos = texto ? JSON.parse(texto) : null; } catch { datos = texto; }
    return { estado: respuesta.status, datos, cabeceras: respuesta.headers };
  }

  async entrar(usuario, contrasena = CONTRASENA_PRUEBA) {
    return this.pedir('POST', '/api/auth/login', { usuario, contrasena });
  }
}

module.exports = { prepararBase, crearUsuario, iniciarServidor, Cliente, CONTRASENA_PRUEBA, db };
