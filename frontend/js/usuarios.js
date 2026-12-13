// Vista de usuarios y personas (RF-34; solo administrador). El servidor vuelve a comprobar el rol.

import { api, ErrorApi, mensajeParaUsuario } from './api.js';
import { iniciarPagina, crear } from './sesion.js';
import { prepararFormulario, mostrarErroresDelServidor, limpiarError } from './validacion.js';

const ROLES_CON_ACCESO = Object.freeze(['ADMINISTRADOR', 'PROPIETARIO', 'CONTADOR']);
const NOMBRES_TIPO = Object.freeze({
  ADMINISTRADOR: 'Administrador',
  PROPIETARIO: 'Propietario',
  CONTADOR: 'Contador',
  INQUILINO: 'Inquilino',
  ADMINISTRADOR_EXTERNO: 'Administrador externo',
  SIN_TIPO: 'Sin tipo',
});
const TEXTOS = Object.freeze({
  personaGuardada: (nombre) => `Se registró a ${nombre}.`,
  contrasenaRestablecida: 'Contraseña restablecida. Las sesiones abiertas de ese usuario se cerraron.',
  sinPersonas: 'Todavía no hay personas registradas.',
  listaSinActualizar: 'La persona se registró, pero no se pudo actualizar la lista. Recarga la página.',
  sinDato: '—',
});

let paginaActual = 1;

/** Quita los errores de los campos. No llama a reset(): el evento reset llama a esta función (evita un bucle). */
function limpiarErrores(formulario) {
  for (const campo of formulario.querySelectorAll('input, select')) limpiarError(campo);
}

/** Muestra u oculta los grupos de campos según el tipo elegido. */
function ajustarCamposPorTipo(formulario) {
  const tipo = formulario.elements.tipo.value;
  for (const grupo of formulario.querySelectorAll('[data-solo]')) {
    const visible = grupo.dataset.solo === 'ACCESO' ? ROLES_CON_ACCESO.includes(tipo) : grupo.dataset.solo === tipo;
    grupo.hidden = !visible;
    for (const campo of grupo.querySelectorAll('input')) {
      campo.disabled = !visible;
      if (!visible) {
        campo.value = '';
        limpiarError(campo);
      }
    }
  }
}

function filaDePersona(persona) {
  const fila = crear('tr');
  const celdas = [
    persona.nombre,
    persona.cedula,
    NOMBRES_TIPO[persona.tipo] || persona.tipo,
    persona.nombre_usuario || TEXTOS.sinDato,
    persona.correo || TEXTOS.sinDato,
  ];
  for (const texto of celdas) fila.append(crear('td', {}, texto));
  return fila;
}

async function cargarPersonas() {
  const cuerpo = document.getElementById('cuerpo-tabla');
  const selector = document.getElementById('id_usuario');
  const datos = await api.get(`/usuarios?pagina=${paginaActual}`);

  if (datos.personas.length === 0) {
    const fila = crear('tr');
    fila.append(crear('td', { colspan: '5', class: 'tabla__vacia' }, TEXTOS.sinPersonas));
    cuerpo.replaceChildren(fila);
  } else {
    cuerpo.replaceChildren(...datos.personas.map(filaDePersona));
  }

  const opciones = [crear('option', { value: '' }, 'Elige un usuario')];
  for (const persona of datos.personas.filter((p) => p.nombre_usuario)) {
    opciones.push(crear('option', { value: String(persona.id_persona) }, `${persona.nombre} (${persona.nombre_usuario})`));
  }
  selector.replaceChildren(...opciones);

  document.getElementById('pagina-anterior').hidden = paginaActual <= 1;
  document.getElementById('pagina-siguiente').hidden = !datos.hayMas;
}

function valoresDelFormulario(formulario) {
  const valores = {};
  for (const campo of formulario.querySelectorAll('input, select')) {
    if (!campo.disabled && campo.name && campo.value !== '') valores[campo.name] = campo.value;
  }
  return valores;
}

function mostrarFalla(error, formulario, aviso) {
  aviso.textContent = mensajeParaUsuario(error);
  if (error instanceof ErrorApi && error.estado === 400) mostrarErroresDelServidor(formulario, error.campos);
}

function prepararRegistro(resultado) {
  const formulario = document.getElementById('formulario-persona');
  const aviso = document.getElementById('aviso-persona');
  const validarTodo = prepararFormulario(formulario);
  ajustarCamposPorTipo(formulario);
  formulario.elements.tipo.addEventListener('change', () => ajustarCamposPorTipo(formulario));
  formulario.addEventListener('reset', () => {
    setTimeout(() => {
      limpiarErrores(formulario);
      ajustarCamposPorTipo(formulario);
      aviso.textContent = '';
    });
  });

  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    aviso.textContent = '';
    resultado.textContent = '';
    if (!validarTodo()) return;
    const boton = formulario.querySelector('button[type="submit"]');
    boton.disabled = true;
    let persona;
    try {
      ({ persona } = await api.post('/usuarios', valoresDelFormulario(formulario)));
    } catch (error) {
      mostrarFalla(error, formulario, aviso);
      boton.disabled = false;
      return;
    }
    boton.disabled = false;
    formulario.reset(); // el manejador de reset limpia errores y ajusta los campos
    resultado.textContent = TEXTOS.personaGuardada(persona.nombre);
    // El registro ya se guardó: un fallo al recargar la lista no debe parecer un fallo al guardar.
    try {
      await cargarPersonas();
    } catch {
      document.getElementById('aviso-pagina').textContent = TEXTOS.listaSinActualizar;
    }
  });
}

function prepararRestablecer(resultado) {
  const formulario = document.getElementById('formulario-contrasena');
  const aviso = document.getElementById('aviso-contrasena');
  const validarTodo = prepararFormulario(formulario);
  formulario.addEventListener('reset', () => {
    setTimeout(() => {
      limpiarErrores(formulario);
      aviso.textContent = '';
    });
  });

  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    aviso.textContent = '';
    resultado.textContent = '';
    if (!validarTodo()) return;
    const boton = formulario.querySelector('button[type="submit"]');
    boton.disabled = true;
    try {
      const id = encodeURIComponent(formulario.elements.id_usuario.value);
      await api.put(`/usuarios/${id}/contrasena`, { contrasena: formulario.elements.contrasena.value });
      formulario.reset();
      resultado.textContent = TEXTOS.contrasenaRestablecida;
    } catch (error) {
      formulario.elements.contrasena.value = '';
      mostrarFalla(error, formulario, aviso);
    } finally {
      boton.disabled = false;
    }
  });
}

async function iniciar() {
  const sesion = await iniciarPagina({ idModulo: 'usuarios', titulo: 'Usuarios y personas', roles: ['ADMINISTRADOR'] });
  if (!sesion) return;
  document.getElementById('zona-administrador').hidden = false;
  const resultado = document.getElementById('aviso-resultado');
  prepararRegistro(resultado);
  prepararRestablecer(resultado);

  document.getElementById('pagina-anterior').addEventListener('click', () => {
    paginaActual = Math.max(1, paginaActual - 1);
    cargarPersonas().catch((error) => { document.getElementById('aviso-pagina').textContent = mensajeParaUsuario(error); });
  });
  document.getElementById('pagina-siguiente').addEventListener('click', () => {
    paginaActual += 1;
    cargarPersonas().catch((error) => { document.getElementById('aviso-pagina').textContent = mensajeParaUsuario(error); });
  });

  try {
    await cargarPersonas();
  } catch (error) {
    document.getElementById('aviso-pagina').textContent = mensajeParaUsuario(error);
  }
}

iniciar();
