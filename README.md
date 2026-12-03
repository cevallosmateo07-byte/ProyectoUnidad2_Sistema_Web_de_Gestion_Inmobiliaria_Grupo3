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

- Actividad N.º 1: Acta de Inicio y Autorización y SRS, versión 1.1 (corregidos según la revisión docente).
- Actividad N.º 2 (30/11/2026): Documento de Análisis del Sistema (DAS) v1.0 y Documento de Arquitectura y Diseño del Sistema (DADS) v1.0, con sus diagramas editables (.drawio) y el esquema SQL inicial.

## Estructura

- `docs/` — Acta de Inicio y Autorización, SRS y cuestionario de la entrevista.
- `docs/analisis/` — DAS (Grupo3_DAS.docx y Grupo3_DAS.pdf).
- `docs/diseno/` — DADS (Grupo3_DADS.docx y Grupo3_DADS.pdf).
  - `docs/diseno/diagramas/` — DCOMP-01 componentes, DD-01 despliegue, DS-01 secuencia, DC-01 clases y MER-01 modelo de datos (.drawio).
  - `docs/diseno/ui/` — pantallas PANT-01 a PANT-06 (.drawio).
- `modelos/` — diagramas del análisis (.drawio): `contexto/` (DAS-01), `actividades/` (DA-01 a DA-03), `casos_uso/` (DAS-03) y `conceptual/` (DAS-02).
- `db/schema.sql` — esquema inicial de PostgreSQL (MER-01).
- `evidencias/` — evidencias del proyecto.

Los archivos `.drawio` se abren y editan en https://app.diagrams.net/.

## Reglas del repositorio

- Commits descriptivos.
- No almacenar contraseñas, datos personales reales ni archivos `.env` con secretos.
