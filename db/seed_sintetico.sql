-- =====================================================================
-- Datos sintéticos de desarrollo y pruebas · Sistema Web de Gestión Inmobiliaria · Grupo 3
-- Todo es ficticio: cédulas con prefijo 99 (sin provincia asignada), correos en ejemplo.com,
-- nombres genéricos. Sin contraseñas (las cuentas se crean con crear-admin o desde la vista de usuarios)
-- y sin contratos (exigen un PDF en el volumen de archivos).
-- Requiere db/schema.sql aplicado antes (catálogos tipo_propiedad y tipo_contrato).
-- =====================================================================

BEGIN;

-- Personas sin credenciales
INSERT INTO persona (nombre, cedula, correo, telefono) VALUES
    ('Propietaria Uno Ejemplo',    '9900000001', 'propietaria.uno@ejemplo.com',  '0990000001'),
    ('Propietario Dos Ejemplo',    '9900000002', 'propietario.dos@ejemplo.com',  '0990000002'),
    ('Propietaria Tres Ejemplo',   '9900000003', 'propietaria.tres@ejemplo.com', '0990000003'),
    ('Inquilino Uno Ejemplo',      '9900000011', 'inquilino.uno@ejemplo.com',    '0990000011'),
    ('Inquilina Dos Ejemplo',      '9900000012', 'inquilina.dos@ejemplo.com',    '0990000012'),
    ('Administradora Externa Uno', '9900000021', 'admin.externa@ejemplo.com',    '0990000021');

INSERT INTO propietario (id_persona)
SELECT id_persona FROM persona WHERE cedula IN ('9900000001', '9900000002', '9900000003');

INSERT INTO inquilino (id_persona, ocupacion)
SELECT id_persona, 'Docente' FROM persona WHERE cedula = '9900000011'
UNION ALL
SELECT id_persona, 'Diseñadora' FROM persona WHERE cedula = '9900000012';

INSERT INTO administrador_externo (id_persona, empresa)
SELECT id_persona, 'Alquileres Temporales Ejemplo' FROM persona WHERE cedula = '9900000021';

-- Propiedades
INSERT INTO propiedades (nombre, ubicacion, costo_total, metros_cuadrados, caracteristicas, amoblada,
                         anio_adquisicion, modalidad, id_tipo_propiedad, id_propietario)
VALUES
    ('Departamento Centro 2B', 'Calle Ficticia 101 y Avenida Ejemplo, piso 2', 85000.00, 72.50,
     'Dos dormitorios, un baño, balcón', TRUE, 2019, 'TEMPORAL',
     (SELECT id_tipo_propiedad FROM tipo_propiedad WHERE nombre = 'Departamento'),
     (SELECT id_persona FROM persona WHERE cedula = '9900000001')),
    ('Casa Norte', 'Pasaje Inventado 45, sector norte', 140000.00, 180.00,
     'Tres dormitorios, patio y garaje', FALSE, 2015, 'TRADICIONAL',
     (SELECT id_tipo_propiedad FROM tipo_propiedad WHERE nombre = 'Casa'),
     (SELECT id_persona FROM persona WHERE cedula = '9900000001')),
    ('Local Plaza Ejemplo', 'Centro Comercial Ejemplo, local 12', 60000.00, 40.00,
     'Vitrina a la calle', FALSE, 2021, 'TRADICIONAL',
     (SELECT id_tipo_propiedad FROM tipo_propiedad WHERE nombre = 'Local comercial'),
     (SELECT id_persona FROM persona WHERE cedula = '9900000002')),
    ('Suite Valle', 'Avenida Supuesta 300, torre B', 70000.00, 48.00,
     'Suite amoblada con cocina abierta', TRUE, 2022, 'TEMPORAL',
     (SELECT id_tipo_propiedad FROM tipo_propiedad WHERE nombre = 'Departamento'),
     (SELECT id_persona FROM persona WHERE cedula = '9900000003'));

-- Inventario (solo propiedades amobladas)
INSERT INTO objetos_inventario (descripcion, categoria, cantidad, precio_unitario, estado, fecha, observaciones, id_propiedad)
SELECT d.descripcion, d.categoria, d.cantidad, d.precio, d.estado, d.fecha::date, d.observaciones, p.id_propiedad
  FROM (VALUES
    ('Departamento Centro 2B', 'Sofá de tres puestos', 'Muebles',       1, 450.00, 'BUENO',        '2026-01-10', NULL),
    ('Departamento Centro 2B', 'Cama de dos plazas',   'Muebles',       2, 380.00, 'NUEVO',        '2026-01-10', NULL),
    ('Departamento Centro 2B', 'Televisor 43 pulgadas','Electrónica',   1, 320.00, 'REGULAR',      '2026-03-05', 'Control remoto con desgaste'),
    ('Departamento Centro 2B', 'Juego de vajilla',     'Cocina',        1,  60.00, 'DADO_DE_BAJA', '2026-09-20', 'Piezas rotas; repuesto pendiente'),
    ('Suite Valle',            'Refrigeradora',        'Electrodomésticos', 1, 650.00, 'BUENO',    '2026-02-01', NULL),
    ('Suite Valle',            'Microondas',           'Electrodomésticos', 1, 110.00, 'DANADO',   '2026-10-15', 'No calienta')
  ) AS d (propiedad, descripcion, categoria, cantidad, precio, estado, fecha, observaciones)
  JOIN propiedades p ON p.nombre = d.propiedad;

-- Ingresos del mes (un reporte por propiedad y mes). Octubre 2026 de Casa Norte queda CERRADO para probar RNF-03.
INSERT INTO reporte (fecha, ingreso, reservas, noches_ocupadas, noches_libres, estado_cierre, id_propiedad, cerrado_por, fecha_cierre)
SELECT r.fecha::date, r.ingreso, r.reservas, r.ocupadas, r.libres, r.cerrado, p.id_propiedad,
       CASE WHEN r.cerrado THEN p.id_propietario END,
       CASE WHEN r.cerrado THEN TIMESTAMP '2026-11-03 10:00:00' END
  FROM (VALUES
    ('Casa Norte',             '2026-10-05', 450.00, NULL::int, NULL::int, NULL::int, TRUE),
    ('Casa Norte',             '2026-11-05', 450.00, NULL,      NULL,      NULL,      FALSE),
    ('Local Plaza Ejemplo',    '2026-11-07', 380.00, NULL,      NULL,      NULL,      FALSE),
    ('Departamento Centro 2B', '2026-10-31', 920.00, 6,         21,        10,        FALSE),
    ('Departamento Centro 2B', '2026-11-30', 780.00, 5,         18,        12,        FALSE),
    ('Suite Valle',            '2026-11-30', 640.00, 4,         16,        14,        FALSE)
  ) AS r (propiedad, fecha, ingreso, reservas, ocupadas, libres, cerrado)
  JOIN propiedades p ON p.nombre = r.propiedad;

-- Egresos (sin comprobante: los archivos se suben por la API)
INSERT INTO servicio_basico (tipo, monto, fecha_emision, fecha_vencimiento, estado_pago, id_propiedad)
SELECT e.tipo, e.monto, e.emision::date, e.vencimiento::date, e.estado, p.id_propiedad
  FROM (VALUES
    ('Casa Norte',             'LUZ',           38.40, '2026-10-02', '2026-10-20', 'PAGADO'),
    ('Casa Norte',             'AGUA',          21.15, '2026-10-03', '2026-10-22', 'PAGADO'),
    ('Casa Norte',             'MANTENIMIENTO', 75.00, '2026-11-08', '2026-11-30', 'PENDIENTE'),
    ('Local Plaza Ejemplo',    'ALICUOTA',      55.00, '2026-11-01', '2026-11-15', 'PAGADO'),
    ('Departamento Centro 2B', 'INTERNET',      32.00, '2026-11-01', '2026-11-12', 'PAGADO'),
    ('Departamento Centro 2B', 'REPOSICION',    60.00, '2026-11-18', '2026-11-25', 'PENDIENTE'),
    ('Suite Valle',            'LUZ',           27.90, '2026-11-04', '2026-11-21', 'PENDIENTE')
  ) AS e (propiedad, tipo, monto, emision, vencimiento, estado)
  JOIN propiedades p ON p.nombre = e.propiedad;

COMMIT;
