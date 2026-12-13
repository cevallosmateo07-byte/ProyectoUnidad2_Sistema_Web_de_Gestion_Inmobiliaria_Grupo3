'use strict';

// Contratos (COMP-04, COMP-09; API-03; RF-07 a RF-10; UC-09). Solo el administrador registra, lista y termina
// (la ruta lo exige). El estado se calcula por fechas con utils/contratos.js y la fecha de utils/fecha.js.

const { pipeline } = require('node:stream/promises');
const { publico } = require('../config');
const contrato = require('../models/contrato');
const { alcancePropiedades } = require('../middlewares/duenio');
const archivos = require('../utils/archivos');
const { transaccion } = require('../utils/db');
const { hoyISO } = require('../utils/fecha');
const { ESTADOS, TIPOS_CONTRATO, MODALIDAD_POR_TIPO, estadoContrato, seSuperponen } = require('../utils/contratos');
const { validar, validarValor, vacio, esquemas } = require('../utils/validacion');
const { ErrorHttp, crearError, registrar } = require('../utils/errores');

const NOMBRES_MODALIDAD = Object.freeze({ TRADICIONAL: 'tradicional', TEMPORAL: 'temporal' });
const ESQUEMA_DEL_TIPO = Object.freeze({
  ARRENDAMIENTO: esquemas.contratoArrendamiento,
  ADMINISTRACION: esquemas.contratoAdministracion,
});
const TERMINABLES = Object.freeze([ESTADOS.VIGENTE, ESTADOS.POR_INICIAR]);

/** AAAA-MM-DD → dd/mm/aaaa para los mensajes. */
const fechaLegible = (iso) => iso.split('-').reverse().join('/');

const conModalidad = (fila) => ({ ...fila, modalidad: MODALIDAD_POR_TIPO[fila.tipo] });

/**
 * Valida el formulario del contrato. Datos mal escritos o archivo inválido → 400 con errores por campo;
 * datos propios del tipo que faltan → 422 (DADS §7, API-03).
 * @param {import('express').Request} req
 */
function validarFormulario(req) {
  const cuerpo = req.body && typeof req.body === 'object' ? req.body : {};
  const malos = {};
  let general = {};
  try {
    general = validar(esquemas.contrato, cuerpo);
  } catch (error) {
    if (!(error instanceof ErrorHttp) || error.estado !== 400) throw error;
    Object.assign(malos, error.campos);
  }

  const faltan = {};
  const delTipo = {};
  const tipoValido = typeof cuerpo.tipo === 'string' && Object.hasOwn(ESQUEMA_DEL_TIPO, cuerpo.tipo);
  if (tipoValido) {
    for (const [campo, regla] of Object.entries(ESQUEMA_DEL_TIPO[cuerpo.tipo])) {
      const entrada = Object.hasOwn(cuerpo, campo) ? cuerpo[campo] : undefined;
      if (vacio(entrada)) {
        faltan[campo] = regla.mensaje;
        continue;
      }
      const resultado = validarValor(regla, entrada);
      if ('error' in resultado) malos[campo] = resultado.error;
      else delTipo[campo] = resultado.valor;
    }
  }

  const problemaArchivo = archivos.problemaDelPdf(req.file);
  if (problemaArchivo) malos.archivo = problemaArchivo;
  if (general.fecha_inicio && general.fecha_vencimiento && general.fecha_vencimiento < general.fecha_inicio) {
    malos.fecha_vencimiento = 'La fecha de vencimiento no puede ser anterior a la de inicio.';
  }

  if (Object.keys(malos).length > 0) throw crearError.datos({ ...faltan, ...malos });
  if (Object.keys(faltan).length > 0) {
    const nombre = TIPOS_CONTRATO[general.tipo].nombre.toLowerCase();
    throw crearError.regla(`Faltan datos del contrato de ${nombre}.`, faltan);
  }
  return { ...general, ...delTipo };
}

/**
 * Comprueba la persona del contrato según el tipo (inquilino con correo, o administrador externo).
 * @param {import('pg').PoolClient} cliente
 */
async function comprobarParte(cliente, datos) {
  if (datos.tipo === 'ARRENDAMIENTO') {
    const inquilino = await contrato.buscarInquilino(datos.id_inquilino, cliente);
    if (!inquilino) throw crearError.datos({ id_inquilino: 'El inquilino elegido no existe. Elige otro.' });
    if (!inquilino.correo) {
      throw crearError.regla('El inquilino necesita un correo para registrar el contrato (RF-08).', {
        id_inquilino: 'Este inquilino no tiene correo. Regístralo con su correo o elige otro.',
      });
    }
    return;
  }
  if (!(await contrato.existeAdministradorExterno(datos.id_administrador, cliente))) {
    throw crearError.datos({ id_administrador: 'El administrador externo elegido no existe. Elige otro.' });
  }
}

async function registrarContrato(req, res) {
  const datos = validarFormulario(req);
  const hoy = hoyISO();
  const tipo = TIPOS_CONTRATO[datos.tipo];
  let archivoGuardado = null;

  try {
    const resultado = await transaccion(async (cliente) => {
      const propiedad = await contrato.bloquearPropiedad(cliente, datos.id_propiedad);
      if (!propiedad) throw crearError.datos({ id_propiedad: 'La propiedad elegida no existe. Elige otra.' });
      if (propiedad.modalidad !== tipo.modalidad) {
        const actual = NOMBRES_MODALIDAD[propiedad.modalidad];
        throw crearError.regla(
          `La propiedad está en renta ${actual}: el contrato debe corresponder a esa modalidad.`,
          { tipo: `Esta propiedad está en renta ${actual}. Si cambió de modalidad, el propietario debe actualizarla primero.` },
        );
      }
      await comprobarParte(cliente, datos);

      const existentes = await contrato.listarPorPropiedad(datos.id_propiedad, hoy, cliente);
      const nuevo = { inicio: datos.fecha_inicio, vencimiento: datos.fecha_vencimiento };
      const choque = existentes.find((c) => c.tipo === tipo.nombre && TERMINABLES.includes(c.estado)
        && seSuperponen(nuevo, { inicio: c.fecha_inicio, vencimiento: c.fecha_vencimiento }));
      if (choque) {
        throw crearError.regla('Las fechas se cruzan con otro contrato de la misma modalidad.', {
          fecha_inicio: `Se cruza con el contrato del ${fechaLegible(choque.fecha_inicio)} al ${fechaLegible(choque.fecha_vencimiento)}, que está vigente o por iniciar.`,
        });
      }
      // UC-09 5a: el vigente de la otra modalidad pasa a Terminado y se conserva en el historial.
      const aTerminar = existentes
        .filter((c) => c.tipo !== tipo.nombre && c.estado === ESTADOS.VIGENTE)
        .map((c) => c.id_contrato);

      const idTipo = await contrato.idTipoContrato(tipo.nombre, cliente);
      archivoGuardado = await archivos.guardarPdf(req.file.buffer);
      const esArrendamiento = datos.tipo === 'ARRENDAMIENTO';
      const id = await contrato.crear(cliente, {
        fecha_firma: datos.fecha_firma,
        fecha_inicio: datos.fecha_inicio,
        fecha_vencimiento: datos.fecha_vencimiento,
        garantia: esArrendamiento ? datos.garantia : null,
        canon_mensual: esArrendamiento ? datos.canon_mensual : null,
        porcentaje_comision: esArrendamiento ? null : datos.porcentaje_comision,
        // Solo las fechas validadas deciden el estado inicial; nada del cuerpo puede fijarlo.
        estado: estadoContrato({
          estado: ESTADOS.POR_INICIAR, fecha_inicio: datos.fecha_inicio, fecha_vencimiento: datos.fecha_vencimiento,
        }, hoy),
        archivo_pdf: archivoGuardado,
        id_propiedad: datos.id_propiedad,
        id_tipo_contrato: idTipo,
        id_inquilino: esArrendamiento ? datos.id_inquilino : null,
        id_administrador: esArrendamiento ? null : datos.id_administrador,
      });
      await contrato.terminar(cliente, aTerminar);
      return { id, terminados: aTerminar };
    });
    // Tras el COMMIT el archivo pertenece a un contrato guardado: un fallo posterior no debe borrarlo.
    archivoGuardado = null;

    registrar('info', 'Contrato registrado', {
      idContrato: resultado.id, terminados: resultado.terminados, por: req.session.usuario.idPersona,
    });
    res.status(201).json({
      contrato: conModalidad(await contrato.buscar(resultado.id, hoy)),
      terminados: resultado.terminados,
    });
  } catch (error) {
    // Si la base no guardó el contrato (ROLLBACK), el archivo no debe quedar huérfano en el volumen.
    if (archivoGuardado) {
      await archivos.borrar(archivoGuardado).catch((fallo) => {
        registrar('error', 'No se pudo borrar un archivo huérfano', {
          archivo: archivoGuardado, codigo: fallo.code, detalle: fallo.message,
        });
      });
    }
    throw error;
  }
}

async function listar(req, res) {
  const { pagina, estado } = validar(esquemas.listaContratos, req.query);
  const tamano = publico.paginacion.tamano;
  const filas = await contrato.listar({
    estado, hoy: hoyISO(), limite: tamano + 1, desplazamiento: (pagina - 1) * tamano,
  });
  res.json({ contratos: filas.slice(0, tamano).map(conModalidad), estado, pagina, hayMas: filas.length > tamano });
}

async function terminar(req, res) {
  const { id } = validar(esquemas.idRuta, req.params);
  const hoy = hoyISO();
  await transaccion(async (cliente) => {
    const actual = await contrato.bloquearContrato(cliente, id, hoy);
    if (!actual) throw crearError.noExiste('El contrato no existe.');
    if (!TERMINABLES.includes(actual.estado)) {
      throw crearError.regla('Solo se puede terminar un contrato vigente o por iniciar.');
    }
    await contrato.terminar(cliente, [id]);
  });
  registrar('info', 'Contrato terminado', { idContrato: id, por: req.session.usuario.idPersona });
  res.json({ contrato: conModalidad(await contrato.buscar(id, hoy)) });
}

/**
 * PDF de un contrato (API-04; RF-12, RNF-01, RNF-06): solo el administrador y el propietario de la propiedad.
 * Se abre en el navegador (`inline`) con tipo fijo, `nosniff` y un nombre genérico; nunca como estático.
 */
async function pdf(req, res) {
  const { id } = validar(esquemas.idRuta, req.params);
  const alcance = alcancePropiedades(req);
  if (!alcance) throw crearError.sinPermiso();
  const idPropietario = 'todo' in alcance ? null : alcance.idPropietario;

  const fila = await contrato.archivoVisible(id, idPropietario);
  if (!fila) {
    throw (await contrato.existe(id)) ? crearError.sinPermiso() : crearError.noExiste('El contrato no existe.');
  }
  const abierto = await archivos.abrir(fila.archivo_pdf);
  if ('problema' in abierto) {
    const motivo = abierto.problema === 'ruta'
      ? 'Ruta de archivo no válida en la base; no se abre'
      : 'Falta el archivo de un contrato en el volumen';
    registrar('error', motivo, { idContrato: id });
    throw crearError.noExiste('El archivo del contrato no está disponible. Avisa al administrador del sistema.');
  }

  res.set({
    'Content-Type': 'application/pdf',
    'Content-Length': String(abierto.tamano),
    'Content-Disposition': `inline; filename="contrato-${id}.pdf"`,
    'X-Content-Type-Options': 'nosniff',
  });
  registrar('info', 'PDF de contrato abierto', { idContrato: id, por: req.session.usuario.idPersona });
  try {
    await pipeline(abierto.flujo, res);
  } catch (error) {
    // Las cabeceras ya salieron: no se puede responder otro estado, solo dejar constancia.
    if (error.code === 'ERR_STREAM_PREMATURE_CLOSE') {
      registrar('info', 'El cliente cerró la descarga del PDF antes de terminar', { idContrato: id });
    } else {
      registrar('error', 'Falló el envío del PDF de un contrato', { idContrato: id, codigo: error.code });
    }
    abierto.flujo.destroy();
    if (!res.writableEnded) res.destroy();
  }
}

module.exports = { registrarContrato, listar, terminar, pdf };
