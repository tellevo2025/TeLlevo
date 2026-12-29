import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// La regla del servidor se prueba directo; la del formulario se extrae de main.js
// para comprobar que ambas responden igual.
const source = readFileSync(new URL('../api/reserva.js', import.meta.url), 'utf8');
const fnBlock = source.slice(source.indexOf('// ── Límite de reserva nocturna'), source.indexOf('// ── Datos obligatorios'));
const server = new Function(`${fnBlock}; return { bookingSlotStatus, santiagoNow };`)();
const main = readFileSync(new URL('../src/js/main.js', import.meta.url), 'utf8');
const webBlock = main.slice(main.indexOf('const BOOKING_CUTOFF_HOUR'), main.indexOf('/** Muestra u oculta el aviso'));
const web = new Function(`${webBlock}; return { bookingSlotStatus };`)();

const at = (date, time) => ({ date, time, hour: Number(time.slice(0, 2)) });
const cases = [
  // [ahora, fecha del viaje, hora, esperado]
  [at('2027-01-08', '21:00'), '2027-01-09', '02:00', 'whatsapp'], // viernes 21:00 → sábado 02:00
  [at('2027-01-08', '21:00'), '2027-01-09', '05:30', 'whatsapp'],
  [at('2027-01-08', '21:00'), '2027-01-09', '06:00', 'ok'],
  [at('2027-01-08', '21:00'), '2027-01-09', '23:00', 'ok'],       // sábado en la noche: sí
  [at('2027-01-08', '21:00'), '2027-01-08', '23:30', 'whatsapp'], // esta misma noche
  [at('2027-01-08', '19:59'), '2027-01-09', '02:00', 'ok'],       // antes de las 20:00: sí
  [at('2027-01-08', '20:00'), '2027-01-09', '02:00', 'whatsapp'],
  [at('2027-01-09', '01:00'), '2027-01-09', '03:00', 'whatsapp'], // de madrugada, hasta las 06:00
  [at('2027-01-09', '01:00'), '2027-01-09', '22:00', 'ok'],
  [at('2027-01-09', '10:00'), '2027-01-09', '23:00', 'ok'],       // de día, para la noche: sí
  [at('2027-01-09', '10:00'), '2027-01-10', '02:00', 'ok'],
  [at('2027-01-09', '10:00'), '2027-01-09', '09:30', 'pasada'],
  [at('2027-12-31', '22:00'), '2028-01-01', '03:00', 'whatsapp'], // cambio de año
];

test('reserva nocturna: después de las 20:00 la madrugada va a WhatsApp', () => {
  for (const [now, fecha, hora, expected] of cases) {
    assert.equal(server.bookingSlotStatus(fecha, hora, now), expected, `servidor ${now.date} ${now.time} → ${fecha} ${hora}`);
    assert.equal(web.bookingSlotStatus(fecha, hora, now), expected, `web ${now.date} ${now.time} → ${fecha} ${hora}`);
  }
});

test('la hora es siempre la de Santiago', () => {
  // 00:30 UTC del 9 de enero = 21:30 del 8 en Santiago (verano, UTC-3)
  assert.deepEqual(server.santiagoNow(new Date('2027-01-09T00:30:00Z')), { date: '2027-01-08', time: '21:30', hour: 21 });
});
