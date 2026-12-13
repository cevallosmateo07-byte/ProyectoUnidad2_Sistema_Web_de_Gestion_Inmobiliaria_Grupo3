// Módulos del menú lateral por rol (RN-01), como datos. Solo se muestran los que ya tienen página
// (`disponible`); cada hito activa los suyos. La autorización real la hace el servidor.

import { RUTAS } from './config.js';

const TODOS = Object.freeze(['ADMINISTRADOR', 'PROPIETARIO', 'CONTADOR']);

export const MODULOS = Object.freeze([
  { id: 'inicio', texto: 'Inicio', ruta: RUTAS.inicio, roles: TODOS, disponible: true },
  { id: 'propiedades', texto: 'Propiedades', ruta: RUTAS.propiedades, roles: ['ADMINISTRADOR', 'PROPIETARIO'], disponible: true },
  // El propietario ve sus contratos en el detalle de cada propiedad (API-03 es solo de administrador).
  { id: 'contratos', texto: 'Contratos', ruta: RUTAS.contratos, roles: ['ADMINISTRADOR'], disponible: true },
  { id: 'inventario', texto: 'Inventario', ruta: '/paginas/inventario.html', roles: ['ADMINISTRADOR', 'PROPIETARIO'], disponible: false },
  { id: 'movimientos', texto: 'Ingresos y egresos', ruta: '/paginas/movimientos.html', roles: TODOS, disponible: false },
  { id: 'usuarios', texto: 'Usuarios y personas', ruta: RUTAS.usuarios, roles: ['ADMINISTRADOR'], disponible: true },
]);

/**
 * Módulos visibles para un rol.
 * @param {string} rol
 * @param {ReadonlyArray<typeof MODULOS[number]>} [modulos]
 */
export function modulosDelRol(rol, modulos = MODULOS) {
  return modulos.filter((m) => m.disponible && m.roles.includes(rol));
}
