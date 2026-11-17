# Cuestionario y registro de respuestas (entrevista a la docente)
Entrevistada: Ing. Eleana Inés Jerez Villota. Fecha: 16/11/2026. Fuente completa y vigente: sección 3.2 del SRS (`docs/Grupo3_SRS.pdf`).
Las respuestas marcadas «Ref. otro grupo» provienen de la entrevista de otro equipo a la misma docente y están por confirmar.

## P-01. ¿Qué personas usarán el sistema web y qué podrá hacer cada una?

**Respuesta:** [Entrevista del grupo] Solo el propietario y el administrador; podría haber también un contador o asistente, pero nadie más. Cada rol debe tener usuario y contraseña. [Ref. otro grupo] El propietario administra sus propiedades; el administrador ve y hace todo; el administrador externo no entra al sistema.

**Decisión / pendiente:** Decidido: roles propietario y administrador (el contador/asistente queda fuera de esta versión por decisión del equipo). Pendiente: permisos por rol (PD-04).

## P-02. ¿Qué datos debe tener el registro de una propiedad?

**Respuesta:** [Entrevista del grupo] Los datos de la propiedad: quién la administra, si es renta temporal o fija y a qué propietario pertenece. [Ref. otro grupo] Los datos salen de los contratos: metros cuadrados, ambientes, habitaciones, tipo de cerraduras e infraestructura; y si está amoblada.

**Decisión / pendiente:** Parcial. Pendiente: lista final de datos obligatorios con ejemplos de contratos (PD-02).

## P-03. ¿Qué funciones no debe hacer el sistema (reservas, publicación, búsqueda, visitas, firma de contratos, pagos)?

**Respuesta:** [Entrevista del grupo] Ninguna de ellas: las realizan Airbnb o Booking y el administrador externo. El sistema solo registra propiedades, su inventario y a qué propietario pertenece cada una.

**Decisión / pendiente:** Decidido (RN-02, RN-03).

## P-04. ¿Debe conectarse con otras herramientas (plataformas de pago, Google Maps)?

**Respuesta:** [Entrevista del grupo] No. La ubicación mediante API sería un extra de poca utilidad.

**Decisión / pendiente:** Decidido: sin integraciones (RN-10).

## P-05. ¿Qué normativa de seguridad o protección de datos debe cumplirse?

**Respuesta:** [Entrevista del grupo] Revisar lo que indica la norma en cuanto a seguridad, visto en clase.

**Decisión / pendiente:** Pendiente: identificar la norma aplicable (PD-03).

## P-06. ¿Cómo se entrega el sistema por etapas y qué condiciones indican que está terminado?

**Respuesta:** [Entrevista del grupo] Por incrementos funcionales, según el cronograma de la docente. El primero sería gestión de propiedades y contratos (carga de PDF), según la docente. Terminado: gestionar propiedades, subir contratos y generar reportes.

**Decisión / pendiente:** Parcial: I1 indicado con reserva por la docente; confirmar el resto (PD-09).

## P-07. ¿Cómo se define el porcentaje del administrador y sobre qué base se calcula?

**Respuesta:** [Entrevista del grupo] Varía entre el 20 % y el 30 % según el contrato entre el propietario y el administrador externo; no se gestiona en la plataforma, solo se sube el contrato.

**Decisión / pendiente:** Parcial. Pendiente: base de cálculo y uso del 25 % de la guía (PD-01).

## P-08. ¿Qué ocurre si una propiedad pasa de renta fija a temporal, o al revés?

**Respuesta:** [Entrevista del grupo] Se mantiene el historial anterior y se debe hacer un nuevo contrato; el contrato lo acuerdan el propietario y el administrador externo, no la plataforma. [Ref. otro grupo] Solo si terminó el contrato vigente.

**Decisión / pendiente:** Decidido (RN-05).

## P-09. ¿Cómo se cargan y validan los contratos y los informes de la plataforma, y qué campos se extraen?

**Respuesta:** [Entrevista del grupo] Solo se sube el documento; se guardan campos extraídos del contrato, por ejemplo la vigencia y el tipo de renta. [Ref. otro grupo] El informe mensual lo emite la plataforma y se carga igual que el contrato; puede llevar observaciones de novedades; en renta fija se guarda la garantía.

**Decisión / pendiente:** Parcial. Pendiente: campos exactos y notificaciones (PD-02, PD-07).

## P-10. ¿Con qué periodicidad y contenido deben generarse los reportes?

**Respuesta:** [Entrevista del grupo] Mensuales y anuales. [Ref. otro grupo] Por propiedad: ingreso total, egreso total (servicios básicos y comisión del administrador) y ganancia.

**Decisión / pendiente:** Periodicidad decidida (RN-08). Pendiente: fórmula de utilidad neta y formato de exportación (PD-08).

## P-11. ¿Cómo se manejan los daños y el inventario de cada propiedad?

**Respuesta:** Sin respuesta en la entrevista del grupo. [Ref. otro grupo] El inventario se registra solo si la propiedad está amoblada; el registro de daños aplica solo a renta fija, a cargo del propietario; en renta temporal lo gestiona el administrador con la plataforma.

**Decisión / pendiente:** Pendiente: confirmar con la docente (PD-06).

## P-12. ¿Quién realiza el cierre mensual y bajo qué condiciones?

**Respuesta:** Sin respuesta en la entrevista del grupo ni en la referencia.

**Decisión / pendiente:** Pendiente (PD-05).
