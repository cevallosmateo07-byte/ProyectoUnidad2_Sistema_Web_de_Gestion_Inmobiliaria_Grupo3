// Página de inicio tras la sesión: cabecera y menú del rol.

import { iniciarPagina } from './sesion.js';

const sesion = await iniciarPagina({ idModulo: 'inicio', titulo: 'Inicio' });
if (sesion) {
  document.getElementById('saludo').textContent = `Hola, ${sesion.nombre}. Elige un módulo en el menú.`;
}
