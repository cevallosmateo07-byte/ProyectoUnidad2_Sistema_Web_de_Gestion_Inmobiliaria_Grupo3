// Detalle de una propiedad (RF-02). El servidor responde 403 si es ajena y 404 si no existe.

import { api, mensajeParaUsuario } from './api.js';
import { iniciarPagina, crear } from './sesion.js';
import { NOMBRES_MODALIDAD, RUTAS } from './config.js';
import { moneda, metros, siNo, textoODato, idDeLaUrl, parametroDeLaUrl, fecha } from './formato.js';
import { insigniaDeEstado, enlacePdf } from './contratos-vista.js';

const TEXTOS = Object.freeze({
  sinId: 'No se indicó qué propiedad abrir. Elige una del listado.',
  guardada: 'Propiedad guardada.',
  sinContratos: 'Esta propiedad todavía no tiene contratos.',
  sinModalidades: 'Sin historial: se arma con los contratos de la propiedad.',
});

function filaVacia(columnas, texto) {
  const fila = crear('tr');
  fila.append(crear('td', { colspan: String(columnas), class: 'tabla__vacia' }, texto));
  return fila;
}

/** Celda con el enlace al PDF protegido del contrato (RF-12). */
function celdaArchivo(contrato) {
  const celda = crear('td');
  celda.append(enlacePdf(contrato, `${contrato.tipo.toLowerCase()} del ${fecha(contrato.fecha_inicio)}`));
  return celda;
}

function pintarContratos(contratos) {
  const cuerpo = document.getElementById('cuerpo-contratos');
  if (contratos.length === 0) {
    cuerpo.replaceChildren(filaVacia(6, TEXTOS.sinContratos));
    return;
  }
  cuerpo.replaceChildren(...contratos.map((contrato) => {
    const fila = crear('tr');
    const estado = crear('td');
    estado.append(insigniaDeEstado(contrato.estado));
    fila.append(
      crear('td', {}, contrato.tipo),
      crear('td', {}, textoODato(contrato.parte)),
      crear('td', { class: 'numero' }, fecha(contrato.fecha_inicio)),
      crear('td', { class: 'numero' }, fecha(contrato.fecha_vencimiento)),
      estado,
      celdaArchivo(contrato),
    );
    return fila;
  }));
}

function pintarModalidades(modalidades) {
  const cuerpo = document.getElementById('cuerpo-modalidades');
  if (modalidades.length === 0) {
    cuerpo.replaceChildren(filaVacia(3, TEXTOS.sinModalidades));
    return;
  }
  cuerpo.replaceChildren(...modalidades.map((periodo) => {
    const fila = crear('tr');
    fila.append(
      crear('td', {}, NOMBRES_MODALIDAD[periodo.modalidad] || periodo.modalidad),
      crear('td', { class: 'numero' }, fecha(periodo.desde)),
      crear('td', { class: 'numero' }, fecha(periodo.hasta)),
    );
    return fila;
  }));
}

function pintarFicha(propiedad) {
  const filas = [
    ['Tipo', propiedad.tipo],
    ['Ubicación', propiedad.ubicacion],
    ['Metros cuadrados', metros(propiedad.metros_cuadrados)],
    ['Costo total', moneda(propiedad.costo_total)],
    ['Año de adquisición', String(propiedad.anio_adquisicion)],
    ['Modalidad de renta', NOMBRES_MODALIDAD[propiedad.modalidad] || propiedad.modalidad],
    ['Amoblada', siNo(propiedad.amoblada)],
    ['Propietario', propiedad.propietario],
    ['Características', textoODato(propiedad.caracteristicas)],
  ];
  const elementos = [];
  for (const [termino, valor] of filas) {
    const grupo = crear('div', { class: 'ficha__fila' });
    grupo.append(crear('dt', {}, termino), crear('dd', {}, valor));
    elementos.push(grupo);
  }
  document.getElementById('ficha').replaceChildren(...elementos);
}

async function iniciar() {
  const sesion = await iniciarPagina({ idModulo: 'propiedades', titulo: 'Detalle de la propiedad', roles: ['ADMINISTRADOR', 'PROPIETARIO'] });
  if (!sesion) return;
  const aviso = document.getElementById('aviso-pagina');
  const id = idDeLaUrl();
  if (!id) {
    aviso.textContent = TEXTOS.sinId;
    return;
  }

  let propiedad;
  let contratos;
  let modalidades;
  try {
    ({ propiedad, contratos, modalidades } = await api.get(`/propiedades/${id}`));
  } catch (error) {
    aviso.textContent = mensajeParaUsuario(error);
    return;
  }

  document.title = `${propiedad.nombre} · ${document.title}`;
  document.getElementById('titulo').textContent = propiedad.nombre;
  document.getElementById('editar').href = `${RUTAS.propiedadFormulario}?id=${encodeURIComponent(propiedad.id_propiedad)}`;
  pintarFicha(propiedad);
  pintarContratos(contratos);
  if (sesion.rol === 'ADMINISTRADOR') {
    const registrar = document.getElementById('registrar-contrato');
    registrar.href = `${RUTAS.contratoFormulario}?propiedad=${encodeURIComponent(propiedad.id_propiedad)}`;
    registrar.hidden = false;
  }
  pintarModalidades(modalidades);
  document.getElementById('zona-detalle').hidden = false;
  if (parametroDeLaUrl('guardada') === '1') {
    document.getElementById('aviso-resultado').textContent = TEXTOS.guardada;
  }
}

iniciar();
