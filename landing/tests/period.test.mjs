import test from 'node:test';
import assert from 'node:assert/strict';
import { periodRange, shiftPeriod, isoWeek, inRange } from '../admin/period.js';

test('semana de lunes a domingo, con número ISO', () => {
  assert.deepEqual(periodRange('week', '2026-12-24'), { from: '2026-12-21', to: '2026-12-27', label: 'Sem 52 · 21 dic – 27 dic 2026' });
  assert.equal(isoWeek('2027-01-01'), 53);
  assert.equal(periodRange('week', '2027-01-01').from, '2026-12-28');
});

test('día, mes y año', () => {
  assert.deepEqual(periodRange('day', '2027-01-02'), { from: '2027-01-02', to: '2027-01-02', label: '2 ene 2027' });
  assert.deepEqual(periodRange('month', '2027-02-10'), { from: '2027-02-01', to: '2027-02-28', label: 'Febrero 2027' });
  assert.deepEqual(periodRange('year', '2027-06-01'), { from: '2027-01-01', to: '2027-12-31', label: '2027' });
});

test('avanzar y retroceder', () => {
  assert.equal(shiftPeriod('day', '2026-12-31', 1), '2027-01-01');
  assert.equal(shiftPeriod('week', '2027-01-01', -1), '2026-12-25');
  assert.equal(shiftPeriod('month', '2027-01-31', 1), '2027-02-28');
  assert.equal(shiftPeriod('year', '2027-05-05', -1), '2026-05-05');
  assert.equal(inRange('2027-01-02', { from: '2027-01-01', to: '2027-01-31' }), true);
  assert.equal(inRange('', { from: '2027-01-01', to: '2027-01-31' }), false);
});
