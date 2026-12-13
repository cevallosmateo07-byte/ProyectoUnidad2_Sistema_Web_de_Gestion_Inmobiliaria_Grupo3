// Ayudas de formulario (comodidad del usuario; la validación que manda es la del servidor).
// Errores junto a cada campo, enlazados con aria-describedby y anunciados con aria-live.

/** @param {HTMLInputElement | HTMLSelectElement} campo */
function elementoError(campo) {
  return document.getElementById(`${campo.id}-error`);
}

/**
 * @param {HTMLInputElement | HTMLSelectElement} campo
 * @param {string} mensaje
 */
export function mostrarError(campo, mensaje) {
  const error = elementoError(campo);
  if (error) error.textContent = mensaje;
  campo.setAttribute('aria-invalid', 'true');
}

/** @param {HTMLInputElement | HTMLSelectElement} campo */
export function limpiarError(campo) {
  const error = elementoError(campo);
  if (error) error.textContent = '';
  campo.removeAttribute('aria-invalid');
}

/**
 * Valida un campo con sus reglas declaradas en el HTML (required, minlength, pattern) y un mensaje propio.
 * @param {HTMLInputElement | HTMLSelectElement} campo
 * @returns {boolean}
 */
export function validarCampo(campo) {
  if (campo.disabled || campo.closest('[hidden]')) {
    limpiarError(campo);
    return true;
  }
  if (campo.checkValidity()) {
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
  const campos = () => Array.from(formulario.querySelectorAll('input, select'));
  for (const campo of campos()) {
    campo.addEventListener('blur', () => validarCampo(campo));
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
    const campo = formulario.elements.namedItem(nombre);
    if (campo instanceof HTMLInputElement || campo instanceof HTMLSelectElement) {
      mostrarError(campo, mensaje);
      if (!primero) primero = campo;
    }
  }
  if (primero) primero.focus();
}
