-- Base de pruebas separada para npm test. Se crea una sola vez, al inicializar el volumen de datos.
-- Las pruebas recrean su contenido con db/schema.sql; nunca usan la base de desarrollo.
CREATE DATABASE inmobiliaria_test;
