/**
 * Operaciones — reparto del día en bloques (sin asignar, chofer asignado, van armada).
 * Sin pantalla, para poder probarlo con node:test.
 *
 * Una van es el auto que reparte y recoge a los choferes; NO transporta clientes.
 * Cada van es un documento de la colección `vans` con su fecha y los viajes que atiende.
 */

/** Estados que aparecen en Operaciones: todo lo que no está cancelado. */
export const OPERATION_STATUSES = new Set(['pending', 'confirmed', 'saldado', 'completed']);

const timeOf = (t) => String(t.hora || '').padStart(5, '0');
const byTime = (a, b) => timeOf(a).localeCompare(timeOf(b)) || String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es');

/**
 * Reparte los viajes de un día.
 * @param {object[]} trips  viajes de ese día (ya filtrados por fecha)
 * @param {object[]} vans   vans de ese día
 */
export function groupOperations(trips, vans) {
  const active = trips.filter((t) => OPERATION_STATUSES.has(t.status));
  const byId = new Map(active.map((t) => [t.id, t]));
  const inVan = new Set();
  const vanGroups = [...vans]
    .sort((a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es', { numeric: true }))
    .map((van) => {
      const vanTrips = (van.reservaIds || []).map((id) => byId.get(id)).filter(Boolean).sort(byTime);
      vanTrips.forEach((t) => inVan.add(t.id));
      const withDriver = vanTrips.filter((t) => t.driverId).length;
      return { van, trips: vanTrips, withDriver, missingDriver: vanTrips.length - withDriver };
    });
  const loose = active.filter((t) => !inVan.has(t.id)).sort(byTime);
  return {
    unassigned: loose.filter((t) => !t.driverId),
    assigned:   loose.filter((t) => t.driverId),
    vans:       vanGroups,
  };
}

/** ¿En qué otra van del día está ya este viaje? (un viaje va en una sola van) */
export function vanOfTrip(tripId, vans, exceptVanId = null) {
  return vans.find((v) => v.id !== exceptVanId && (v.reservaIds || []).includes(tripId)) || null;
}

/** Siguiente nombre libre: "Van 1", "Van 2"… */
export function nextVanName(vans) {
  const used = new Set(vans.map((v) => String(v.nombre || '').trim().toLowerCase()));
  let n = 1;
  while (used.has(`van ${n}`)) n += 1;
  return `Van ${n}`;
}

/** Suma del valor de los viajes de la van (lo que pagan los clientes). */
export const vanTripsValue = (trips, priceOf) => trips.reduce((sum, t) => sum + (Number(priceOf(t)) || 0), 0);

/**
 * Valida los datos básicos de una van antes de guardarla.
 * @returns {{ ok: true, value: object } | { ok: false, error: string }}
 */
export function buildVanBasics(form, allVans, vanId = null) {
  const nombre = String(form.nombre || '').trim().slice(0, 40);
  if (!nombre) return { ok: false, error: 'Ponle un nombre a la van (ej. Van 1).' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.fecha || '')) return { ok: false, error: 'Falta la fecha de la van.' };
  const sameDay = allVans.filter((v) => v.fecha === form.fecha && v.id !== vanId);
  if (sameDay.some((v) => String(v.nombre || '').trim().toLowerCase() === nombre.toLowerCase())) {
    return { ok: false, error: `Ya hay una "${nombre}" ese día.` };
  }
  const reservaIds = [...new Set(form.reservaIds || [])];
  const taken = reservaIds.map((id) => [id, vanOfTrip(id, sameDay)]).find(([, v]) => v);
  if (taken) return { ok: false, error: `Un viaje ya está en ${taken[1].nombre}. Quítalo de allá primero.` };
  return {
    ok: true,
    value: {
      nombre,
      fecha: form.fecha,
      conductor: String(form.conductor || '').trim().slice(0, 80),
      conductorId: form.conductorId || null,
      reservaIds,
    },
  };
}

/* ==========================================
   SECCIÓN: Operaciones por chofer
   El chofer se asigna en la reserva; aquí solo se decide qué van lleva a cada chofer.
   La van guarda los ids de los viajes (reservaIds) para que Pagos y Flujo de caja no cambien.
========================================== */

const driverKey = (t) => t.driverId || '';

/**
 * Reparte el día por chofer.
 * @returns {{ noDriver: object[], drivers: object[], vans: object[] }}
 *   drivers: [{ driverId, driverName, trips, van, split }]  (split: sus viajes quedaron en vans distintas)
 *   vans:    [{ van, drivers: [{ driverId, driverName, trips }], noDriverTrips }]
 */
export function groupByDriverDay(trips, vans) {
  const active = trips.filter((t) => OPERATION_STATUSES.has(t.status)).sort(byTime);
  const vanOf = (t) => vans.find((v) => (v.reservaIds || []).includes(t.id)) || null;
  const byDriver = new Map();
  for (const t of active.filter(driverKey)) {
    if (!byDriver.has(t.driverId)) byDriver.set(t.driverId, { driverId: t.driverId, driverName: t.driverName || 'Chofer', trips: [] });
    byDriver.get(t.driverId).trips.push(t);
  }
  const drivers = [...byDriver.values()].map((d) => {
    const driverVans = [...new Set(d.trips.map(vanOf))];
    return { ...d, van: driverVans.find(Boolean) || null, split: driverVans.length > 1 };
  }).sort((a, b) => byTime(a.trips[0], b.trips[0]));
  const vanGroups = [...vans]
    .sort((a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es', { numeric: true }))
    .map((van) => ({
      van,
      drivers: drivers
        .map((d) => ({ driverId: d.driverId, driverName: d.driverName, trips: d.trips.filter((t) => vanOf(t) === van) }))
        .filter((d) => d.trips.length),
      noDriverTrips: active.filter((t) => !driverKey(t) && vanOf(t) === van),
    }));
  return { noDriver: active.filter((t) => !driverKey(t)), drivers, vans: vanGroups };
}

/**
 * Cambios en las vans del día para que un chofer vaya en `targetVanId` (null = sin van).
 * Saca todos sus viajes del día de las otras vans y los suma a la elegida.
 * @returns {{ id: string, reservaIds: string[] }[]} solo las vans que cambian
 */
export function assignDriverToVan(dayVans, dayTrips, driverId, targetVanId) {
  const ids = new Set(dayTrips.filter((t) => t.driverId === driverId).map((t) => t.id));
  const changes = [];
  for (const van of dayVans) {
    const current = van.reservaIds || [];
    const kept = current.filter((id) => !ids.has(id));
    const next = van.id === targetVanId ? [...kept, ...ids] : kept;
    const same = next.length === current.length && next.every((id) => current.includes(id));
    if (!same) changes.push({ id: van.id, reservaIds: next });
  }
  return changes;
}
