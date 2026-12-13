# Tiempos de la API con datos de prueba (Hito 2)

Fecha de la medición: 2026-12-12 (fecha de los datos: 15/06/2026). Comando: `docker compose exec api npm run medir`.

Método: base de pruebas recreada con 500 propiedades de 10 propietarios y 1500 contratos
sintéticos; 20 repeticiones por operación, en secuencia, con sesión iniciada. Peticiones HTTP a la API
dentro del contenedor `api` (sin pasar por Nginx), en el equipo de desarrollo con Docker Desktop. No es la VM de
1 vCPU y 1 GB: esa medición queda pendiente para el Incremento 2.

| Requisito | Operación | p50 (ms) | p95 (ms) | Máximo (ms) | Meta (ms) | ¿Cumple (p95)? |
|---|---|---:|---:|---:|---:|---|
| RNF-09 | GET /api/propiedades (administrador, página de 50) | 3,9 | 6,2 | 7,0 | 1000 | Sí |
| RNF-09 | GET /api/propiedades (propietario, filtro por dueño) | 3,5 | 5,2 | 6,0 | 1000 | Sí |
| RNF-09 | GET /api/propiedades/:id (detalle con historial) | 3,8 | 6,7 | 7,1 | 1000 | Sí |
| RNF-09 | GET /api/contratos?estado=VIGENTE (página de 50) | 4,2 | 6,5 | 7,4 | 1000 | Sí |
| RNF-09 | GET /api/notificaciones (administrador) | 3,6 | 5,9 | 6,2 | 1000 | Sí |
| RNF-08 | GET /api/propiedades/tipos | 2,3 | 3,5 | 4,4 | 500 | Sí |
| RNF-08 | POST /api/propiedades (registro) | 7,2 | 9,3 | 10,1 | 500 | Sí |
| RNF-08 | PUT /api/propiedades/:id (edición) | 8,0 | 10,3 | 14,0 | 500 | Sí |
| RNF-08 | POST /api/contratos (registro con PDF) | 10,8 | 13,9 | 21,7 | 500 | Sí |
| RNF-08 | GET /api/contratos/:id/pdf (descarga) | 4,0 | 6,3 | 6,4 | 500 | Sí |
| RNF-08 | PATCH /api/contratos/:id/terminar | 8,2 | 10,0 | 10,5 | 500 | Sí |
