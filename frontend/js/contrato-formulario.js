// Registro de contrato (PANT-03; RF-07 a RF-10; UC-09). Datos según el tipo, PDF obligatorio y estado
// automático. Comprobaciones del navegador solo por comodidad: el servidor valida todo (incluido el PDF
// por su contenido) y decide el estado.

import { api, ErrorApi, mensajeParaUsuario } from './api.js';
import { iniciarPagina } from './sesion.js';
import { NOMBRES_MODALIDAD, RUTAS } from './config.js';
import { idDeLaUrl } from './formato.js';
import { personasDelTipo, todasLasPropiedades, llenarSelector } from './selectores.js';
import { prepararFormulario, mostrarErroresDelServidor, mostrarError, limpiarErrores } from './validacion.js';

const TAMANO_MAXIMO = 10 * 1024 * 1024;
const TIPO_DE_MODALIDAD = Object.freeze({ TRADICIONAL: 'ARRENDAMIENTO', TEMPORAL: 'ADMINISTRACION' });
const CAMPOS_COMUNES = Object.freeze(['id_propiedad', 'tipo', 'fecha_firma', 'fecha_inicio', 'fecha_vencimiento']);
const CAMPOS_DEL_TIPO = Object.freeze({
  ARRENDAMIENTO: ['id_inquilino', 'canon_mensual', 'garantia'],
  ADMINISTRACION: ['id_administrador', 'porcentaje_comision'],
});
const DECIMALES = Object.freeze(['canon_mensual', 'garantia']);
const TEXTOS = Object.freeze({
  modalidad: (nombre) => `Esta propiedad está en renta ${nombre.toLowerCase()}.`,
  noPdf: 'El archivo debe ser PDF. Elige otro archivo.',
  grande: 'El archivo supera 10 MB. Elige un PDF más liviano.',
  fechas: 'La fecha de vencimiento no puede ser anterior a la de inicio.',
  listaSinRecargar: 'La persona quedó registrada, pero la lista no se pudo actualizar. Recarga la página para elegirla.',
  persona: {
    INQUILINO: { titulo: 'Registrar inquilino', guardar: 'Guardar inquilino', selector: 'id_inquilino', vacio: 'Elige un inquilino' },
    ADMINISTRADOR_EXTERNO: { titulo: 'Registrar administrador externo', guardar: 'Guardar administrador', selector: 'id_administrador', vacio: 'Elige un administrador externo' },
  },
});

/** @type {Map<string, string>} id de propiedad → modalidad */
const modalidades = new Map();

/** Muestra solo los campos del tipo elegido; los ocultos se desactivan y no se envían ni se validan. */
function ajustarCamposPorTipo(formulario) {
  const tipo = formulario.elements.tipo.value;
  for (const grupo of formulario.querySelectorAll('.grupo-tipo')) {
    const visible = grupo.dataset.tipo === tipo;
    grupo.hidden = !visible;
    for (const campo of grupo.querySelectorAll('input, select')) campo.disabled = !visible;
  }
}

/** Al elegir la propiedad, propone el tipo que corresponde a su modalidad (reconocer antes que recordar). */
function alElegirPropiedad(formulario) {
  const ayuda = document.getElementById('id_propiedad-ayuda');
  const modalidad = modalidades.get(formulario.elements.id_propiedad.value);
  ayuda.textContent = modalidad ? TEXTOS.modalidad(NOMBRES_MODALIDAD[modalidad]) : '';
  if (modalidad) {
    formulario.elements.tipo.value = TIPO_DE_MODALIDAD[modalidad];
    ajustarCamposPorTipo(formulario);
  }
}

/** Revisa el archivo en el navegador (tamaño y tipo declarado). El servidor revisa el contenido. */
function revisarArchivo(campo) {
  const archivo = campo.files && campo.files[0];
  if (!archivo) return true;
  const pareceConPdf = archivo.type === 'application/pdf' || /\.pdf$/i.test(archivo.name);
  if (!pareceConPdf) {
    mostrarError(campo, TEXTOS.noPdf);
    return false;
  }
  if (archivo.size > TAMANO_MAXIMO) {
    mostrarError(campo, TEXTOS.grande);
    return false;
  }
  return true;
}

function revisarFechas(formulario) {
  const { fecha_inicio: inicio, fecha_vencimiento: vencimiento } = formulario.elements;
  if (inicio.value && vencimiento.value && vencimiento.value < inicio.value) {
    mostrarError(vencimiento, TEXTOS.fechas);
    return false;
  }
  return true;
}

function datosDelFormulario(formulario) {
  const e = formulario.elements;
  const datos = new FormData();
  const tipo = e.tipo.value;
  for (const nombre of [...CAMPOS_COMUNES, ...(CAMPOS_DEL_TIPO[tipo] || [])]) {
    const valor = e[nombre].value.trim();
    datos.append(nombre, DECIMALES.includes(nombre) ? valor.replace(',', '.') : valor);
  }
  datos.append('archivo', e.archivo.files[0]);
  return datos;
}

async function cargarPersonas(tipo, seleccion) {
  const { selector, vacio } = TEXTOS.persona[tipo];
  const campo = document.getElementById(selector);
  const personas = await personasDelTipo(tipo);
  const texto = tipo === 'INQUILINO' ? (p) => (p.correo ? `${p.nombre} (${p.correo})` : `${p.nombre} (sin correo)`) : (p) => p.nombre;
  llenarSelector(campo, personas, 'id_persona', texto, vacio);
  if (seleccion) campo.value = String(seleccion);
}

/** Diálogo de registro rápido de inquilino o administrador externo (reutiliza POST /api/usuarios). */
function prepararDialogoPersona() {
  const dialogo = document.getElementById('dialogo-persona');
  const formulario = document.getElementById('formulario-persona');
  const aviso = document.getElementById('aviso-persona');
  const correo = document.getElementById('persona-correo');
  const validarTodo = prepararFormulario(formulario);
  let tipoActual = 'INQUILINO';
  let abridor = null;

  for (const boton of document.querySelectorAll('[data-registrar]')) {
    boton.addEventListener('click', () => {
      tipoActual = boton.dataset.registrar;
      abridor = boton;
      const textos = TEXTOS.persona[tipoActual];
      document.getElementById('persona-titulo').textContent = textos.titulo;
      document.getElementById('persona-guardar').textContent = textos.guardar;
      // El correo es obligatorio para el inquilino (RF-08); para el administrador externo, opcional.
      const conCorreo = tipoActual === 'INQUILINO';
      correo.required = conCorreo;
      correo.setAttribute('aria-required', String(conCorreo));
      document.getElementById('persona-correo-marca').hidden = !conCorreo;
      formulario.reset();
      limpiarErrores(formulario);
      aviso.textContent = '';
      dialogo.showModal();
      document.getElementById('persona-nombre').focus();
    });
  }
  document.getElementById('persona-cancelar').addEventListener('click', () => dialogo.close());
  dialogo.addEventListener('close', () => {
    if (abridor && abridor.isConnected) abridor.focus();
  });

  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    aviso.textContent = '';
    if (!validarTodo()) return;
    const boton = document.getElementById('persona-guardar');
    boton.disabled = true;
    const cuerpo = { tipo: tipoActual, nombre: formulario.elements.nombre.value, cedula: formulario.elements.cedula.value };
    if (correo.value.trim() !== '') cuerpo.correo = correo.value;
    let persona;
    try {
      ({ persona } = await api.post('/usuarios', cuerpo));
    } catch (error) {
      aviso.textContent = mensajeParaUsuario(error);
      if (error instanceof ErrorApi && error.estado === 400) mostrarErroresDelServidor(formulario, error.campos);
      boton.disabled = false;
      return;
    }
    // La persona ya quedó registrada: cerrar el diálogo evita registrarla dos veces si falla la recarga.
    dialogo.close();
    boton.disabled = false;
    try {
      await cargarPersonas(tipoActual, persona.id_persona);
    } catch {
      document.getElementById('aviso-formulario').textContent = TEXTOS.listaSinRecargar;
    }
  });
}

async function iniciar() {
  const sesion = await iniciarPagina({ idModulo: 'contratos', titulo: 'Registrar contrato', roles: ['ADMINISTRADOR'] });
  if (!sesion) return;
  const formulario = document.getElementById('formulario-contrato');
  const aviso = document.getElementById('aviso-formulario');

  try {
    const propiedades = await todasLasPropiedades();
    for (const p of propiedades) modalidades.set(String(p.id_propiedad), p.modalidad);
    llenarSelector(formulario.elements.id_propiedad, propiedades, 'id_propiedad',
      (p) => `${p.nombre} (${NOMBRES_MODALIDAD[p.modalidad].toLowerCase()})`, 'Elige una propiedad');
    await Promise.all([cargarPersonas('INQUILINO'), cargarPersonas('ADMINISTRADOR_EXTERNO')]);
  } catch (error) {
    document.getElementById('aviso-pagina').textContent = mensajeParaUsuario(error);
    return;
  }

  // Si se llega desde el detalle de una propiedad, se preselecciona.
  const idPropiedad = idDeLaUrl('propiedad');
  if (idPropiedad && modalidades.has(idPropiedad)) formulario.elements.id_propiedad.value = idPropiedad;
  alElegirPropiedad(formulario);
  ajustarCamposPorTipo(formulario);
  formulario.hidden = false;
  prepararDialogoPersona();

  const validarTodo = prepararFormulario(formulario);
  formulario.elements.id_propiedad.addEventListener('change', () => alElegirPropiedad(formulario));
  formulario.elements.tipo.addEventListener('change', () => ajustarCamposPorTipo(formulario));
  formulario.elements.archivo.addEventListener('change', () => revisarArchivo(formulario.elements.archivo));
  formulario.elements.fecha_vencimiento.addEventListener('blur', () => revisarFechas(formulario));

  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    aviso.textContent = '';
    const camposBien = validarTodo();
    const extrasBien = revisarArchivo(formulario.elements.archivo) && revisarFechas(formulario);
    if (!camposBien || !extrasBien) return;
    const boton = formulario.querySelector('button[type="submit"]');
    boton.disabled = true;
    try {
      const { contrato, terminados } = await api.post('/contratos', datosDelFormulario(formulario));
      const parametros = new URLSearchParams({ registrado: contrato.estado, anterior: terminados.length > 0 ? '1' : '0' });
      window.location.assign(`${RUTAS.contratos}?${parametros}`);
    } catch (error) {
      aviso.textContent = mensajeParaUsuario(error);
      if (error instanceof ErrorApi && [400, 413, 422].includes(error.estado)) {
        mostrarErroresDelServidor(formulario, error.estado === 413 ? { archivo: error.message } : error.campos);
      }
      boton.disabled = false;
    }
  });
}

iniciar();
