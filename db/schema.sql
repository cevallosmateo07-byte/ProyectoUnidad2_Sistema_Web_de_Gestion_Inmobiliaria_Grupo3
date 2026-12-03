-- =====================================================================
-- Sistema Web de Gestión Inmobiliaria · Grupo 3
-- Esquema inicial de base de datos (PostgreSQL 17) · DADS v1.0 · MER-01
-- Evidencia académica: evolucionará con migraciones durante la
-- implementación. No contiene contraseñas ni datos personales.
-- =====================================================================

CREATE TABLE persona (
    id_persona       SERIAL PRIMARY KEY,
    cedula           VARCHAR(10)  NOT NULL UNIQUE,
    nombres          VARCHAR(80)  NOT NULL,
    apellidos        VARCHAR(80)  NOT NULL,
    telefono         VARCHAR(15),
    correo           VARCHAR(120),
    -- Acceso al sistema (RF-32, RF-33, RNF-12). Nulo para inquilinos y
    -- administradores externos, que no son usuarios del sistema.
    nombre_usuario   VARCHAR(40)  UNIQUE,
    contrasena_hash  VARCHAR(255),
    rol              VARCHAR(15)  CHECK (rol IN ('ADMINISTRADOR', 'PROPIETARIO', 'CONTADOR')),
    CHECK ((nombre_usuario IS NULL) = (contrasena_hash IS NULL))
);

CREATE TABLE propietario (
    id_persona       INTEGER PRIMARY KEY REFERENCES persona (id_persona),
    fecha_registro   DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE inquilino (
    id_persona       INTEGER PRIMARY KEY REFERENCES persona (id_persona),
    ocupacion        VARCHAR(80)
);

CREATE TABLE administrador_externo (
    id_persona       INTEGER PRIMARY KEY REFERENCES persona (id_persona),
    empresa          VARCHAR(120)
);

CREATE TABLE tipo_propiedad (
    id_tipo          SERIAL PRIMARY KEY,
    nombre           VARCHAR(40) NOT NULL UNIQUE      -- departamento, casa, local comercial
);

CREATE TABLE propiedad (
    id_propiedad     SERIAL PRIMARY KEY,
    nombre           VARCHAR(100)  NOT NULL,
    metros_cuadrados NUMERIC(8,2)  NOT NULL CHECK (metros_cuadrados > 0),
    infraestructura  TEXT,
    costo_total      NUMERIC(12,2) NOT NULL CHECK (costo_total >= 0),
    anio_adquisicion SMALLINT      NOT NULL,
    modalidad        VARCHAR(12)   NOT NULL CHECK (modalidad IN ('TRADICIONAL', 'TEMPORAL')),
    amoblada         BOOLEAN       NOT NULL DEFAULT FALSE,
    id_tipo          INTEGER       NOT NULL REFERENCES tipo_propiedad (id_tipo),
    id_propietario   INTEGER       NOT NULL REFERENCES propietario (id_persona)
);

CREATE TABLE contrato (
    id_contrato         SERIAL PRIMARY KEY,
    tipo                VARCHAR(15)  NOT NULL CHECK (tipo IN ('ARRENDAMIENTO', 'ADMINISTRACION')),
    fecha_firma         DATE         NOT NULL,
    fecha_inicio        DATE         NOT NULL,
    fecha_vencimiento   DATE         NOT NULL,
    estado              VARCHAR(12)  NOT NULL DEFAULT 'POR_INICIAR'
                        CHECK (estado IN ('POR_INICIAR', 'VIGENTE', 'VENCIDO', 'TERMINADO')),
    archivo_pdf         VARCHAR(255) NOT NULL,        -- ruta en el volumen de archivos (RNF-06)
    canon_mensual       NUMERIC(12,2),
    garantia            NUMERIC(12,2),
    porcentaje_comision NUMERIC(5,2) CHECK (porcentaje_comision IN (20, 25, 30)),
    id_propiedad        INTEGER NOT NULL REFERENCES propiedad (id_propiedad),
    id_inquilino        INTEGER REFERENCES inquilino (id_persona),
    id_administrador    INTEGER REFERENCES administrador_externo (id_persona),
    CHECK (fecha_inicio <= fecha_vencimiento),
    -- Arrendamiento: inquilino + canon; administración: administrador + porcentaje (RN-06)
    CHECK ((tipo = 'ARRENDAMIENTO'  AND id_inquilino IS NOT NULL AND canon_mensual IS NOT NULL AND id_administrador IS NULL)
        OR (tipo = 'ADMINISTRACION' AND id_administrador IS NOT NULL AND porcentaje_comision IS NOT NULL AND id_inquilino IS NULL))
);

CREATE TABLE informe (
    id_informe       SERIAL PRIMARY KEY,
    mes              SMALLINT      NOT NULL CHECK (mes BETWEEN 1 AND 12),
    anio             SMALLINT      NOT NULL,
    reservas         INTEGER       NOT NULL CHECK (reservas >= 0),
    noches_ocupadas  INTEGER       NOT NULL CHECK (noches_ocupadas >= 0),
    noches_libres    INTEGER       NOT NULL CHECK (noches_libres >= 0),
    ingreso_bruto    NUMERIC(12,2) NOT NULL CHECK (ingreso_bruto >= 0),
    comision         NUMERIC(12,2) NOT NULL CHECK (comision >= 0),
    archivo          VARCHAR(255),
    id_contrato      INTEGER NOT NULL REFERENCES contrato (id_contrato),
    id_administrador INTEGER NOT NULL REFERENCES administrador_externo (id_persona),
    UNIQUE (id_contrato, mes, anio)
);

CREATE TABLE reporte (
    id_reporte       SERIAL PRIMARY KEY,
    mes              SMALLINT      NOT NULL CHECK (mes BETWEEN 1 AND 12),
    anio             SMALLINT      NOT NULL,
    total_ingresos   NUMERIC(12,2) NOT NULL DEFAULT 0,
    total_egresos    NUMERIC(12,2) NOT NULL DEFAULT 0,
    utilidad_neta    NUMERIC(12,2) NOT NULL DEFAULT 0,
    estado_cierre    BOOLEAN       NOT NULL DEFAULT FALSE,
    fecha_cobro_canon DATE,                                       -- RF-17 (renta tradicional; CR-05)
    cerrado_por      INTEGER REFERENCES persona (id_persona),   -- RNF-03
    fecha_cierre     TIMESTAMP,
    id_propiedad     INTEGER NOT NULL REFERENCES propiedad (id_propiedad),
    UNIQUE (id_propiedad, mes, anio)
);

CREATE TABLE servicio_basico (
    id_servicio       SERIAL PRIMARY KEY,
    -- Servicios básicos y demás egresos operativos de RF-19 / RN-14 (decisión DAS AN-R04).
    -- La comisión de administración externa se guarda en informe.comision.
    tipo              VARCHAR(15)   NOT NULL CHECK (tipo IN ('LUZ', 'AGUA', 'TELEFONO', 'INTERNET', 'ALICUOTA',
                                                          'MANTENIMIENTO', 'REPARACION', 'REPOSICION')),
    monto             NUMERIC(12,2) NOT NULL CHECK (monto > 0),
    fecha_emision     DATE          NOT NULL,
    fecha_vencimiento DATE          NOT NULL,
    estado_pago       VARCHAR(10)   NOT NULL DEFAULT 'PENDIENTE' CHECK (estado_pago IN ('PENDIENTE', 'PAGADO')),
    comprobante       VARCHAR(255),                    -- PDF, JPG o PNG (RNF-13)
    id_propiedad      INTEGER NOT NULL REFERENCES propiedad (id_propiedad)
);

CREATE TABLE item_inventario (
    id_item          SERIAL PRIMARY KEY,
    descripcion      VARCHAR(120)  NOT NULL,
    categoria        VARCHAR(40)   NOT NULL,
    cantidad         INTEGER       NOT NULL CHECK (cantidad > 0),
    precio_unitario  NUMERIC(12,2) NOT NULL CHECK (precio_unitario >= 0),
    estado           VARCHAR(12)   NOT NULL DEFAULT 'NUEVO'
                     CHECK (estado IN ('NUEVO', 'BUENO', 'REGULAR', 'DANADO', 'DADO_DE_BAJA')),   -- RN-13
    id_propiedad     INTEGER NOT NULL REFERENCES propiedad (id_propiedad)
);

-- Índices solo en claves foráneas y campos de fecha usados por los reportes (RNF-10)
CREATE INDEX ix_propiedad_propietario ON propiedad (id_propietario);
CREATE INDEX ix_contrato_propiedad    ON contrato (id_propiedad);
CREATE INDEX ix_contrato_vencimiento  ON contrato (fecha_vencimiento);
CREATE INDEX ix_informe_contrato      ON informe (id_contrato);
CREATE INDEX ix_reporte_periodo       ON reporte (id_propiedad, anio, mes);
CREATE INDEX ix_servicio_propiedad    ON servicio_basico (id_propiedad, fecha_vencimiento);
CREATE INDEX ix_item_propiedad        ON item_inventario (id_propiedad);

-- Catálogo inicial (RN-03)
INSERT INTO tipo_propiedad (nombre) VALUES ('Departamento'), ('Casa'), ('Local comercial');
