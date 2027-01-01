/**
 * Períodos Día / Semana / Mes / Año para la tabla de reservas y la pantalla Pagos.
 * Trabaja con fechas AAAA-MM-DD (fecha del servicio), sin horas ni zonas horarias.
 */

export const PERIOD_MODES = { day: 'Día', week: 'Sem', month: 'Mes', year: 'Año' };

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
const MONTHS_LONG = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

const parse = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const iso = (date) => date.toISOString().slice(0, 10);
const addDays = (date, n) => new Date(date.getTime() + n * 864e5);

/** Número de semana ISO (lunes a domingo). */
export function isoWeek(isoDate) {
  const d = parse(isoDate);
  const thursday = addDays(d, 3 - ((d.getUTCDay() + 6) % 7));
  const firstThursday = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((thursday - firstThursday) / 864e5 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
}

const short = (d) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;

/**
 * Rango del período que contiene `anchor`.
 * @returns {{ from: string, to: string, label: string }}
 */
export function periodRange(mode, anchor) {
  const d = parse(anchor);
  if (mode === 'day') {
    return { from: anchor, to: anchor, label: `${short(d)} ${d.getUTCFullYear()}` };
  }
  if (mode === 'week') {
    const monday = addDays(d, -((d.getUTCDay() + 6) % 7));
    const sunday = addDays(monday, 6);
    return { from: iso(monday), to: iso(sunday), label: `Sem ${isoWeek(anchor)} · ${short(monday)} – ${short(sunday)} ${sunday.getUTCFullYear()}` };
  }
  if (mode === 'month') {
    const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
    return { from: iso(first), to: iso(last), label: `${MONTHS_LONG[d.getUTCMonth()]} ${d.getUTCFullYear()}` };
  }
  const y = d.getUTCFullYear();
  return { from: `${y}-01-01`, to: `${y}-12-31`, label: String(y) };
}

/** Mueve el ancla un período hacia adelante (+1) o atrás (-1). */
export function shiftPeriod(mode, anchor, dir) {
  const d = parse(anchor);
  if (mode === 'day') return iso(addDays(d, dir));
  if (mode === 'week') return iso(addDays(d, 7 * dir));
  if (mode === 'month') {
    const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + dir, 1));
    const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    target.setUTCDate(Math.min(d.getUTCDate(), lastDay));
    return iso(target);
  }
  return iso(new Date(Date.UTC(d.getUTCFullYear() + dir, d.getUTCMonth(), Math.min(d.getUTCDate(), 28))));
}

export const inRange = (isoDate, { from, to }) => Boolean(isoDate) && isoDate >= from && isoDate <= to;
