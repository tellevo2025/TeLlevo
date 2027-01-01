// Pruebas del flujo de caja: ingresos cobrados menos pago a choferes y gastos de vans.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clientPaidOf, buildCashFlow } from '../admin/payments.js';

const trip = (o) => ({ fecha: '2027-01-02', status: 'confirmed', cotizacion: { total: 40000 }, ...o });

test('lo cobrado depende del abono y del saldo', () => {
  assert.equal(clientPaidOf(trip({})), 0);
  assert.equal(clientPaidOf(trip({ abonoRecibido: true })), 20000);
  assert.equal(clientPaidOf(trip({ abonoRecibido: true, abonoMonto: 15000 })), 15000);
  assert.equal(clientPaidOf(trip({ saldoRecibido: true, precioManual: 50000 })), 50000);
  assert.equal(clientPaidOf(trip({ status: 'saldado' })), 40000);
});

test('resultado del día: ingresos menos choferes y van (la van una sola vez)', () => {
  const trips = [
    trip({ id: 'a', status: 'saldado', pagoChofer: { monto: 20000, estado: 'pagado' } }),
    trip({ id: 'b', abonoRecibido: true, pagoChofer: { monto: 18000, estado: 'pendiente' } }),
    trip({ id: 'c', status: 'cancelled', saldoRecibido: true }),
    trip({ id: 'd', fecha: '2027-01-03', status: 'saldado' }),
  ];
  const vans = [{ fecha: '2027-01-02', gastos: { chofer: { monto: 30000 }, bencina: { monto: 15000 }, tag: { monto: 5000 }, externalidades: [] } }];
  const f = buildCashFlow(trips, vans);
  assert.equal(f.days.length, 2);
  const d2 = f.days[0];
  assert.equal(d2.ingresos, 60000);
  assert.equal(d2.porCobrar, 20000);
  assert.equal(d2.choferes, 38000);
  assert.equal(d2.vans, 50000);
  assert.equal(d2.resultado, -28000);
  assert.equal(f.ingresos, 100000);
  assert.equal(f.resultado, 12000);
});
