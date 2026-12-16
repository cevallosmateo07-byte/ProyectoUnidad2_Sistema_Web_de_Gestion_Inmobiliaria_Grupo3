# RVAL · Notas de la sesión de validación

Fecha: 13/12/2026 · Commit: [SHA] · Modalidad: recorrido guiado por videollamada con pantalla compartida
Participante (usuario simulado): Mateo Felipe Aymacaña Osorio (Scrum Master) · Observador: Bryan Stalin Gudiño Yepez (QA) · Operador: Danny Josue Sivinta Gualotuña

Reglas: el participante decide cada acción y el operador solo ejecuta lo que se le indica; no se sugiere ni se corrige salvo bloqueo (cada ayuda se anota). Los tiempos son los que registró el observador y se consideran aproximados.

## EV-01 · Registrar una propiedad (propietario)

- Tiempo: unos 2 minutos
- ¿Completó la tarea?: sí, sin ayuda
- Dudas o errores observados: no se vio ningún error
- Lo más difícil: quizás la parte final de buscar el listado, es un poco confuso
- Qué entendió del resultado: la tarea fue bastante sencilla; como resultado se registró una nueva propiedad; por ahora la interfaz es intuitiva para el usuario
- ¿Lo usaría así?: sí, pero hay que mejorar la interfaz de la parte de propiedad
- Valoración: 4/5
- Capturas: 2026-12-13_EV-01_propiedad_registrada.png, 2026-12-13_EV-01_detalle.png

## EV-02 · Registrar un contrato con PDF (administrador)

- Tiempo: unos 3 minutos
- ¿Completó la tarea?: sí, con ayuda
- Ayudas: no sabía qué propiedad tenía ya registrada ni cómo llenar el campo del inquilino; el operador le indicó que los avisos están en Inicio
- Dudas o errores observados: no hubo errores
- Lo más difícil: los dos primeros campos (propiedad e inquilino); esperaba ver el aviso de forma automática y tuvo que ir a Inicio para verlo
- Qué entendió del resultado: la tarea dos no es intuitiva en su totalidad
- ¿Lo usaría así?: no del todo, es un poco confuso
- Valoración: 3/5
- Capturas: 2026-12-13_EV-02_formulario.png, 2026-12-13_EV-02_contrato_registrado.png, 2026-12-13_EV-02_aviso_inicio.png

## EV-03 · Revisar vencimientos y abrir el contrato (propietario)

- Tiempo: aproximadamente 1 minuto
- ¿Completó la tarea?: sí, sin ayuda (la ubicación de los avisos se le había indicado en EV-02)
- Dudas o errores observados: ninguno
- Lo más difícil: nada difícil
- Qué entendió del resultado: la tarea 3 está bien hecha; la hizo de manera intuitiva y sin ayuda
- ¿Lo usaría así?: sí
- Valoración: 5/5
- Capturas: 2026-12-13_EV-03_aviso_propietario.png, 2026-12-13_EV-03_historial.png, 2026-12-13_EV-03_pdf_abierto.png

## Opinión general del participante

Cumple con los objetivos planteados, como registrar una propiedad, registrar contratos y, por parte de los propietarios, ver su historial de propiedades. En la parte del administrador, al registrar contratos, hay cosas que no son intuitivas, pero casi todo el sistema se puede usar sin ayuda.

## Hallazgos para la sección 5 del RVAL

| ID | Escenario | Observación | Acción propuesta |
|---|---|---|---|
| INC-06 | EV-02 | No supo qué propiedad elegir ni cómo llenar el campo del inquilino | Aclarar las opciones y el campo del inquilino en el registro de contratos |
| INC-07 | EV-02 | Esperaba ver el aviso al registrar el contrato | Mostrar el aviso también al registrar o en la lista de contratos |
| INC-08 | EV-01 | Ubicar el listado después de guardar fue un poco confuso | Volver al listado o destacar la propiedad nueva tras guardar |
