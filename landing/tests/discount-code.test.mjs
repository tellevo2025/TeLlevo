/*
  Pruebas de las reglas de códigos de descuento y del contador Novios Gratis.
  Ejecutar desde landing/: node --test tests/
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  codeKey, codeSlug, isWeddingCode, summarizeCodes, guestShortName,
  findDuplicateIds, inferEventDate, noviosProgress, NOVIOS_GRATIS_GOAL,
} from '../admin/discount-code.js';

const EVENT = '2027-01-16';
let nextId = 0;
/** Reserva de prueba: cada una con teléfono y nombre distintos para no parecer repetida. */
const booking = (status, extra = {}) => {
  nextId += 1;
  return {
    id: `r${nextId}`, status, fecha: EVENT, codigoDescuento: 'Maca&Pedro',
    nombre: `Invitado ${String.fromCharCode(65 + (nextId % 26))}${String.fromCharCode(65 + Math.floor(nextId / 26) % 26)} Prueba`, telefono: `+56 9 ${String(10000000 + nextId)}`,
    email: `invitado${nextId}@example.com`, createdAt: new Date(2026, 11, nextId),
    ...extra,
  };
};
const many = (n, status) => Array.from({ length: n }, () => booking(status));

test('el mismo código escrito distinto es el mismo', () => {
  for (const spelling of ['Maca&Pedro', 'MACA & PEDRO', 'maca&pedro', ' Máca & Pédro ']) {
    assert.equal(codeKey(spelling), 'MACA&PEDRO');
  }
  const summary = summarizeCodes([
    booking('confirmed', { codigoDescuento: 'MACA & PEDRO' }),
    booking('confirmed', { codigoDescuento: 'maca&pedro' }),
    booking('confirmed', { codigoDescuento: 'Maca&Pedro' }),
    booking('confirmed', { codigoDescuento: 'Maca&Pedro' }),
    booking('confirmed', { codigoDescuento: '' }),
  ]);
  assert.deepEqual(summary, [{ key: 'MACA&PEDRO', count: 4, label: 'Maca&Pedro' }]);
});

test('el & sirve en enlaces y nombres de archivo', () => {
  const params = new URLSearchParams({ codigo: 'MACA&PEDRO' });
  assert.equal(new URLSearchParams(params.toString()).get('codigo'), 'MACA&PEDRO');
  assert.equal(codeSlug('Maca & Pedro'), 'maca-y-pedro');
  assert.equal(codeSlug('Germaine&Christopher'), 'germaine-y-christopher');
});

test('alianzas y MIMATRIMONIO no son matrimonios', () => {
  for (const code of ['SLIER', 'Marijo', 'marijobodas', 'Casa Parque Loreto', 'MIMATRIMONIO']) {
    assert.equal(isWeddingCode(code), false, code);
  }
  assert.equal(isWeddingCode('Maca&Pedro'), true);
  assert.equal(isWeddingCode(''), false);
});

test('0, 7, 8 y 9 servicios confirmados antes del evento', () => {
  const today = '2027-01-10';
  assert.equal(noviosProgress([], { eventDate: EVENT, today }).message, `0 de ${NOVIOS_GRATIS_GOAL} servicios, faltan 8`);
  const seven = noviosProgress(many(7, 'confirmed'), { eventDate: EVENT, today });
  assert.equal(seven.message, '7 de 8 servicios, falta 1');
  assert.equal(seven.reached, false);
  for (const n of [8, 9]) {
    const result = noviosProgress(many(n, 'confirmed'), { eventDate: EVENT, today });
    assert.equal(result.reached, true, `${n}`);
    assert.equal(result.isFinal, false);
    assert.equal(result.message, '¡Meta alcanzada! Traslado de los novios gratis');
  }
});

test('después del evento solo cuentan las realizadas', () => {
  const list = [...many(5, 'completed'), ...many(4, 'confirmed')];
  const before = noviosProgress(list, { eventDate: EVENT, today: EVENT });
  assert.equal(before.counted, 9);
  assert.equal(before.reached, true);
  const after = noviosProgress(list, { eventDate: EVENT, today: '2027-01-17' });
  assert.equal(after.isFinal, true);
  assert.equal(after.counted, 5);
  assert.equal(after.message, '5 de 8 servicios: no se alcanzó la meta');
  const eight = noviosProgress(many(8, 'completed'), { eventDate: EVENT, today: '2027-02-01' });
  assert.equal(eight.reached, true);
});

test('canceladas, pendientes y repetidas no cuentan', () => {
  const original = booking('confirmed', { nombre: 'Ana María López Díaz', telefono: '+56 9 8765 4321' });
  const repeated = booking('confirmed', { nombre: 'ana maria lopez diaz', telefono: '987654321', email: 'otro@example.com' });
  const list = [...many(7, 'confirmed'), ...many(3, 'cancelled'), ...many(2, 'pending'), original, repeated];
  const result = noviosProgress(list, { eventDate: EVENT, today: '2027-01-01' });
  assert.equal(result.confirmed, 8);
  assert.equal(result.cancelled, 3);
  assert.equal(result.unconfirmed, 2);
  assert.equal(result.duplicate, 1);
  assert.equal(result.counted, 8);
  assert.ok(result.duplicateIds.has(repeated.id));
  assert.ok(!result.duplicateIds.has(original.id));
});

test('una cancelada no convierte en repetida a la nueva reserva', () => {
  const cancelled = booking('cancelled', { telefono: '+56911112222' });
  const retry = booking('confirmed', { telefono: '+56911112222' });
  assert.equal(findDuplicateIds([cancelled, retry]).size, 0);
});

test('la misma persona en otro día no es repetida', () => {
  const a = booking('confirmed', { telefono: '+56933334444' });
  const b = booking('confirmed', { telefono: '+56933334444', fecha: '2027-01-17' });
  assert.equal(findDuplicateIds([a, b]).size, 0);
});

test('fecha del evento y nombre corto del invitado', () => {
  const list = [...many(3, 'confirmed'), booking('confirmed', { fecha: '2027-01-17' }), ...many(2, 'cancelled').map(r => ({ ...r, fecha: '2027-02-01' }))];
  assert.equal(inferEventDate(list), EVENT);
  assert.equal(guestShortName('juan pablo rojas soto'), 'Juan R.');
  assert.equal(guestShortName('Camila Muñoz'), 'Camila M.');
  assert.equal(guestShortName('María de la Fuente'), 'María F.');
  assert.equal(guestShortName('María José de la Fuente'), 'María F.');
  assert.equal(guestShortName('Pedro del Río Soto'), 'Pedro R.');
  assert.equal(guestShortName('Ignacio'), 'Ignacio');
  assert.equal(guestShortName(''), 'Invitado');
});

test('el viaje de los novios se vincula a su matrimonio', async () => {
  const { couplesTripsFor, weddingChoicesFor, isCouplesTrip } = await import('../admin/discount-code.js');
  const guests = [...many(3, 'confirmed'), booking('confirmed', { codigoDescuento: 'Nati&Bri', fecha: '2027-03-06' })];
  const couple = booking('confirmed', { codigoDescuento: 'mimatrimonio', fecha: '2027-03-06', matrimonioCodigo: 'MACA&PEDRO' });
  const loose = booking('confirmed', { codigoDescuento: 'MIMATRIMONIO', fecha: '2027-03-06' });
  const all = [...guests, couple, loose, booking('confirmed', { codigoDescuento: 'SLIER' })];
  assert.ok(isCouplesTrip(couple));
  assert.deepEqual(couplesTripsFor('maca & pedro', all).map(r => r.id), [couple.id]);
  // El matrimonio del mismo día aparece primero; alianzas y MIMATRIMONIO no se ofrecen
  const choices = weddingChoicesFor(loose, all);
  assert.deepEqual(choices.map(c => [c.key, c.sameDay]), [['NATI&BRI', true], ['MACA&PEDRO', false]]);
  // El viaje de los novios nunca suma a la meta de sus invitados
  const progress = noviosProgress(all.filter(r => codeKey(r.codigoDescuento) === 'MACA&PEDRO'), { eventDate: EVENT, today: '2027-01-01' });
  assert.equal(progress.counted, 3);
});


test('catálogo de códigos: el panel usa la lista guardada, con respaldo', async () => {
  const { setCodeCatalog, isActiveCode, isWeddingCode, ACTIVE_CODES } = await import('../admin/discount-code.js');
  const { createRequire } = await import('node:module');
  const { INITIAL_CODES, codeKey: serverKey } = createRequire(import.meta.url)('../api/_codigos.js');
  // Sin catálogo, el respaldo son los códigos iniciales del servidor
  assert.deepEqual([...ACTIVE_CODES].sort(), INITIAL_CODES.map(c => serverKey(c.codigo)).sort());
  assert.equal(serverKey(' Máca & Pedro '), codeKey('Máca & Pedro'));
  setCodeCatalog([
    { key: 'NUEVO&CODIGO', codigo: 'NUEVO&CODIGO', pct: 15, tipo: 'matrimonio', activo: true },
    { key: 'PEPI&JP', codigo: 'PEPI&JP', pct: 10, tipo: 'matrimonio', activo: false },
    { key: 'SLIER', codigo: 'SLIER', pct: 10, tipo: 'alianza', activo: true },
  ]);
  try {
    assert.ok(isActiveCode('nuevo & codigo') && isWeddingCode('Nuevo&Codigo'));
    assert.ok(!isActiveCode('PEPI&JP'), 'desactivado ya no aparece');
    assert.ok(isActiveCode('slier') && !isWeddingCode('SLIER'));
  } finally {
    setCodeCatalog(null);
  }
});
