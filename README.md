# Sistema Web de Gestión Inmobiliaria — Grupo 3

Proyecto semestral (Ingeniería en Software, cuarto nivel) — Modelos de Procesos de Desarrollo de Software.
Cliente / docente: Ing. Eleana Inés Jerez Villota.

## Equipo

| Integrante | Rol |
| --- | --- |
| Mateo Felipe Aymacaña Osorio | Scrum Master / Analista de Requisitos |
| Mateo David Cevallos Paguay | Desarrollador Full-Stack / DevOps |
| Bryan Stalin Gudiño Yepez | QA / Tester y Gestor de Cambios |
| Danny Josue Sivinta Gualotuña | Arquitecto / Diseñador UX-UI |

## Estado

- Actividad N.º 1: Acta de Inicio y Autorización v1.1 y SRS v1.2 (12/12/2026), alineado con el modelo conceptual revisado (CR-08).
- Actividad N.º 2: Documento de Análisis del Sistema (DAS) y Documento de Arquitectura y Diseño del Sistema (DADS), versión 1.2 (12/12/2026): coherencia con el SRS v1.2 y tecnologías de implementación (CR-08 a CR-10), con sus diagramas editables (.drawio) y el script SQL del modelo físico.

## Estructura

- `docs/` — Acta de Inicio y Autorización, SRS y cuestionario de la entrevista.
- `docs/analisis/` — DAS (Grupo3_DAS.docx y Grupo3_DAS.pdf).
- `docs/diseno/` — DADS (Grupo3_DADS.docx y Grupo3_DADS.pdf).
  - `docs/diseno/diagramas/` — DCOMP-01 componentes, DD-01 despliegue, DS-01 secuencia, DC-01 clases, MER-01 modelo lógico y MER-02 modelo físico (.drawio).
  - `docs/diseno/ui/` — pantallas PANT-01 a PANT-06 (.drawio).
- `modelos/` — diagramas del análisis (.drawio): `contexto/` (DAS-01), `actividades/` (DA-01 a DA-03), `casos_uso/` (DAS-03) y `conceptual/` (DAS-02).
- `db/schema.sql` — modelo físico para PostgreSQL 17 (MER-02).
- `docs/Grupo3_Modelos_DAS_DADS.pdf` — todos los diagramas en un solo archivo.
- `evidencias/` — evidencias del proyecto.

Los archivos `.drawio` se abren y editan en https://app.diagrams.net/.

## Aplicación (Incremento 1)

La aplicación es web: frontend en HTML, CSS y JavaScript servido por Nginx, API en Node.js con Express y base de datos PostgreSQL 17, en tres servicios de Docker Compose.

1. Copia `.env.example` como `.env` y completa los valores (el archivo `.env` no se sube al repositorio).
2. Levanta la pila con `docker compose up --build` y abre el sistema en la dirección exacta de `ORIGEN_PERMITIDO`, que debe usar el mismo puerto que `PUERTO_WEB`. Por ejemplo, `http://localhost:8081` si `PUERTO_WEB=8081`; con los valores por defecto, `http://localhost:8080`. Usa `localhost` y no `127.0.0.1`: aunque lleguen al mismo servidor, el navegador los trata como orígenes distintos y la API rechaza el inicio de sesión desde una dirección que no está en `ORIGEN_PERMITIDO` («No tienes permiso para esta acción.»).
3. Crea el primer administrador con `docker compose exec api npm run crear-admin`.
4. Pruebas automáticas: `docker compose exec api npm test`. Tiempos de la API con datos de prueba: `docker compose exec api npm run medir`.
5. Para consultar la base con un cliente como pgAdmin, PostgreSQL se publica solo en el propio equipo, en `127.0.0.1` y el puerto `PUERTO_DB` (por defecto, 5433). Si el cliente corre en otro contenedor de Docker, usa el host `host.docker.internal`. Conéctate con el rol de la aplicación (`APP_DB_USER`), no con el superusuario.

### Módulos

- **Propiedades y contratos:** registro de propiedades, modalidad de renta, contratos con su PDF y avisos de vencimiento.
- **Inventario:** ítems de las propiedades amobladas, cambio de estado y valor del equipamiento activo (no cuenta los ítems dados de baja).
- **Ingresos y egresos:** un ingreso por propiedad y mes (canon cobrado en renta tradicional; reservas, noches e ingreso bruto en renta temporal) y egresos con comprobante en PDF, JPG o PNG. Los egresos cuentan en el mes de su fecha de emisión. Un mes cerrado solo admite consulta.

### Datos que guarda

- Personas: nombre, cédula, correo y teléfono de propietarios, inquilinos y administradores externos; usuario, rol y hash de la contraseña de quienes acceden al sistema.
- Propiedades, contratos (fechas, canon, garantía o porcentaje del administrador) y el archivo PDF de cada contrato. Los PDF se guardan en el volumen `archivos` del servicio `api`, fuera de la carpeta pública, y solo se abren a través de la API con sesión y permiso (el administrador y el propietario de la propiedad).
- Inventario de las propiedades amobladas: descripción, categoría, cantidad, precio unitario, estado, fecha y observaciones.
- Ingresos del mes y egresos con su tipo, monto, fechas, estado de pago y comprobante. Los comprobantes se guardan en el mismo volumen `archivos` y solo se abren a través de la API con sesión y permiso (administrador, contador y propietario de la propiedad).
- En el repositorio y en las demostraciones solo se usan datos ficticios.

### Correo de aviso de vencimiento

Siete días antes del vencimiento de un contrato de arrendamiento, la aplicación envía un correo al inquilino. Si no se configura un servidor SMTP (`SMTP_HOST` vacío), el correo no se envía y queda anotado en el registro interno del servicio `api`. Para enviarlo de verdad, completa `SMTP_HOST`, `SMTP_PUERTO`, `SMTP_USUARIO`, `SMTP_CONTRASENA` y `SMTP_REMITENTE`; la conexión exige TLS.

## Reglas del repositorio

- Commits descriptivos.
- No almacenar contraseñas, datos personales reales ni archivos `.env` con secretos.
