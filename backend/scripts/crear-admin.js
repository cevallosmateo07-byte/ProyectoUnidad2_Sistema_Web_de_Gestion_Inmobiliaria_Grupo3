'use strict';

// Crea el primer administrador con los datos de las variables ADMIN_* (RF-34; registro cerrado).
// Nunca imprime la contraseña ni el hash. Si el usuario ya existe, no cambia nada.

const persona = require('../src/models/persona');
const contrasenas = require('../src/utils/contrasenas');
const db = require('../src/utils/db');
const { validar, esquemas } = require('../src/utils/validacion');
const { ErrorHttp } = require('../src/utils/errores');

async function principal() {
  const entrada = {
    tipo: 'ADMINISTRADOR',
    nombre: process.env.ADMIN_NOMBRE,
    cedula: process.env.ADMIN_CEDULA,
    correo: process.env.ADMIN_CORREO,
    nombre_usuario: process.env.ADMIN_USUARIO,
    contrasena: process.env.ADMIN_CONTRASENA,
  };

  let datos;
  try {
    datos = { ...validar(esquemas.personaNueva, entrada), ...validar(esquemas.credenciales, entrada) };
  } catch (error) {
    if (error instanceof ErrorHttp && error.campos) {
      const variables = {
        nombre: 'ADMIN_NOMBRE', cedula: 'ADMIN_CEDULA', correo: 'ADMIN_CORREO',
        nombre_usuario: 'ADMIN_USUARIO', contrasena: 'ADMIN_CONTRASENA',
      };
      for (const [campo, mensaje] of Object.entries(error.campos)) {
        console.error(`${variables[campo] || campo}: ${mensaje}`);
      }
      return 1;
    }
    throw error;
  }

  if (await persona.existeUsuario(datos.nombre_usuario)) {
    console.log('El administrador ya existe; no se hizo ningún cambio.');
    return 0;
  }

  const contrasenaHash = await contrasenas.generarHash(datos.contrasena);
  await db.transaccion((cliente) => persona.crear(cliente, {
    nombre: datos.nombre,
    cedula: datos.cedula,
    correo: datos.correo,
    telefono: null,
    nombreUsuario: datos.nombre_usuario,
    contrasenaHash,
    rol: 'ADMINISTRADOR',
  }));
  console.log(`Administrador "${datos.nombre_usuario}" creado. Borra ADMIN_CONTRASENA de tu archivo de variables.`);
  return 0;
}

principal()
  .then((codigo) => { process.exitCode = codigo; })
  .catch((error) => {
    const mensaje = error && error.code === '23505'
      ? 'Ya existe una persona con esa cédula o ese usuario.'
      : 'No se pudo crear el administrador. Revisa que la base de datos esté en marcha.';
    console.error(mensaje);
    // Solo el código y el tipo: nunca el mensaje completo, que podría incluir valores.
    console.error(`Causa: ${(error && error.code) || 'sin código'} (${(error && error.name) || 'Error'})`);
    process.exitCode = 1;
  })
  .finally(() => db.cerrar());
