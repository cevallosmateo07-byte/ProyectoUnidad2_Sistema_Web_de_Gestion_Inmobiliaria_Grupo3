// Estructura común de las páginas con sesión: cabecera, menú lateral por rol y cierre de sesión.
// Todo el DOM se arma con createElement y textContent (sin innerHTML).

import { api, ErrorApi, mensajeParaUsuario } from './api.js';
import { NOMBRE_PRODUCTO, NOMBRES_ROL, RUTAS } from './config.js';
import { modulosDelRol } from './menu.js';

function crear(etiqueta, atributos = {}, texto) {
  const elemento = document.createElement(etiqueta);
  for (const [nombre, valor] of Object.entries(atributos)) elemento.setAttribute(nombre, valor);
  if (texto !== undefined) elemento.textContent = texto;
  return elemento;
}

function pintarCabecera(sesion) {
  const cabecera = document.getElementById('cabecera');
  const producto = crear('p', { class: 'cabecera__producto' }, NOMBRE_PRODUCTO);
  const usuario = crear('div', { class: 'cabecera__usuario' });
  usuario.append(crear('span', {}, `${sesion.nombre} · ${NOMBRES_ROL[sesion.rol] || sesion.rol}`));
  const salir = crear('button', { type: 'button', class: 'boton boton--cabecera' }, 'Cerrar sesión');
  salir.addEventListener('click', cerrarSesion);
  usuario.append(salir);
  cabecera.replaceChildren(producto, usuario);
}

function pintarMenu(rol, idModulo) {
  const nav = document.getElementById('menu');
  const lista = crear('ul');
  for (const modulo of modulosDelRol(rol)) {
    const enlace = crear('a', { href: modulo.ruta }, modulo.texto);
    if (modulo.id === idModulo) enlace.setAttribute('aria-current', 'page');
    const item = crear('li');
    item.append(enlace);
    lista.append(item);
  }
  nav.replaceChildren(lista);
}

async function cerrarSesion() {
  try {
    await api.post('/auth/logout', undefined, { redirigirSiNoHaySesion: false });
  } catch {
    // Aunque falle la red, se vuelve a la pantalla de acceso.
  }
  window.location.assign(RUTAS.acceso);
}

/**
 * Prepara una página con sesión. Si no hay sesión, `api` redirige a la pantalla de acceso.
 * @param {{ idModulo: string, titulo: string, roles?: string[] }} opciones
 * @returns {Promise<{ nombre: string, rol: string } | null>} la sesión, o null si el rol no puede ver la página
 */
export async function iniciarPagina({ idModulo, titulo, roles }) {
  document.title = `${titulo} · ${NOMBRE_PRODUCTO}`;
  let sesion;
  try {
    ({ sesion } = await api.get('/auth/sesion'));
  } catch (error) {
    if (error instanceof ErrorApi && error.estado === 401) return null;
    const aviso = document.getElementById('aviso-pagina');
    if (aviso) aviso.textContent = mensajeParaUsuario(error);
    return null;
  }
  pintarCabecera(sesion);
  pintarMenu(sesion.rol, idModulo);
  if (roles && !roles.includes(sesion.rol)) {
    const aviso = document.getElementById('aviso-pagina');
    if (aviso) aviso.textContent = 'No tienes permiso para ver esta página. Elige un módulo del menú.';
    return null;
  }
  return sesion;
}

export { crear };
