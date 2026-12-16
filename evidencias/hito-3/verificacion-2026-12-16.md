# Hito 3 · Verificación (16/12/2026)

Inventario, ingresos y egresos, y movimientos del mes (RF-13 a RF-20; RNF-02, RNF-03, RNF-13; API-06 a API-09; PANT-05).

**Entorno**
- Pila local con `docker compose`, abierta solo en `http://localhost:8081`.
- Pruebas automáticas contra la base de pruebas `inmobiliaria_test`, con el rol de la aplicación (privilegios mínimos).
- Navegador: Google Chrome controlado por DevTools, en un contexto aislado con cookies propias.

**Datos.** Todos son ficticios:
- La cuenta de administrador «Verificacion Hito Tres» (`verificacion.h3`), creada con `npm run crear-admin`. Su contraseña se generó al azar y no se guarda en ningún archivo.
- Los datos de prueba de `db/seed_sintetico.sql` (Casa Norte, Departamento Centro 2B, Suite Valle, con octubre de 2026 de Casa Norte cerrado).
- Un comprobante PNG de 120 × 60 píxeles, de color liso, generado fuera del repositorio.

## Casos de verificación (pruebas automáticas)

Salida completa: `pruebas-2026-12-16.txt` (239 pruebas, 239 correctas, 0 fallidas, tras corregir los hallazgos de la auditoría de seguridad) y `auditoria-dependencias-2026-12-16.txt` (`found 0 vulnerabilities`).

| Caso | Requisito | Prueba (`backend/test/`) | Resultado |
|---|---|---|---|
| Valor del equipamiento con valores conocidos: 2 × 150,00 + 400,00 = 700,00; 3 × 0,10 = 0,30 | RF-14, RNF-02 | `inventario.test.js` | Correcto |
| «Dado de baja» actualiza fecha y observaciones, sale del valor activo y ya no cambia (422) | RF-15 | `inventario.test.js` | Correcto |
| El contador recibe 403 en el inventario; el propietario B no ve ni escribe en el de A y la base no cambia; propiedad sin amoblar → 422 | RN-01, RN-13 | `inventario.test.js` | Correcto |
| Ingreso por modalidad: canon con fecha y monto (tradicional); reservas, noches e ingreso bruto (temporal); un segundo registro del mes corrige y no duplica | RF-17, RF-18 | `ingresos.test.js` | Correcto |
| Comprobantes PDF, JPG y PNG aceptados por su contenido; ejecutable, HTML, SVG, GIF, vacío, PNG con contenido añadido y JPG cortado rechazados con mensaje, sin fila ni archivo; más de 10 MB → 413 | RF-19, RNF-13 | `egresos.test.js` | Correcto |
| El comprobante solo se abre por la API, con tipo fijo, `nosniff` y CSP; el propietario B recibe 403; una ruta manipulada en la base no se sigue | RNF-01 | `egresos.test.js` | Correcto |
| Mes cerrado de los datos de prueba (octubre de 2026, Casa Norte): ingreso, egreso y cambio de pago responden 409 y la base no cambia | RNF-03 | `movimientos.test.js` | Correcto |
| Totales del mes con valores conocidos (450,00 y 82,70, pendiente 14,50) y 0,10 + 0,20 = 0,30 | RF-20, RNF-02 | `movimientos.test.js` | Correcto |
| Las rutas nuevas sin sesión responden 401 | SECURITY §14 | `autorizacion.test.js` | Correcto |
| Límite de 20 intentos de subida por persona cada 15 minutos (contratos y comprobantes juntos, también los correctos): el 21 recibe 429 antes de leer el archivo y no guarda nada; otra cuenta sigue subiendo | SECURITY §12 | `seguridad.test.js` | Correcto |
| Registro de eventos de seguridad: inicio de sesión fallido con IP, sin contraseña y sin lo escrito si la cuenta no existe; 403 y 429 con persona, ruta e IP, un solo evento por ventana; ante un error de la base no se registra el valor escrito; un fallo del registro no cambia la respuesta | SECURITY §17 | `seguridad.test.js` | Correcto |
| Cookie de sesión con la firma alterada, sin firma o con otro identificador → 401 | SECURITY §14 | `seguridad.test.js` | Correcto |
| Textos con caracteres de control C1, de dirección o de ancho cero → 400 | SECURITY §14 | `validacion.test.js`, `seguridad.test.js` | Correcto |
| De un recurso ajeno no se revela nada: 403 aunque el cuerpo sea inválido o el mes esté cerrado; dos registros simultáneos del primer ingreso del mes dejan un solo reporte; si la base rechaza un egreso, su comprobante se borra | SECURITY §14 y §16 | `egresos.test.js`, `ingresos.test.js`, `inventario.test.js` | Correcto |

## Comprobación en el navegador

| Comprobación | Resultado |
|---|---|
| Inventario de Departamento Centro 2B | 4 ítems de prueba; «Valor del equipamiento activo: $1.530,00» (2 × 380 + 450 + 320; la vajilla dada de baja no cuenta) |
| Registrar ítem con precio «12,555» | Mensaje junto al campo: «Escribe el precio unitario en dólares: 0 o más, con hasta 2 decimales.» |
| Registrar ítem con precio «60,00» | «Ítem registrado: Juego de vajilla nuevo.»; el valor pasa a $1.590,00; el foco va al mensaje |
| Enlace «Registrar reposición» de un ítem dado de baja | Abre «Ingresos y egresos» con la propiedad elegida y el tipo «Reposición de inventario» propuesto |
| Registrar egreso con comprobante PNG | «Egreso de reposición de inventario registrado en diciembre de 2026.»; fila con «Abrir PNG»; totales: egresos $58,40, pendiente $58,40 |
| Abrir el comprobante | Se muestra la imagen en otra pestaña. La política de la API (`default-src 'none'`) bloquea los estilos propios del visor de Chrome: la imagen sale en la esquina, sin centrar. No se relaja la política |
| «Marcar pagado» | «El egreso de reposición de inventario quedó pagado.»; pendiente $0,00 |
| Casa Norte, octubre de 2026 | «Mes cerrado: solo consulta.»; sin botones de registro ni acciones; ingresos $450,00 y egresos $59,55 |
| Ingreso de Suite Valle (renta temporal) con 20 + 15 noches en diciembre | Error del servidor junto al campo: «Las noches ocupadas y libres suman más que los días del mes (31).» |
| El mismo ingreso con 20 + 11 noches | «Ingreso de diciembre de 2026 registrado.»; el botón pasa a «Corregir ingreso» |
| Consola del navegador | Solo el 400 provocado a propósito; ya no aparece el 404 de `/favicon.ico` |

## Capturas de pantalla (16/12/2026)

Tomadas por el equipo en `http://localhost:8081` con la cuenta «Administradora Demo» y solo datos ficticios.

**Para el RV**

| Captura | Qué muestra |
|---|---|
| `2026-12-16_inventario.png` | Inventario de Departamento Centro 2B: 5 ítems, uno dado de baja con «Registrar reposición»; «Valor del equipamiento activo: $1.590,00» (2 × 380 + 60 + 450 + 320; el ítem dado de baja no cuenta) |
| `2026-12-16_egreso_comprobante.png` | Casa Norte, diciembre de 2026: «Egreso de luz registrado en diciembre de 2026.»; egreso de $30,00 pendiente, con «Abrir PDF» y «Marcar pagado» |
| `2026-12-16_comprobante_abierto.png` | El comprobante de ese egreso abierto en otra pestaña. Es un PDF ficticio que dice «Contrato de prueba – datos ficticios»: se usó como comprobante de la luz solo para probar la subida y la apertura |
| `2026-12-16_mes_cerrado.png` | Casa Norte, octubre de 2026: «Mes cerrado: solo consulta.», sin botones de registro ni acciones; ingresos $450,00, egresos $59,55 ($38,40 + $21,15), pendiente $0,00 |

**Para el RVAL (los tres escenarios)**

| Escenario | Captura | Resultado |
|---|---|---|
| 1. Registrar una propiedad | `2026-12-16_RVAL1_propiedad_registrada.png` | «Propiedad guardada.»; detalle de «Local Prueba Sur» (casa, 100,00 m², $800,00, 2010, tradicional, amoblada, de Propietario Demo) |
| 2. Registrar un contrato y ver su aviso | `2026-12-16_RVAL2_contrato_aviso.png` | En «Inicio», «Avisos de vencimiento» incluye «Local Prueba Sur: contrato de arrendamiento que vence en 4 días (20/12/2026).» |
| 3. Registrar movimientos y ver los totales | `2026-12-16_RVAL3_movimientos_totales.png` | Casa Norte, diciembre de 2026: ingreso de $450,00 (cobrado) y egreso de luz de $30,00 (pendiente); «Ingresos: $450,00 · Egresos: $30,00 (pendiente de pago: $30,00)». Es la misma pantalla que `2026-12-16_egreso_comprobante.png` |

**Observación de las capturas:** en el inventario, la columna «Fecha» parte el año en dos líneas («10/01/202» y «6»). Es un defecto de presentación sin efecto en los datos; queda pendiente de corregir.

## Pendiente de comprobación manual (el equipo)

- Uso solo con teclado y con lector de pantalla en las dos pantallas nuevas.
- Apertura de comprobantes JPG y PNG en otros navegadores (Firefox, Edge).
- Opinión del cliente en el RVAL.
