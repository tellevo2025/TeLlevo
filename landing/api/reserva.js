/*
  api/reserva.js — Vercel Serverless Function
  1. Guarda la reserva en Firestore (para el panel admin)
  2. Reenvía al GAS para emails + Google Calendar, con el ID de la reserva
     para que el panel pueda actualizar después el mismo evento y la misma fila
*/
const admin = require('firebase-admin');

const GAS_URL = process.env.APPSCRIPT_URL || process.env.appscritp || '';

// ── Firebase Admin ─────────────────────────────────────────────────────────
if (!admin.apps.length) {
  try {
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId:   process.env.FIREBASE_PROJECT_ID,
        privateKey: (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      }),
    });
  } catch (e) { console.error('Firebase Admin init error:', e.message); }
}
const db = admin.apps.length ? admin.firestore() : null;

// ── Descuentos ─────────────────────────────────────────────────────────────
// Los códigos viven en Firestore y se administran desde el panel (ver api/_codigos.js).
const { activePct } = require('./_codigos');

const ipCounts       = new Map();
const RATE_WINDOW_MS = 60 * 60 * 1000;
const RATE_MAX       = 5;
const normalizeCode  = (c) => (c || '').toUpperCase().replace(/\s+/g, '');

// ── Límite de reserva nocturna (hora de Santiago) ──────────────────────────
const BOOKING_CUTOFF_HOUR = 20;
const NIGHT_END = '06:00';
function santiagoNow(date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}`, hour: Number(parts.hour) };
}
const nextDayISO = (iso) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};
/** 'ok' | 'pasada' | 'whatsapp' — ver bookingSlotStatus en src/js/main.js */
function bookingSlotStatus(fecha, hora, now = santiagoNow()) {
  const h = String(hora || '').padStart(5, '0').slice(0, 5);
  if (!fecha || !hora) return 'ok';
  const slot = `${fecha} ${h}`;
  if (slot <= `${now.date} ${now.time}`) return 'pasada';
  const nightLimit = now.hour >= BOOKING_CUTOFF_HOUR ? `${nextDayISO(now.date)} ${NIGHT_END}`
    : now.time < NIGHT_END ? `${now.date} ${NIGHT_END}` : null;
  return nightLimit && slot < nightLimit ? 'whatsapp' : 'ok';
}

// ── Datos obligatorios ─────────────────────────────────────────────────────
// La landing ya los exige paso a paso, pero el servidor es la última barrera:
// una reserva sin estos datos no se guarda ni se envía a correos/calendario.
const digits = (v) => v.replace(/\D/g, '');
const REQUIRED_FIELDS = {
  fechaViaje:   (v) => /^\d{4}-\d{2}-\d{2}$/.test(v),
  horaViaje:    (v) => /^\d{1,2}:\d{2}/.test(v),
  nombre:       (v) => v.length >= 2,
  telefono:     (v) => digits(v).length >= 8,
  correo:       (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
  centroEvento: (v) => v.length >= 5,
  destino:      (v) => v.length >= 5,
  marcaModelo:  (v) => v.length >= 2,
  patente:      (v) => v.replace(/[\s.-]/g, '').length >= 4,
  transmision:  (v) => v.length > 0,
  seguro:       (v) => v.length > 0,
  personas:     (v) => v.length > 0,
};
/** Lista los campos obligatorios vacíos o inválidos. */
const missingFields = (params) => Object.entries(REQUIRED_FIELDS)
  .filter(([field, isValid]) => !isValid((params.get(field) || '').trim()))
  .map(([field]) => field);

// La landing envía este texto cuando no hay paradas; guardarlo haría que el panel lo cuente como una.
const NO_STOP_PLACEHOLDER = 'sin parada adicional';
const normalizeStops = (stops) => (stops.trim().toLowerCase() === NO_STOP_PLACEHOLDER ? '' : stops.trim());

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).send('Method Not Allowed');

  const formToken = process.env.FORM_TOKEN;
  const params = new URLSearchParams(
    typeof req.body === 'string' ? req.body : new URLSearchParams(req.body).toString()
  );

  if (params.get('_hp')) return res.status(200).send('✅');

  if (formToken && params.get('_token') !== formToken) {
    console.warn('Token inválido desde IP:', req.headers['x-forwarded-for']);
    return res.status(403).send('⛔');
  }

  const ip    = (req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
  const now   = Date.now();
  const entry = ipCounts.get(ip) || { count: 0, since: now };
  if (now - entry.since > RATE_WINDOW_MS) { entry.count = 0; entry.since = now; }
  entry.count++;
  ipCounts.set(ip, entry);
  if (entry.count > RATE_MAX) return res.status(429).send('⛔');

  const missing = missingFields(params);
  if (missing.length) {
    console.warn('Reserva rechazada por datos incompletos:', missing.join(', '));
    return res.status(422).send(`⚠ Faltan datos: ${missing.join(', ')}`);
  }

  // Misma regla que el formulario (src/js/main.js, bookingSlotStatus): desde las 20:00
  // hasta las 06:00 los viajes de esa noche se coordinan por WhatsApp.
  const slotStatus = bookingSlotStatus(params.get('fechaViaje'), params.get('horaViaje'));
  if (slotStatus !== 'ok') {
    return res.status(422).send(slotStatus === 'pasada'
      ? '⚠ Esa hora ya pasó.'
      : '⚠ Después de las 20:00 los viajes de esta noche se coordinan por WhatsApp.');
  }

  const rawCode     = normalizeCode(params.get('codigoDescuento') || '');
  let discountPct = 0;
  try { discountPct = db ? await activePct(db, rawCode) : 0; }
  catch (e) { console.error('Código de descuento no verificado:', e.message); }

  // El form envía 'cotizacionData' (camelCase)
  let cotizacion = null;
  try { cotizacion = JSON.parse(params.get('cotizacionData') || 'null'); } catch { /* noop */ }
  const quoteId = cotizacion?.quoteId || null;

  // ── 1. Guardar en Firestore ──────────────────────────────────────────────
  let reservationRef = null;
  if (db) {
    try {
      reservationRef = db.collection('reservations').doc();
      await reservationRef.set({
        createdAt:    admin.firestore.FieldValue.serverTimestamp(),
        updatedAt:    admin.firestore.FieldValue.serverTimestamp(),
        status:       'pending',
        driverId:     null,
        driverName:   null,
        nombre:          params.get('nombre')           || '',
        email:           params.get('correo')           || '',
        telefono:        params.get('telefono')         || '',
        telefono2:       params.get('telefono2')        || '',
        fecha:           params.get('fechaViaje')       || '',
        hora:            params.get('horaViaje')        || '',
        // Copia inmutable de lo que eligió el cliente: el admin edita fecha/hora, nunca estos.
        fechaCliente:    params.get('fechaViaje')       || '',
        horaCliente:     params.get('horaViaje')        || '',
        origen:          params.get('centroEvento')     || '',
        destino:         params.get('destino')          || '',
        paradas:         params.get('paradas')          || '0',
        paradaAdicional: normalizeStops(params.get('paradaAdicional') || ''),
        patente:         (params.get('patente') || '').trim().toUpperCase(),
        marcaModelo:     params.get('marcaModelo')      || '',
        transmision:     params.get('transmision')      || '',
        seguro:          params.get('seguro')           || '',
        personas:        params.get('personas')         || '',
        codigoDescuento: rawCode,
        descuentoPct:    discountPct,
        cotizacion,
        quoteId,
        ip,
      });
    } catch (e) { console.error('Error guardando en Firestore:', e.message); }
  }

  // ── 2. Reenviar al GAS (emails + calendario) ────────────────────────────
  // Debe ser await — en serverless, el proceso muere al enviar la respuesta
  if (GAS_URL) {
    try {
      // Agregar campos de precio explícitos para que el GAS los encuentre
      // sin importar el nombre que espere (precio, precioTotal, total, etc.)
      const gasParams = new URLSearchParams(params);
      if (cotizacion?.total      != null) gasParams.set('precio',      String(cotizacion.total));
      if (cotizacion?.total      != null) gasParams.set('precioTotal', String(cotizacion.total));
      if (cotizacion?.distanciaKm != null) gasParams.set('distanciaKm', String(cotizacion.distanciaKm));
      if (cotizacion?.precioBase != null) gasParams.set('precioBase',  String(cotizacion.precioBase));
      if (cotizacion?.descuento  != null) gasParams.set('descuento',   String(cotizacion.descuento));
      if (discountPct > 0)                gasParams.set('descuentoPct', String(discountPct));
      if (rawCode)                        gasParams.set('alianza', rawCode);
      if (reservationRef)                 gasParams.set('reservaId', reservationRef.id);

      const gasText = await fetch(GAS_URL, {
        method:  'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body:    gasParams.toString(),
      }).then(r => r.text()).then(t => t.trim());

      // Cupo por hora agotado (solo si el Apps Script tiene un límite configurado):
      // la reserva no debe quedar en el panel si no quedó en la hoja ni en el calendario.
      if (gasText.startsWith('⛔')) {
        if (reservationRef) await reservationRef.delete();
        return res.status(200).setHeader('Content-Type', 'text/plain').send('⛔');
      }
      if (reservationRef && gasText.startsWith('✅')) {
        await reservationRef.update({
          calendarSync: {
            fecha:  params.get('fechaViaje') || '',
            hora:   params.get('horaViaje')  || '',
            nombre: params.get('nombre')     || '',
          },
        });
      }
    } catch (e) { console.error('GAS forward error:', e.message); }
  }

  return res.status(200).setHeader('Content-Type', 'text/plain').send('✅');
};

