-- =====================================================================
-- Sistema Web de Gestión Inmobiliaria · Grupo 3
-- Modelo físico (MER-02) · PostgreSQL 17 · DADS v1.2
-- Derivado del modelo entidad-relación revisado (DAS-02 v1.1) y del modelo lógico (MER-01).
-- No contiene contraseñas ni datos personales.
-- =====================================================================

CREATE TABLE persona (
    id_persona           SERIAL         PRIMARY KEY,
    nombre               VARCHAR(120)   NOT NULL,
    cedula               VARCHAR(10)    NOT NULL UNIQUE,
    correo               VARCHAR(120),
    telefono             VARCHAR(15),
    nombre_usuario       VARCHAR(40)    UNIQUE,  -- acceso al sistema (RF-32 a RF-34, ADR-05); nulo para inquilinos y administradores externos
    contrasena_hash      VARCHAR(255),
    rol                  VARCHAR(15)    CHECK (rol IN ('ADMINISTRADOR', 'PROPIETARIO', 'CONTADOR')),
    CHECK ((nombre_usuario IS NULL) = (contrasena_hash IS NULL)),
    CHECK ((nombre_usuario IS NULL) = (rol IS NULL))  -- credenciales: todas nulas o todas completas (ADR-05)
);

CREATE TABLE propietario (
    id_persona           INTEGER        PRIMARY KEY REFERENCES persona (id_persona)
);

CREATE TABLE inquilino (
    id_persona           INTEGER        PRIMARY KEY REFERENCES persona (id_persona),
    ocupacion            VARCHAR(80)
);

CREATE TABLE administrador_externo (
    id_persona           INTEGER        PRIMARY KEY REFERENCES persona (id_persona),
    empresa              VARCHAR(120)
);

CREATE TABLE tipo_propiedad (
    id_tipo_propiedad    SERIAL         PRIMARY KEY,
    nombre               VARCHAR(40)    NOT NULL UNIQUE
);

CREATE TABLE propiedades (
    id_propiedad         SERIAL         PRIMARY KEY,
    nombre               VARCHAR(100)   NOT NULL,
    ubicacion            VARCHAR(200)   NOT NULL,
    costo_total          NUMERIC(12,2)  NOT NULL CHECK (costo_total >= 0),
    metros_cuadrados     NUMERIC(8,2)   NOT NULL CHECK (metros_cuadrados > 0),
    caracteristicas      TEXT,
    amoblada             BOOLEAN        NOT NULL DEFAULT FALSE,
    anio_adquisicion     SMALLINT       NOT NULL,
    modalidad            VARCHAR(12)    NOT NULL CHECK (modalidad IN ('TRADICIONAL', 'TEMPORAL')),
    id_tipo_propiedad    INTEGER        NOT NULL REFERENCES tipo_propiedad (id_tipo_propiedad),
    id_propietario       INTEGER        NOT NULL REFERENCES propietario (id_persona)
);

CREATE TABLE tipo_contrato (
    id_tipo_contrato     SERIAL         PRIMARY KEY,
    nombre               VARCHAR(40)    NOT NULL UNIQUE
);

CREATE TABLE contratos (
    id_contrato          SERIAL         PRIMARY KEY,
    fecha_firma          DATE           NOT NULL,
    fecha_inicio         DATE           NOT NULL,
    fecha_vencimiento    DATE           NOT NULL CHECK (fecha_vencimiento >= fecha_inicio),
    garantia             NUMERIC(12,2),
    canon_mensual        NUMERIC(12,2),
    porcentaje_comision  NUMERIC(5,2)   CHECK (porcentaje_comision IN (20, 25, 30)),
    estado               VARCHAR(12)    NOT NULL DEFAULT 'POR_INICIAR' CHECK (estado IN ('POR_INICIAR', 'VIGENTE', 'VENCIDO', 'TERMINADO')),
    archivo_pdf          VARCHAR(255)   NOT NULL,  -- ruta en el volumen de archivos (RNF-06)
    id_propiedad         INTEGER        NOT NULL REFERENCES propiedades (id_propiedad),
    id_tipo_contrato     INTEGER        NOT NULL REFERENCES tipo_contrato (id_tipo_contrato),
    id_inquilino         INTEGER        REFERENCES inquilino (id_persona),
    id_administrador     INTEGER        REFERENCES administrador_externo (id_persona),
    CHECK ((id_inquilino IS NOT NULL) <> (id_administrador IS NOT NULL))  -- arrendamiento: inquilino; administración: administrador (RN-06)
);

CREATE TABLE objetos_inventario (
    id_objetos           SERIAL         PRIMARY KEY,
    descripcion          VARCHAR(120)   NOT NULL,
    categoria            VARCHAR(40)    NOT NULL,
    cantidad             INTEGER        NOT NULL CHECK (cantidad > 0),
    precio_unitario      NUMERIC(12,2)  NOT NULL CHECK (precio_unitario >= 0),
    estado               VARCHAR(12)    NOT NULL DEFAULT 'NUEVO' CHECK (estado IN ('NUEVO', 'BUENO', 'REGULAR', 'DANADO', 'DADO_DE_BAJA')),
    fecha                DATE           NOT NULL,
    observaciones        TEXT,
    id_propiedad         INTEGER        NOT NULL REFERENCES propiedades (id_propiedad)
);

CREATE TABLE reporte (
    id_reporte           SERIAL         PRIMARY KEY,
    fecha                DATE           NOT NULL,  -- fecha de cobro o de registro; define el mes del reporte (RF-17, RF-18)
    ingreso              NUMERIC(12,2)  NOT NULL DEFAULT 0,  -- canon cobrado (RF-17) o ingreso bruto registrado del mes (RF-18)
    reservas             INTEGER,
    noches_ocupadas      INTEGER,
    noches_libres        INTEGER,
    comision             NUMERIC(12,2),
    estado_cierre        BOOLEAN        NOT NULL DEFAULT FALSE,
    id_propiedad         INTEGER        NOT NULL REFERENCES propiedades (id_propiedad),
    cerrado_por          INTEGER        REFERENCES persona (id_persona),  -- quién cerró el mes (RNF-03)
    fecha_cierre         TIMESTAMP  -- cuándo se cerró el mes (RNF-03)
);

CREATE TABLE servicio_basico (
    id_servicio          SERIAL         PRIMARY KEY,
    tipo                 VARCHAR(15)    NOT NULL CHECK (tipo IN ('LUZ', 'AGUA', 'TELEFONO', 'INTERNET', 'ALICUOTA', 'MANTENIMIENTO', 'REPARACION', 'REPOSICION', 'ADMINISTRACION')),  -- tipos de egreso de RF-19; ADMINISTRACION: comisión del administrador externo (RF-24)
    monto                NUMERIC(12,2)  NOT NULL CHECK (monto > 0),
    fecha_emision        DATE           NOT NULL,
    fecha_vencimiento    DATE           NOT NULL,
    estado_pago          VARCHAR(10)    NOT NULL DEFAULT 'PENDIENTE' CHECK (estado_pago IN ('PENDIENTE', 'PAGADO')),
    comprobante          VARCHAR(255),  -- PDF, JPG o PNG (RNF-13)
    id_propiedad         INTEGER        NOT NULL REFERENCES propiedades (id_propiedad)
);

CREATE TABLE visita (
    id_visita            SERIAL         PRIMARY KEY,
    fecha                DATE           NOT NULL,
    observaciones        TEXT,
    id_propiedad         INTEGER        NOT NULL REFERENCES propiedades (id_propiedad)
);

CREATE TABLE informe (
    id_informe           SERIAL         PRIMARY KEY,
    mes                  SMALLINT       NOT NULL CHECK (mes BETWEEN 1 AND 12),
    anio                 SMALLINT       NOT NULL,
    reservas             INTEGER        NOT NULL CHECK (reservas >= 0),
    noches_ocupadas      INTEGER        NOT NULL CHECK (noches_ocupadas >= 0),
    noches_libres        INTEGER        NOT NULL CHECK (noches_libres >= 0),
    ingreso_bruto        NUMERIC(12,2)  NOT NULL CHECK (ingreso_bruto >= 0),
    comision             NUMERIC(12,2)  NOT NULL CHECK (comision >= 0),
    archivo              VARCHAR(255),
    id_propiedad         INTEGER        NOT NULL REFERENCES propiedades (id_propiedad),
    id_administrador     INTEGER        NOT NULL REFERENCES administrador_externo (id_persona),
    UNIQUE (id_propiedad, mes, anio)
);

-- Índices solo en claves foráneas y campos de periodo usados por los reportes (RNF-10)
CREATE INDEX ix_propiedades_propietario ON propiedades (id_propietario);
CREATE INDEX ix_contratos_propiedad     ON contratos (id_propiedad);
CREATE INDEX ix_contratos_vencimiento   ON contratos (fecha_vencimiento);
CREATE INDEX ix_informe_propiedad       ON informe (id_propiedad, anio, mes);
CREATE INDEX ix_reporte_propiedad       ON reporte (id_propiedad, fecha);
CREATE UNIQUE INDEX ux_reporte_mes      ON reporte (id_propiedad, date_trunc('month', fecha::timestamp));  -- un reporte por propiedad y mes (RN-12)
CREATE INDEX ix_servicio_propiedad      ON servicio_basico (id_propiedad, fecha_vencimiento);
CREATE INDEX ix_objetos_propiedad       ON objetos_inventario (id_propiedad);
CREATE INDEX ix_visita_propiedad        ON visita (id_propiedad, fecha);

-- Catálogos iniciales
INSERT INTO tipo_propiedad (nombre) VALUES ('Departamento'), ('Casa'), ('Local comercial');
INSERT INTO tipo_contrato (nombre) VALUES ('Arrendamiento'), ('Administración');
