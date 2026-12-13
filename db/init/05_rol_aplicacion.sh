#!/bin/sh
# Rol de la aplicación con privilegios mínimos (no es superusuario ni dueño de la base principal).
# - Base principal: solo SELECT, INSERT, UPDATE y DELETE en las tablas y uso de las secuencias.
# - Base de pruebas: dueño, para que npm test pueda recrear el esquema.
# Se ejecuta una sola vez, al inicializar el volumen de datos, antes de schema.sql.

if [ -z "${APP_DB_USER:-}" ] || [ -z "${APP_DB_PASSWORD:-}" ]; then
  echo "Faltan APP_DB_USER o APP_DB_PASSWORD." >&2
  exit 1
fi

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v app_user="$APP_DB_USER" -v app_pass="$APP_DB_PASSWORD" \
  -v admin_user="$POSTGRES_USER" -v base="$POSTGRES_DB" <<'SQL'
CREATE ROLE :"app_user" LOGIN PASSWORD :'app_pass' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;

REVOKE ALL ON DATABASE :"base" FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE :"base" TO :"app_user";
GRANT USAGE ON SCHEMA public TO :"app_user";

-- Las tablas y secuencias que cree el administrador después (schema.sql, migraciones) heredan estos permisos.
ALTER DEFAULT PRIVILEGES FOR ROLE :"admin_user" IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO :"app_user";
ALTER DEFAULT PRIVILEGES FOR ROLE :"admin_user" IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO :"app_user";

ALTER DATABASE inmobiliaria_test OWNER TO :"app_user";
SQL
