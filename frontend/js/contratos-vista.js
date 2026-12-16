// Piezas de vista compartidas para contratos: nombres de estado e insignia (siempre con texto).

import { crear } from './sesion.js';

export const NOMBRES_ESTADO = Object.freeze({
  POR_INICIAR: 'Por iniciar',
  VIGENTE: 'Vigente',
  VENCIDO: 'Vencido',
  TERMINADO: 'Terminado',
});

const CLASES_ESTADO = Object.freeze({
  POR_INICIAR: 'insignia--por-iniciar',
  VIGENTE: 'insignia--vigente',
  VENCIDO: 'insignia--vencido',
  TERMINADO: 'insignia--terminado',
});

/** @param {string} estado */
export function insigniaDeEstado(estado) {
  return crear('span', { class: `insignia ${CLASES_ESTADO[estado] || 'insignia--terminado'}` }, NOMBRES_ESTADO[estado] || estado);
}

/**
 * Enlace al PDF protegido (API-04). El servidor comprueba sesión, rol y propiedad; se abre en otra pestaña.
 * @param {{ id_contrato: number }} contrato
 * @param {string} descripcion para el nombre accesible, por ejemplo el nombre de la propiedad
 */
export function enlacePdf(contrato, descripcion) {
  const enlace = crear('a', {
    href: `/api/contratos/${encodeURIComponent(contrato.id_contrato)}/pdf`,
    target: '_blank',
    rel: 'noopener',
  }, 'Abrir PDF');
  enlace.setAttribute('aria-label', `Abrir el PDF del contrato de ${descripcion} (se abre en otra pestaña)`);
  return enlace;
}
