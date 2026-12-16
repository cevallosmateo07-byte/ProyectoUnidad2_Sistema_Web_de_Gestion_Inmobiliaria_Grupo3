# Hito 1 · Verificación de infraestructura, acceso y seguridad (12/12/2026)

Entorno: Windows 11 con WSL 2 y Docker Desktop 29.10.1. Pila local levantada con `docker compose up -d --build` (servicios `web`, `api` y `db`), con la web publicada en `127.0.0.1` en un puerto local. Se usaron solo datos ficticios. Las contraseñas de prueba se generaron al azar y no se registran aquí.

## Servicios (RNF-04, RNF-07)

| Comprobación | Resultado esperado | Resultado obtenido |
|---|---|---|
| `docker compose ps` | `web`, `api` y `db` en marcha; `api` y `db` sanos | Los tres en marcha; `api` y `db` sanos |
| Puertos publicados | Solo `web` (80, en 127.0.0.1); 3000 y 5432 solo internos | `web` en 127.0.0.1 → 80; `api` (3000/tcp) y `db` (5432/tcp) sin publicar |
| Inicialización de una base vacía | `00_base_pruebas.sql`, `05_rol_aplicacion.sh`, `schema.sql` v1.2 y `seed_sintetico.sql` sin errores en PostgreSQL 17 | Los cuatro se ejecutaron; `CREATE ROLE`, `ALTER DATABASE` y `COMMIT` de la semilla; sin errores |
| Reinicio de `db` y `api` | Sin pérdida de datos | 7 personas antes y 7 después |
| Memoria en reposo (`docker stats`) | Dentro de 64/256/384 MB | web 20,3 MiB de 64; api 24,6 MiB de 256; db 25,9 MiB de 384 |

## Base de datos con privilegios mínimos

| Prueba con el rol de la aplicación sobre la base principal | Esperado | Obtenido |
|---|---|---|
| Atributos del rol | No es superusuario, no crea bases ni roles | `rolsuper=f`, `rolcreatedb=f`, `rolcreaterole=f` |
| `DROP TABLE persona` | Rechazado | `must be owner of table persona` |
| `CREATE TABLE …` | Rechazado | `permission denied for schema public` |
| `TRUNCATE persona` | Rechazado | `permission denied for table persona` |
| `ALTER TABLE persona …` | Rechazado | `must be owner of table persona` |
| `COPY … TO PROGRAM` | Rechazado | `permission denied to COPY to or from an external program` |
| `SELECT` sobre `persona` | Permitido | Permitido |
| Variables de base de datos en el contenedor `api` | Sin la contraseña del superusuario | Solo `APP_DB_USER`, `APP_DB_PASSWORD` y `POSTGRES_DB` |

## Pruebas automáticas

`npm test`: 79 pruebas, 79 aprobadas y 0 fallidas (74 iniciales y 5 del sub-paso F). La salida completa está en `pruebas-2026-12-12.txt`.

## Pruebas manuales a través de Nginx

| Prueba | Esperado | Obtenido |
|---|---|---|
| Cabeceras de la pantalla de inicio de sesión | CSP sin scripts en línea ni orígenes externos, `nosniff`, `DENY`, `no-referrer` y `Permissions-Policy` | Las cinco presentes |
| `GET /nginx.conf` | 404: la configuración no se sirve | 404 |
| Ruta de salud desde fuera (`/salud`, `/api/salud`, `/api/SALUD`, `/api/salud/`) | No accesible | 404 o 401 |
| `Cache-Control` en las respuestas de la API | `no-store` | `no-store` |
| `GET /api/usuarios` sin sesión | 401 | 401 |
| `npm run crear-admin` | Crea el administrador; la segunda vez no cambia nada; rechaza una contraseña corta; nunca imprime la contraseña | Se cumple todo |
| Inicio de sesión del administrador | 200 con nombre y rol | 200 |
| Listado de personas | Sin hashes ni contraseñas | Sin hashes |
| Escritura con un `Origin` ajeno | 403 | 403 |
| 6 inicios fallidos, con un `X-Forwarded-For` distinto en cada uno | 5 × 401 y después 429: la IP no se puede falsear | `401 401 401 401 401 429` |
| Inspección de `persona.contrasena_hash` | Hash bcrypt de costo 12 | Prefijo `$2b$12$`, 60 caracteres |
| `npm audit --omit=dev` | Sin vulnerabilidades altas ni críticas | 0 vulnerabilidades |

## Interfaz

| Comprobación | Resultado |
|---|---|
| Contraste de los tokens (fórmula WCAG 2.1) | Las 15 combinaciones cumplen AA: texto 14,76:1; texto secundario 7,56:1; blanco sobre acento 8,39:1; borde de campo 4,83:1; foco 8,39:1; error 6,05:1; éxito 5,40:1; aviso 7,21:1 |
| Menú por rol, con las páginas de este hito | Administrador: Inicio, Usuarios y personas. Propietario: Inicio. Contador: Inicio |
| Menú por rol, con todos los módulos activos | Administrador: todos. Propietario: todos menos Usuarios. Contador: Inicio e Ingresos y egresos |
| Aspecto de PANT-01 en el navegador (título, ayuda, campos con «*», botón «Ingresar») | Revisado por el equipo: `2026-12-12_PANT-01_inicio_sesion.png` |
| Credenciales incorrectas: mensaje genérico y foco visible de 2 px en el campo | Revisado por el equipo: `2026-12-12_PANT-01_error_credenciales.png` |
| Menú del contador en el navegador: solo Inicio; cabecera con nombre, rol y «Cerrar sesión» | Revisado por el equipo: `2026-12-12_menu_contador.png` |
| Menú del administrador y formulario «Registrar persona» | Revisado por el equipo: `2026-12-12_usuarios_y_personas_admin.png` |
| Menú del propietario y recorrido completo solo con teclado | Sin captura en este hito |

## Sub-paso F: límites de inicio de sesión, tamaños de interfaz y Nginx

| Prueba | Esperado | Obtenido |
|---|---|---|
| 10 inicios fallidos contra una cuenta desde 10 IP distintas y después la contraseña correcta desde otra IP | 429 | 429 (prueba automática) |
| Otra cuenta desde la misma IP tras el bloqueo anterior | 200 | 200 (prueba automática) |
| 20 inicios fallidos desde una IP contra 20 usuarios distintos y después un usuario válido | 429; otra IP sigue entrando (200) | 429 y 200 (prueba automática) |
| 25 peticiones de login inválidas (400) desde una IP y después un login correcto | 200: los 400 no consumen intentos | 200 (prueba automática) |
| A través de Nginx: 21 inicios fallidos contra usuarios distintos, cada uno con un `X-Forwarded-For` falso diferente | 20 × 401 y después 429 (Nginx sobrescribe la cabecera) | 20 × 401, 429 |
| Versión de Nginx en el contenedor `web` | 1.30.9 (rama estable vigente) | `nginx version: nginx/1.30.9` |
| Cabeceras de seguridad y CSP tras el cambio de imagen | Presentes | Presentes |
| Altura mínima de botones (incluido el de la cabecera) y campos en el CSS servido | 44 px | 3 reglas con `min-height: 44px` |
