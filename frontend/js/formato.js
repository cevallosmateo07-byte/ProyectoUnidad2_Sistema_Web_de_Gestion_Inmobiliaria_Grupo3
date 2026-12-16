// Formato de datos para mostrar (es-EC) y lectura segura de parámetros de la URL.

const MONEDA = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' });
const DECIMAL = new Intl.NumberFormat('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SIN_DATO = '—';

/** @param {string | number | null | undefined} valor importe que llega como texto NUMERIC */
export function moneda(valor) {
  if (valor === null || valor === undefined || valor === '') return SIN_DATO;
  const numero = Number(valor);
  return Number.isFinite(numero) ? MONEDA.format(numero) : SIN_DATO;
}

/** @param {string | number | null | undefined} valor */
export function metros(valor) {
  if (valor === null || valor === undefined || valor === '') return SIN_DATO;
  const numero = Number(valor);
  return Number.isFinite(numero) ? `${DECIMAL.format(numero)} m²` : SIN_DATO;
}

/** @param {boolean} valor */
export const siNo = (valor) => (valor ? 'Sí' : 'No');

/** @param {string | null | undefined} texto */
export const textoODato = (texto) => (texto === null || texto === undefined || texto === '' ? SIN_DATO : texto);

/**
 * Fecha AAAA-MM-DD a dd/mm/aaaa, sin pasar por Date (evita desfases de zona horaria).
 * @param {string | null | undefined} iso
 */
export function fecha(iso) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return SIN_DATO;
  const [anio, mes, dia] = iso.slice(0, 10).split('-');
  return `${dia}/${mes}/${anio}`;
}

/**
 * Identificador numérico de un parámetro de la URL, o null si falta o no es válido.
 * @param {string} nombre
 */
export function idDeLaUrl(nombre = 'id') {
  const valor = new URLSearchParams(window.location.search).get(nombre);
  return valor !== null && /^[1-9]\d{0,9}$/.test(valor) ? valor : null;
}

/** @param {string} nombre */
export function parametroDeLaUrl(nombre) {
  return new URLSearchParams(window.location.search).get(nombre);
}

/** Fecha de hoy del equipo del usuario como AAAA-MM-DD (solo para valores por defecto; el servidor decide). */
export function hoyLocal() {
  const ahora = new Date();
  const dos = (n) => String(n).padStart(2, '0');
  return `${ahora.getFullYear()}-${dos(ahora.getMonth() + 1)}-${dos(ahora.getDate())}`;
}
