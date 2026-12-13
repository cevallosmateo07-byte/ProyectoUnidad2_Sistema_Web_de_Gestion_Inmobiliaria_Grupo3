// Datos para los selectores de los formularios: recorre las páginas del listado (con un tope) y llena <select>.

import { api, ErrorApi } from './api.js';
import { crear } from './sesion.js';

const MAX_PAGINAS = 20;

/**
 * @param {(pagina: number) => string} ruta
 * @param {string} clave propiedad de la respuesta con las filas
 */
async function todasLasPaginas(ruta, clave) {
  const filas = [];
  for (let pagina = 1; pagina <= MAX_PAGINAS; pagina += 1) {
    const datos = await api.get(ruta(pagina));
    filas.push(...datos[clave]);
    if (!datos.hayMas) return filas;
  }
  // Una lista cortada en silencio dejaría fuera opciones válidas: mejor avisar.
  throw new ErrorApi(0, 'La lista es demasiado larga para mostrarla completa. Avisa al administrador del sistema.');
}

/** @param {'PROPIETARIO' | 'INQUILINO' | 'ADMINISTRADOR_EXTERNO'} tipo */
export const personasDelTipo = (tipo) => todasLasPaginas((p) => `/usuarios?tipo=${encodeURIComponent(tipo)}&pagina=${p}`, 'personas');

export const todasLasPropiedades = () => todasLasPaginas((p) => `/propiedades?pagina=${p}`, 'propiedades');

/**
 * Llena un selector con una opción vacía y una opción por fila (texto siempre con textContent).
 * @param {HTMLSelectElement} selector
 * @param {object[]} filas
 * @param {string} valor nombre del campo con el identificador
 * @param {(fila: any) => string} texto
 * @param {string} vacio texto de la opción vacía
 */
export function llenarSelector(selector, filas, valor, texto, vacio) {
  selector.replaceChildren(
    crear('option', { value: '' }, vacio),
    ...filas.map((fila) => crear('option', { value: String(fila[valor]) }, texto(fila))),
  );
}
