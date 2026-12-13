# Hito 2 · Verificación en el navegador (13/12/2026)

Completa la verificación del 12/12/2026 (`verificacion-2026-12-12.md`) con las comprobaciones que necesitaban sesión y datos. Este documento reemplaza su tabla «Pendiente de comprobación manual».

**Entorno**
- Pila local con `docker compose`, abierta solo en `http://localhost:8081`.
- Google Chrome controlado con chrome-devtools-mcp. Cada rol usó un contexto aislado, con cookies propias.

**Datos.** Todos son ficticios y se crearon en la base de desarrollo para esta prueba:
- Administradora Demo, creada con `npm run crear-admin`.
- Propietario Demo, Contadora Demo e Inquilino Demo (`inquilino.demo@ejemplo.com`), creados desde «Usuarios y personas».
- La propiedad «Departamento Demo Norte», registrada en PANT-02.
- Un contrato de arrendamiento registrado en PANT-03: del 21/12/2025 al 20/12/2026, que vence a 7 días.
- Un PDF de una página, generado fuera del repositorio, con el texto «documento ficticio de demostración».

Las contraseñas se generaron al azar y no se guardan en ningún archivo.

**Capturas**
- Se tomaron directamente de Chrome, sin editar.
- Ninguna lleva metadatos: solo tienen los bloques `IHDR`, `IDAT` e `IEND`. Se comprobó leyendo los bloques de cada PNG.

## Acceso

| Comprobación | Método | Resultado |
|---|---|---|
| Causa del 403 al iniciar sesión | `docker compose logs api` y lista de orígenes de la API | El navegador estaba en `127.0.0.1:8081` y la API solo acepta `localhost:8081`: el registro muestra «Escritura rechazada por origen». No es un fallo del código y no se cambió nada |
| Inicio de sesión por `http://localhost:8081` | Chrome | Correcto con los tres roles de demostración |

## PDF del contrato (API-04; RF-12, RNF-01, RNF-06)

| Comprobación | Método | Resultado | Evidencia |
|---|---|---|---|
| El administrador abre el PDF desde «Contratos vigentes» | Chrome: enlace «Abrir PDF», pestaña nueva | Se abre **dentro** del visor de Chrome (`inline`) aunque la API envía `Content-Security-Policy: default-src 'none'`; no hace falta pasar a descarga | `2026-12-13_pdf_administrador.png` |
| Cabeceras de la respuesta | `fetch` desde la página con sesión | 200; `application/pdf`; `inline; filename="contrato-1.pdf"`; `nosniff`; `no-store`; 859 bytes que empiezan con `%PDF-1.4` | — |
| El propietario lo abre desde el detalle de su propiedad | Chrome, contexto propio | Se abre dentro del visor | `2026-12-13_propiedad_detalle_propietario.png`, `2026-12-13_pdf_propietario.png` |
| La contadora intenta abrirlo con la URL directa | Chrome, contexto propio | 403 `{"error":"No tienes permiso para esta acción."}`, sin contenido del PDF. Su menú solo muestra «Inicio» | `2026-12-13_inicio_contador.png`, `2026-12-13_pdf_contador_denegado.png` |
| Archivo guardado en el volumen | `sha256sum` dentro de `api` | Nombre UUID (`contratos/<uuid>.pdf`), permisos `rw-r-----`, mismo SHA-256 que el archivo subido | — |
| Después de `docker compose restart` | Chrome | La sesión anterior da 401 (las sesiones viven en memoria). Tras volver a entrar, el mismo PDF se abre igual | `2026-12-13_pdf_tras_reinicio.png` |
| Registro de accesos | `docker compose logs api` | «PDF de contrato abierto» con el id del contrato y de quien lo abrió | — |

## Propiedad y contrato (PANT-02, PANT-03)

| Comprobación | Resultado | Evidencia |
|---|---|---|
| Registro de la propiedad para el propietario de demostración | «Propiedad guardada.»; la ficha muestra datos generales, propietario y modalidad tradicional | `2026-12-13_PANT-02_formulario.png` |
| Registro del contrato con su PDF | «Contrato registrado. Estado: Vigente.»; la lista muestra la insignia «Vigente» y el enlace al PDF | `2026-12-13_PANT-03_formulario.png`, `2026-12-13_contratos_vigentes.png` |
| Historial de modalidades | Tradicional, del 21/12/2025 al 20/12/2026 | `2026-12-13_propiedad_detalle_propietario.png` |

## Avisos de vencimiento (RF-11)

| Comprobación | Resultado | Evidencia |
|---|---|---|
| Inicio del administrador | «Departamento Demo Norte: contrato de arrendamiento que vence en 7 días (20/12/2026).» | `2026-12-13_avisos_inicio_admin.png` |
| Inicio del propietario | El mismo aviso | `2026-12-13_avisos_inicio_propietario.png` |
| Inicio de la contadora | Sin bloque de avisos | `2026-12-13_inicio_contador.png` |
| Correo en el registro interno | 30 s después del reinicio: «Correo (registro interno, sin SMTP)», destinatario enmascarado `i***@ejemplo.com`, asunto «Su contrato de arrendamiento vence el 20/12/2026», y «Aviso de vencimiento enviado» | `2026-12-13_correo_registro.txt` |

## Solo con teclado

Se usó Tab, Mayús+Tab, flechas, Enter y Esc, sin ratón. Un registro de `focusin` anotó el orden del foco y el estilo de cada control.

| Comprobación | Resultado | Evidencia |
|---|---|---|
| Orden del foco en PANT-02 | Saltar al contenido → cabecera → menú → Nombre → Tipo → Ubicación → Metros → Costo → Año → Propietario → Modalidad → Amoblada → Características → Guardar → Cancelar. Contorno sólido de 2 px en todos | — |
| Botones de opción de la modalidad | Las flechas cambian entre Tradicional y Temporal | — |
| Envío vacío de PANT-02 con Enter | 7 errores, cada uno junto a su campo; el foco va al primero (Nombre) | `2026-12-13_PANT-02_errores_teclado.png` |
| Orden del foco en PANT-03 | Propiedad → Tipo → tres fechas (con sus partes) → Inquilino → Registrar inquilino → Canon → Garantía → Archivo → Guardar. Sin tipo elegido, los campos de cada tipo están ocultos y el foco los salta. Con las flechas en «Tipo» aparece solo «Datos de arrendamiento» | — |
| Diálogo «Registrar inquilino» | Enter lo abre como modal con el foco en «Nombre completo». Tab recorre solo sus controles y nunca la página de detrás (el navegador incluye su barra en el ciclo, como en todo `<dialog>` nativo). Esc lo cierra y el foco vuelve a «Registrar inquilino» | `2026-12-13_PANT-03_dialogo_inquilino_teclado.png` |
| Envío vacío de PANT-03 con Enter | 8 errores junto a su campo; el foco va a «Propiedad» | `2026-12-13_PANT-03_errores_teclado.png` |
| Diálogo «¿Terminar este contrato?» | Enter lo abre como modal con el foco en «Cancelar». Tab no sale del diálogo. Esc lo cierra sin terminar nada y el foco vuelve al botón de la fila | `2026-12-13_dialogo_terminar.png` |
| Confirmar la terminación con teclado | Mayús+Tab hasta «Terminar contrato» y Enter. El aviso dice «pasó a Terminado», la lista queda vacía y la ficha muestra el contrato como «Terminado», con su PDF | `2026-12-13_contrato_terminado.png`, `2026-12-13_propiedad_contrato_terminado.png` |
| Foco después de confirmar la terminación (primera prueba) | **Falla:** el foco quedaba en `BODY`, porque el botón de la fila desaparece al recargar la lista | — |
| Foco después de confirmar la terminación (tras la corrección) | Repetido solo con teclado, con un contrato de demostración nuevo (n.º 2, del 01/12/2026 al 30/11/2027): Tab hasta «Terminar», Enter, Mayús+Tab hasta «Terminar contrato» y Enter. El foco queda en el mensaje «El contrato de Departamento Demo Norte pasó a Terminado.», con contorno sólido de 2 px, y el siguiente Tab va a «Registrar contrato» | `2026-12-13_foco_tras_terminar.png` |
| Consola del navegador | En las tres últimas pantallas del administrador (contratos, detalle de la propiedad), sin errores ni avisos. En el resto solo aparecieron los 401 y 403 esperados (página de inicio sin sesión, intento de la contadora) y el 404 del favicon | — |

## Hallazgos

1. **Foco perdido tras terminar un contrato (accesibilidad, bajo). Corregido.** En `frontend/js/contratos.js`, `dialogo.close()` devolvía el foco al botón de la fila mientras todavía existía. Después, `cargar()` redibujaba la tabla, el botón desaparecía y el foco caía en `BODY`. Ahora, tras recargar la lista, si el foco se perdió va al mensaje de resultado cuando se ve y, si no, al título «Contratos vigentes». Los dos tienen `tabindex="-1"` en `frontend/paginas/contratos.html`. El camino del mensaje se comprobó con teclado. El del título solo se revisó en el código, porque al terminar siempre se muestra el mensaje.
2. **`/favicon.ico` responde 404** en cada página. No afecta al uso; viene del Hito 1 y queda para el Hito 3.

## No verificado

| Comprobación | Motivo |
|---|---|
| Envío por SMTP real | No hay cuenta SMTP; solo se comprobó el registro interno |
| PDF en otros navegadores (Firefox, Edge, Safari) | Solo se probó Chrome |
| Lector de pantalla | No se probó con NVDA ni con otro lector |
| Memoria y tiempos en la VM de 1 GB | Solo se probó el equipo local |
