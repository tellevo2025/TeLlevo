/*
  api/codigos.js — Vercel Serverless Function
  GET  ?c=CODIGO   → { valido, pct }  (formulario público: solo responde por el código escrito,
                                       nunca entrega la lista completa)
  POST (sesión del panel) { accion: 'listar' | 'guardar' | 'activar', ... } → administrar códigos.
*/
const admin = require('firebase-admin');
const { listCodes, activePct, saveCode, setActive, codeKey } = require('./_codigos');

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

const toIso = (v) => (v?.toDate ? v.toDate().toISOString() : v instanceof Date ? v.toISOString() : null);
const publicCode = (c) => ({
  key: c.key, codigo: c.codigo || c.key, pct: Number(c.pct) || 0, tipo: c.tipo || 'matrimonio', activo: Boolean(c.activo),
  actualizadoEn: toIso(c.actualizadoEn), actualizadoPor: c.actualizadoPor || '', desactivadoEn: toIso(c.desactivadoEn),
});

module.exports = async function handler(req, res) {
  if (!db) return res.status(500).json({ ok: false, reason: 'db' });

  if (req.method === 'GET') {
    const raw = String(req.query?.c || '').slice(0, 60);
    try {
      const pct = await activePct(db, raw);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({ valido: pct > 0, pct, key: codeKey(raw) });
    } catch (e) {
      console.error('codigos GET:', e.message);
      return res.status(500).json({ valido: false, pct: 0, reason: 'db' });
    }
  }
  if (req.method !== 'POST') return res.status(405).json({ ok: false, reason: 'method' });

  let user;
  try {
    user = await admin.auth().verifyIdToken((req.headers.authorization || '').replace(/^Bearer\s+/i, ''));
  } catch {
    return res.status(401).json({ ok: false, reason: 'auth' });
  }
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  const by = user.email || user.uid;

  try {
    switch (body?.accion) {
      case 'listar':
        return res.status(200).json({ ok: true, codes: (await listCodes(db, { fresh: true })).map(publicCode) });
      case 'guardar': {
        const result = await saveCode(db, body, by);
        return result.error ? res.status(400).json({ ok: false, reason: result.error }) : res.status(200).json({ ok: true, code: publicCode(result.code) });
      }
      case 'activar': {
        const result = await setActive(db, body.key, body.activo, by);
        return result.error ? res.status(400).json({ ok: false, reason: result.error }) : res.status(200).json({ ok: true });
      }
      default:
        return res.status(400).json({ ok: false, reason: 'accion' });
    }
  } catch (e) {
    console.error('codigos POST:', e.message);
    return res.status(500).json({ ok: false, reason: 'db' });
  }
};
