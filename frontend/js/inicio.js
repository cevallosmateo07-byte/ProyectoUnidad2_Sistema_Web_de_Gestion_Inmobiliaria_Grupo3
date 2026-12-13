// Página de inicio tras la sesión: cabecera, menú del rol y avisos de vencimiento (RF-11, API-12).

import { api, mensajeParaUsuario } from './api.js';
import { iniciarPagina, crear } from './sesion.js';
import { RUTAS } from './config.js';
import { fecha } from './formato.js';

const ROLES_CON_AVISOS = Object.freeze(['ADMINISTRADOR', 'PROPIETARIO']);
const TEXTOS = Object.freeze({
  saludo: (nombre) => `Hola, ${nombre}. Elige un módulo en el menú.`,
  sinAvisos: 'No hay contratos que venzan en los próximos 7 días.',
  cuando: (dias) => (dias === 0 ? 'vence hoy' : dias === 1 ? 'vence mañana' : `vence en ${dias} días`),
});

function itemDeAviso(aviso) {
  const item = crear('li', { class: 'aviso aviso--info' });
  const enlace = crear('a', { href: `${RUTAS.propiedad}?id=${encodeURIComponent(aviso.id_propiedad)}` }, aviso.propiedad);
  item.append(
    enlace,
    document.createTextNode(`: contrato de ${aviso.tipo.toLowerCase()} que ${TEXTOS.cuando(aviso.dias_restantes)} (${fecha(aviso.fecha_vencimiento)}).`),
  );
  return item;
}

async function mostrarAvisos() {
  const zona = document.getElementById('zona-avisos');
  const lista = document.getElementById('lista-avisos');
  zona.hidden = false;
  try {
    const { notificaciones } = await api.get('/notificaciones');
    lista.replaceChildren(...(notificaciones.length === 0
      ? [crear('li', { class: 'tabla__vacia' }, TEXTOS.sinAvisos)]
      : notificaciones.map(itemDeAviso)));
  } catch (error) {
    lista.replaceChildren(crear('li', { class: 'aviso aviso--error' }, mensajeParaUsuario(error)));
  } finally {
    lista.setAttribute('aria-busy', 'false');
  }
}

const sesion = await iniciarPagina({ idModulo: 'inicio', titulo: 'Inicio' });
if (sesion) {
  document.getElementById('saludo').textContent = TEXTOS.saludo(sesion.nombre);
  if (ROLES_CON_AVISOS.includes(sesion.rol)) await mostrarAvisos();
}
