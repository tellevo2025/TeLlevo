/*
  discount-code.js — Reglas de los códigos de descuento en el panel:
  comparar códigos escritos de distintas formas, separar alianzas de matrimonios
  y calcular el avance hacia "Novios Gratis".
  Es lógica pura (sin DOM): la usan el panel, el PDF para los novios y las pruebas.
*/

/** Servicios de invitados necesarios para que el traslado de los novios sea gratis. */
export const NOVIOS_GRATIS_GOAL = 8;

/**
 * Respaldo mientras no carga el catálogo: los códigos iniciales de api/_codigos.js
 * (una prueba lo revisa). Los códigos se administran en el panel, sección "Códigos".
 */
export const ACTIVE_CODES = new Set([
  'CASAPARQUELORETO',
  'DIARIOPARAUNANOVIA',
  'MIMATRIMONIO',
  'MATRIMONIOSPORMANCAVADA',
  'MATRIFRAN&FABRI',
  'SLIER',
  'GERMAINE&CHRISTOPHER',
  'HERNAN&CLAUDIO',
  'FELIPE&MARCELA',
  'MARIJOBODAS',
  'NATI&BRI',
  'PEPI&JP',
]);

/**
 * Códigos que no son de un matrimonio: alianzas comerciales y el código de los propios novios.
 * Van ya normalizados (ver codeKey). Todo código que no esté aquí se trata como matrimonio.
 */
export const NON_WEDDING_CODES = new Set([
  'SLIER',
  'MARIJO',
  'MARIJOBODAS',
  'CASAPARQUELORETO',
  'DIARIOPARAUNANOVIA',
  'MATRIMONIOSPORMANCAVADA',
  'MIMATRIMONIO',
]);

/**
 * Forma canónica de un código para comparar: sin tildes, sin espacios y en mayúsculas.
 * "Maca&Pedro", "MACA & PEDRO" y "maca&pedro" dan "MACA&PEDRO".
 * @param {unknown} code
 * @returns {string}
 */
export const codeKey = (code) => String(code ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/\s+/g, '')
  .toUpperCase();

/** Catálogo del panel (api/codigos.js): clave → { codigo, pct, tipo, activo }. */
let catalog = null;

/** Carga el catálogo de códigos; con null se vuelve a las listas de respaldo. */
export function setCodeCatalog(codes) {
  catalog = codes ? new Map(codes.map(c => [codeKey(c.key ?? c.codigo), c])) : null;
}

/** ¿Es uno de los códigos activos? (ignora mayúsculas, tildes y espacios) */
export const isActiveCode = (key) => (catalog
  ? Boolean(catalog.get(codeKey(key))?.activo)
  : ACTIVE_CODES.has(codeKey(key)));

export const isWeddingCode = (key) => {
  const k = codeKey(key);
  if (!k) return false;
  const known = catalog?.get(k);
  return known ? known.tipo === 'matrimonio' : !NON_WEDDING_CODES.has(k);
};

/** Nombre de archivo seguro: "MACA&PEDRO" → "maca-y-pedro". */
export const codeSlug = (key) => codeKey(key)
  .toLowerCase()
  .replace(/&/g, '-y-')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '') || 'codigo';

/**
 * Lista los códigos usados con su cantidad de reservas, de más a menos usado.
 * La etiqueta es la escritura más frecuente del código (como lo escriben los invitados).
 * @param {Array<{codigoDescuento?: string}>} reservations
 * @returns {Array<{key: string, label: string, count: number}>}
 */
export function summarizeCodes(reservations) {
  const byKey = new Map();
  for (const r of reservations) {
    const key = codeKey(r.codigoDescuento);
    if (!key) continue;
    const entry = byKey.get(key) ?? { key, count: 0, spellings: new Map() };
    entry.count += 1;
    const spelling = String(r.codigoDescuento).trim();
    entry.spellings.set(spelling, (entry.spellings.get(spelling) ?? 0) + 1);
    byKey.set(key, entry);
  }
  return [...byKey.values()]
    .map(({ key, count, spellings }) => ({
      key,
      count,
      label: [...spellings.entries()].sort((a, b) => b[1] - a[1])[0][0],
    }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

/** "Juan Pablo Rojas Soto" → "Juan R."; omite partículas como "de" o "del". */
export function guestShortName(fullName) {
  const PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'van', 'von', 'da', 'di']);
  const words = String(fullName ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 'Invitado';
  const capitalize = (w) => w.charAt(0).toLocaleUpperCase('es-CL') + w.slice(1).toLocaleLowerCase('es-CL');
  const isParticle = (w) => PARTICLES.has(w.toLowerCase());
  const first = capitalize(words[0]);
  // "María José de la Fuente": el apellido es lo que sigue a la primera partícula.
  const particleAt = words.findIndex((w, i) => i > 0 && isParticle(w));
  const afterParticle = particleAt > 0 ? words.slice(particleAt).find(w => !isParticle(w)) : undefined;
  const meaningful = words.filter((w, i) => i === 0 || !isParticle(w));
  if (!afterParticle && meaningful.length < 2) return first;
  // Sin partículas: con cuatro o más palabras el primer apellido es la penúltima
  // ("Juan Pablo Rojas Soto"); con dos o tres, la segunda ("Juan Rojas", "Juan Rojas Soto").
  const surname = afterParticle ?? (meaningful.length >= 4 ? meaningful[meaningful.length - 2] : meaningful[1]);
  return `${first} ${surname.charAt(0).toLocaleUpperCase('es-CL')}.`;
}

const digits = (value) => String(value ?? '').replace(/\D/g, '').slice(-8);
const plainName = (value) => codeKey(value).replace(/[^A-Z]/g, '');
const createdMs = (r) => (r.createdAt instanceof Date ? r.createdAt.getTime() : Date.parse(r.createdAt ?? '') || 0);

/**
 * Detecta reservas repetidas: mismo día y mismo teléfono, correo o nombre.
 * Se queda con la primera creada; devuelve los ids de las demás. No modifica nada.
 * Las canceladas no cuentan como original ni como repetida.
 * @param {Array<{id: string, fecha?: string, status?: string}>} reservations
 * @returns {Set<string>}
 */
export function findDuplicateIds(reservations) {
  const duplicates = new Set();
  const seen = new Map();
  const active = reservations
    .filter(r => r.status !== 'cancelled')
    .sort((a, b) => createdMs(a) - createdMs(b));
  for (const r of active) {
    const day = String(r.fecha ?? '').trim();
    const keys = [
      digits(r.telefono).length >= 8 ? `tel:${digits(r.telefono)}` : '',
      r.email ? `mail:${String(r.email).trim().toLowerCase()}` : '',
      plainName(r.nombre).length >= 4 ? `name:${plainName(r.nombre)}` : '',
    ].filter(Boolean).map(k => `${day}|${k}`);
    if (keys.some(k => seen.has(k))) {
      duplicates.add(r.id);
      continue;
    }
    keys.forEach(k => seen.set(k, r.id));
  }
  return duplicates;
}

/** Fecha más repetida entre las reservas activas: es la del matrimonio. */
export function inferEventDate(reservations, toISODate = (v) => v) {
  const counts = new Map();
  for (const r of reservations) {
    if (r.status === 'cancelled') continue;
    const iso = toISODate(r.fecha);
    if (iso) counts.set(iso, (counts.get(iso) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? '';
}

/** Cómo cuenta cada reserva para la meta. */
export const SERVICE_STATE = {
  done: 'done',             // realizada: cuenta en el resultado final
  confirmed: 'confirmed',   // confirmada o saldada: cuenta como avance provisorio
  unconfirmed: 'unconfirmed', // pendiente de confirmar: no cuenta todavía
  cancelled: 'cancelled',
  duplicate: 'duplicate',
};

export function serviceState(r, duplicateIds) {
  if (r.status === 'cancelled') return SERVICE_STATE.cancelled;
  if (duplicateIds.has(r.id)) return SERVICE_STATE.duplicate;
  if (r.status === 'completed') return SERVICE_STATE.done;
  if (r.status === 'confirmed' || r.status === 'saldado') return SERVICE_STATE.confirmed;
  return SERVICE_STATE.unconfirmed;
}

/**
 * Avance hacia Novios Gratis. Cada reserva es 1 servicio, sin importar pasajeros ni paradas.
 * Antes del evento (o el mismo día) el avance es provisorio y suma realizadas + confirmadas;
 * después del evento el resultado se define solo con las realizadas.
 * @param {Array<object>} reservations  reservas de un mismo código
 * @param {{ eventDate?: string, today: string, goal?: number }} options  fechas ISO (AAAA-MM-DD)
 */
export function noviosProgress(reservations, { eventDate = '', today, goal = NOVIOS_GRATIS_GOAL }) {
  const duplicateIds = findDuplicateIds(reservations);
  const tally = { done: 0, confirmed: 0, unconfirmed: 0, cancelled: 0, duplicate: 0 };
  reservations.forEach(r => { tally[serviceState(r, duplicateIds)] += 1; });

  const isFinal = Boolean(eventDate) && today > eventDate;
  const counted = isFinal ? tally.done : tally.done + tally.confirmed;
  const reached = counted >= goal;
  const missing = Math.max(0, goal - counted);

  let message;
  if (reached) message = '¡Meta alcanzada! Traslado de los novios gratis';
  else if (isFinal) message = `${counted} de ${goal} servicios: no se alcanzó la meta`;
  else message = `${counted} de ${goal} servicios, ${missing === 1 ? 'falta 1' : `faltan ${missing}`}`;

  return { ...tally, goal, counted, missing, reached, isFinal, message, duplicateIds };
}

/** Código con el que reservan los propios novios. Su viaje se vincula a mano al código de su matrimonio. */
export const COUPLES_CODE = 'MIMATRIMONIO';

export const isCouplesTrip = (r) => codeKey(r?.codigoDescuento) === COUPLES_CODE;

/** Viajes de novios (MIMATRIMONIO) vinculados al código de un matrimonio. */
export const couplesTripsFor = (weddingKey, reservations) => reservations
  .filter(r => isCouplesTrip(r) && r.matrimonioCodigo && codeKey(r.matrimonioCodigo) === codeKey(weddingKey));

/**
 * Matrimonios a los que se puede vincular un viaje de novios: primero los que tienen
 * su evento el mismo día que el viaje (lo más probable), luego el resto por uso.
 * @returns {Array<{key: string, label: string, count: number, eventDate: string, sameDay: boolean}>}
 */
export function weddingChoicesFor(trip, reservations, toISODate = (v) => v, allowed = () => true) {
  const tripDay = toISODate(trip?.fecha);
  return summarizeCodes(reservations)
    .filter(o => isWeddingCode(o.key) && allowed(o.key))
    .map(o => {
      const eventDate = inferEventDate(reservations.filter(r => codeKey(r.codigoDescuento) === o.key), toISODate);
      return { ...o, eventDate, sameDay: Boolean(tripDay) && eventDate === tripDay };
    })
    .sort((a, b) => Number(b.sameDay) - Number(a.sameDay) || b.count - a.count || a.key.localeCompare(b.key));
}
