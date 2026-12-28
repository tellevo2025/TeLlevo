import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { listCodes, activePct, saveCode, setActive, INITIAL_CODES } = createRequire(import.meta.url)('../api/_codigos.js');

/** Firestore mínimo en memoria: lo justo para api/_codigos.js. */
function fakeDb() {
  const docs = new Map();
  const ref = (id) => ({
    get: async () => ({ exists: docs.has(id), data: () => docs.get(id) }),
    set: async (data, { merge } = {}) => { docs.set(id, merge ? { ...docs.get(id), ...data } : data); },
    update: async (data) => { docs.set(id, { ...docs.get(id), ...data }); },
  });
  return {
    docs,
    collection: () => ({
      doc: ref,
      get: async () => ({ docs: [...docs].map(([id, d]) => ({ id, data: () => d })) }),
    }),
    batch: () => {
      const ops = [];
      return { set: (r, d) => ops.push([r, d]), commit: async () => { for (const [r, d] of ops) await r.set(d); } };
    },
  };
}

test('códigos: carga inicial, validar, crear, desactivar', async () => {
  const db = fakeDb();
  assert.equal((await listCodes(db, { fresh: true })).length, INITIAL_CODES.length);
  assert.equal(await activePct(db, 'pepi & jp'), 10);
  assert.equal(await activePct(db, 'Mimatrimonio'), 25);
  assert.equal(await activePct(db, 'HOLA123'), 0);

  assert.match((await saveCode(db, { codigo: 'a/b', pct: 10, tipo: 'matrimonio' }, 'yo')).error, /letras/);
  assert.match((await saveCode(db, { codigo: 'Juan&Ana', pct: 0, tipo: 'matrimonio' }, 'yo')).error, /1%/);
  const { code } = await saveCode(db, { codigo: 'Juan & Ána', pct: 12, tipo: 'matrimonio' }, 'yo');
  assert.equal(code.key, 'JUAN&ANA');
  assert.equal(await activePct(db, 'juan&ana'), 12);

  await setActive(db, 'Juan&Ana', false, 'yo');
  assert.equal(await activePct(db, 'JUAN&ANA'), 0, 'desactivado ya no da descuento');
  assert.ok(db.docs.get('JUAN&ANA').desactivadoEn instanceof Date);
  await setActive(db, 'JUAN&ANA', true, 'yo');
  assert.equal(await activePct(db, 'JUAN&ANA'), 12);
  assert.match((await setActive(db, 'NOEXISTE', false, 'yo')).error, /no existe/);
});
