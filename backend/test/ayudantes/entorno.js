'use strict';

// Ayudantes de prueba: base de pruebas limpia, usuarios de prueba, servidor efímero y cliente con cookie.

const fs = require('node:fs');
const path = require('node:path');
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
  // Carpeta temporal de archivos de las pruebas (nunca el volumen real: ver config.archivos).
  fs.rmSync(publico.archivos.directorio, { recursive: true, force: true });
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

/** Crea un inquilino o un administrador externo (personas sin acceso). */
async function crearPersona(tipo, nombre, correo = null) {
  contadorCedula += 1;
  return db.transaccion(async (cliente) => {
    const id = await persona.crear(cliente, {
      nombre,
      cedula: String(9800000000 + contadorCedula),
      correo,
      telefono: null,
      nombreUsuario: null,
      contrasenaHash: null,
      rol: null,
    });
    if (tipo === 'INQUILINO') await persona.crearInquilino(cliente, id, null);
    else await persona.crearAdministradorExterno(cliente, id, null);
    return id;
  });
}

/** Crea una propiedad directamente en la base (sin pasar por la API). */
async function crearPropiedad(idPropietario, { nombre = 'Propiedad de prueba', modalidad = 'TRADICIONAL', amoblada = false } = {}) {
  const { rows } = await db.consultar(
    `INSERT INTO propiedades (nombre, ubicacion, costo_total, metros_cuadrados, amoblada, anio_adquisicion,
                              modalidad, id_tipo_propiedad, id_propietario)
     VALUES ($1, 'Calle Ficticia 1', 1000, 50, $2, 2020, $3, 1, $4)
     RETURNING id_propiedad`,
    [nombre, amoblada, modalidad, idPropietario],
  );
  return rows[0].id_propiedad;
}

/**
 * Inserta un contrato directamente (para preparar historiales y estados sin subir archivos).
 * @param {{ idPropiedad: number, tipo: 'Arrendamiento' | 'Administración', inicio: string, vencimiento: string,
 *           idInquilino?: number, idAdministrador?: number, estado?: string, archivo?: string }} datos
 */
async function insertarContrato(datos) {
  const esArrendamiento = datos.tipo === 'Arrendamiento';
  const { rows } = await db.consultar(
    `INSERT INTO contratos (fecha_firma, fecha_inicio, fecha_vencimiento, garantia, canon_mensual,
                            porcentaje_comision, estado, archivo_pdf, id_propiedad, id_tipo_contrato,
                            id_inquilino, id_administrador)
     VALUES ($1, $1, $2, $3, $3, $4, $5, $6, $7,
             (SELECT id_tipo_contrato FROM tipo_contrato WHERE nombre = $8), $9, $10)
     RETURNING id_contrato`,
    [datos.inicio, datos.vencimiento, esArrendamiento ? 450 : null, esArrendamiento ? null : 20,
      datos.estado || 'POR_INICIAR', datos.archivo || 'no-existe.pdf', datos.idPropiedad, datos.tipo,
      esArrendamiento ? datos.idInquilino : null, esArrendamiento ? null : datos.idAdministrador],
  );
  return rows[0].id_contrato;
}

async function iniciarServidor() {
  const { app, almacen, almacenSubidas } = crearApp();
  const servidor = await new Promise((resolver) => {
    const s = app.listen(0, '127.0.0.1', () => resolver(s));
  });
  const url = `http://127.0.0.1:${servidor.address().port}`;
  return {
    url,
    almacen,
    /** Vacía los contadores del límite de subidas (como si pasara su ventana de 15 minutos). */
    reiniciarSubidas: () => almacenSubidas.resetAll(),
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

  /**
   * Envía un formulario multipart (como el navegador) con campos de texto y archivos opcionales.
   * @param {string} metodo
   * @param {string} ruta
   * @param {Record<string, string | number | boolean | undefined>} campos
   * @param {Array<{ campo?: string, nombre: string, contenido: Buffer | string, tipo?: string }>} [adjuntos]
   */
  async enviarFormulario(metodo, ruta, campos, adjuntos = []) {
    const formulario = new FormData();
    for (const [nombre, valor] of Object.entries(campos)) {
      if (valor !== undefined) formulario.append(nombre, String(valor));
    }
    for (const adjunto of adjuntos) {
      const blob = new Blob([adjunto.contenido], { type: adjunto.tipo || 'application/pdf' });
      formulario.append(adjunto.campo || 'archivo', blob, adjunto.nombre);
    }
    const cabeceras = { Accept: 'application/json', Origin: publico.origenesPermitidos[0] };
    if (this.cookie) cabeceras.Cookie = this.cookie;
    const respuesta = await fetch(this.url + ruta, { method: metodo, headers: cabeceras, body: formulario });
    const texto = await respuesta.text();
    let datos = null;
    try { datos = texto ? JSON.parse(texto) : null; } catch { datos = texto; }
    return { estado: respuesta.status, datos, cabeceras: respuesta.headers };
  }

  /** GET que devuelve el cuerpo en bytes (archivos). */
  async descargar(ruta) {
    const cabeceras = {};
    if (this.cookie) cabeceras.Cookie = this.cookie;
    const respuesta = await fetch(this.url + ruta, { headers: cabeceras });
    return { estado: respuesta.status, cuerpo: Buffer.from(await respuesta.arrayBuffer()), cabeceras: respuesta.headers };
  }

  async entrar(usuario, contrasena = CONTRASENA_PRUEBA) {
    return this.pedir('POST', '/api/auth/login', { usuario, contrasena });
  }
}

/** PDF mínimo válido para las pruebas (se genera aquí: no se versionan binarios). */
function pdfDePrueba(texto = 'Contrato de prueba') {
  return Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Title (${texto}) >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`, 'latin1');
}

/** JPG mínimo para las pruebas: marcadores SOI (FF D8 FF) y EOI (FF D9) con relleno entre ambos. */
function jpgDePrueba() {
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 0x11), Buffer.from([0xff, 0xd9])]);
}

/** PNG mínimo para las pruebas: firma, fragmento IHDR y fragmento IEND final. */
function pngDePrueba() {
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from([0, 0, 0, 13]), Buffer.from('IHDR', 'latin1'), Buffer.alloc(13, 1), Buffer.alloc(4, 0),
    Buffer.from([0, 0, 0, 0]), Buffer.from('IEND', 'latin1'), Buffer.from([0xae, 0x42, 0x60, 0x82]),
  ]);
}

/**
 * Archivos guardados en una carpeta del volumen de las pruebas (por defecto, la de contratos).
 * @param {string} [carpeta]
 */
function archivosGuardados(carpeta = publico.archivos.carpetaContratos) {
  const ruta = path.join(publico.archivos.directorio, carpeta);
  return fs.existsSync(ruta) ? fs.readdirSync(ruta) : [];
}

module.exports = {
  pdfDePrueba,
  jpgDePrueba,
  pngDePrueba,
  archivosGuardados,
  prepararBase, crearUsuario, crearPersona, crearPropiedad, insertarContrato, iniciarServidor, Cliente, CONTRASENA_PRUEBA, db,
};
