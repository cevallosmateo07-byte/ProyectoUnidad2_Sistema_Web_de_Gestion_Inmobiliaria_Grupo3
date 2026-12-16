# Hito 2 · Verificación de propiedades, contratos y PDF protegido (12/12/2026)

Entorno: Windows 11 con WSL 2 y Docker Desktop. Pila local levantada con `docker compose up -d --build` (servicios `web`, `api` y `db`) y la web publicada en `127.0.0.1`, en un puerto local. Se usaron solo datos ficticios. El correo de aviso funcionó en modo de registro interno, porque no hay una cuenta SMTP configurada.

## Servicios (RNF-04, RNF-07)

| Comprobación | Resultado esperado | Resultado obtenido |
|---|---|---|
| `docker compose ps` | `web`, `api` y `db` en marcha; `api` y `db` sanos | Los tres en marcha; `api` y `db` sanos |
| `nginx -t` con la configuración nueva | Sin errores | `configuration file /etc/nginx/nginx.conf test is successful` |
| Arranque de la API | Registra el modo del correo | `"correo":"registro"` (sin SMTP configurado) |
| Memoria en reposo (`docker stats`) | Dentro de 64/256/384 MB | web 19,3 MiB de 64; api 24,3 MiB de 256; db 54,5 MiB de 384 |
| `npm audit --omit=dev` (con multer 2.5.0 y nodemailer 10.6.6) | Sin vulnerabilidades altas ni críticas | 0 vulnerabilidades |

## Pruebas automáticas

`npm test`: 165 pruebas, 165 aprobadas y 0 fallidas. La salida completa está en `pruebas-2026-12-12.txt`. Cubren:

| Área | Qué se prueba |
|---|---|
| Propiedades (API-02; RF-01 a RF-04) | Registro y edición; el propietario solo ve y edita lo suyo (403 si la propiedad es ajena, 404 si no existe); solo el administrador cambia el dueño; el contador recibe nombres e identificadores solamente |
| Modalidad e historial (RF-05) | El cambio de modalidad queda en el historial; los periodos seguidos de la misma modalidad se agrupan |
| Estado del contrato | Cálculo por fechas, igual en el servidor y en la base; límites de inicio y de vencimiento; reloj fijo a las 20:00 y a las 00:30 de Ecuador el día del vencimiento |
| Contratos (API-03; RF-07 a RF-10; UC-09) | Arrendamiento y administración; tipo según la modalidad (422); superposición (422); cambio de modalidad que termina el contrato anterior (5a); terminar solo un contrato Vigente o Por iniciar; campos que el cliente no puede fijar se ignoran |
| Archivo del contrato (RNF-01, RNF-06, RNF-13) | HTML, SVG, ejecutable renombrado, solo cabecera o vacío → 400; nombre hostil → se guarda con un nombre nuevo; más de 10 MB → 413; 10 MB exactos → se acepta; formulario cortado, demasiados campos o un campo demasiado largo → 400 sin detalles; el rol se comprueba antes de leer el archivo |
| Consistencia | Cinco registros simultáneos que se superponen → exactamente uno prospera; un fallo de la base antes de confirmar no deja archivos sueltos; un fallo después de confirmar no borra el archivo del contrato guardado |
| PDF protegido (API-04; RF-12) | Sin sesión → 401; contador y otro propietario → 403; dueño y administrador lo abren con tipo fijo, `nosniff`, nombre genérico y `no-store`; ruta manipulada en la base o archivo ausente → 404 sin detalles |
| Avisos (RF-11) | Ventana de 7 días por rol; el correo sale solo para el arrendamiento que vence justo en 7 días y una sola vez; si el envío falla, se reintenta; el asunto no admite cabeceras inyectadas; el destinatario sale enmascarado en los registros |

## Pruebas manuales a través de Nginx

| Prueba | Esperado | Obtenido |
|---|---|---|
| Cuerpo de 10,5 MB a `POST /api/contratos` | Nginx lo deja pasar (11 MB); la API responde | 403 de la API (petición sin sesión ni `Origin`) |
| Cuerpo de 12 MB a `POST /api/contratos` | 413 de Nginx | 413 |
| Cuerpo de 2 MB a `POST /api/usuarios` | 413: el límite de 1 MB sigue en el resto de la API | 413 |
| `GET /api/contratos/1/pdf` sin sesión | 401 | 401 |
| `GET /api/propiedades`, `/api/contratos` y `/api/notificaciones` sin sesión | 401 | 401 en las tres |
| `Cache-Control` en la respuesta del PDF | `no-store` | `no-store` |
| Páginas nuevas (`propiedades`, `propiedad`, `propiedad-formulario`, `contratos`, `contrato-formulario`) | 200 | 200 en las cinco |

## Tiempos de respuesta (RNF-02)

Medidos con `npm run medir` (500 propiedades y 1500 contratos sintéticos). Las 11 operaciones cumplen la meta de p95. El resultado está en `tiempos-api-2026-12-12.md`.

## Pendiente de comprobación manual

| Comprobación | Estado |
|---|---|
| El PDF se abre dentro de Chrome (`inline`) como administrador y como propietario | No verificado |
| El PDF sigue disponible después de `docker compose restart` | No verificado |
| Envío por SMTP real del aviso de vencimiento | No verificado: no hay cuenta SMTP |
| Aspecto de PANT-02, PANT-03, la lista de contratos, el detalle de la propiedad y los avisos de Inicio | Pendiente de capturas del equipo |
| Recorrido solo con teclado: diálogos (Esc, foco atrapado y devuelto) y formularios | No verificado |
