// Ingresos y egresos del mes (PANT-05; RF-16 a RF-20; RNF-02, RNF-03, RNF-13). Los totales los suma el servidor;
// en un mes cerrado la vista queda en solo consulta (el servidor responde 409 a toda escritura).

import { api, ErrorApi, mensajeParaUsuario } from './api.js';
import { iniciarPagina, crear } from './sesion.js';
import { moneda, fecha, idDeLaUrl, parametroDeLaUrl, hoyLocal } from './formato.js';
import { todasLasPropiedades, llenarSelector } from './selectores.js';
import { prepararFormulario, mostrarErroresDelServidor, mostrarError, limpiarErrores } from './validacion.js';
import { prepararDialogo, abrirDialogo, marcarEnvio } from './dialogos.js';

const TAMANO_MAXIMO = 10 * 1024 * 1024;
const TIPOS_EGRESO = Object.freeze({
  LUZ: 'Luz',
  AGUA: 'Agua',
  TELEFONO: 'Teléfono',
  INTERNET: 'Internet',
  ALICUOTA: 'Alícuota',
  MANTENIMIENTO: 'Mantenimiento',
  REPARACION: 'Reparación',
  REPOSICION: 'Reposición de inventario',
  ADMINISTRACION: 'Administración',
});
const MES_LARGO = new Intl.DateTimeFormat('es-EC', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const TEXTOS = Object.freeze({
  elegir: 'Elige una propiedad y un mes.',
  falla: 'No se pudieron cargar los movimientos. Revisa el aviso de arriba o vuelve a elegir la propiedad o el mes.',
  cargando: 'Cargando movimientos…',
  vacio: 'No hay ingresos ni egresos en este mes.',
  totales: (t) => `Ingresos: ${moneda(t.ingresos)} · Egresos: ${moneda(t.egresos)} (pendiente de pago: ${moneda(t.egresos_pendientes)})`,
  leyenda: (propiedad, mes) => `Ingresos y egresos de ${propiedad} en ${mes}`,
  ingresoGuardado: (corregido, mes) => (corregido ? `Ingreso de ${mes} corregido.` : `Ingreso de ${mes} registrado.`),
  egresoGuardado: (tipo, mes) => `Egreso de ${tipo.toLowerCase()} registrado en ${mes}.`,
  pago: (tipo, estado) => `El egreso de ${tipo.toLowerCase()} quedó ${estado === 'PAGADO' ? 'pagado' : 'pendiente de pago'}.`,
  modalidad: {
    TRADICIONAL: 'Renta tradicional: registra el canon cobrado y su fecha de cobro.',
    TEMPORAL: 'Renta temporal: registra las reservas, las noches y el ingreso bruto del mes.',
  },
  corrige: ' Este mes ya tiene un ingreso: al guardar, se corrige.',
  noComprobante: 'El comprobante debe ser PDF, JPG o PNG. Elige otro archivo.',
  grande: 'El comprobante supera 10 MB. Elige un archivo más liviano.',
  fechas: 'La fecha de vencimiento no puede ser anterior a la de emisión.',
});

/** @type {any} respuesta de GET /api/reportes del mes mostrado */
let actual = null;
/** Tipo de egreso pedido por la URL (por ejemplo, la reposición desde el inventario); se usa una vez. */
let tipoInicial = null;

const elemento = (id) => document.getElementById(id);

/** AAAA-MM → { anio, mes } o null. @param {string} valor */
function partesDelMes(valor) {
  const coincide = /^(\d{4})-(\d{2})$/.exec(valor || '');
  if (!coincide) return null;
  const anio = Number(coincide[1]);
  const mes = Number(coincide[2]);
  return mes >= 1 && mes <= 12 ? { anio, mes } : null;
}

const mesLegible = (anio, mes) => MES_LARGO.format(Date.UTC(anio, mes - 1, 1));
const mesDeFecha = (iso) => iso.slice(0, 7);

function insignia(texto, clase) {
  return crear('span', { class: `insignia ${clase}` }, texto);
}

function mensajeEnTabla(texto) {
  const fila = crear('tr');
  fila.append(crear('td', { colspan: '7', class: 'tabla__vacia' }, texto));
  elemento('cuerpo-tabla').replaceChildren(fila);
}

function filaDelIngreso(ingreso, modalidad) {
  const fila = crear('tr');
  const estado = crear('td');
  estado.append(insignia(modalidad === 'TRADICIONAL' ? 'Cobrado' : 'Registrado', 'insignia--vigente'));
  const detalle = modalidad === 'TEMPORAL'
    ? `Ingreso bruto (${ingreso.reservas} reservas; ${ingreso.noches_ocupadas} noches ocupadas y ${ingreso.noches_libres} libres)`
    : 'Ingreso: canon cobrado';
  fila.append(
    crear('td', {}, fecha(ingreso.fecha)),
    crear('td', {}, detalle),
    crear('td', { class: 'numero' }, moneda(ingreso.ingreso)),
    estado,
    crear('td', {}, '—'),
    crear('td', {}, '—'),
    crear('td', {}, ''),
  );
  return fila;
}

function enlaceComprobante(egreso) {
  if (!egreso.tiene_comprobante) return crear('span', {}, '—');
  const formato = egreso.formato || 'archivo';
  const enlace = crear('a', {
    href: `/api/egresos/${encodeURIComponent(egreso.id_servicio)}/comprobante`,
    target: '_blank',
    rel: 'noopener',
  }, `Abrir ${formato}`);
  const tipo = TIPOS_EGRESO[egreso.tipo] || egreso.tipo;
  enlace.setAttribute('aria-label', `Abrir el comprobante de ${tipo.toLowerCase()} del ${fecha(egreso.fecha_emision)} (${formato}, se abre en otra pestaña)`);
  return enlace;
}

function filaDeEgreso(egreso, cerrado) {
  const tipo = TIPOS_EGRESO[egreso.tipo] || egreso.tipo;
  const fila = crear('tr');
  const estado = crear('td');
  const pagado = egreso.estado_pago === 'PAGADO';
  estado.append(insignia(pagado ? 'Pagado' : 'Pendiente', pagado ? 'insignia--vigente' : 'insignia--por-iniciar'));
  const comprobante = crear('td');
  comprobante.append(enlaceComprobante(egreso));
  const acciones = crear('td', { class: 'tabla__acciones' });
  if (!cerrado) {
    const nuevo = pagado ? 'PENDIENTE' : 'PAGADO';
    const boton = crear('button', { type: 'button', class: 'boton boton--secundario' },
      pagado ? 'Marcar pendiente' : 'Marcar pagado');
    boton.setAttribute('aria-label', `${pagado ? 'Marcar como pendiente' : 'Marcar como pagado'} el egreso de ${tipo.toLowerCase()} del ${fecha(egreso.fecha_emision)}`);
    boton.addEventListener('click', () => cambiarPago(egreso, nuevo, boton));
    acciones.append(boton);
  }
  fila.append(
    crear('td', {}, fecha(egreso.fecha_emision)),
    crear('td', {}, tipo),
    crear('td', { class: 'numero' }, moneda(egreso.monto)),
    estado,
    crear('td', {}, fecha(egreso.fecha_vencimiento)),
    comprobante,
    acciones,
  );
  return fila;
}

function ocultarMes() {
  actual = null;
  elemento('acciones-mes').hidden = true;
  elemento('aviso-cerrado').hidden = true;
  elemento('totales').hidden = true;
}

/** Número de la última carga pedida: una respuesta de una carga anterior se descarta. */
let ultimaCarga = 0;

/** Carga los movimientos de la propiedad y el mes elegidos, y los recuerda en la URL. */
async function cargar() {
  ultimaCarga += 1;
  const esta = ultimaCarga;
  const id = elemento('propiedad').value;
  const valorMes = elemento('mes').value;
  const partes = partesDelMes(valorMes);
  const parametros = new URLSearchParams();
  if (id) parametros.set('propiedad', id);
  if (partes) parametros.set('mes', valorMes);
  window.history.replaceState(null, '', parametros.size ? `?${parametros}` : window.location.pathname);
  if (!id || !partes) {
    ocultarMes();
    mensajeEnTabla(TEXTOS.elegir);
    return;
  }
  const tabla = elemento('tabla');
  tabla.setAttribute('aria-busy', 'true');
  mensajeEnTabla(TEXTOS.cargando);
  try {
    const datos = await api.get(`/reportes?propiedad=${encodeURIComponent(id)}&mes=${partes.mes}&anio=${partes.anio}`);
    if (esta !== ultimaCarga) return;
    actual = datos;
    const filas = [];
    if (datos.ingreso) filas.push(filaDelIngreso(datos.ingreso, datos.propiedad.modalidad));
    filas.push(...datos.egresos.map((e) => filaDeEgreso(e, datos.cerrado)));
    if (filas.length === 0) mensajeEnTabla(TEXTOS.vacio);
    else elemento('cuerpo-tabla').replaceChildren(...filas);
    elemento('leyenda-tabla').textContent = TEXTOS.leyenda(datos.propiedad.nombre, mesLegible(datos.anio, datos.mes));
    elemento('totales').textContent = TEXTOS.totales(datos.totales);
    elemento('totales').hidden = false;
    elemento('aviso-cerrado').hidden = !datos.cerrado;
    elemento('acciones-mes').hidden = false;
    elemento('registrar-ingreso').hidden = datos.cerrado;
    elemento('registrar-egreso').hidden = datos.cerrado;
    elemento('registrar-ingreso').textContent = datos.ingreso ? 'Corregir ingreso' : 'Registrar ingreso';
    elemento('aviso-pagina').textContent = '';
  } catch (error) {
    if (esta !== ultimaCarga) return;
    ocultarMes();
    mensajeEnTabla(TEXTOS.falla);
    elemento('aviso-pagina').textContent = mensajeParaUsuario(error);
  } finally {
    tabla.setAttribute('aria-busy', 'false');
  }
}

/** Tras guardar: muestra el mes del movimiento, recarga y lleva el foco al mensaje de resultado. */
async function terminarConMensaje(texto, mesDelMovimiento) {
  if (mesDelMovimiento) elemento('mes').value = mesDelMovimiento;
  const aviso = elemento('aviso-resultado');
  aviso.textContent = texto;
  await cargar();
  aviso.focus();
}

async function cambiarPago(egreso, estado, boton) {
  boton.disabled = true;
  elemento('aviso-resultado').textContent = '';
  try {
    await api.patch(`/egresos/${encodeURIComponent(egreso.id_servicio)}/pago`, { estado_pago: estado });
    await terminarConMensaje(TEXTOS.pago(TIPOS_EGRESO[egreso.tipo] || egreso.tipo, estado));
  } catch (error) {
    elemento('aviso-pagina').textContent = mensajeParaUsuario(error);
    if (boton.isConnected) boton.disabled = false;
    // Un 409 significa que el mes se cerró mientras tanto: se recarga para mostrarlo.
    if (error instanceof ErrorApi && error.estado === 409) await cargar();
  }
}

/** Fecha por defecto dentro del mes mostrado: hoy si es el mes actual; si no, vacía. */
function fechaPorDefecto() {
  const hoy = hoyLocal();
  return actual && mesDeFecha(hoy) === elemento('mes').value ? hoy : '';
}

/** Cambia el texto de una etiqueta sin tocar su marca de obligatorio. */
function cambiarEtiqueta(id, texto) {
  elemento(id).firstChild.textContent = `${texto} `;
}

function prepararIngreso() {
  const dialogo = /** @type {HTMLDialogElement} */ (elemento('dialogo-ingreso'));
  const formulario = /** @type {HTMLFormElement} */ (elemento('formulario-ingreso'));
  const aviso = elemento('aviso-ingreso');
  const validarTodo = prepararFormulario(formulario);
  prepararDialogo(dialogo);

  const abrir = elemento('registrar-ingreso');
  abrir.addEventListener('click', () => {
    if (!actual) return;
    const { modalidad } = actual.propiedad;
    const temporal = modalidad === 'TEMPORAL';
    const existente = actual.ingreso;
    formulario.reset();
    limpiarErrores(formulario);
    aviso.textContent = '';
    elemento('ingreso-titulo').textContent = existente ? 'Corregir ingreso' : 'Registrar ingreso';
    elemento('ingreso-modalidad').textContent = TEXTOS.modalidad[modalidad] + (existente ? TEXTOS.corrige : '');
    elemento('grupo-temporal').hidden = !temporal;
    for (const campo of elemento('grupo-temporal').querySelectorAll('input')) campo.disabled = !temporal;
    cambiarEtiqueta('ingreso-fecha-etiqueta', temporal ? 'Fecha de registro' : 'Fecha de cobro');
    cambiarEtiqueta('ingreso-monto-etiqueta', temporal ? 'Ingreso bruto del mes (USD)' : 'Canon cobrado (USD)');
    const monto = formulario.elements.ingreso;
    if (temporal) delete monto.dataset.mayorQue;
    else monto.dataset.mayorQue = '0';
    monto.dataset.mensaje = temporal
      ? 'Escribe el ingreso bruto en dólares: 0 o más, con hasta 2 decimales.'
      : 'Escribe el canon cobrado en dólares: mayor que 0, con hasta 2 decimales.';
    formulario.elements.fecha.max = hoyLocal();
    formulario.elements.fecha.value = existente ? existente.fecha : fechaPorDefecto();
    if (existente) {
      monto.value = existente.ingreso;
      if (temporal) {
        formulario.elements.reservas.value = String(existente.reservas ?? '');
        formulario.elements.noches_ocupadas.value = String(existente.noches_ocupadas ?? '');
        formulario.elements.noches_libres.value = String(existente.noches_libres ?? '');
      }
    }
    abrirDialogo(dialogo, abrir, formulario.elements.fecha);
  });

  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    aviso.textContent = '';
    if (!actual || !validarTodo()) return;
    const e = formulario.elements;
    const cuerpo = {
      id_propiedad: String(actual.propiedad.id_propiedad),
      fecha: e.fecha.value,
      ingreso: e.ingreso.value.trim().replace(',', '.'),
    };
    if (actual.propiedad.modalidad === 'TEMPORAL') {
      for (const nombre of ['reservas', 'noches_ocupadas', 'noches_libres']) cuerpo[nombre] = e[nombre].value.trim();
    }
    const boton = elemento('ingreso-guardar');
    boton.disabled = true;
    marcarEnvio(dialogo, true);
    try {
      const { reporte, corregido } = await api.post('/ingresos', cuerpo);
      dialogo.close();
      const mes = mesDeFecha(reporte.fecha);
      const partes = partesDelMes(mes);
      await terminarConMensaje(TEXTOS.ingresoGuardado(corregido, mesLegible(partes.anio, partes.mes)), mes);
    } catch (error) {
      aviso.textContent = mensajeParaUsuario(error);
      if (error instanceof ErrorApi && error.estado === 400) mostrarErroresDelServidor(formulario, error.campos);
      // Un 409 significa que el mes está cerrado: la vista de fondo pasa a solo consulta.
      if (error instanceof ErrorApi && error.estado === 409) await cargar();
    } finally {
      boton.disabled = false;
      marcarEnvio(dialogo, false);
    }
  });
}

/** Revisa el comprobante en el navegador (tipo declarado y tamaño). El servidor revisa el contenido. */
function revisarArchivo(campo) {
  const archivo = campo.files && campo.files[0];
  if (!archivo) return true;
  const pareceValido = ['application/pdf', 'image/jpeg', 'image/png'].includes(archivo.type)
    || /\.(pdf|jpe?g|png)$/i.test(archivo.name);
  if (!pareceValido) {
    mostrarError(campo, TEXTOS.noComprobante);
    return false;
  }
  if (archivo.size > TAMANO_MAXIMO) {
    mostrarError(campo, TEXTOS.grande);
    return false;
  }
  return true;
}

function revisarFechas(formulario) {
  const { fecha_emision: emision, fecha_vencimiento: vencimiento } = formulario.elements;
  if (emision.value && vencimiento.value && vencimiento.value < emision.value) {
    mostrarError(vencimiento, TEXTOS.fechas);
    return false;
  }
  return true;
}

function prepararEgreso() {
  const dialogo = /** @type {HTMLDialogElement} */ (elemento('dialogo-egreso'));
  const formulario = /** @type {HTMLFormElement} */ (elemento('formulario-egreso'));
  const aviso = elemento('aviso-egreso');
  const validarTodo = prepararFormulario(formulario);
  prepararDialogo(dialogo);
  formulario.elements.archivo.addEventListener('change', () => revisarArchivo(formulario.elements.archivo));
  formulario.elements.fecha_vencimiento.addEventListener('blur', () => revisarFechas(formulario));

  const abrir = elemento('registrar-egreso');
  abrir.addEventListener('click', () => {
    if (!actual) return;
    formulario.reset();
    limpiarErrores(formulario);
    aviso.textContent = '';
    if (tipoInicial) {
      formulario.elements.tipo.value = tipoInicial;
      tipoInicial = null;
    }
    formulario.elements.fecha_emision.value = fechaPorDefecto();
    abrirDialogo(dialogo, abrir, formulario.elements.tipo);
  });

  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    aviso.textContent = '';
    const camposBien = validarTodo();
    const extrasBien = revisarArchivo(formulario.elements.archivo) && revisarFechas(formulario);
    if (!actual || !camposBien || !extrasBien) return;
    const e = formulario.elements;
    const datos = new FormData();
    datos.append('id_propiedad', String(actual.propiedad.id_propiedad));
    datos.append('tipo', e.tipo.value);
    datos.append('monto', e.monto.value.trim().replace(',', '.'));
    datos.append('fecha_emision', e.fecha_emision.value);
    datos.append('fecha_vencimiento', e.fecha_vencimiento.value);
    datos.append('estado_pago', e.estado_pago.value);
    datos.append('archivo', e.archivo.files[0]);
    const boton = elemento('egreso-guardar');
    boton.disabled = true;
    marcarEnvio(dialogo, true);
    try {
      const { egreso } = await api.post('/egresos', datos);
      dialogo.close();
      const mes = mesDeFecha(egreso.fecha_emision);
      const partes = partesDelMes(mes);
      await terminarConMensaje(
        TEXTOS.egresoGuardado(TIPOS_EGRESO[egreso.tipo] || egreso.tipo, mesLegible(partes.anio, partes.mes)), mes,
      );
    } catch (error) {
      aviso.textContent = mensajeParaUsuario(error);
      if (error instanceof ErrorApi && [400, 413].includes(error.estado)) {
        mostrarErroresDelServidor(formulario, error.estado === 413 ? { archivo: error.message } : error.campos);
      }
      if (error instanceof ErrorApi && error.estado === 409) await cargar();
    } finally {
      boton.disabled = false;
      marcarEnvio(dialogo, false);
    }
  });
}

async function iniciar() {
  const sesion = await iniciarPagina({ idModulo: 'movimientos', titulo: 'Ingresos y egresos' });
  if (!sesion) return;
  let propiedades;
  try {
    propiedades = await todasLasPropiedades();
  } catch (error) {
    elemento('aviso-pagina').textContent = mensajeParaUsuario(error);
    return;
  }
  const selector = /** @type {HTMLSelectElement} */ (elemento('propiedad'));
  llenarSelector(selector, propiedades, 'id_propiedad', (p) => p.nombre, 'Elige una propiedad');
  elemento('zona-movimientos').hidden = false;

  const pedida = idDeLaUrl('propiedad');
  if (pedida && propiedades.some((p) => String(p.id_propiedad) === pedida)) selector.value = pedida;
  else if (propiedades.length === 1) selector.value = String(propiedades[0].id_propiedad);
  const mesPedido = parametroDeLaUrl('mes');
  elemento('mes').value = partesDelMes(mesPedido) ? mesPedido : mesDeFecha(hoyLocal());
  const tipoPedido = parametroDeLaUrl('tipo');
  if (tipoPedido && Object.hasOwn(TIPOS_EGRESO, tipoPedido)) tipoInicial = tipoPedido;

  prepararIngreso();
  prepararEgreso();
  selector.addEventListener('change', cargar);
  elemento('mes').addEventListener('change', cargar);
  await cargar();
}

iniciar().catch((error) => {
  document.getElementById('aviso-pagina').textContent = mensajeParaUsuario(error);
});
