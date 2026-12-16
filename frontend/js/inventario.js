// Vista de inventario (RF-13 a RF-16; API-08). Solo administrador y propietario, y solo propiedades amobladas.
// El valor del equipamiento activo lo calcula el servidor (RF-14); la reposición se registra como egreso (RF-16).

import { api, ErrorApi, mensajeParaUsuario } from './api.js';
import { iniciarPagina, crear } from './sesion.js';
import { RUTAS } from './config.js';
import { moneda, fecha, textoODato, idDeLaUrl, hoyLocal } from './formato.js';
import { todasLasPropiedades, llenarSelector } from './selectores.js';
import { prepararFormulario, mostrarErroresDelServidor, limpiarErrores } from './validacion.js';
import { prepararDialogo, abrirDialogo, marcarEnvio } from './dialogos.js';

const ESTADOS = Object.freeze({
  NUEVO: { texto: 'Nuevo', clase: 'insignia--vigente' },
  BUENO: { texto: 'Bueno', clase: 'insignia--vigente' },
  REGULAR: { texto: 'Regular', clase: 'insignia--por-iniciar' },
  DANADO: { texto: 'Dañado', clase: 'insignia--vencido' },
  DADO_DE_BAJA: { texto: 'Dado de baja', clase: 'insignia--terminado' },
});
const TEXTOS = Object.freeze({
  elegir: 'Elige una propiedad para ver su inventario.',
  falla: 'No se pudo cargar el inventario. Revisa el aviso de arriba o elige la propiedad otra vez.',
  sinAmobladas: 'No hay propiedades amobladas. El inventario solo se lleva en propiedades amobladas.',
  vacio: 'Esta propiedad aún no tiene ítems. Usa «Registrar ítem» para agregar uno.',
  cargando: 'Cargando inventario…',
  valor: (valor) => `Valor del equipamiento activo: ${moneda(valor)} (no incluye los ítems dados de baja).`,
  registrado: (descripcion) => `Ítem registrado: ${descripcion}.`,
  cambiado: (descripcion, estado) => `${descripcion} pasó a ${estado}.`,
  ayudaEstado: 'La fecha del ítem pasa a ser la de hoy.',
  ayudaBaja: 'Un ítem dado de baja ya no cambia de estado y deja de contar en el valor del equipamiento.',
});

/** @type {any} ítem del diálogo de cambio de estado */
let itemEnCambio = null;

const selectorPropiedad = () => /** @type {HTMLSelectElement} */ (document.getElementById('propiedad'));

/** @param {string} estado */
function insignia(estado) {
  const datos = ESTADOS[estado] || { texto: estado, clase: 'insignia--terminado' };
  return crear('span', { class: `insignia ${datos.clase}` }, datos.texto);
}

function mensajeEnTabla(texto) {
  const fila = crear('tr');
  fila.append(crear('td', { colspan: '8', class: 'tabla__vacia' }, texto));
  document.getElementById('cuerpo-tabla').replaceChildren(fila);
}

function filaDeItem(item) {
  const fila = crear('tr');
  const estado = crear('td');
  estado.append(insignia(item.estado));
  const acciones = crear('td', { class: 'tabla__acciones' });
  if (item.estado !== 'DADO_DE_BAJA') {
    const cambiar = crear('button', { type: 'button', class: 'boton boton--secundario' }, 'Cambiar estado');
    cambiar.setAttribute('aria-label', `Cambiar el estado de ${item.descripcion}`);
    cambiar.addEventListener('click', () => abrirCambioDeEstado(item, cambiar));
    acciones.append(cambiar);
  }
  if (item.estado === 'DANADO' || item.estado === 'DADO_DE_BAJA') {
    const parametros = new URLSearchParams({ propiedad: String(item.id_propiedad), tipo: 'REPOSICION' });
    const reponer = crear('a', { href: `${RUTAS.movimientos}?${parametros}` }, 'Registrar reposición');
    reponer.setAttribute('aria-label', `Registrar la reposición de ${item.descripcion} como egreso`);
    acciones.append(reponer);
  }
  fila.append(
    crear('td', {}, item.descripcion),
    crear('td', {}, item.categoria),
    crear('td', { class: 'numero' }, String(item.cantidad)),
    crear('td', { class: 'numero' }, moneda(item.precio_unitario)),
    estado,
    crear('td', {}, fecha(item.fecha)),
    crear('td', {}, textoODato(item.observaciones)),
    acciones,
  );
  return fila;
}

/** Número de la última carga pedida: una respuesta de una carga anterior se descarta. */
let ultimaCarga = 0;

/** Carga el inventario de la propiedad elegida y recuerda la elección en la URL. */
async function cargar() {
  ultimaCarga += 1;
  const esta = ultimaCarga;
  const id = selectorPropiedad().value;
  const valor = document.getElementById('valor-activo');
  const registrar = document.getElementById('registrar-item');
  const tabla = document.getElementById('tabla');
  window.history.replaceState(null, '', id ? `?propiedad=${encodeURIComponent(id)}` : window.location.pathname);
  if (!id) {
    valor.hidden = true;
    registrar.hidden = true;
    mensajeEnTabla(TEXTOS.elegir);
    return;
  }
  tabla.setAttribute('aria-busy', 'true');
  mensajeEnTabla(TEXTOS.cargando);
  try {
    const datos = await api.get(`/inventario?propiedad=${encodeURIComponent(id)}`);
    if (esta !== ultimaCarga) return;
    if (datos.items.length === 0) mensajeEnTabla(TEXTOS.vacio);
    else document.getElementById('cuerpo-tabla').replaceChildren(...datos.items.map(filaDeItem));
    valor.textContent = TEXTOS.valor(datos.valor_activo);
    valor.hidden = false;
    registrar.hidden = false;
    document.getElementById('aviso-pagina').textContent = '';
  } catch (error) {
    if (esta !== ultimaCarga) return;
    valor.hidden = true;
    registrar.hidden = true;
    mensajeEnTabla(TEXTOS.falla);
    document.getElementById('aviso-pagina').textContent = mensajeParaUsuario(error);
  } finally {
    tabla.setAttribute('aria-busy', 'false');
  }
}

/** Tras guardar: mensaje de resultado, recarga y foco en el mensaje. */
async function terminarConMensaje(texto) {
  const aviso = document.getElementById('aviso-resultado');
  aviso.textContent = texto;
  await cargar();
  aviso.focus();
}

function prepararRegistro() {
  const dialogo = /** @type {HTMLDialogElement} */ (document.getElementById('dialogo-item'));
  const formulario = /** @type {HTMLFormElement} */ (document.getElementById('formulario-item'));
  const aviso = document.getElementById('aviso-item');
  const validarTodo = prepararFormulario(formulario);
  prepararDialogo(dialogo);

  const abrir = document.getElementById('registrar-item');
  abrir.addEventListener('click', () => {
    formulario.reset();
    limpiarErrores(formulario);
    aviso.textContent = '';
    formulario.elements.fecha.max = hoyLocal();
    abrirDialogo(dialogo, abrir, formulario.elements.descripcion);
  });

  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    aviso.textContent = '';
    if (!validarTodo()) return;
    const e = formulario.elements;
    const cuerpo = {
      id_propiedad: selectorPropiedad().value,
      descripcion: e.descripcion.value,
      categoria: e.categoria.value,
      cantidad: e.cantidad.value.trim(),
      precio_unitario: e.precio_unitario.value.trim().replace(',', '.'),
      estado: e.estado.value,
    };
    if (e.fecha.value) cuerpo.fecha = e.fecha.value;
    if (e.observaciones.value.trim()) cuerpo.observaciones = e.observaciones.value;
    const boton = document.getElementById('item-guardar');
    boton.disabled = true;
    marcarEnvio(dialogo, true);
    try {
      const { item } = await api.post('/inventario/items', cuerpo);
      dialogo.close();
      await terminarConMensaje(TEXTOS.registrado(item.descripcion));
    } catch (error) {
      aviso.textContent = mensajeParaUsuario(error);
      if (error instanceof ErrorApi && error.estado === 400) mostrarErroresDelServidor(formulario, error.campos);
    } finally {
      boton.disabled = false;
      marcarEnvio(dialogo, false);
    }
  });
}

function abrirCambioDeEstado(item, boton) {
  itemEnCambio = item;
  const dialogo = /** @type {HTMLDialogElement} */ (document.getElementById('dialogo-estado'));
  const formulario = /** @type {HTMLFormElement} */ (document.getElementById('formulario-estado'));
  const resumen = [
    ['Ítem', item.descripcion],
    ['Estado actual', ESTADOS[item.estado]?.texto || item.estado],
    ['Fecha actual', fecha(item.fecha)],
  ];
  document.getElementById('estado-resumen').replaceChildren(...resumen.map(([termino, valor]) => {
    const grupo = crear('div', { class: 'ficha__fila' });
    grupo.append(crear('dt', {}, termino), crear('dd', {}, valor));
    return grupo;
  }));
  formulario.reset();
  limpiarErrores(formulario);
  formulario.elements.estado.value = item.estado;
  formulario.elements.observaciones.value = item.observaciones || '';
  document.getElementById('nuevo-estado-ayuda').textContent = TEXTOS.ayudaEstado;
  document.getElementById('aviso-estado').textContent = '';
  abrirDialogo(dialogo, boton, formulario.elements.estado);
}

function prepararCambioDeEstado() {
  const dialogo = /** @type {HTMLDialogElement} */ (document.getElementById('dialogo-estado'));
  const formulario = /** @type {HTMLFormElement} */ (document.getElementById('formulario-estado'));
  const aviso = document.getElementById('aviso-estado');
  const validarTodo = prepararFormulario(formulario);
  prepararDialogo(dialogo);

  formulario.elements.estado.addEventListener('change', () => {
    const baja = formulario.elements.estado.value === 'DADO_DE_BAJA';
    document.getElementById('nuevo-estado-ayuda').textContent = baja ? TEXTOS.ayudaBaja : TEXTOS.ayudaEstado;
  });

  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    aviso.textContent = '';
    if (!itemEnCambio || !validarTodo()) return;
    const cuerpo = { estado: formulario.elements.estado.value };
    if (formulario.elements.observaciones.value.trim()) cuerpo.observaciones = formulario.elements.observaciones.value;
    const boton = document.getElementById('estado-guardar');
    boton.disabled = true;
    marcarEnvio(dialogo, true);
    try {
      const { item } = await api.patch(`/inventario/items/${encodeURIComponent(itemEnCambio.id_objetos)}/estado`, cuerpo);
      dialogo.close();
      await terminarConMensaje(TEXTOS.cambiado(item.descripcion, ESTADOS[item.estado]?.texto || item.estado));
    } catch (error) {
      aviso.textContent = mensajeParaUsuario(error);
      if (error instanceof ErrorApi && error.estado === 400) mostrarErroresDelServidor(formulario, error.campos);
    } finally {
      boton.disabled = false;
      marcarEnvio(dialogo, false);
    }
  });
}

async function iniciar() {
  const sesion = await iniciarPagina({ idModulo: 'inventario', titulo: 'Inventario', roles: ['ADMINISTRADOR', 'PROPIETARIO'] });
  if (!sesion) return;
  let amobladas;
  try {
    amobladas = (await todasLasPropiedades()).filter((p) => p.amoblada);
  } catch (error) {
    document.getElementById('aviso-pagina').textContent = mensajeParaUsuario(error);
    return;
  }
  const selector = selectorPropiedad();
  llenarSelector(selector, amobladas, 'id_propiedad', (p) => p.nombre, 'Elige una propiedad');
  document.getElementById('zona-inventario').hidden = false;
  if (amobladas.length === 0) {
    selector.disabled = true;
    mensajeEnTabla(TEXTOS.sinAmobladas);
    return;
  }
  prepararRegistro();
  prepararCambioDeEstado();
  selector.addEventListener('change', cargar);
  // Si se llega con ?propiedad= (o hay una sola), se preselecciona.
  const pedida = idDeLaUrl('propiedad');
  if (pedida && amobladas.some((p) => String(p.id_propiedad) === pedida)) selector.value = pedida;
  else if (amobladas.length === 1) selector.value = String(amobladas[0].id_propiedad);
  await cargar();
}

iniciar().catch((error) => {
  document.getElementById('aviso-pagina').textContent = mensajeParaUsuario(error);
});
