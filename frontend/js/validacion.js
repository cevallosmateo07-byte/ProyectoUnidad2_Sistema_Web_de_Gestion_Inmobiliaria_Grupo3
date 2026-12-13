// Ayudas de formulario (comodidad del usuario; la validación que manda es la del servidor).
// Errores junto a cada campo, enlazados con aria-describedby y anunciados con aria-live.

/** @typedef {HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement} Campo */

const SELECTOR_CAMPOS = 'input, select, textarea';

/** El error vive en `#<id>-error`, o en el indicado por `data-error` (grupos de radio). @param {Campo} campo */
function elementoError(campo) {
  return document.getElementById(campo.dataset.error || `${campo.id}-error`);
}

/**
 * Regla propia `data-mayor-que`: el número escrito (coma o punto decimal) debe superar ese valor.
 * @param {Campo} campo
 */
function cumpleMayorQue(campo) {
  if (campo.dataset.mayorQue === undefined || campo.value.trim() === '') return true;
  return Number(campo.value.trim().replace(',', '.')) > Number(campo.dataset.mayorQue);
}

/**
 * @param {Campo} campo
 * @param {string} mensaje
 */
export function mostrarError(campo, mensaje) {
  const error = elementoError(campo);
  if (error) error.textContent = mensaje;
  campo.setAttribute('aria-invalid', 'true');
}

/** @param {Campo} campo */
export function limpiarError(campo) {
  const error = elementoError(campo);
  if (error) error.textContent = '';
  campo.removeAttribute('aria-invalid');
}

/**
 * Valida un campo con sus reglas declaradas en el HTML (required, minlength, pattern) y un mensaje propio.
 * @param {Campo} campo
 * @returns {boolean}
 */
export function validarCampo(campo) {
  if (campo.disabled || campo.closest('[hidden]')) {
    limpiarError(campo);
    return true;
  }
  if (campo.checkValidity() && cumpleMayorQue(campo)) {
    limpiarError(campo);
    return true;
  }
  mostrarError(campo, campo.dataset.mensaje || 'Revisa este campo.');
  return false;
}

/**
 * Activa la validación al salir de cada campo (RNF-11) y devuelve una función que valida todo el formulario.
 * @param {HTMLFormElement} formulario
 */
export function prepararFormulario(formulario) {
  formulario.noValidate = true;
  const campos = () => Array.from(formulario.querySelectorAll(SELECTOR_CAMPOS));
  for (const campo of campos()) {
    campo.addEventListener('blur', () => validarCampo(campo));
    campo.addEventListener('change', () => {
      if (campo.getAttribute('aria-invalid') === 'true') validarCampo(campo);
    });
    campo.addEventListener('input', () => {
      if (campo.getAttribute('aria-invalid') === 'true') validarCampo(campo);
    });
  }
  return function validarTodo() {
    let primero = null;
    for (const campo of campos()) {
      if (!validarCampo(campo) && !primero) primero = campo;
    }
    if (primero) primero.focus();
    return primero === null;
  };
}

/**
 * Muestra los errores por campo que devuelve el servidor.
 * @param {HTMLFormElement} formulario
 * @param {Record<string, string>} campos
 */
export function mostrarErroresDelServidor(formulario, campos) {
  let primero = null;
  for (const [nombre, mensaje] of Object.entries(campos || {})) {
    let campo = formulario.elements.namedItem(nombre);
    if (campo instanceof RadioNodeList) campo = campo[0];
    if (campo instanceof HTMLInputElement || campo instanceof HTMLSelectElement || campo instanceof HTMLTextAreaElement) {
      mostrarError(campo, mensaje);
      if (!primero) primero = campo;
    }
  }
  if (primero) primero.focus();
}

/**
 * Quita los errores de todos los campos de un formulario.
 * @param {HTMLFormElement} formulario
 */
export function limpiarErrores(formulario) {
  for (const campo of formulario.querySelectorAll(SELECTOR_CAMPOS)) limpiarError(campo);
}
