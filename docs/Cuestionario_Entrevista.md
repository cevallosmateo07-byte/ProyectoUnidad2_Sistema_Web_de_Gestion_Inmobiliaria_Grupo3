# Cuestionario y registro de respuestas (entrevista a la docente)
Entrevistada: Ing. Eleana Inés Jerez Villota. Fechas: 16/11/2026 y 17/11/2026 (segunda sesión). Fuente completa: sección 3.2 del SRS (`docs/Grupo3_SRS.pdf`, versión 1.1).

## P-01. ¿Qué personas usarán el sistema web y qué podrá hacer cada una?

**Respuesta:** El administrador del sistema ve y hace todo: propiedades, propietarios y a quién pertenece cada propiedad. El propietario solo gestiona sus propiedades. Puede haber un contador o asistente que ingresa facturas y ve los reportes de ingresos y egresos, pero no el inventario ni los datos generales. El administrador externo no tiene rol: solo se registra su contrato. Cada rol tiene usuario y contraseña.

**Decisión:** Decidido: tres roles de usuario (RN-01).

## P-02. ¿Qué datos debe tener el registro de una propiedad?

**Respuesta:** Nombre, metros cuadrados y características principales de infraestructura (parte arquitectónica); a qué propietario pertenece y su modalidad de renta. Si está amoblada se registra su inventario, sea renta fija o temporal.

**Decisión:** Decidido (RN-03, RN-13).

## P-03. ¿Qué funciones no debe hacer el sistema (reservas, publicación, búsqueda, visitas, firma de contratos, pagos)?

**Respuesta:** Ninguna de ellas: las realizan Airbnb o Booking y el administrador externo. La docente lo reafirmó en la segunda sesión.

**Decisión:** Decidido (RN-02).

## P-04. ¿Debe conectarse con otras herramientas (plataformas de pago, Google Maps)?

**Respuesta:** No. La ubicación mediante API sería un extra de poca utilidad.

**Decisión:** Decidido: sin integraciones (RN-10).

## P-05. ¿Qué normativa de seguridad o protección de datos debe cumplirse?

**Respuesta:** Aplicar lo que indica la norma de seguridad vista en clase: acceso con usuario y contraseña y protección de los contratos.

**Decisión:** Decidido: acceso por rol y PDF protegidos (RN-11, RNF-01, RNF-10).

## P-06. ¿Cómo se entrega el sistema por etapas y qué condiciones indican que está terminado?

**Respuesta:** Por incrementos que pasan por todas las etapas (requisitos, análisis, diseño, desarrollo, implementación y pruebas), según el cronograma de la guía. El primer incremento debe cubrir al menos la gestión de propiedades, de contratos y de los documentos PDF.

**Decisión:** Decidido: incrementos según CE §4.1 (ver sección 6).

## P-07. ¿Cómo se define el porcentaje del administrador y sobre qué base se calcula?

**Respuesta:** El porcentaje consta en el contrato de administración de cada propiedad en renta temporal. El caso de estudio fija los valores 20 %, 25 % o 30 % y lo aplica sobre los ingresos brutos del mes.

**Decisión:** Decidido (RN-07).

## P-08. ¿Qué ocurre si una propiedad pasa de renta fija a temporal, o al revés?

**Respuesta:** Depende del contrato: se hace un nuevo contrato y todo queda almacenado; se conserva el historial.

**Decisión:** Decidido (RN-05).

## P-09. ¿Cómo se cargan y validan los contratos y los informes de la plataforma, y qué campos se extraen?

**Respuesta:** Se suben los contratos de renta fija y de renta temporal en PDF. De la renta fija se registra el valor de la garantía y el canon mensual; de la renta temporal, el porcentaje del administrador. Se debe notificar el fin del contrato al inquilino y al propietario.

**Decisión:** Decidido (RN-06, RN-09, RN-15); notificación 7 días antes según la revisión docente.

## P-10. ¿Con qué periodicidad y contenido deben generarse los reportes?

**Respuesta:** Mensuales y anuales. Por propiedad: ingreso total, egreso total y ganancia.

**Decisión:** Decidido (RN-08, RN-16), con la utilidad neta calculada por modalidad.

## P-11. ¿Cómo se manejan los daños y el inventario de cada propiedad?

**Respuesta:** El inventario se registra cuando la propiedad está amoblada, independientemente de la modalidad. Los daños se registran en el inventario y la reposición se paga como egreso.

**Decisión:** Decidido (RN-13, RN-14).

## P-12. ¿Quién realiza el cierre mensual y bajo qué condiciones?

**Respuesta:** El propietario. Deben estar pagadas las facturas de todos los servicios básicos, y en renta temporal también la administración externa. Hasta el día 15 de cada mes se cierra el mes anterior.

**Decisión:** Decidido (RN-12).
