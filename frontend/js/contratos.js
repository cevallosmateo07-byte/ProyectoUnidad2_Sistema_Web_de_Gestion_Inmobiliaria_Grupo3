// Lista principal de contratos: solo vigentes (RNF-14). Terminación con confirmación y resumen (RF-10).
// Solo administrador; el servidor vuelve a comprobar el rol y el estado.

import { api, mensajeParaUsuario } from './api.js';
import { iniciarPagina, crear } from './sesion.js';
import { RUTAS } from './config.js';
import { fecha, textoODato, parametroDeLaUrl } from './formato.js';
import { insigniaDeEstado, enlacePdf, NOMBRES_ESTADO } from './contratos-vista.js';

const TEXTOS = Object.freeze({
  vacio: 'No hay contratos vigentes hoy. Usa «Registrar contrato» para crear uno.',
  terminado: (propiedad) => `El contrato de ${propiedad} pasó a Terminado.`,
  registrado: (estado) => `Contrato registrado. Estado: ${estado}.`,
  anteriorTerminado: ' El contrato vigente de la otra modalidad pasó a Terminado y queda en el historial.',
});

let paginaActual = 1;
/** @type {{ contrato: any, boton: HTMLButtonElement } | null} */
let pendiente = null;

function filaDeContrato(contrato) {
  const fila = crear('tr');
  const propiedad = crear('td');
  propiedad.append(crear('a', { href: `${RUTAS.propiedad}?id=${encodeURIComponent(contrato.id_propiedad)}` }, contrato.propiedad));
  const estado = crear('td');
  estado.append(insigniaDeEstado(contrato.estado));
  const acciones = crear('td', { class: 'tabla__acciones' });
  const terminar = crear('button', { type: 'button', class: 'boton boton--secundario' }, 'Terminar');
  terminar.setAttribute('aria-label', `Terminar el contrato de ${contrato.propiedad}`);
  terminar.addEventListener('click', () => abrirDialogo(contrato, terminar));
  acciones.append(enlacePdf(contrato, contrato.propiedad), terminar);
  fila.append(
    propiedad,
    crear('td', {}, contrato.tipo),
    crear('td', {}, textoODato(contrato.parte)),
    crear('td', { class: 'numero' }, fecha(contrato.fecha_inicio)),
    crear('td', { class: 'numero' }, fecha(contrato.fecha_vencimiento)),
    estado,
    acciones,
  );
  return fila;
}

/** Carga una página; la página actual cambia solo si la carga sale bien. */
async function cargar(pagina = paginaActual) {
  const tabla = document.getElementById('tabla');
  const cuerpo = document.getElementById('cuerpo-tabla');
  tabla.setAttribute('aria-busy', 'true');
  try {
    const datos = await api.get(`/contratos?estado=VIGENTE&pagina=${pagina}`);
    if (datos.contratos.length === 0) {
      const fila = crear('tr');
      fila.append(crear('td', { colspan: '7', class: 'tabla__vacia' }, TEXTOS.vacio));
      cuerpo.replaceChildren(fila);
    } else {
      cuerpo.replaceChildren(...datos.contratos.map(filaDeContrato));
    }
    paginaActual = pagina;
    document.getElementById('aviso-pagina').textContent = '';
    document.getElementById('pagina-anterior').hidden = paginaActual <= 1;
    document.getElementById('pagina-siguiente').hidden = !datos.hayMas;
  } finally {
    tabla.setAttribute('aria-busy', 'false');
  }
}

function abrirDialogo(contrato, boton) {
  pendiente = { contrato, boton };
  const filas = [
    ['Propiedad', contrato.propiedad],
    ['Tipo', contrato.tipo],
    ['Inquilino o administrador', textoODato(contrato.parte)],
    ['Vigencia', `${fecha(contrato.fecha_inicio)} al ${fecha(contrato.fecha_vencimiento)}`],
  ];
  document.getElementById('dialogo-resumen').replaceChildren(...filas.map(([termino, valor]) => {
    const grupo = crear('div', { class: 'ficha__fila' });
    grupo.append(crear('dt', {}, termino), crear('dd', {}, valor));
    return grupo;
  }));
  document.getElementById('dialogo-error').textContent = '';
  document.getElementById('confirmar-terminar').disabled = false;
  // showModal: el foco queda dentro del diálogo y Esc lo cierra (comportamiento nativo).
  document.getElementById('dialogo-terminar').showModal();
  document.getElementById('cancelar-terminar').focus();
}

function prepararDialogo() {
  const dialogo = document.getElementById('dialogo-terminar');
  const confirmar = document.getElementById('confirmar-terminar');
  document.getElementById('cancelar-terminar').addEventListener('click', () => dialogo.close());
  dialogo.addEventListener('close', () => {
    // El foco vuelve al botón que abrió el diálogo (o al título si la fila ya no existe).
    const boton = pendiente && pendiente.boton;
    if (boton && boton.isConnected) boton.focus();
    else document.getElementById('contenido').focus();
    pendiente = null;
  });
  confirmar.addEventListener('click', async () => {
    if (!pendiente) return;
    const { contrato } = pendiente;
    confirmar.disabled = true;
    try {
      await api.patch(`/contratos/${encodeURIComponent(contrato.id_contrato)}/terminar`);
    } catch (error) {
      document.getElementById('dialogo-error').textContent = mensajeParaUsuario(error);
      confirmar.disabled = false;
      return;
    }
    dialogo.close();
    document.getElementById('aviso-resultado').textContent = TEXTOS.terminado(contrato.propiedad);
    await cargar().catch(mostrarFalla);
    recuperarFoco();
  });
}

/**
 * Al recargar la lista, la fila del contrato terminado (y su botón con el foco) desaparece.
 * Si el foco se perdió, va al mensaje de resultado si se ve; si no, al título de la lista.
 */
function recuperarFoco() {
  const activo = document.activeElement;
  if (activo && activo !== document.body && activo.isConnected) return;
  const aviso = document.getElementById('aviso-resultado');
  const avisoVisible = aviso.textContent.trim() !== '' && aviso.getClientRects().length > 0;
  (avisoVisible ? aviso : document.getElementById('titulo-contratos')).focus();
}

function mostrarFalla(error) {
  document.getElementById('aviso-pagina').textContent = mensajeParaUsuario(error);
}

/** Mensaje tras registrar (viene del formulario por la URL; solo valores conocidos). */
function mostrarRegistro() {
  const estado = parametroDeLaUrl('registrado');
  if (!estado || !Object.hasOwn(NOMBRES_ESTADO, estado)) return;
  const extra = parametroDeLaUrl('anterior') === '1' ? TEXTOS.anteriorTerminado : '';
  document.getElementById('aviso-resultado').textContent = TEXTOS.registrado(NOMBRES_ESTADO[estado]) + extra;
}

async function iniciar() {
  const sesion = await iniciarPagina({ idModulo: 'contratos', titulo: 'Contratos', roles: ['ADMINISTRADOR'] });
  if (!sesion) return;
  document.getElementById('registrar').hidden = false;
  document.getElementById('zona-lista').hidden = false;
  mostrarRegistro();
  prepararDialogo();
  document.getElementById('pagina-anterior').addEventListener('click', () => {
    cargar(Math.max(1, paginaActual - 1)).catch(mostrarFalla);
  });
  document.getElementById('pagina-siguiente').addEventListener('click', () => {
    cargar(paginaActual + 1).catch(mostrarFalla);
  });
  await cargar().catch(mostrarFalla);
}

iniciar();
