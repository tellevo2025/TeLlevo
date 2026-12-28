/*
  api/_codigos.js — Catálogo de códigos de descuento (no es una ruta: el "_" lo oculta).
  Los códigos viven en Firestore (colección discount_codes) y se administran desde el panel.
  Lo usan api/codigos.js (formulario y panel) y api/reserva.js (valida al reservar).
*/
const COLLECTION = 'discount_codes';
const CACHE_MS = 60 * 1000;
const TYPES = ['matrimonio', 'alianza', 'novios'];

/** Los códigos que existían antes del catálogo. Se cargan solos si la colección está vacía. */
const INITIAL_CODES = [
  { codigo: 'CASAPARQUELORETO',        pct: 10, tipo: 'alianza' },
  { codigo: 'DIARIOPARAUNANOVIA',      pct: 10, tipo: 'alianza' },
  { codigo: 'MIMATRIMONIO',            pct: 25, tipo: 'novios' },
  { codigo: 'MATRIMONIOSPORMANCAVADA', pct: 15, tipo: 'alianza' },
  { codigo: 'MATRIFRAN&FABRI',         pct: 10, tipo: 'matrimonio' },
  { codigo: 'SLIER',                   pct: 10, tipo: 'alianza' },
  { codigo: 'GERMAINE&CHRISTOPHER',    pct: 10, tipo: 'matrimonio' },
  { codigo: 'HERNAN&CLAUDIO',          pct: 10, tipo: 'matrimonio' },
  { codigo: 'FELIPE&MARCELA',          pct: 10, tipo: 'matrimonio' },
  { codigo: 'MARIJOBODAS',             pct: 10, tipo: 'alianza' },
  { codigo: 'NATI&BRI',                pct: 10, tipo: 'matrimonio' },
  { codigo: 'PEPI&JP',                 pct: 10, tipo: 'matrimonio' },
];

/** Igual que codeKey del panel: sin tildes, sin espacios y en mayúsculas. */
const codeKey = (code) => String(code ?? '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/\s+/g, '')
  .toUpperCase();

/** Letras, números, & y guion; sin "/" (no se puede usar en el ID del documento). */
const isValidKey = (key) => /^[A-Z0-9&_-]{2,40}$/.test(key);

let cache = { until: 0, codes: null };

/** Todos los códigos (activos e inactivos), desde una caché de un minuto. */
async function listCodes(db, { fresh = false } = {}) {
  if (!fresh && cache.codes && Date.now() < cache.until) return cache.codes;
  const snap = await db.collection(COLLECTION).get();
  let codes = snap.docs.map((d) => ({ key: d.id, ...d.data() }));
  if (!codes.length) codes = await seed(db);
  cache = { until: Date.now() + CACHE_MS, codes };
  return codes;
}

async function seed(db) {
  const batch = db.batch();
  const now = new Date();
  const codes = INITIAL_CODES.map((c) => ({ key: codeKey(c.codigo), ...c, activo: true, creadoEn: now, actualizadoEn: now, actualizadoPor: 'carga inicial' }));
  codes.forEach(({ key, ...data }) => batch.set(db.collection(COLLECTION).doc(key), data));
  await batch.commit();
  return codes;
}

/** % de descuento de un código activo, o 0 si no existe o está desactivado. */
async function activePct(db, rawCode) {
  const key = codeKey(rawCode);
  if (!key) return 0;
  const code = (await listCodes(db)).find((c) => c.key === key);
  return code?.activo ? Number(code.pct) || 0 : 0;
}

/** Crea o cambia un código. Devuelve el código guardado o un motivo de rechazo. */
async function saveCode(db, { codigo, pct, tipo, activo = true }, by) {
  const label = String(codigo ?? '').trim().replace(/\s+/g, '');
  const key = codeKey(label);
  const percent = Math.round(Number(pct));
  if (!isValidKey(key)) return { error: 'El código solo puede tener letras, números, & y guion (2 a 40).' };
  if (!(percent >= 1 && percent <= 100)) return { error: 'El descuento debe ser entre 1% y 100%.' };
  if (!TYPES.includes(tipo)) return { error: 'Elige si es matrimonio, alianza o de novios.' };
  const ref = db.collection(COLLECTION).doc(key);
  const now = new Date();
  const existing = await ref.get();
  const data = {
    codigo: label.toUpperCase(), pct: percent, tipo, activo: Boolean(activo),
    actualizadoEn: now, actualizadoPor: by,
    ...(existing.exists ? {} : { creadoEn: now }),
  };
  await ref.set(data, { merge: true });
  cache.until = 0;
  return { code: { key, ...(existing.data() || {}), ...data } };
}

async function setActive(db, rawKey, activo, by) {
  const key = codeKey(rawKey);
  if (!isValidKey(key)) return { error: 'Código no válido.' };
  const ref = db.collection(COLLECTION).doc(key);
  if (!(await ref.get()).exists) return { error: 'Ese código no existe.' };
  const now = new Date();
  await ref.update({ activo: Boolean(activo), actualizadoEn: now, actualizadoPor: by, ...(activo ? {} : { desactivadoEn: now }) });
  cache.until = 0;
  return { ok: true };
}

module.exports = { COLLECTION, INITIAL_CODES, TYPES, codeKey, isValidKey, listCodes, activePct, saveCode, setActive };
