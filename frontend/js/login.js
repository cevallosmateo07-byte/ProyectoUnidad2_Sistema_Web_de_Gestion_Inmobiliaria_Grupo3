// PANT-01 · Inicio de sesión (RF-32, RF-33).

import { api, ErrorApi, mensajeParaUsuario } from './api.js';
import { NOMBRE_PRODUCTO, RUTAS } from './config.js';
import { prepararFormulario, mostrarErroresDelServidor } from './validacion.js';

const TEXTOS = Object.freeze({
  titulo: 'Iniciar sesión',
  enviando: 'Ingresando…',
  boton: 'Ingresar',
});

async function redirigirSiYaHaySesion() {
  try {
    await api.get('/auth/sesion', { redirigirSiNoHaySesion: false });
    window.location.replace(RUTAS.inicio);
  } catch {
    // Sin sesión: se queda en esta pantalla.
  }
}

function iniciar() {
  document.title = `${TEXTOS.titulo} · ${NOMBRE_PRODUCTO}`;
  for (const elemento of document.querySelectorAll('[data-producto]')) elemento.textContent = NOMBRE_PRODUCTO;

  const formulario = document.getElementById('formulario-acceso');
  const aviso = document.getElementById('aviso-acceso');
  const boton = formulario.querySelector('button[type="submit"]');
  const validarTodo = prepararFormulario(formulario);

  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    aviso.textContent = '';
    if (!validarTodo()) return;

    boton.disabled = true;
    boton.textContent = TEXTOS.enviando;
    try {
      await api.post('/auth/login', {
        usuario: formulario.elements.usuario.value,
        contrasena: formulario.elements.contrasena.value,
      }, { redirigirSiNoHaySesion: false });
      window.location.assign(RUTAS.inicio);
    } catch (error) {
      formulario.elements.contrasena.value = '';
      if (error instanceof ErrorApi && error.estado === 400) {
        mostrarErroresDelServidor(formulario, error.campos);
      } else {
        aviso.textContent = mensajeParaUsuario(error);
        formulario.elements.usuario.focus();
      }
    } finally {
      boton.disabled = false;
      boton.textContent = TEXTOS.boton;
    }
  });

  redirigirSiYaHaySesion();
}

iniciar();
