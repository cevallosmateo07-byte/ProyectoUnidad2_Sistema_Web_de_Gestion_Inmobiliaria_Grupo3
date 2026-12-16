// Listado de propiedades (RF-02): el administrador ve todas; el propietario, solo las suyas (lo filtra el servidor).

import { api, mensajeParaUsuario } from './api.js';
import { iniciarPagina, crear } from './sesion.js';
import { NOMBRES_MODALIDAD, RUTAS } from './config.js';
import { siNo } from './formato.js';

const TEXTOS = Object.freeze({
  vacioAdministrador: 'Todavía no hay propiedades. Usa «Registrar propiedad» para crear la primera.',
  vacioPropietario: 'Todavía no tienes propiedades registradas. Usa «Registrar propiedad» para crear la primera.',
});

let paginaActual = 1;
let esAdministrador = false;

function filaDePropiedad(propiedad) {
  const fila = crear('tr');
  const celdaNombre = crear('td');
  celdaNombre.append(crear('a', { href: `${RUTAS.propiedad}?id=${encodeURIComponent(propiedad.id_propiedad)}` }, propiedad.nombre));
  fila.append(
    celdaNombre,
    crear('td', {}, propiedad.tipo),
    crear('td', {}, propiedad.ubicacion),
    crear('td', {}, NOMBRES_MODALIDAD[propiedad.modalidad] || propiedad.modalidad),
    crear('td', {}, siNo(propiedad.amoblada)),
  );
  if (esAdministrador) fila.append(crear('td', {}, propiedad.propietario));
  return fila;
}

/** Carga una página; la página actual cambia solo si la carga sale bien. */
async function cargar(pagina = paginaActual) {
  const tabla = document.getElementById('tabla');
  const cuerpo = document.getElementById('cuerpo-tabla');
  tabla.setAttribute('aria-busy', 'true');
  try {
    const datos = await api.get(`/propiedades?pagina=${pagina}`);
    if (datos.propiedades.length === 0) {
      const fila = crear('tr');
      const texto = esAdministrador ? TEXTOS.vacioAdministrador : TEXTOS.vacioPropietario;
      fila.append(crear('td', { colspan: esAdministrador ? '6' : '5', class: 'tabla__vacia' }, texto));
      cuerpo.replaceChildren(fila);
    } else {
      cuerpo.replaceChildren(...datos.propiedades.map(filaDePropiedad));
    }
    paginaActual = pagina;
    document.getElementById('aviso-pagina').textContent = '';
    document.getElementById('pagina-anterior').hidden = paginaActual <= 1;
    document.getElementById('pagina-siguiente').hidden = !datos.hayMas;
  } finally {
    tabla.setAttribute('aria-busy', 'false');
  }
}

function mostrarFalla(error) {
  document.getElementById('aviso-pagina').textContent = mensajeParaUsuario(error);
}

async function iniciar() {
  const sesion = await iniciarPagina({ idModulo: 'propiedades', titulo: 'Propiedades', roles: ['ADMINISTRADOR', 'PROPIETARIO'] });
  if (!sesion) return;
  esAdministrador = sesion.rol === 'ADMINISTRADOR';
  for (const elemento of document.querySelectorAll('[data-solo-admin]')) elemento.hidden = !esAdministrador;
  document.getElementById('registrar').hidden = false;
  document.getElementById('zona-lista').hidden = false;

  document.getElementById('pagina-anterior').addEventListener('click', () => {
    cargar(Math.max(1, paginaActual - 1)).catch(mostrarFalla);
  });
  document.getElementById('pagina-siguiente').addEventListener('click', () => {
    cargar(paginaActual + 1).catch(mostrarFalla);
  });
  await cargar().catch(mostrarFalla);
}

iniciar();
