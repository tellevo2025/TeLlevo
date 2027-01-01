/**
 * Pagos — lógica sin pantalla (también se prueba con node:test).
 *
 * La plataforma solo REGISTRA pagos; nunca hace transferencias.
 * - Pago al chofer: vive en la misma reserva (campo `pagoChofer`), así el detalle del
 *   viaje y la pantalla Pagos leen y escriben el mismo registro.
 * - Gastos de van: viven en la colección `vans`, un documento por van y fecha. El gasto
 *   es de la van completa: se cuenta una sola vez aunque la van tenga varios viajes.
 *
 * Los montos se ingresan a mano. Vacío (null) NO es lo mismo que $0.
 */

export const PAY_STATUS = { pendiente: 'Pendiente', pagado: 'Pagado' };
export const PAY_METHOD = { transferencia: 'Transferencia', efectivo: 'Efectivo', otro: 'Otro' };
export const MISSING_PAY_LABEL = 'Falta ingresar pago';

/** Rubros fijos de una van, en el orden en que se muestran. */
export const VAN_COST_ITEMS = [
  { key: 'chofer',  label: 'Chofer de la van' },
  { key: 'bencina', label: 'Bencina' },
  { key: 'tag',     label: 'TAG' },
];

export const formatCLP = (n) => `$${Math.round(Number(n) || 0).toLocaleString('es-CL')}`;

/**
 * Convierte lo que escribe el usuario en un monto entero en pesos.
 * Acepta "20000", "20.000", "$20.000" y " 20 000 ". Vacío → null (sin monto).
 * @returns {{ ok: true, value: number|null } | { ok: false, error: string }}
 */
export function parseCLP(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return { ok: true, value: null };
  if (raw.startsWith('-')) return { ok: false, error: 'El monto no puede ser negativo.' };
  const clean = raw.replace(/^\$/, '').replace(/[.\s]/g, '');
  if (!/^\d+$/.test(clean)) return { ok: false, error: 'Escribe solo números, sin decimales. Ej: 20.000' };
  const value = Number(clean);
  if (!Number.isSafeInteger(value)) return { ok: false, error: 'El monto es demasiado grande.' };
  return { ok: true, value };
}

const isAmount = (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/**
 * Pago al chofer de un viaje, normalizado. Los viajes antiguos pueden no tener nada
 * o tener los campos del módulo de finanzas anterior (montoChofer / pagadoChofer).
 */
export function driverPayOf(trip) {
  const p = trip?.pagoChofer && typeof trip.pagoChofer === 'object' ? trip.pagoChofer : null;
  const legacyAmount = isAmount(trip?.montoChofer) ? trip.montoChofer : null;
  const monto = p && isAmount(p.monto) ? p.monto : (p ? null : legacyAmount);
  const estado = p?.estado === 'pagado' || (!p && trip?.pagadoChofer === true) ? 'pagado' : 'pendiente';
  return {
    monto,
    estado,
    fechaPago:  p?.fechaPago  || '',
    medio:      PAY_METHOD[p?.medio] ? p.medio : '',
    nota:       p?.nota       || '',
    driverId:   p?.driverId   || null,
    driverName: p?.driverName || '',
    creadoPor:  p?.creadoPor  || '',
    creadoEn:   p?.creadoEn   || null,
    editadoPor: p?.editadoPor || '',
    editadoEn:  p?.editadoEn  || null,
  };
}

/** ¿Tiene el viaje un pago al chofer registrado (monto o estado pagado)? */
export const hasDriverPay = (trip) => {
  const pay = driverPayOf(trip);
  return pay.monto !== null || pay.estado === 'pagado';
};

/** Texto del monto: "Falta ingresar pago" si no hay, "$0" si es cero. */
export const driverPayAmountLabel = (trip) => {
  const { monto } = driverPayOf(trip);
  return monto === null ? MISSING_PAY_LABEL : formatCLP(monto);
};

/**
 * Arma el registro a guardar en `pagoChofer`, validando lo ingresado.
 * @returns {{ ok: true, value: object } | { ok: false, error: string }}
 */
export function buildDriverPay(trip, form, actor, now = new Date()) {
  const amount = parseCLP(form.monto);
  if (!amount.ok) return amount;
  if (!PAY_STATUS[form.estado]) return { ok: false, error: 'Elige el estado del pago.' };
  if (form.medio && !PAY_METHOD[form.medio]) return { ok: false, error: 'Medio de pago no válido.' };
  if (form.estado === 'pagado' && amount.value === null) {
    return { ok: false, error: 'Para marcarlo como pagado, ingresa el monto.' };
  }
  if (form.fechaPago && !/^\d{4}-\d{2}-\d{2}$/.test(form.fechaPago)) {
    return { ok: false, error: 'Fecha de pago no válida.' };
  }
  const prev = driverPayOf(trip);
  const stamp = now.toISOString();
  return {
    ok: true,
    value: {
      monto:      amount.value,
      estado:     form.estado,
      fechaPago:  form.estado === 'pagado' ? (form.fechaPago || stamp.slice(0, 10)) : (form.fechaPago || ''),
      medio:      form.medio || '',
      nota:       String(form.nota || '').trim().slice(0, 500),
      driverId:   trip.driverId || null,
      driverName: trip.driverName || '',
      creadoPor:  prev.creadoPor || actor,
      creadoEn:   prev.creadoEn || stamp,
      editadoPor: actor,
      editadoEn:  stamp,
    },
  };
}

/**
 * ¿Hay que advertir antes de cambiar el chofer o cancelar? Solo si ya hay un pago
 * registrado. Nunca se borra ni se traspasa el pago: queda guardado con el chofer
 * que lo recibió (pagoChofer.driverName).
 */
export function driverPayWarning(trip, action) {
  if (!hasDriverPay(trip)) return '';
  const pay = driverPayOf(trip);
  const who = pay.driverName || trip.driverName || 'el chofer anterior';
  const what = pay.estado === 'pagado' ? `ya está marcado como PAGADO a ${who}` : `tiene un pago registrado para ${who}`;
  const amount = pay.monto === null ? '' : ` (${formatCLP(pay.monto)})`;
  const tail = action === 'cancel'
    ? 'El pago queda guardado tal como está; no se borra.'
    : 'El pago queda guardado a nombre de quien lo recibió; no se traspasa al nuevo chofer.';
  return `Este viaje ${what}${amount}. ${tail} ¿Seguir?`;
}

/* ══════════════════════════════════════════
   Vans
══════════════════════════════════════════ */

const itemAmount = (item) => (item && isAmount(item.monto) ? item.monto : 0);

/** Rubros de una van listos para mostrar o sumar, con las externalidades al final. */
export function vanCostLines(van) {
  const gastos = van?.gastos || {};
  const fixed = VAN_COST_ITEMS.map(({ key, label }) => ({ key, label, ...emptyCost(), ...(gastos[key] || {}) }));
  const extras = (Array.isArray(gastos.externalidades) ? gastos.externalidades : [])
    .map((x, i) => ({ key: `ext-${i}`, label: x.descripcion || 'Externalidad', ...emptyCost(), ...x }));
  return [...fixed, ...extras];
}

export function emptyCost() {
  return { monto: null, quienPago: '', quienPagoId: null, estado: 'pendiente', fechaPago: '' };
}

/** Total de la van = chofer + bencina + TAG + externalidades. Una sola vez por van. */
export const vanTotal = (van) => vanCostLines(van).reduce((sum, line) => sum + itemAmount(line), 0);

export const vanPaidTotal = (van) => vanCostLines(van)
  .filter((line) => line.estado === 'pagado').reduce((sum, line) => sum + itemAmount(line), 0);

/** Estado general de la van: sin gastos, pendiente, parcial o pagado. */
export function vanPayState(van) {
  const lines = vanCostLines(van).filter((l) => l.monto !== null && l.monto !== undefined);
  if (!lines.length) return 'sin-gastos';
  const paid = lines.filter((l) => l.estado === 'pagado').length;
  if (paid === lines.length) return 'pagado';
  return paid ? 'parcial' : 'pendiente';
}

export const VAN_PAY_LABEL = { 'sin-gastos': 'Sin gastos', pendiente: 'Pendiente', parcial: 'Pago parcial', pagado: 'Pagado' };

/**
 * Valida y normaliza los gastos de una van antes de guardarlos.
 * @param {object} form { chofer:{monto,quienPago,estado,fechaPago}, bencina, tag, externalidades:[{descripcion,monto,nota,...}] }
 */
export function buildVanCosts(form) {
  const out = {};
  for (const { key, label } of VAN_COST_ITEMS) {
    const line = normalizeCost(form?.[key], label);
    if (!line.ok) return line;
    out[key] = line.value;
  }
  out.externalidades = [];
  for (const [i, x] of (form?.externalidades || []).entries()) {
    const descripcion = String(x?.descripcion || '').trim();
    if (!descripcion) return { ok: false, error: `La externalidad ${i + 1} necesita una descripción.` };
    const line = normalizeCost(x, descripcion);
    if (!line.ok) return line;
    out.externalidades.push({ descripcion: descripcion.slice(0, 120), nota: String(x.nota || '').trim().slice(0, 300), ...line.value });
  }
  return { ok: true, value: out };
}

function normalizeCost(line, label) {
  const amount = parseCLP(line?.monto);
  if (!amount.ok) return { ok: false, error: `${label}: ${amount.error}` };
  const estado = line?.estado === 'pagado' ? 'pagado' : 'pendiente';
  if (estado === 'pagado' && amount.value === null) return { ok: false, error: `${label}: ingresa el monto para marcarlo pagado.` };
  return {
    ok: true,
    value: {
      monto: amount.value,
      quienPago: String(line?.quienPago || '').trim().slice(0, 80),
      quienPagoId: line?.quienPagoId || null,
      estado,
      fechaPago: estado === 'pagado' ? (line?.fechaPago || new Date().toISOString().slice(0, 10)) : (line?.fechaPago || ''),
    },
  };
}

/* ══════════════════════════════════════════
   Resumen para la pantalla Pagos
══════════════════════════════════════════ */

/**
 * Resume pagos a choferes y gastos de vans de un período.
 * Solo cuentan los viajes con chofer asignado y que no estén cancelados, salvo que ya
 * tengan un pago registrado (ese pago existió y no se esconde).
 */
export function summarizePayments(trips, vans) {
  const payable = trips.filter((t) => (t.driverId && t.status !== 'cancelled') || hasDriverPay(t));
  let driversTotal = 0, driversPaid = 0, missing = 0;
  for (const t of payable) {
    const pay = driverPayOf(t);
    if (pay.monto === null) { missing += 1; continue; }
    driversTotal += pay.monto;
    if (pay.estado === 'pagado') driversPaid += pay.monto;
  }
  const vansTotal = vans.reduce((s, v) => s + vanTotal(v), 0);
  const vansPaid  = vans.reduce((s, v) => s + vanPaidTotal(v), 0);
  const total = driversTotal + vansTotal;
  const paid  = driversPaid + vansPaid;
  return { driversTotal, vansTotal, total, paid, pending: total - paid, missing, trips: payable };
}

/**
 * Gastos de van que alguien pagó de su bolsillo: se le devuelven a esa persona.
 * Solo los que tienen monto y quién pagó.
 */
export function vanReimbursements(vans) {
  return vans.flatMap((van) => vanCostLines(van)
    .filter((l) => l.monto !== null && l.monto !== undefined && String(l.quienPago || '').trim())
    .map((l) => ({
      vanId: van.id, vanName: van.nombre || 'Van', fecha: van.fecha, key: l.key, label: l.label,
      monto: l.monto, estado: l.estado, quienPago: String(l.quienPago).trim(), quienPagoId: l.quienPagoId || null,
    })));
}

/**
 * Agrupa por chofer lo que se le debe: sus viajes y los gastos de van que pagó él.
 * Quien pagó un gasto sin ser chofer de la lista queda en su propio grupo, por nombre.
 */
export function groupByDriver(trips, reimbursements = []) {
  const groups = new Map();
  const nameKey = (name) => `nombre:${String(name).trim().toLowerCase()}`;
  for (const t of trips) {
    const pay = driverPayOf(t);
    const id = pay.driverId || t.driverId || 'sin-chofer';
    const name = pay.driverName || t.driverName || 'Sin chofer';
    if (!groups.has(id)) groups.set(id, { driverId: id, driverName: name, trips: [], reimbursements: [], total: 0, pending: 0, missing: 0 });
    const g = groups.get(id);
    g.trips.push(t);
    if (pay.monto === null) g.missing += 1;
    else {
      g.total += pay.monto;
      if (pay.estado !== 'pagado') g.pending += pay.monto;
    }
  }
  for (const r of reimbursements) {
    const byName = [...groups.values()].find((g) => g.driverName.trim().toLowerCase() === r.quienPago.toLowerCase());
    const id = r.quienPagoId || byName?.driverId || nameKey(r.quienPago);
    if (!groups.has(id)) groups.set(id, { driverId: id, driverName: r.quienPago, trips: [], reimbursements: [], total: 0, pending: 0, missing: 0 });
    const g = groups.get(id);
    g.reimbursements.push(r);
    g.total += r.monto;
    if (r.estado !== 'pagado') g.pending += r.monto;
  }
  return [...groups.values()].sort((a, b) => a.driverName.localeCompare(b.driverName, 'es'));
}

/* ==========================================
   SECCIÓN: Flujo de caja (estado financiero)
========================================== */

/** Precio final del viaje: el manual del admin manda sobre el cotizado. */
export function tripTotal(trip) {
  const manual = trip.precioManual;
  if (manual !== null && manual !== undefined && manual !== '') return Number(manual) || 0;
  return Number(trip.cotizacion?.total ?? trip.cotizacion?.precio ?? 0) || 0;
}

/**
 * Lo que el cliente ya pagó: el total si está saldado; si solo pagó el abono,
 * el abono registrado (o la mitad, que es lo que se cobra por defecto).
 */
export function clientPaidOf(trip) {
  const total = tripTotal(trip);
  if (trip.saldoRecibido || trip.status === 'saldado') return total;
  if (trip.abonoRecibido) return trip.abonoMonto !== null && trip.abonoMonto !== undefined ? Number(trip.abonoMonto) || 0 : Math.round(total / 2);
  return 0;
}

/**
 * Estado financiero del período, total y por día.
 * Ingresos: lo cobrado a clientes. Gastos: pago a choferes anotado (pagado o por pagar)
 * y gastos de vans, cada van una sola vez. Los viajes cancelados no suman ingresos.
 */
export function buildCashFlow(trips, vans) {
  const days = new Map();
  const day = (fecha) => {
    if (!days.has(fecha)) days.set(fecha, { fecha, ingresos: 0, porCobrar: 0, choferes: 0, vans: 0, viajes: 0 });
    return days.get(fecha);
  };
  for (const t of trips) {
    const fecha = String(t.fecha || '').slice(0, 10);
    if (!fecha) continue;
    const pay = driverPayOf(t);
    const cancelled = t.status === 'cancelled';
    if (cancelled && pay.monto === null) continue;
    const d = day(fecha);
    if (!cancelled) {
      const paid = clientPaidOf(t);
      d.ingresos += paid;
      d.porCobrar += Math.max(0, tripTotal(t) - paid);
      d.viajes += 1;
    }
    if (pay.monto !== null) d.choferes += pay.monto;
  }
  for (const v of vans) day(v.fecha).vans += vanTotal(v);
  const list = [...days.values()]
    .map((d) => ({ ...d, gastos: d.choferes + d.vans, resultado: d.ingresos - d.choferes - d.vans }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
  const sum = (k) => list.reduce((s, d) => s + d[k], 0);
  return {
    ingresos: sum('ingresos'), porCobrar: sum('porCobrar'), choferes: sum('choferes'), vans: sum('vans'),
    gastos: sum('gastos'), resultado: sum('resultado'), viajes: sum('viajes'), days: list,
  };
}
