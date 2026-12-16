// Registro y edición de propiedades (PANT-02; RF-01, RF-03, RF-04). Obligatorios marcados y validación al
// salir de cada campo (RNF-11). El servidor vuelve a validar todo y fija el dueño si escribe un propietario.

import { api, ErrorApi, mensajeParaUsuario } from './api.js';
import { iniciarPagina } from './sesion.js';
import { personasDelTipo, llenarSelector } from './selectores.js';
import { RUTAS } from './config.js';
import { idDeLaUrl } from './formato.js';
import { prepararFormulario, mostrarErroresDelServidor } from './validacion.js';

const TEXTOS = Object.freeze({
  tituloEditar: 'Editar propiedad',
  propietarioEnSesion: (nombre) => `Propietario: ${nombre} (tú)`,
  sinPropietarios: 'No hay propietarios registrados. Regístralos primero en «Usuarios y personas».',
  cambioModalidad: 'Cambiarás la modalidad. El contrato vigente sigue hasta que el administrador registre uno nuevo de esta modalidad; entonces el anterior pasa a Terminado y queda en el historial.',
});

/** Avisa al editar si la modalidad elegida difiere de la guardada (RF-04, RN-05). */
function vigilarCambioDeModalidad(formulario, original) {
  const aviso = document.getElementById('aviso-modalidad');
  const revisar = () => {
    aviso.textContent = formulario.elements.modalidad.value !== original ? TEXTOS.cambioModalidad : '';
  };
  for (const opcion of formulario.querySelectorAll('input[name="modalidad"]')) opcion.addEventListener('change', revisar);
}

/** Número escrito con coma o punto decimal, normalizado al formato que espera la API. */
const decimal = (texto) => texto.trim().replace(',', '.');

function llenarFormulario(formulario, propiedad) {
  const e = formulario.elements;
  e.nombre.value = propiedad.nombre;
  e.id_tipo_propiedad.value = String(propiedad.id_tipo_propiedad);
  e.ubicacion.value = propiedad.ubicacion;
  e.metros_cuadrados.value = propiedad.metros_cuadrados;
  e.costo_total.value = propiedad.costo_total;
  e.anio_adquisicion.value = String(propiedad.anio_adquisicion);
  e.modalidad.value = propiedad.modalidad;
  e.amoblada.checked = propiedad.amoblada;
  e.caracteristicas.value = propiedad.caracteristicas || '';
  if (!e.id_propietario.disabled) e.id_propietario.value = String(propiedad.id_propietario);
}

function datosDelFormulario(formulario) {
  const e = formulario.elements;
  const datos = {
    nombre: e.nombre.value,
    id_tipo_propiedad: e.id_tipo_propiedad.value,
    ubicacion: e.ubicacion.value,
    metros_cuadrados: decimal(e.metros_cuadrados.value),
    costo_total: decimal(e.costo_total.value),
    anio_adquisicion: e.anio_adquisicion.value,
    modalidad: e.modalidad.value,
    amoblada: e.amoblada.checked,
    caracteristicas: e.caracteristicas.value,
  };
  if (!e.id_propietario.disabled) datos.id_propietario = e.id_propietario.value;
  return datos;
}

async function prepararCampos(formulario, sesion) {
  const anio = formulario.elements.anio_adquisicion;
  anio.max = String(new Date().getFullYear());

  const { tipos } = await api.get('/propiedades/tipos');
  llenarSelector(formulario.elements.id_tipo_propiedad, tipos, 'id_tipo_propiedad', (t) => t.nombre, 'Elige un tipo');

  if (sesion.rol === 'ADMINISTRADOR') {
    const selector = formulario.elements.id_propietario;
    selector.disabled = false;
    document.getElementById('grupo-propietario').hidden = false;
    const propietarios = await personasDelTipo('PROPIETARIO');
    llenarSelector(selector, propietarios, 'id_persona', (p) => p.nombre, 'Elige un propietario');
    if (propietarios.length === 0) document.getElementById('aviso-formulario').textContent = TEXTOS.sinPropietarios;
  } else {
    const texto = document.getElementById('propietario-en-sesion');
    texto.textContent = TEXTOS.propietarioEnSesion(sesion.nombre);
    texto.hidden = false;
  }
}

async function iniciar() {
  const id = idDeLaUrl();
  const titulo = id ? TEXTOS.tituloEditar : 'Registrar propiedad';
  const sesion = await iniciarPagina({ idModulo: 'propiedades', titulo, roles: ['ADMINISTRADOR', 'PROPIETARIO'] });
  if (!sesion) return;
  document.getElementById('titulo').textContent = titulo;

  const formulario = document.getElementById('formulario-propiedad');
  const avisoPagina = document.getElementById('aviso-pagina');
  const aviso = document.getElementById('aviso-formulario');
  try {
    await prepararCampos(formulario, sesion);
    if (id) {
      const { propiedad } = await api.get(`/propiedades/${id}`);
      llenarFormulario(formulario, propiedad);
      vigilarCambioDeModalidad(formulario, propiedad.modalidad);
      document.getElementById('cancelar').href = `${RUTAS.propiedad}?id=${encodeURIComponent(id)}`;
    } else {
      formulario.elements.modalidad.value = 'TRADICIONAL';
    }
  } catch (error) {
    avisoPagina.textContent = mensajeParaUsuario(error);
    return;
  }
  formulario.hidden = false;

  const validarTodo = prepararFormulario(formulario);
  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    aviso.textContent = '';
    if (!validarTodo()) return;
    const boton = formulario.querySelector('button[type="submit"]');
    boton.disabled = true;
    try {
      const datos = datosDelFormulario(formulario);
      const { propiedad } = id ? await api.put(`/propiedades/${id}`, datos) : await api.post('/propiedades', datos);
      window.location.assign(`${RUTAS.propiedad}?id=${encodeURIComponent(propiedad.id_propiedad)}&guardada=1`);
    } catch (error) {
      aviso.textContent = mensajeParaUsuario(error);
      if (error instanceof ErrorApi && error.estado === 400) mostrarErroresDelServidor(formulario, error.campos);
      boton.disabled = false;
    }
  });
}

iniciar();
