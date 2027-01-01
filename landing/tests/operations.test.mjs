import test from 'node:test';
import assert from 'node:assert/strict';
import { groupOperations, vanOfTrip, nextVanName, buildVanBasics, vanTripsValue } from '../admin/operations.js';

const trips = [
  { id: 'a', hora: '02:00', status: 'confirmed', driverId: 'd1', nombre: 'A' },
  { id: 'b', hora: '01:00', status: 'confirmed', nombre: 'B' },
  { id: 'c', hora: '04:00', status: 'confirmed', driverId: 'd2', nombre: 'C' },
  { id: 'd', hora: '02:00', status: 'pending', nombre: 'D' },
  { id: 'e', hora: '03:00', status: 'cancelled', nombre: 'E' },
  { id: 'f', hora: '05:00', status: 'saldado', driverId: 'd3', nombre: 'F' },
];
const vans = [{ id: 'v1', nombre: 'Van 1', fecha: '2027-01-02', reservaIds: ['c', 'd', 'f', 'e'] }];

test('reparte el día en sin asignar, chofer asignado y van armada', () => {
  const g = groupOperations(trips, vans);
  assert.deepEqual(g.unassigned.map((t) => t.id), ['b']);
  assert.deepEqual(g.assigned.map((t) => t.id), ['a']);
  assert.deepEqual(g.vans[0].trips.map((t) => t.id), ['d', 'c', 'f']); // por hora, sin el cancelado
  assert.equal(g.vans[0].withDriver, 2);
  assert.equal(g.vans[0].missingDriver, 1);
});

test('un viaje va en una sola van', () => {
  assert.equal(vanOfTrip('c', vans)?.id, 'v1');
  assert.equal(vanOfTrip('c', vans, 'v1'), null);
  const clash = buildVanBasics({ nombre: 'Van 2', fecha: '2027-01-02', reservaIds: ['c'] }, vans);
  assert.equal(clash.ok, false);
  assert.match(clash.error, /Van 1/);
});

test('nombre de van: obligatorio, único por día y sugerido', () => {
  assert.equal(nextVanName(vans), 'Van 2');
  assert.equal(buildVanBasics({ nombre: ' ', fecha: '2027-01-02' }, vans).ok, false);
  assert.equal(buildVanBasics({ nombre: 'van 1', fecha: '2027-01-02' }, vans).ok, false);
  assert.equal(buildVanBasics({ nombre: 'Van 1', fecha: '2027-01-03' }, vans).ok, true);
  assert.equal(buildVanBasics({ nombre: 'Van 1', fecha: '2027-01-02', reservaIds: ['c'] }, vans, 'v1').ok, true);
});

test('valor de los viajes de la van', () => {
  assert.equal(vanTripsValue([{ p: 40000 }, { p: 50000 }, {}], (t) => t.p), 90000);
});
