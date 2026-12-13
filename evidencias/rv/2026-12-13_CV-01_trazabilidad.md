# CV-01 · Hoja de trabajo: trazabilidad del I1

Fecha: 13/12/2026 · Hora: 12:41–13:55 · Ejecutor: Danny Josue Sivinta Gualotuña · Documentos: SRS v1.2, DAS v1.2, DADS v1.2 (commit e270cd6)

Las columnas 2 a 4 se copiaron de la matriz del DADS §11. Para cada fila, comprueba en los documentos y marca la columna «Comprobado».

| Requisitos del I1 (SRS) | UC / DA / AN (DAS) | Componente | Diseño (DADS) | Comprobado (sí / no) | Observación |
|---|---|---|---|---|---|
| RF-01 a RF-05 (RF-06 es del I2) | UC-03 a UC-05 / AN-03 | COMP-03 | DCOMP-01 / MER-01, MER-02 / API-02 / PANT-02 | sí | |
| RF-07 a RF-12; RNF-01, RNF-14 | UC-09 a UC-11 / DA-01 / AN-05 | COMP-04 | DCOMP-01 / MER-01 / API-03, API-04 / PANT-03 | sí | |
| RF-13 a RF-16 | UC-12, UC-13 / AN-04 | COMP-05 | MER-01 / API-08 | sí | |
| RF-17 a RF-20 (RF-21 es del I2); RNF-13 | UC-14 a UC-17 / DA-03 / AN-04 | COMP-07, COMP-09, COMP-11 | MER-01 / API-06, API-07 / PANT-05 | sí | En el DAS §9, RNF-13 figura en la fila de contratos (AN-05) y no en esta. UC-16 está dentro del rango UC-14 a UC-17 y en el diagrama DAS-03. Ver INC-09. |
| RF-32 a RF-34; RNF-12 | UC-01, UC-02 / AN-05 | COMP-02 | MER-01 / API-01 / PANT-01 / ADR-05 | sí | |
| RNF-02, RNF-06, RNF-07, RNF-08, RNF-09 | AN-02 | COMP-10, COMP-11, COMP-12 | DD-01 / ADR-02 / MER-01 | sí | El DAS §9 asocia RNF-06 a AN-05 y RNF-02 a AN-04 (y a AN-01 en el I2); aquí figuran con AN-02. Ver INC-09. |
| RNF-04 | DAS-01 / AN-02 | COMP-01, COMP-12 | DD-01 / ADR-01, ADR-03 | sí | |
| RNF-11 | UC-03 | COMP-01 | PANT-02 | sí | |

## Comprobaciones

1. Cada RF y RNF marcado I1 en el SRS (§5.1, §5.2 y matriz §6) aparece en alguna fila: sí; ninguno falta. I1 en la matriz del SRS: RF-01 a RF-05, RF-07 a RF-20, RF-32 a RF-34; RNF-01, 02, 04, 06, 07, 08, 09, 11, 12, 13 y 14. Son del I2: RF-06, RF-21 a RF-31, RNF-03, RNF-05 y RNF-10.
2. Cada API citada existe en el DADS §7: sí (API-01 a API-04, API-06, API-07 y API-08).
3. Cada pantalla citada existe en el DADS §8: sí (PANT-01, PANT-02, PANT-03 y PANT-05).
4. Cada UC, DA y AN citado existe en el DAS: sí (DAS §9 y diagrama de casos de uso DAS-03; UC-16 figura dentro del rango UC-14 a UC-17).
5. Cada COMP, DCOMP, MER, DD y ADR citado existe en el DADS, y las filas coinciden con la matriz §11: sí.

Resultado: Conforme · Hallazgos: INC-09 (severidad baja): las matrices del DAS §9 y del DADS §11 no asocian igual algunos RNF transversales (RNF-02, RNF-06 y RNF-13). Ningún requisito queda sin traza y no hay identificadores inexistentes. Se alinea en el DADS v1.3.
