// Constantes públicas del frontend (nada secreto: todo lo de esta carpeta es visible).

export const NOMBRE_PRODUCTO = 'Gestión Inmobiliaria · Grupo 3';

export const RUTAS = Object.freeze({
  acceso: '/',
  inicio: '/paginas/inicio.html',
  usuarios: '/paginas/usuarios.html',
  propiedades: '/paginas/propiedades.html',
  propiedad: '/paginas/propiedad.html',
  propiedadFormulario: '/paginas/propiedad-formulario.html',
  contratos: '/paginas/contratos.html',
  contratoFormulario: '/paginas/contrato-formulario.html',
  inventario: '/paginas/inventario.html',
  movimientos: '/paginas/movimientos.html',
});

export const NOMBRES_MODALIDAD = Object.freeze({
  TRADICIONAL: 'Tradicional',
  TEMPORAL: 'Temporal',
});

export const NOMBRES_ROL = Object.freeze({
  ADMINISTRADOR: 'Administrador',
  PROPIETARIO: 'Propietario',
  CONTADOR: 'Contador',
});
