// Diálogos modales nativos (<dialog>): abrir con el foco dentro, cerrar con «Cancelar» o Esc, y devolver el foco
// al control que los abrió (o al contenido principal si ese control ya no existe).

/** @type {WeakMap<HTMLDialogElement, HTMLElement | null>} */
const abridores = new WeakMap();

/**
 * Conecta los botones `[data-cerrar]` y la devolución del foco. Se llama una vez por diálogo.
 * @param {HTMLDialogElement} dialogo
 */
export function prepararDialogo(dialogo) {
  for (const boton of dialogo.querySelectorAll('[data-cerrar]')) {
    boton.addEventListener('click', () => dialogo.close());
  }
  // Mientras se envía, Esc no cierra el diálogo: la respuesta (y su error, si lo hay) se ve dentro de él.
  dialogo.addEventListener('cancel', (evento) => {
    if (dialogo.dataset.enviando === 'true') evento.preventDefault();
  });
  dialogo.addEventListener('close', () => {
    const abridor = abridores.get(dialogo);
    if (abridor && abridor.isConnected) abridor.focus();
    else document.getElementById('contenido')?.focus();
    abridores.delete(dialogo);
  });
}

/**
 * @param {HTMLDialogElement} dialogo
 * @param {HTMLElement | null} abridor control al que vuelve el foco
 * @param {HTMLElement} [primero] control que recibe el foco al abrir
 */
export function abrirDialogo(dialogo, abridor, primero) {
  abridores.set(dialogo, abridor);
  dialogo.showModal();
  if (primero) primero.focus();
}

/**
 * Marca el diálogo como «enviando»: desactiva «Cancelar» y Esc hasta que llegue la respuesta.
 * @param {HTMLDialogElement} dialogo
 * @param {boolean} valor
 */
export function marcarEnvio(dialogo, valor) {
  dialogo.dataset.enviando = String(valor);
  for (const boton of dialogo.querySelectorAll('[data-cerrar]')) boton.disabled = valor;
}
