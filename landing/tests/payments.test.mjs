import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCLP, formatCLP, driverPayOf, driverPayAmountLabel, buildDriverPay, driverPayWarning,
  buildVanCosts, vanTotal, vanPayState, summarizePayments, groupByDriver, MISSING_PAY_LABEL,
} from '../admin/payments.js';

const NOW = new Date('2027-01-02T15:00:00Z');

test('montos: enteros en CLP, sin negativos ni texto', () => {
  assert.deepEqual(parseCLP('20000'), { ok: true, value: 20000 });
  assert.deepEqual(parseCLP('$20.000'), { ok: true, value: 20000 });
  assert.deepEqual(parseCLP(''), { ok: true, value: null });
  assert.deepEqual(parseCLP('0'), { ok: true, value: 0 });
  assert.equal(parseCLP('-5000').ok, false);
  assert.equal(parseCLP('veinte mil').ok, false);
  assert.equal(parseCLP('20000,5').ok, false);
  assert.equal(formatCLP(20000), '$20.000');
});

test('1. un pago de $20.000 es el mismo registro para el detalle y para Pagos', () => {
  const trip = { id: 't1', driverId: 'd1', driverName: 'Pedro', status: 'confirmed' };
  const saved = buildDriverPay(trip, { monto: '20.000', estado: 'pendiente', medio: 'transferencia' }, 'admin@x.cl', NOW);
  assert.equal(saved.ok, true);
  const stored = { ...trip, pagoChofer: saved.value };
  assert.equal(driverPayAmountLabel(stored), '$20.000');                 // detalle del viaje
  const summary = summarizePayments([stored], []);                       // pantalla Pagos
  assert.equal(summary.driversTotal, 20000);
  assert.equal(groupByDriver(summary.trips)[0].total, 20000);
  assert.equal(saved.value.creadoPor, 'admin@x.cl');
  assert.equal(saved.value.editadoEn, NOW.toISOString());
});

const VAN_FORM = {
  chofer:  { monto: '30000' },
  bencina: { monto: '15.000' },
  tag:     { monto: '5000' },
  externalidades: [{ descripcion: 'Estacionamiento', monto: '3000' }, { descripcion: 'Lavado', monto: '2000' }],
};

test('2. van: chofer 30.000 + bencina 15.000 + TAG 5.000 + externalidades 3.000 y 2.000 = 55.000', () => {
  const costs = buildVanCosts(VAN_FORM);
  assert.equal(costs.ok, true);
  assert.equal(vanTotal({ gastos: costs.value }), 55000);
});

test('3. la misma van con 4 viajes sigue sumando 55.000, no 220.000', () => {
  const van = { id: 'v1', fecha: '2027-01-01', reservaIds: ['a', 'b', 'c', 'd'], gastos: buildVanCosts(VAN_FORM).value };
  const trips = ['a', 'b', 'c', 'd'].map((id) => ({ id, driverId: 'd1', status: 'confirmed' }));
  const summary = summarizePayments(trips, [van]);
  assert.equal(summary.vansTotal, 55000);
});

test('4. sin monto muestra "Falta ingresar pago"; con $0 muestra $0', () => {
  assert.equal(driverPayAmountLabel({ driverId: 'd1' }), MISSING_PAY_LABEL);
  const zero = buildDriverPay({ driverId: 'd1' }, { monto: '0', estado: 'pendiente' }, 'a', NOW).value;
  assert.equal(driverPayAmountLabel({ driverId: 'd1', pagoChofer: zero }), '$0');
  assert.equal(summarizePayments([{ driverId: 'd1', status: 'confirmed' }], []).missing, 1);
});

test('5. cambiar el chofer de un viaje pagado muestra la advertencia', () => {
  const pay = buildDriverPay({ driverId: 'd1', driverName: 'Pedro' }, { monto: '20000', estado: 'pagado' }, 'a', NOW).value;
  const trip = { driverId: 'd1', driverName: 'Pedro', pagoChofer: pay };
  assert.match(driverPayWarning(trip, 'driver'), /PAGADO a Pedro.*no se traspasa/);
  assert.match(driverPayWarning(trip, 'cancel'), /no se borra/);
  assert.equal(driverPayWarning({ driverId: 'd1' }, 'driver'), '');
});

test('validaciones: pagado sin monto, externalidad sin descripción', () => {
  assert.equal(buildDriverPay({}, { monto: '', estado: 'pagado' }, 'a', NOW).ok, false);
  assert.equal(buildVanCosts({ externalidades: [{ descripcion: ' ', monto: '1000' }] }).ok, false);
  assert.equal(buildVanCosts({ bencina: { monto: '-1' } }).ok, false);
});

test('viajes antiguos sin datos de pago no fallan', () => {
  assert.equal(driverPayOf(undefined).monto, null);
  assert.equal(driverPayOf({}).estado, 'pendiente');
  assert.equal(driverPayOf({ montoChofer: 18000, pagadoChofer: true }).monto, 18000);
  assert.equal(vanTotal({}), 0);
  assert.equal(vanPayState({}), 'sin-gastos');
});

import { vanReimbursements } from '../admin/payments.js';

test('los gastos de van que pagó un chofer se suman a lo que se le debe', () => {
  const vans = [{ id: 'v1', nombre: 'Van 1', fecha: '2027-01-02', gastos: {
    chofer: { monto: 30000, estado: 'pagado', quienPago: '' },
    bencina: { monto: 15000, estado: 'pendiente', quienPago: 'Ana', quienPagoId: 'a' },
    tag: { monto: 5000, estado: 'pagado', quienPago: 'Ana', quienPagoId: 'a' },
    externalidades: [{ descripcion: 'Peaje', monto: 2000, estado: 'pendiente', quienPago: 'Pedro' }],
  } }];
  const r = vanReimbursements(vans);
  assert.equal(r.length, 3);
  const trips = [{ id: 't1', status: 'confirmed', driverId: 'a', driverName: 'Ana', pagoChofer: { monto: 20000, estado: 'pendiente' } }];
  const groups = groupByDriver(trips, r);
  const ana = groups.find((g) => g.driverId === 'a');
  assert.equal(ana.total, 40000);
  assert.equal(ana.pending, 35000);
  assert.equal(ana.reimbursements.length, 2);
  const pedro = groups.find((g) => g.driverName === 'Pedro');
  assert.equal(pedro.pending, 2000);
});
