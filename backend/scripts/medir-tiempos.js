'use strict';

// Medición de tiempos de la API con datos de prueba (RNF-08, RNF-09). Fuera de `npm test`: los tiempos no
// hacen fallar las pruebas. Corre solo contra la base de pruebas (la recrea) con datos sintéticos y escribe
// un informe en Markdown por la salida estándar. Uso: npm run medir > informe.md

const { performance } = require('node:perf_hooks');
const {
  prepararBase, crearUsuario, crearPersona, iniciarServidor, Cliente, db, pdfDePrueba,
} = require('../test/ayudantes/entorno');
const fecha = require('../src/utils/fecha');

// 20 × 11 operaciones + preparación quedan bajo el límite general de 300 peticiones por minuto (no se toca).
const REPETICIONES = 20;
const PROPIEDADES = 500;
const CONTRATOS = 1500;
const PROPIETARIOS = 10;
const META_DIRECTA_MS = 500; // RNF-08
const META_LISTADO_MS = 1000; // RNF-09

/** Percentil sobre una lista ordenada (método del rango más cercano). */
function percentil(ordenados, p) {
  return ordenados[Math.min(ordenados.length - 1, Math.ceil((p / 100) * ordenados.length) - 1)];
}

async function cronometrar(operacion) {
  const tiempos = [];
  for (let i = 0; i < REPETICIONES; i += 1) {
    const inicio = performance.now();
    const r = await operacion(i);
    tiempos.push(performance.now() - inicio);
    if (r.estado >= 400) throw new Error(`La operación respondió ${r.estado}`);
  }
  tiempos.sort((a, b) => a - b);
  return { p50: percentil(tiempos, 50), p95: percentil(tiempos, 95), max: tiempos[tiempos.length - 1] };
}

async function cargarDatos() {
  const propietarios = [];
  for (let i = 1; i <= PROPIETARIOS; i += 1) propietarios.push(await crearUsuario('PROPIETARIO', `propietario.${i}`));
  await crearUsuario('ADMINISTRADOR', 'admin.medicion');
  const inquilino = await crearPersona('INQUILINO', 'Inquilino Medicion', 'inquilino.medicion@ejemplo.com');

  await db.consultar(
    `INSERT INTO propiedades (nombre, ubicacion, costo_total, metros_cuadrados, amoblada, anio_adquisicion,
                              modalidad, id_tipo_propiedad, id_propietario)
     SELECT 'Propiedad ' || g, 'Calle Ficticia ' || g, 50000 + g, 40 + (g % 100), g % 2 = 0, 2000 + (g % 25),
            'TRADICIONAL', 1 + (g % 3), ($1::int[])[1 + (g % $2)]
       FROM generate_series(1, $3) AS g`,
    [propietarios, PROPIETARIOS, PROPIEDADES],
  );
  // Tres contratos por propiedad en años distintos (uno vigente en la fecha fija de la medición).
  await db.consultar(
    `INSERT INTO contratos (fecha_firma, fecha_inicio, fecha_vencimiento, garantia, canon_mensual, estado,
                            archivo_pdf, id_propiedad, id_tipo_contrato, id_inquilino)
     SELECT DATE '2024-01-01' + ((g % 3) * 365), DATE '2024-01-01' + ((g % 3) * 365),
            DATE '2024-12-30' + ((g % 3) * 365), 450, 450, 'VIGENTE', 'contratos/sin-archivo.pdf',
            p.id_propiedad, (SELECT id_tipo_contrato FROM tipo_contrato WHERE nombre = 'Arrendamiento'), $1
       FROM generate_series(0, $2 - 1) AS g
       JOIN propiedades p ON p.id_propiedad = (SELECT MIN(id_propiedad) FROM propiedades) + (g % $3)`,
    [inquilino, CONTRATOS, PROPIEDADES],
  );
  await db.consultar('ANALYZE');
  return { inquilino };
}

async function principal() {
  await prepararBase({ conSemilla: false });
  const fechaMedicion = fecha.hoyISO(); // fecha real de Ecuador, antes de fijar el reloj de los datos
  fecha.fijarReloj(() => new Date('2026-06-15T15:00:00Z'));
  const { inquilino } = await cargarDatos();
  const servidor = await iniciarServidor();
  const admin = new Cliente(servidor.url);
  const propietario = new Cliente(servidor.url);
  await admin.entrar('admin.medicion');
  await propietario.entrar('propietario.1');

  const { rows } = await db.consultar(
    'SELECT MIN(id_propiedad) AS primera FROM propiedades WHERE id_propietario = (SELECT id_persona FROM persona WHERE nombre_usuario = $1)',
    ['propietario.1'],
  );
  const idPropia = rows[0].primera;
  const nuevaPropiedad = (i) => ({
    nombre: `Medicion ${i}`, id_tipo_propiedad: 1, ubicacion: 'Calle Medicion 1', metros_cuadrados: '50',
    costo_total: '1000', anio_adquisicion: 2020, modalidad: 'TRADICIONAL',
  });

  // Propiedades vacías para medir el registro de contratos con su PDF (sin choques de fechas).
  const destinos = [];
  for (let i = 0; i < REPETICIONES; i += 1) {
    const r = await propietario.pedir('POST', '/api/propiedades', nuevaPropiedad(`contrato ${i}`));
    destinos.push(r.datos.propiedad.id_propiedad);
  }
  const contratosNuevos = [];

  const operaciones = [
    ['RNF-09', 'GET /api/propiedades (administrador, página de 50)', () => admin.pedir('GET', '/api/propiedades')],
    ['RNF-09', 'GET /api/propiedades (propietario, filtro por dueño)', () => propietario.pedir('GET', '/api/propiedades')],
    ['RNF-09', 'GET /api/propiedades/:id (detalle con historial)', () => propietario.pedir('GET', `/api/propiedades/${idPropia}`)],
    ['RNF-09', 'GET /api/contratos?estado=VIGENTE (página de 50)', () => admin.pedir('GET', '/api/contratos?estado=VIGENTE')],
    ['RNF-09', 'GET /api/notificaciones (administrador)', () => admin.pedir('GET', '/api/notificaciones')],
    ['RNF-08', 'GET /api/propiedades/tipos', () => propietario.pedir('GET', '/api/propiedades/tipos')],
    ['RNF-08', 'POST /api/propiedades (registro)', (i) => propietario.pedir('POST', '/api/propiedades', nuevaPropiedad(i))],
    ['RNF-08', 'PUT /api/propiedades/:id (edición)', (i) => propietario.pedir('PUT', `/api/propiedades/${idPropia}`, { ...nuevaPropiedad(`editada ${i}`), modalidad: 'TRADICIONAL' })],
    ['RNF-08', 'POST /api/contratos (registro con PDF)', async (i) => {
      const r = await admin.enviarFormulario('POST', '/api/contratos', {
        id_propiedad: destinos[i], tipo: 'ARRENDAMIENTO', fecha_firma: '2026-06-01', fecha_inicio: '2026-06-01',
        fecha_vencimiento: '2027-05-31', id_inquilino: inquilino, canon_mensual: '450', garantia: '450',
      }, [{ nombre: 'contrato.pdf', contenido: pdfDePrueba(`Medicion ${i}`) }]);
      if (r.datos && r.datos.contrato) contratosNuevos.push(r.datos.contrato.id_contrato);
      return r;
    }],
    ['RNF-08', 'GET /api/contratos/:id/pdf (descarga)', (i) => admin.descargar(`/api/contratos/${contratosNuevos[i]}/pdf`)],
    ['RNF-08', 'PATCH /api/contratos/:id/terminar', (i) => admin.pedir('PATCH', `/api/contratos/${contratosNuevos[i]}/terminar`)],
  ];

  const resultados = [];
  for (const [requisito, nombre, operacion] of operaciones) {
    resultados.push({ requisito, nombre, ...(await cronometrar(operacion)) });
  }

  const ms = (valor) => valor.toFixed(1).replace('.', ',');
  const lineas = [
    '# Tiempos de la API con datos de prueba (Hito 2)',
    '',
    `Fecha de la medición: ${fechaMedicion} (fecha de los datos: 15/06/2026). Comando: \`docker compose exec api npm run medir\`.`,
    '',
    `Método: base de pruebas recreada con ${PROPIEDADES} propiedades de ${PROPIETARIOS} propietarios y ${CONTRATOS} contratos`,
    `sintéticos; ${REPETICIONES} repeticiones por operación, en secuencia, con sesión iniciada. Peticiones HTTP a la API`,
    'dentro del contenedor `api` (sin pasar por Nginx), en el equipo de desarrollo con Docker Desktop. No es la VM de',
    '1 vCPU y 1 GB: esa medición queda pendiente para el Incremento 2.',
    '',
    '| Requisito | Operación | p50 (ms) | p95 (ms) | Máximo (ms) | Meta (ms) | ¿Cumple (p95)? |',
    '|---|---|---:|---:|---:|---:|---|',
  ];
  for (const r of resultados) {
    const meta = r.requisito === 'RNF-08' ? META_DIRECTA_MS : META_LISTADO_MS;
    lineas.push(`| ${r.requisito} | ${r.nombre} | ${ms(r.p50)} | ${ms(r.p95)} | ${ms(r.max)} | ${meta} | ${r.p95 <= meta ? 'Sí' : 'No'} |`);
  }
  process.stdout.write(`${lineas.join('\n')}\n`);

  fecha.restaurarReloj();
  await servidor.cerrar();
  await db.cerrar();
}

principal().catch(async (error) => {
  process.stderr.write(`La medición falló: ${error.message}\n`);
  await db.cerrar().catch(() => {});
  process.exit(1);
});
