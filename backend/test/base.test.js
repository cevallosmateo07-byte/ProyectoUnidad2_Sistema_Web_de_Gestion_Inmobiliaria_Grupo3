'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { prepararBase, db } = require('./ayudantes/entorno');

describe('Base de datos: esquema v1.2 y semilla sintética desde una base vacía', () => {
  before(async () => {
    await prepararBase({ conSemilla: true });
  });

  after(async () => {
    await db.cerrar();
  });

  it('crea las 13 tablas del MER-02', async () => {
    const { rows } = await db.consultar(
      "SELECT count(*)::int AS total FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'",
    );
    assert.equal(rows[0].total, 13);
  });

  it('la semilla no trae contraseñas ni contratos', async () => {
    const credenciales = await db.consultar('SELECT count(*)::int AS total FROM persona WHERE contrasena_hash IS NOT NULL');
    const contratos = await db.consultar('SELECT count(*)::int AS total FROM contratos');
    assert.equal(credenciales.rows[0].total, 0);
    assert.equal(contratos.rows[0].total, 0);
  });

  it('solo usa datos ficticios (cédulas 99…, correos de ejemplo.com)', async () => {
    const { rows } = await db.consultar(
      "SELECT count(*)::int AS total FROM persona WHERE cedula NOT LIKE '99%' OR correo NOT LIKE '%@ejemplo.com'",
    );
    assert.equal(rows[0].total, 0);
  });

  it('incluye un mes cerrado con quién y cuándo (RNF-03)', async () => {
    const { rows } = await db.consultar(
      'SELECT cerrado_por, fecha_cierre FROM reporte WHERE estado_cierre = TRUE',
    );
    assert.equal(rows.length, 1);
    assert.ok(rows[0].cerrado_por);
    assert.ok(rows[0].fecha_cierre);
  });

  it('el inventario solo está en propiedades amobladas (RN-13)', async () => {
    const { rows } = await db.consultar(
      `SELECT count(*)::int AS total
         FROM objetos_inventario o JOIN propiedades p ON p.id_propiedad = o.id_propiedad
        WHERE p.amoblada = FALSE`,
    );
    assert.equal(rows[0].total, 0);
  });

  it('el esquema rechaza un segundo reporte en el mismo mes y propiedad', async () => {
    await assert.rejects(
      db.consultar(
        `INSERT INTO reporte (fecha, ingreso, id_propiedad)
         SELECT DATE '2026-10-20', 1, id_propiedad FROM propiedades WHERE nombre = 'Casa Norte'`,
      ),
      (error) => error.code === '23505',
    );
  });
});
