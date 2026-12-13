# Licencias de dependencias y recursos

El código del proyecto se distribuye bajo la licencia Apache 2.0 (`LICENSE`).

## Dependencias directas del backend (`backend/package.json`)

| Paquete | Versión | Licencia | Uso |
|---|---|---|---|
| express | 5.3.0 | MIT | Servidor HTTP y rutas de la API |
| express-session | 1.19.0 | MIT | Sesión con cookie |
| memorystore | 1.6.8 | MIT | Almacén de sesiones en memoria |
| express-rate-limit | 8.7.6 | MIT | Límite de intentos de inicio de sesión y de peticiones |
| pg | 8.23.1 | MIT | Conexión con PostgreSQL |
| bcryptjs | 3.0.3 | BSD-3-Clause | Hash de contraseñas |
| helmet | 9.0.0 | MIT | Cabeceras de seguridad HTTP |

## Dependencias transitivas

`backend/package-lock.json` fija 95 paquetes en total (directos y transitivos): 84 con licencia MIT, 2 con BSD-3-Clause (`bcryptjs`, `qs`) y 9 con ISC (`inherits`, `lru-cache`, `once`, `pg-int8`, `pseudomap`, `setprototypeof`, `split2`, `wrappy`, `yallist`). Todas son licencias permisivas, compatibles con Apache 2.0.

## Imágenes de contenedor

| Imagen | Uso | Licencia del software principal |
|---|---|---|
| `node:24` | Servicio `api` | Node.js: MIT |
| `postgres:17` | Servicio `db` | PostgreSQL License |
| `nginx:1.30.9` | Servicio `web` | Nginx: BSD-2-Clause |

## Frontend

Sin dependencias, librerías, fuentes ni recursos de terceros: HTML, CSS y JavaScript propios y la fuente del sistema.
