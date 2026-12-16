'use strict';

// Egresos (COMP-07, COMP-11; API-07; RF-16, RF-19; RNF-13). Los registran el administrador, el contador y el
// propietario (solo en sus propiedades). Comprobante obligatorio en PDF, JPG o PNG, comprobado por contenido.
// El mes de un egreso es el de su fecha de emisión: si está cerrado, 409 (RNF-03).
// CR-13 propuesto: abrir el comprobante (GET /:id/comprobante) y cambiar el estado de pago (PATCH /:id/pago).

const egreso = require('../models/egreso');
const archivos = require('../utils/archivos');
const { alcanceMovimientos, propietarioDelAlcance, propiedadEnAlcance } = require('../middlewares/duenio');
const { exigirMesAbierto } = require('../middlewares/mesCerrado');
const { transaccion } = require('../utils/db');
const { validar, validarValor, esquemas } = require('../utils/validacion');
const { ErrorHttp, crearError, registrar } = require('../utils/errores');

/**
 * Valida el formulario y el comprobante y junta todos los errores por campo en una sola respuesta 400.
 * @param {import('express').Request} req
 */
function validarFormulario(req) {
  const malos = {};
  let datos = {};
  try {
    datos = validar(esquemas.egreso, req.body);
  } catch (error) {
    if (!(error instanceof ErrorHttp) || error.estado !== 400) throw error;
    Object.assign(malos, error.campos);
  }
  const problema = archivos.problemaDelComprobante(req.file);
  if (problema) malos.archivo = problema;
  // Las fechas se comparan aunque otro campo haya fallado, para mostrar todos los errores a la vez.
  const cuerpo = req.body && typeof req.body === 'object' ? req.body : {};
  const [emision, vencimiento] = ['fecha_emision', 'fecha_vencimiento']
    .map((campo) => validarValor(esquemas.egreso[campo], cuerpo[campo]).valor);
  if (emision && vencimiento && vencimiento < emision) {
    malos.fecha_vencimiento = 'La fecha de vencimiento no puede ser anterior a la de emisión.';
  }
  if (Object.keys(malos).length > 0) throw crearError.datos(malos);
  return datos;
}

async function registrarEgreso(req, res) {
  const datos = validarFormulario(req);
  const idPropietario = propietarioDelAlcance(alcanceMovimientos(req));
  let archivoGuardado = null;

  try {
    const fila = await transaccion(async (cliente) => {
      await propiedadEnAlcance(datos.id_propiedad, idPropietario, { cliente, bloquear: true });
      // Antes de guardar el archivo: en un mes cerrado no se escribe nada (ni en la base ni en el volumen).
      await exigirMesAbierto(cliente, datos.id_propiedad, datos.fecha_emision);
      archivoGuardado = await archivos.guardarComprobante(req.file.buffer);
      return egreso.crear(cliente, { ...datos, comprobante: archivoGuardado });
    });
    // Tras el COMMIT el archivo pertenece a un egreso guardado: un fallo posterior no debe borrarlo.
    archivoGuardado = null;
    registrar('info', 'Egreso registrado', { idEgreso: fila.id_servicio, por: req.session.usuario.idPersona });
    res.status(201).json({ egreso: fila });
  } catch (error) {
    // Si la base no guardó el egreso (ROLLBACK), el comprobante no debe quedar huérfano en el volumen.
    // Si falló el COMMIT, el egreso pudo quedar guardado: se conserva el archivo y se deja constancia.
    if (archivoGuardado && error.enCommit) {
      registrar('error', 'COMMIT incierto al registrar un egreso; se conserva el comprobante', {
        archivo: archivoGuardado, codigo: error.code,
      });
    } else if (archivoGuardado) {
      await archivos.borrar(archivoGuardado).catch((fallo) => {
        registrar('error', 'No se pudo borrar un archivo huérfano', {
          archivo: archivoGuardado, codigo: fallo.code, detalle: fallo.message,
        });
      });
    }
    throw error;
  }
}

/** Cambia el estado de pago (CR-13). En un mes cerrado, 409. */
async function cambiarPago(req, res) {
  const { id } = validar(esquemas.idRuta, req.params);
  const idPropietario = propietarioDelAlcance(alcanceMovimientos(req));

  const fila = await transaccion(async (cliente) => {
    const actual = await egreso.bloquear(cliente, id, idPropietario);
    // Primero el permiso y después el cuerpo: de un egreso ajeno no se revela nada.
    if (!actual) {
      throw (await egreso.existe(id, cliente)) ? crearError.sinPermiso() : crearError.noExiste('El egreso no existe.');
    }
    const { estado_pago: estadoPago } = validar(esquemas.pagoEgreso, req.body);
    await exigirMesAbierto(cliente, actual.id_propiedad, actual.fecha_emision);
    return egreso.cambiarPago(cliente, id, estadoPago);
  });

  registrar('info', 'Estado de pago cambiado', {
    idEgreso: id, estado: fila.estado_pago, por: req.session.usuario.idPersona,
  });
  res.json({ egreso: fila });
}

/**
 * Comprobante de un egreso (CR-13; RNF-01, RNF-13): solo por la API, tras validar sesión, rol y dueño.
 * Se entrega con el tipo de su formato real, `nosniff` y un nombre genérico.
 */
async function comprobante(req, res) {
  const { id } = validar(esquemas.idRuta, req.params);
  const idPropietario = propietarioDelAlcance(alcanceMovimientos(req));

  const fila = await egreso.archivoVisible(id, idPropietario);
  if (!fila) {
    throw (await egreso.existe(id)) ? crearError.sinPermiso() : crearError.noExiste('El egreso no existe.');
  }
  if (!fila.comprobante) throw crearError.noExiste('Este egreso no tiene comprobante.');

  const abierto = await archivos.abrir(fila.comprobante);
  if ('problema' in abierto) {
    const motivo = abierto.problema === 'ruta'
      ? 'Ruta de archivo no válida en la base; no se abre'
      : 'Falta el comprobante de un egreso en el volumen';
    registrar('error', motivo, { idEgreso: id });
    throw crearError.noExiste('El comprobante no está disponible. Avisa al administrador del sistema.');
  }
  registrar('info', 'Comprobante abierto', { idEgreso: id, por: req.session.usuario.idPersona });
  await archivos.enviar(res, abierto, `comprobante-${id}`, { idEgreso: id });
}

module.exports = { registrarEgreso, cambiarPago, comprobante };
