/*
  main.js — TeLlevo Landing Page
  Navbar · Modal T&C · Calendario personalizado · Formulario 4 pasos · Autocomplete OSM
*/

// Endpoint de reserva: Vercel serverless function (oculta la URL del AppScript al cliente).
const SUBMIT_ENDPOINT = '/api/reserva';
// Se activa solo al aceptar los términos; cualquier otro envío del formulario se ignora.
let submitConfirmed = false;
const FORM_TOKEN = '%%FORM_TOKEN%%'; // inyectado en build desde variable de entorno

// ─── NAVBAR ───────────────────────────────────────────────────────────────────
const initNavbar = () => {
  const navbar  = document.getElementById('navbar');
  const toggle  = navbar.querySelector('.navbar__toggle');
  const mobileMenu = document.getElementById('mobile-menu');

  let scrolled = null;
  const syncNavbar = () => {
    const now = window.scrollY > 20;
    if (now === scrolled) return;
    scrolled = now;
    navbar.classList.toggle('navbar--scrolled', now);
  };
  window.addEventListener('scroll', syncNavbar, { passive: true });
  syncNavbar();

  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') === 'true';
    toggle.setAttribute('aria-expanded', String(!open));
    toggle.classList.toggle('navbar__toggle--open', !open);
    mobileMenu.hidden = open;
  });

  mobileMenu.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', () => {
      toggle.setAttribute('aria-expanded', 'false');
      toggle.classList.remove('navbar__toggle--open');
      mobileMenu.hidden = true;
    });
  });
};

// ─── SMOOTH SCROLL ────────────────────────────────────────────────────────────
const initSmoothScroll = () => {
  document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', e => {
      const id = anchor.getAttribute('href').slice(1);
      const target = document.getElementById(id);
      if (!target) return;
      e.preventDefault();
      window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - 80, behavior: 'smooth' });
    });
  });
};

// ─── MODAL TÉRMINOS Y CONDICIONES ────────────────────────────────────────────
const initModal = () => {
  const modal     = document.getElementById('tyc-modal');
  const openConfirm = document.getElementById('open-tyc-confirm');
  const openFooter  = document.getElementById('open-tyc-footer');
  const cancelBtn   = document.getElementById('cancel-tyc');
  const acceptBtn   = document.getElementById('accept-tyc');

  const open = () => {
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    cancelBtn.focus();
  };
  const close = () => {
    modal.hidden = true;
    document.body.style.overflow = '';
  };

  // "Confirmar reserva" en step 4: valida primero, luego abre modal
  openConfirm?.addEventListener('click', () => {
    if (!stepValidators[4]()) {
      const firstErr = document.querySelector('.form-group__input--invalid');
      firstErr?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    open();
  });

  // Abrir desde footer (solo muestra T&C, sin submit)
  openFooter?.addEventListener('click', open);

  // Cancelar: cierra sin enviar
  cancelBtn?.addEventListener('click', close);

  // Aceptar: cierra modal y envía el formulario (único camino válido para enviar)
  acceptBtn?.addEventListener('click', () => {
    close();
    submitConfirmed = true;
    document.getElementById('booking-form').requestSubmit();
  });

  // Cerrar con Escape
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !modal.hidden) close();
  });
};

// ─── CALENDARIO PERSONALIZADO ─────────────────────────────────────────────────
/** Lo define initCalendar: deja elegida una fecha (AAAA-MM-DD) en el calendario del formulario. */
let selectCalendarDate = () => {};

const initCalendar = () => {
  const widget    = document.getElementById('calendar-widget');
  const daysEl    = document.getElementById('cal-days');
  const titleEl   = document.getElementById('cal-title');
  const selectedEl = document.getElementById('cal-selected');
  const hiddenInput = document.getElementById('fechaViaje');

  const months = ['Enero','Febrero','Marzo','Abril','Mayo','Junio',
                  'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
  const days   = ['Do','Lu','Ma','Mi','Ju','Vi','Sá'];

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let current = new Date(today.getFullYear(), today.getMonth(), 1);

  const fmt = (d) => {
    const yyyy = d.getFullYear();
    const mm   = String(d.getMonth() + 1).padStart(2, '0');
    const dd   = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  const render = () => {
    const year  = current.getFullYear();
    const month = current.getMonth();

    titleEl.textContent = `${months[month]} ${year}`;
    daysEl.innerHTML = '';

    const firstDow  = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    // Celdas vacías antes del primer día
    for (let i = 0; i < firstDow; i++) {
      const el = document.createElement('div');
      el.className = 'calendar-day calendar-day--empty';
      el.setAttribute('aria-hidden', 'true');
      daysEl.appendChild(el);
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const date    = new Date(year, month, d);
      const dateStr = fmt(date);
      const isPast  = date < today;
      const isToday = date.getTime() === today.getTime();
      const isSel   = hiddenInput.value === dateStr;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'calendar-day';
      btn.textContent = d;
      btn.setAttribute('aria-label', `${d} de ${months[month]} de ${year}`);

      if (isPast) {
        btn.disabled = true;
        btn.classList.add('calendar-day--past');
      } else {
        if (isToday)  btn.classList.add('calendar-day--today');
        if (isSel)    btn.classList.add('calendar-day--selected');

        btn.addEventListener('click', () => {
          hiddenInput.value = dateStr;
          document.getElementById('fechaViaje-error').textContent = '';

          // Mostrar horas y resetear selección previa
          const horaSection = document.getElementById('hora-section');
          horaSection.hidden = false;
          document.getElementById('horaViaje').value = '';
          updateBookingCutoff();

          // Actualizar texto de fecha seleccionada
          const [y, m, dd2] = dateStr.split('-');
          selectedEl.textContent = `Fecha seleccionada: ${parseInt(dd2)} de ${months[parseInt(m) - 1]} de ${y}`;

          render();

          horaSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
      }

      daysEl.appendChild(btn);
    }
  };

  // El cotizador deja elegida en el formulario la fecha que ya puso.
  selectCalendarDate = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    if (!y || date < today) return;
    hiddenInput.value = iso;
    current = new Date(y, m - 1, 1);
    document.getElementById('fechaViaje-error').textContent = '';
    document.getElementById('hora-section').hidden = false;
    document.getElementById('horaViaje').value = '';
    updateBookingCutoff();
    selectedEl.textContent = `Fecha seleccionada: ${d} de ${months[m - 1]} de ${y}`;
    render();
  };

  document.getElementById('cal-prev').addEventListener('click', () => {
    // No retroceder más allá del mes actual
    const minMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    if (current <= minMonth) return;
    current.setMonth(current.getMonth() - 1);
    render();
  });

  document.getElementById('cal-next').addEventListener('click', () => {
    current.setMonth(current.getMonth() + 1);
    render();
  });

  render();
};

// ─── LÍMITE DE RESERVA NOCTURNA ───────────────────────────────────────────────
// Desde las 20:00 hasta las 06:00 no se reservan por la web los viajes de esa misma
// noche (hasta las 06:00): se derivan a WhatsApp para revisar disponibilidad.
// Ej.: viernes 21:00 → sábado 02:00 va a WhatsApp; sábado 23:00 sí se reserva.
// api/reserva.js aplica la misma regla. Siempre con la hora de Santiago.
const BOOKING_CUTOFF_HOUR = 20;
const NIGHT_END = '06:00';
const WHATSAPP_NUMBER = '56954873548';

/** Fecha (AAAA-MM-DD) y hora (HH:MM) actuales en Santiago, sin importar el reloj del equipo. */
const santiagoNow = (date = new Date()) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).map(p => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}`, hour: Number(parts.hour) };
};

const nextDayISO = (iso) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/**
 * ¿Se puede reservar este viaje por la web ahora?
 * @returns {'ok' | 'pasada' | 'whatsapp'}
 */
const bookingSlotStatus = (fecha, hora, now = santiagoNow()) => {
  if (!fecha || !hora) return 'ok';
  const slot = `${fecha} ${hora}`;
  if (slot <= `${now.date} ${now.time}`) return 'pasada';
  const nightLimit = now.hour >= BOOKING_CUTOFF_HOUR ? `${nextDayISO(now.date)} ${NIGHT_END}`
    : now.time < NIGHT_END ? `${now.date} ${NIGHT_END}` : null;
  return nightLimit && slot < nightLimit ? 'whatsapp' : 'ok';
};

/** Muestra u oculta el aviso de WhatsApp según la fecha y hora elegidas. */
const updateBookingCutoff = () => {
  const fecha = document.getElementById('fechaViaje')?.value;
  const hora  = document.getElementById('horaViaje')?.value;
  const box   = document.getElementById('booking-cutoff');
  const errEl = document.getElementById('horaViaje-error');
  const status = bookingSlotStatus(fecha, hora);
  if (box) box.hidden = status !== 'whatsapp';
  if (status === 'whatsapp') {
    const [y, m, d] = fecha.split('-');
    const text = `Hola TeLlevo, quiero un chofer de reemplazo para el ${d}-${m}-${y} a las ${hora}. ¿Tienen disponibilidad?`;
    document.getElementById('booking-cutoff-link').href = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
  }
  if (errEl) errEl.textContent = status === 'pasada' ? 'Esa hora ya pasó. Elige otra hora o fecha.' : '';
  return status;
};

// ─── HORAS ────────────────────────────────────────────────────────────────────
const initHoras = () => {
  const select = document.getElementById('horaViaje');
  if (!select) return;
  select.addEventListener('change', updateBookingCutoff);
};



// ─── PASOS ────────────────────────────────────────────────────────────────────
const stepValidators = {
  1: () => {
    let ok = true;
    if (!document.getElementById('fechaViaje').value) {
      document.getElementById('fechaViaje-error').textContent = 'Selecciona la fecha del evento.';
      ok = false;
    }
    if (!document.getElementById('horaViaje').value) {
      document.getElementById('horaViaje-error').textContent = 'Selecciona la hora de recogida.';
      ok = false;
    } else if (ok && updateBookingCutoff() !== 'ok') {
      ok = false; // la hora ya pasó, o es esta noche después de las 20:00 (va a WhatsApp)
    }
    return ok;
  },
  2: () => {
    let ok = true;
    const checks = {
      centroEvento: 'Ingresa la dirección de origen.',
      destino:      'Ingresa la dirección de destino.',
    };
    Object.entries(checks).forEach(([id, msg]) => {
      const el = document.getElementById(id);
      if (el.value.trim().length < 5) {
        document.getElementById(`${id}-error`).textContent = msg;
        el.classList.add('form-group__input--invalid');
        ok = false;
      }
    });
    // Validar todas las paradas dinámicas si el checkbox está marcado
    if (document.getElementById('parada-check')?.checked) {
      document.querySelectorAll('#paradas-list .parada-item').forEach((item, i) => {
        const input = item.querySelector('input[type="text"]');
        const errEl = item.querySelector('.form-group__error');
        if (input && !input.value.trim()) {
          if (errEl) errEl.textContent = `Ingresa la dirección de la parada ${i + 1}.`;
          input.classList.add('form-group__input--invalid');
          ok = false;
        }
      });
    }
    return ok;
  },
  3: () => {
    let ok = true;
    const checks = {
      nombre:   { msg: 'Ingresa tu nombre completo.',    test: v => v.trim().length >= 2 },
      telefono: { msg: 'Ingresa tu número de teléfono.', test: v => v.replace(/\D/g, '').length >= 8 },
      correo:   { msg: 'Ingresa un correo válido.',       test: v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) },
    };
    Object.entries(checks).forEach(([id, { msg, test }]) => {
      const el = document.getElementById(id);
      const errEl = document.getElementById(`${id}-error`);
      if (!test(el.value)) {
        if (errEl) errEl.textContent = msg;
        el.classList.add('form-group__input--invalid');
        ok = false;
      }
    });
    return ok;
  },
  4: () => {
    let ok = true;
    const checks = {
      marcaModelo: { msg: 'Ingresa la marca y modelo del auto.', test: v => v.trim().length >= 2 },
      patente:     { msg: 'Ingresa la patente del vehículo.',    test: v => v.trim().length >= 4 },
      transmision: { msg: 'Selecciona el tipo de transmisión.',  test: v => !!v },
      seguro:      { msg: 'Indica si el auto tiene seguro.',     test: v => !!v },
      personas:    { msg: 'Indica cuántos pasajeros van.',        test: v => !!v },
    };
    Object.entries(checks).forEach(([id, { msg, test }]) => {
      const el = document.getElementById(id);
      const errEl = document.getElementById(`${id}-error`);
      if (!test(el.value)) {
        if (errEl) errEl.textContent = msg;
        el.classList.add('form-group__input--invalid');
        ok = false;
      }
    });
    return ok;
  },
};

// Lo que dice la mascota en cada paso de la reserva
const GUIDE_LINES = {
  1: '¿Cuándo te buscamos?',
  2: '¿Desde dónde y a dónde?',
  3: '¿Cómo te contactamos?',
  4: '¡Último paso: tu auto!',
};

/**
 * Lleva a la mascota sobre el número del paso activo (con un salto) y cambia su globo.
 * @param {number} step Paso activo (1 a 4).
 */
const moveBookingGuide = (step) => {
  const progress = document.querySelector('.booking-progress');
  const guide = progress?.querySelector('.booking-progress__guide');
  const num = progress?.querySelector(`.booking-progress__step[data-step="${step}"] .booking-progress__num`);
  if (!guide || !num) return;
  const x = num.getBoundingClientRect().left - progress.getBoundingClientRect().left + num.offsetWidth / 2;
  progress.style.setProperty('--guide-x', `${x}px`);
  // El globo no puede salirse de la caja: se corre hacia adentro y su punta sigue a la mascota.
  const bubbleEl = document.getElementById('booking-bubble');
  if (bubbleEl) {
    const half = bubbleEl.offsetWidth / 2;
    const inside = Math.min(Math.max(x, half), progress.clientWidth - half);
    progress.style.setProperty('--bubble-shift', `${inside - x}px`);
  }
  guide.classList.remove('booking-progress__guide--hop');
  void guide.offsetWidth;
  guide.classList.add('booking-progress__guide--hop');
  const bubble = document.getElementById('booking-bubble');
  if (bubble && GUIDE_LINES[step]) {
    bubble.textContent = GUIDE_LINES[step];
    bubble.classList.remove('booking-progress__bubble--swap');
    void bubble.offsetWidth;
    bubble.classList.add('booking-progress__bubble--swap');
  }
};

const goToStep = (to) => {
  document.querySelectorAll('.form-step').forEach(s => {
    const isTarget = parseInt(s.dataset.step) === to;
    s.hidden = !isTarget;
    if (isTarget) {
      s.classList.remove('form-step--enter');
      s.offsetHeight;
      s.classList.add('form-step--enter');
    }
  });

  document.querySelectorAll('.booking-progress__step').forEach((s, i) => {
    const n = i + 1;
    s.classList.remove('booking-progress__step--active', 'booking-progress__step--done');
    if (n === to) s.classList.add('booking-progress__step--active');
    if (n < to)   s.classList.add('booking-progress__step--done');
  });

  document.querySelectorAll('.booking-progress__line').forEach((l, i) => {
    l.classList.toggle('booking-progress__line--done', i + 1 < to);
  });

  window.scrollTo({ top: document.getElementById('reserva').getBoundingClientRect().top + window.scrollY - 90, behavior: 'smooth' });
  moveBookingGuide(to);
};

const initSteps = () => {
  document.querySelectorAll('.step-next').forEach(btn => {
    btn.addEventListener('click', () => {
      const current = parseInt(btn.closest('.form-step').dataset.step);
      if (stepValidators[current]()) goToStep(parseInt(btn.dataset.next));
      else {
        const firstErr = document.querySelector('.form-group__input--invalid, [role="alert"]:not(:empty)');
        firstErr?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  });

  document.querySelectorAll('.step-prev').forEach(btn => {
    btn.addEventListener('click', () => goToStep(parseInt(btn.dataset.prev)));
  });
};

// ─── ENVÍO ────────────────────────────────────────────────────────────────────

// Fallback: envía datos mediante un form oculto hacia un iframe (evita CORS)
const sendViaForm = (data) => new Promise((resolve) => {
  const iframe = document.createElement('iframe');
  iframe.name = '_submit_frame';
  iframe.style.cssText = 'position:absolute;width:0;height:0;border:0;left:-9999px';
  document.body.appendChild(iframe);

  const form = document.createElement('form');
  form.method = 'POST';
  form.action  = SUBMIT_ENDPOINT;
  form.target  = '_submit_frame';

  Object.entries(data).forEach(([k, v]) => {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = k;
    input.value = v;
    form.appendChild(input);
  });
  document.body.appendChild(form);
  form.submit();

  // Esperamos 2 segundos para que el form se envíe, luego asumimos éxito
  setTimeout(() => {
    document.body.removeChild(form);
    document.body.removeChild(iframe);
    resolve('✅');
  }, 2000);
});

const sendReservation = async (data) => {
  const params = new URLSearchParams(data);
  try {
    const res  = await fetch(SUBMIT_ENDPOINT, { method: 'POST', body: params, redirect: 'follow' });
    const text = await res.text().then(t => t.trim());
    if (text.startsWith('⛔')) return '⛔';
    // El servidor rechazó la reserva por datos incompletos: no se guardó nada.
    if (res.status === 422 || text.startsWith('⚠')) return '⚠';
    // Cualquier otra respuesta (✅ o ❌ post-guardado) se trata como éxito
    // porque el AppScript guarda en el sheet antes de cualquier error secundario
    return '✅';
  } catch {
    // CORS block — enviar vía form y asumir éxito
    return sendViaForm(data);
  }
};

const setLoading = (on) => {
  const acceptBtn = document.getElementById('accept-tyc');
  if (!acceptBtn) return;
  acceptBtn.disabled = on;
  acceptBtn.textContent = on ? 'Enviando…' : 'Aceptar y confirmar reserva';
  document.getElementById('booking-form').hidden = on;
  document.getElementById('booking-loading').hidden = !on;
  if (on) document.getElementById('booking-loading').scrollIntoView({ behavior: 'smooth', block: 'center' });
};

const showResult = (type) => {
  document.getElementById('booking-form').hidden = true;
  ['success', 'full', 'error'].forEach(t => {
    document.getElementById(`result-${t}`).hidden = t !== type;
  });

  if (type === 'success') {
    fillBookingTicket();
    try {
      const q = JSON.parse(document.getElementById('cotizacion-data').value || '{}');
      const quoteEl = document.getElementById('result-quote');
      if (!quoteEl) return;

      if (q.sinCobertura) {
        // Viaje largo: mostrar aviso personalizado
        quoteEl.innerHTML = `
          <p class="result-quote__title">Viaje de larga distancia</p>
          <div class="result-quote__long-distance">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0"/><path d="M12 8v4l3 3"/></svg>
            <p>Tu viaje es de <strong>${q.distanciaKm} km</strong>. Nuestro equipo te contactará a la brevedad para entregarte una cotización personalizada.</p>
          </div>`;
        quoteEl.hidden = false;
      } else if (q.total) {
        const fmt = n => '$' + Number(n).toLocaleString('es-CL');
        document.getElementById('rq-km').textContent    = `${q.distanciaKm} km`;
        document.getElementById('rq-base').textContent  = fmt(q.precioBase);
        const baseLabel = document.getElementById('rq-base-label');
        if (baseLabel) baseLabel.textContent = q.tarifaFecha ? `Precio base (${q.tarifaFecha.dia}, ×${factorLabel(q.tarifaFecha.factor)})` : 'Precio base';

        const discRow = document.getElementById('rq-discount-row');
        discRow.hidden = !q.descuento;
        if (q.descuento) {
          document.getElementById('rq-discount').textContent = `-${fmt(q.descuento)}`;
          const lbl = document.getElementById('rq-discount-label');
          if (lbl) lbl.textContent = `Descuento código${q.descuentoPct ? ` (${q.descuentoPct}%)` : ''}`;
        }

        const stopsEl = document.getElementById('rq-stops');
        if (q.paradasPagas === 0) {
          stopsEl.textContent = q.paradasGratis === 1 ? 'Incluida (1 gratis)' : 'Incluidas (2 gratis)';
        } else {
          stopsEl.textContent = `${fmt(q.costoParadas)} (${q.paradasPagas} extra)`;
        }

        document.getElementById('rq-total').textContent = fmt(q.total);
        quoteEl.hidden = false;
      }
    } catch {}

    // ── WhatsApp resumen para el admin ──────────────────────────────────────
    try {
      const q2   = JSON.parse(document.getElementById('cotizacion-data').value || '{}');
      const get  = id => (document.getElementById(id)?.value || '').trim();
      const fmt2 = n  => '$' + Number(n).toLocaleString('es-CL');

      const nombre      = get('nombre');
      const telefono    = get('telefono');
      const telefono2   = get('telefono2');
      const correo      = get('correo');
      const codigo      = get('codigoDescuento');
      const fecha       = get('fechaViaje');
      const hora        = get('horaViaje');
      const origen      = get('centroEvento');
      const destino     = get('destino');
      const personas    = get('personas');
      const paradas     = get('paradas');
      const marcaModelo = get('marcaModelo');
      const patente     = get('patente');
      const transmision = get('transmision');
      const seguro      = get('seguro');

      const stops = [];
      document.querySelectorAll('#paradas-list .parada-item input[type="text"]').forEach(inp => {
        if (inp.value.trim()) stops.push(inp.value.trim());
      });

      const totalStr = q2.total ? fmt2(q2.total) : 'A confirmar';

      const lines = [
        `Hola! Soy ${nombre || 'un cliente'}, acabo de hacer una reserva en TeLlevo y quisiera pagar el abono. Te comparto los detalles:`,
        '',
        `👤 Nombre: ${nombre || '—'}`,
        `📞 Teléfono: ${telefono || '—'}`,
      ];
      if (telefono2) lines.push(`📞 Segundo Tel: ${telefono2}`);
      lines.push(`📧 Correo: ${correo || '—'}`);
      lines.push(`🤝 Alianza: ${codigo || 'Sin alianza'}`);
      lines.push(`📅 Fecha: ${formatTicketDate(fecha) || fecha || '—'} a las ${hora ? `${hora} hrs` : '—'}`);
      lines.push(`🏛 Centro de eventos: ${origen || '—'}`);
      lines.push(`🏠 Destino final: ${destino || '—'}`);
      lines.push(`👥 Nº personas: ${personas || '—'}`);
      lines.push(`🛑 Nº paradas: ${paradas || '0'}`);
      stops.forEach((s, i) => lines.push(`   📍 Parada ${i + 1}: ${s}`));
      if (marcaModelo) lines.push(`🚘 Auto: ${marcaModelo}`);
      if (patente)     lines.push(`🔖 Patente: ${patente}`);
      if (transmision) lines.push(`⚙️ Transmisión: ${transmision}`);
      if (seguro)      lines.push(`🛡 Seguro: ${seguro}`);
      lines.push(`💰 Valor del servicio: ${totalStr}`);

      const wspUrl = `https://api.whatsapp.com/send/?phone=56954873548&text=${encodeURIComponent(lines.join('\n'))}&type=phone_number&app_absent=0`;
      const wspBtn = document.getElementById('wsp-summary-btn');
      if (wspBtn) wspBtn.href = wspUrl;
    } catch {}
  }

  const resultEl = document.getElementById(`result-${type}`);
  if (resultEl) resultEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

const resetForm = () => {
  document.getElementById('booking-form').reset();
  document.getElementById('booking-form').hidden = false;
  document.getElementById('booking-loading').hidden = true;
  document.querySelectorAll('.booking-result').forEach(el => { el.hidden = true; });
  document.querySelectorAll('.form-group__input').forEach(el => {
    el.classList.remove('form-group__input--invalid', 'form-group__input--valid');
  });
  document.querySelectorAll('[role="alert"]').forEach(el => { el.textContent = ''; });
  document.getElementById('hora-section').hidden = true;
  document.getElementById('horaViaje').value = '';
  document.getElementById('fechaViaje').value = '';
  document.getElementById('cal-selected').textContent = '';
  document.querySelectorAll('.calendar-day--selected').forEach(b => b.classList.remove('calendar-day--selected'));
  const paradaCheck = document.getElementById('parada-check');
  if (paradaCheck) {
    paradaCheck.checked = false;
    document.getElementById('paradas-list').innerHTML = '';
    paradaCount = 0;
    paradaSeq   = 0;
    document.getElementById('paradas').value = '0';
    document.getElementById('paradas-container').hidden = true;
  }
  goToStep(1);
};

/**
 * Revisa los 4 pasos antes de enviar. Si alguno está incompleto, vuelve a ese paso
 * y muestra sus errores: así ninguna reserva sale sin fecha, datos o vehículo.
 * @returns {boolean} true si todos los pasos están completos.
 */
const validateAllSteps = () => {
  const failed = [1, 2, 3, 4].find((step) => !stepValidators[step]());
  if (!failed) return true;
  goToStep(failed);
  const firstErr = document.querySelector('.form-step:not([hidden]) .form-group__input--invalid, .form-step:not([hidden]) [role="alert"]:not(:empty)');
  firstErr?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  return false;
};

const initForm = () => {
  const form = document.getElementById('booking-form');

  // Enter en un campo (por ejemplo al elegir una dirección sugerida por Google) no debe
  // enviar la reserva: el formulario tiene un botón de envío oculto y el navegador lo usaría.
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault();
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    // Solo se envía desde "Acepto" en el modal de términos, y con todos los pasos completos.
    if (!submitConfirmed) return;
    submitConfirmed = false;
    if (!validateAllSteps()) return;
    setLoading(true);
    // Honeypot: si está lleno, es un bot — no enviar
    if (document.getElementById('_hp')?.value) {
      setLoading(false);
      showResult('success'); // hacemos creer al bot que tuvo éxito
      return;
    }

    // La secuencia animada corre en paralelo al envío y fija su duración mínima
    const [result] = await Promise.all([sendReservation({
      _token:       FORM_TOKEN,
      codigoDescuento: (document.getElementById('codigoDescuento')?.value || '').trim().toUpperCase(),
      fechaViaje:   document.getElementById('fechaViaje').value,
      horaViaje:    document.getElementById('horaViaje').value,
      nombre:       document.getElementById('nombre').value.trim(),
      telefono:     document.getElementById('telefono').value.trim(),
      telefono2:    document.getElementById('telefono2').value.trim(),
      correo:       document.getElementById('correo').value.trim(),
      centroEvento: document.getElementById('centroEvento').value.trim(),
      paradaAdicional: (() => {
        const stops = [];
        document.querySelectorAll('#paradas-list .parada-item input[type="text"]').forEach(input => {
          if (input.value.trim()) stops.push(input.value.trim());
        });
        return stops.length ? stops.join(' | ') : 'Sin parada adicional';
      })(),
      destino: document.getElementById('destino').value.trim(),
      personas:     document.getElementById('personas').value,
      paradas:      document.getElementById('paradas').value,
      marcaModelo:  document.getElementById('marcaModelo').value.trim(),
      patente:      document.getElementById('patente').value.trim().toUpperCase(),
      transmision:  document.getElementById('transmision').value,
      seguro:       document.getElementById('seguro').value,
      cotizacionData: (() => {
        // La tarifa del día se aplica con la fecha elegida (ej. 1 de enero ×2)
        const dataEl = document.getElementById('cotizacion-data');
        try {
          const quote = applyDateRate(JSON.parse(dataEl.value || 'null'), document.getElementById('fechaViaje').value);
          if (quote) dataEl.value = JSON.stringify(quote);
        } catch { /* cotización vacía: se envía tal cual */ }
        return dataEl.value;
      })(),
    }), playBookingSequence()]);
    setLoading(false);
    showResult(result === '✅' ? 'success' : result === '⛔' ? 'full' : 'error');
  });

  document.getElementById('new-booking-btn')?.addEventListener('click', resetForm);
  document.getElementById('retry-btn')?.addEventListener('click', resetForm);
  document.getElementById('error-retry-btn')?.addEventListener('click', resetForm);
};

// ─── PARADAS MÚLTIPLES ────────────────────────────────────────────────────────
let paradaCount = 0; // cantidad actual de paradas visibles
let paradaSeq   = 0; // secuencia única para IDs — nunca decrementa

const updateParadasInput = () => {
  const el = document.getElementById('paradas');
  el.value = paradaCount;
  el.dispatchEvent(new Event('change'));
};

const removeParada = (id) => {
  const item = document.getElementById(`parada-item-${id}`);
  if (item) item.remove();
  paradaCount--;
  updateParadasInput();

  // Renumerar etiquetas visibles
  document.querySelectorAll('.parada-item').forEach((el, i) => {
    const label = el.querySelector('.parada-item__label');
    if (label) label.textContent = `Parada ${i + 1}${i === 0 ? ' (gratis)' : ' (+$5.000)'}`;
  });

  // Si no hay paradas, desmarcar checkbox y ocultar container
  if (paradaCount === 0) {
    document.getElementById('parada-check').checked = false;
    document.getElementById('paradas-container').hidden = true;
  }
};

const addParada = () => {
  paradaCount++;
  paradaSeq++;
  updateParadasInput();
  const seq   = paradaSeq;
  const pos   = paradaCount;
  const id    = `parada-${seq}`;
  const errId = `${id}-error`;
  const label = pos === 1 ? 'Parada 1 (gratis)' : `Parada ${pos} (+$5.000)`;

  const item = document.createElement('div');
  item.className = 'parada-item';
  item.id = `parada-item-${seq}`;
  item.innerHTML = `
    <div class="parada-item__header">
      <span class="parada-item__label">${label}</span>
      <button type="button" class="parada-item__remove" aria-label="Eliminar parada ${pos}">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>
    <input class="form-group__input" type="text" id="${id}" name="${id}"
      placeholder="Ej: Av. Providencia 123, Providencia"
      aria-describedby="${errId}">
    <span class="form-group__error" id="${errId}" role="alert" aria-live="polite"></span>
  `;

  item.querySelector('.parada-item__remove').addEventListener('click', () => removeParada(seq));

  document.getElementById('paradas-list').appendChild(item);

  // Enfocar el nuevo campo
  setTimeout(() => document.getElementById(id)?.focus(), 50);
};

const initParadaToggle = () => {
  const check     = document.getElementById('parada-check');
  const container = document.getElementById('paradas-container');
  const addBtn    = document.getElementById('add-parada-btn');
  if (!check) return;

  check.addEventListener('change', () => {
    if (check.checked) {
      container.hidden = false;
      if (paradaCount === 0) addParada();
    } else {
      // Limpiar todas las paradas
      document.getElementById('paradas-list').innerHTML = '';
      paradaCount = 0;
      updateParadasInput();
      container.hidden = true;
    }
  });

  addBtn?.addEventListener('click', addParada);
};

// ─── SCROLL REVEAL ────────────────────────────────────────────────────────────
const initReveal = () => {
  const els = document.querySelectorAll('.reveal');
  if (!els.length) return;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });

  els.forEach(el => observer.observe(el));
};

// ─── FAQ ACCORDION ────────────────────────────────────────────────────────────
const initFAQ = () => {
  document.querySelectorAll('.faq__question').forEach(btn => {
    btn.addEventListener('click', () => {
      const answer  = btn.nextElementSibling;
      const isOpen  = btn.getAttribute('aria-expanded') === 'true';

      // Cierra todos primero
      document.querySelectorAll('.faq__question').forEach(b => {
        b.setAttribute('aria-expanded', 'false');
        b.nextElementSibling.hidden = true;
      });

      if (!isOpen) {
        btn.setAttribute('aria-expanded', 'true');
        answer.hidden = false;
      }
    });
  });
};

// ─── CÓDIGOS DE DESCUENTO ─────────────────────────────────────────────────────
// Se administran en el panel y se validan en el servidor (api/codigos.js), así la
// lista no queda a la vista en la página. El servidor los vuelve a validar al reservar.
const normalizeCode = (c) => String(c || '').toUpperCase().replace(/\s+/g, '');
const CODE_CHECK_DELAY_MS = 400;
const codeLookups  = new Map(); // código → Promise<pct | null>
const knownCodePct = new Map(); // código → % ya confirmado por el servidor

/** % de descuento ya confirmado para lo escrito (0 si no existe o aún se está revisando). */
const discountPctFor = (raw) => knownCodePct.get(normalizeCode(raw)) ?? 0;

/** Pregunta al servidor por un código. Devuelve el %, 0 si no existe, o null si no hubo conexión. */
const lookupCode = (raw) => {
  const key = normalizeCode(raw);
  if (!key) return Promise.resolve(0);
  if (!codeLookups.has(key)) {
    codeLookups.set(key, fetch(`/api/codigos?c=${encodeURIComponent(key)}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data) => {
        const pct = data.valido ? Number(data.pct) || 0 : 0;
        knownCodePct.set(key, pct);
        return pct;
      })
      .catch(() => { codeLookups.delete(key); return null; }));
  }
  return codeLookups.get(key);
};

/**
 * Conecta un campo de código con su mensaje: "Revisando…", válido o no reconocido.
 * @param {HTMLInputElement} input
 * @param {HTMLElement|null} feedback
 * @param {() => void} onChange  recalcula la cotización (con o sin descuento)
 * @param {(pct: number) => string} validText
 */
const bindCodeField = (input, feedback, onChange, validText) => {
  if (!input) return;
  let timer = null;
  let lastRequest = 0;
  const show = (text, state = '') => {
    if (!feedback) return;
    feedback.textContent = text;
    feedback.className = `codigo-feedback${state ? ` codigo-feedback--${state}` : ''}`;
  };
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const raw = input.value;
    const request = ++lastRequest;
    onChange();
    if (!raw.trim()) { show(''); return; }
    if (knownCodePct.has(normalizeCode(raw))) {
      const pct = knownCodePct.get(normalizeCode(raw));
      pct > 0 ? show(validText(pct), 'valid') : show('Código no reconocido', 'invalid');
      return;
    }
    show('Revisando código…');
    timer = setTimeout(async () => {
      const pct = await lookupCode(raw);
      if (request !== lastRequest) return; // ya escribió otra cosa
      if (pct === null) show('No pudimos revisar el código. Inténtalo de nuevo.', 'invalid');
      else if (pct > 0) show(validText(pct), 'valid');
      else show('Código no reconocido', 'invalid');
      onChange();
    }, CODE_CHECK_DELAY_MS);
  });
};

// ─── PRECIOS (compartidos entre cotizador widget y formulario) ────────────────
const PRICE_TABLE = [
  { max: 19, price: 40000 },
  { max: 34, price: 47500 },
  { max: 44, price: 50000 },
  { max: 54, price: 55000 },
  { max: 64, price: 62000 },
  { max: 70, price: 68000 },
  { max: 75, price: 73000 },
  { max: 80, price: 77000 },
  { max: 85, price: 80000 },
];
const STOP_COST    = 5000;
const getBasePrice = (km) => { for (const r of PRICE_TABLE) if (km <= r.max) return r.price; return null; };
const getFreeStops = (km) => (km < 35 ? 1 : 2);

// ─── TARIFAS POR FECHA ────────────────────────────────────────────────────────
// Días con tarifa especial: el precio base y las paradas se multiplican solo para
// los viajes de ese día (MM-DD). El descuento del código se calcula sobre ese valor.
const DATE_RATES = {
  '01-01': { factor: 2.2, label: '1 de enero' },
};
/** "2.2" → "2,2", como se escribe en Chile. */
const factorLabel = (factor) => String(factor).replace('.', ',');
/** "2027-01-01" → "viernes 1 de enero de 2027" */
const longDateLabel = (iso) => (iso
  ? new Date(`${iso}T12:00:00`).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  : '—');
const escapeText = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dateRateFor = (isoDate) => DATE_RATES[String(isoDate || '').slice(5, 10)] ?? null;

/**
 * Ajusta una cotización a la fecha del viaje. Guarda los valores normales en
 * `tarifaFecha.normal`, así se puede recalcular si cambia la fecha sin duplicar el recargo.
 * @param {object} quote  cotización (cotizacion-data)
 * @param {string} isoDate  fecha del viaje AAAA-MM-DD
 */
const applyDateRate = (quote, isoDate) => {
  if (!quote || quote.sinCobertura || !quote.precioBase) return quote;
  const { tarifaFecha, ...rest } = quote;
  const normal = tarifaFecha?.normal ?? { precioBase: quote.precioBase, costoParadas: quote.costoParadas || 0 };
  const rate = dateRateFor(isoDate);
  const factor = rate?.factor ?? 1;
  const precioBase   = Math.round(normal.precioBase * factor);
  const costoParadas = Math.round(normal.costoParadas * factor);
  const subtotal     = precioBase + costoParadas;
  const descuento    = quote.descuentoPct > 0 ? Math.round(subtotal * quote.descuentoPct / 100) : 0;
  return {
    ...rest, precioBase, costoParadas, descuento, total: subtotal - descuento,
    ...(rate ? { tarifaFecha: { factor, dia: rate.label, normal } } : {}),
  };
};

// ─── COTIZADOR CON GOOGLE MAPS ────────────────────────────────────────────────
const initCotizador = () => {
  const originInput = document.getElementById('centroEvento');
  const destInput   = document.getElementById('destino');
  if (!originInput || !destInput || typeof google === 'undefined') return;

  const placesOpts = {
    componentRestrictions: { country: 'cl' },
    fields: ['formatted_address', 'geometry', 'place_id'],
  };

  const originAC = new google.maps.places.Autocomplete(originInput, placesOpts);
  const destAC   = new google.maps.places.Autocomplete(destInput,   placesOpts);

  let originPlace = null;
  let destPlace   = null;
  let distanceKm  = null;

  const fmt = (n) => '$' + n.toLocaleString('es-CL');

  const updateQuote = () => {
    if (distanceKm === null) return;

    const basePrice  = getBasePrice(distanceKm);
    if (!basePrice) return;

    const freeStops  = getFreeStops(distanceKm);
    const totalStops = parseInt(document.getElementById('paradas').value) || 0;
    const paidStops  = Math.max(0, totalStops - freeStops);
    const stopsCost  = paidStops * STOP_COST;
    const subtotal   = basePrice + stopsCost;

    const rawCode     = document.getElementById('codigoDescuento')?.value || '';
    const discountPct = discountPctFor(rawCode);
    const discountAmt = discountPct > 0 ? Math.round(subtotal * discountPct / 100) : 0;
    const total       = subtotal - discountAmt;

    document.getElementById('cotizacion-data').value = JSON.stringify({
      origen:        originPlace?.formatted_address || originInput.value,
      destino:       destPlace?.formatted_address   || destInput.value,
      distanciaKm:   distanceKm,
      precioBase:    basePrice,
      paradasGratis: freeStops,
      paradasPagas:  paidStops,
      costoParadas:  stopsCost,
      codigoCupon:   rawCode.trim().toUpperCase(),
      descuentoPct:  discountPct,
      descuento:     discountAmt,
      total:         total,
    });
  };

  const calculateDistance = () => {
    if (!originPlace?.geometry || !destPlace?.geometry) return;

    const origin = originPlace.place_id
      ? { placeId: originPlace.place_id }
      : originPlace.geometry.location;
    const dest = destPlace.place_id
      ? { placeId: destPlace.place_id }
      : destPlace.geometry.location;

    const svc = new google.maps.DirectionsService();
    svc.route({
      origin,
      destination: dest,
      travelMode: google.maps.TravelMode.DRIVING,
    }, (response, status) => {
      if (status !== 'OK') return;
      const leg = response.routes[0]?.legs[0];
      if (!leg) return;

      distanceKm = Math.round(leg.distance.value / 1000);

      const paradaSection = document.getElementById('parada-section');

      if (distanceKm > 85) {
        // Viaje largo: formulario continúa con normalidad, sin precio automático
        if (paradaSection) paradaSection.hidden = false;
        const hintLong = document.getElementById('parada-hint');
        if (hintLong) hintLong.textContent = '2 primeras paradas gratis · $5.000 por cada parada adicional';
        document.getElementById('cotizacion-data').value = JSON.stringify({
          sinCobertura: true,
          distanciaKm:  distanceKm,
          origen:  originPlace?.formatted_address || originInput.value,
          destino: destPlace?.formatted_address   || destInput.value,
        });
        return;
      }

      const freeStops = getFreeStops(distanceKm);
      const hintEl = document.getElementById('parada-hint');
      if (hintEl) {
        hintEl.textContent = freeStops === 1
          ? '1ª parada gratis · $5.000 por cada parada adicional'
          : '2 primeras paradas gratis · $5.000 por cada parada adicional';
      }
      if (paradaSection) paradaSection.hidden = false;

      updateQuote();
    });
  };

  originAC.addListener('place_changed', () => {
    originPlace = originAC.getPlace();
    if (destPlace?.geometry) calculateDistance();
  });

  destAC.addListener('place_changed', () => {
    destPlace = destAC.getPlace();
    if (originPlace?.geometry) calculateDistance();
  });

  // Recalcula cuando cambian paradas o código de descuento
  document.getElementById('paradas')?.addEventListener('change', updateQuote);
  bindCodeField(
    document.getElementById('codigoDescuento'),
    document.getElementById('codigoDescuento-feedback'),
    () => { if (distanceKm !== null) updateQuote(); },
    (pct) => `✓ Código válido — ${pct}% de descuento aplicado`,
  );
};

// ─── COTIZADOR WIDGET (sección independiente al formulario) ──────────────────
let cotParadaCount = 0;
let cotParadaSeq   = 0;

const initCotizadorWidget = () => {
  const originInput = document.getElementById('cot-origen');
  const destInput   = document.getElementById('cot-destino');
  const calcBtn     = document.getElementById('cot-calc-btn');
  const resultEl    = document.getElementById('cotizador-result');
  if (!originInput || !destInput || !resultEl || typeof google === 'undefined') return;

  const placesOpts = {
    componentRestrictions: { country: 'cl' },
    fields: ['formatted_address', 'geometry', 'place_id'],
  };

  const originAC = new google.maps.places.Autocomplete(originInput, placesOpts);
  const destAC   = new google.maps.places.Autocomplete(destInput,   placesOpts);

  let originPlace  = null;
  let destPlace    = null;
  let cotDistKm    = null;
  let cotQuoteData = null;

  const fmt = (n) => '$' + n.toLocaleString('es-CL');

  // ── Paradas en el widget ──────────────────────────────────────────────────
  const cotUpdateParadas = () => {
    const el = document.getElementById('cot-paradas');
    if (el) { el.value = cotParadaCount; el.dispatchEvent(new Event('change')); }
  };

  const cotRemoveParada = (id) => {
    document.getElementById(`cot-parada-item-${id}`)?.remove();
    cotParadaCount--;
    cotUpdateParadas();
    document.querySelectorAll('#cot-paradas-list .parada-item').forEach((el, i) => {
      const lbl  = el.querySelector('.parada-item__label');
      const free = cotDistKm !== null ? getFreeStops(cotDistKm) : 1;
      if (lbl) lbl.textContent = i < free ? `Parada ${i + 1} (gratis)` : `Parada ${i + 1} (+$5.000)`;
    });
    if (cotParadaCount === 0) {
      document.getElementById('cot-parada-check').checked = false;
      document.getElementById('cot-paradas-container').hidden = true;
    }
  };

  const cotAddParada = () => {
    cotParadaCount++;
    cotParadaSeq++;
    cotUpdateParadas();
    const seq  = cotParadaSeq;
    const pos  = cotParadaCount;
    const free = cotDistKm !== null ? getFreeStops(cotDistKm) : 1;
    const lbl  = pos <= free ? `Parada ${pos} (gratis)` : `Parada ${pos} (+$5.000)`;
    const id   = `cot-parada-${seq}`;

    const item = document.createElement('div');
    item.className = 'parada-item';
    item.id = `cot-parada-item-${seq}`;
    item.innerHTML = `
      <div class="parada-item__header">
        <span class="parada-item__label">${lbl}</span>
        <button type="button" class="parada-item__remove" aria-label="Eliminar parada ${pos}">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <input class="form-group__input" type="text" id="${id}"
        placeholder="Ej: Av. Providencia 123, Providencia">`;

    item.querySelector('.parada-item__remove').addEventListener('click', () => cotRemoveParada(seq));
    document.getElementById('cot-paradas-list').appendChild(item);
    setTimeout(() => document.getElementById(id)?.focus(), 50);
  };

  document.getElementById('cot-parada-check')?.addEventListener('change', function () {
    const container = document.getElementById('cot-paradas-container');
    if (this.checked) {
      container.hidden = false;
      if (cotParadaCount === 0) cotAddParada();
    } else {
      document.getElementById('cot-paradas-list').innerHTML = '';
      cotParadaCount = 0;
      cotParadaSeq   = 0;
      cotUpdateParadas();
      container.hidden = true;
    }
  });
  document.getElementById('cot-add-parada-btn')?.addEventListener('click', cotAddParada);

  // ── Cálculo de precio ─────────────────────────────────────────────────────
  const renderCotResult = () => {
    const q = cotQuoteData;
    if (!q || q.sinCobertura) return;

    const discRow = q.descuento > 0
      ? `<div class="cotizador__result-row cotizador__result-row--discount">
           <span>Descuento${q.descuentoPct ? ` (${q.descuentoPct}%)` : ''}</span>
           <span>-${fmt(q.descuento)}</span>
         </div>`
      : '';
    const stopsText = q.paradasPagas === 0
      ? (q.paradasGratis === 1 ? 'Incluida (1 gratis)' : 'Incluidas (2 gratis)')
      : `${fmt(q.costoParadas)} (${q.paradasPagas} extra${q.paradasPagas > 1 ? 's' : ''})`;

    resultEl.hidden = false;
    resultEl.innerHTML = `
      <img class="cotizador__result-mascot" src="src/assets/mascota-salta.webp" alt="" width="99" height="82" decoding="async" aria-hidden="true">
      <div class="cotizador__result-header">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
        Tu cotización estimada
      </div>
      <div class="cotizador__result-row"><span>Distancia</span><span>${q.distanciaKm} km</span></div>
      <div class="cotizador__result-row"><span>Fecha</span><span>${escapeText(longDateLabel(q.fechaViaje))}</span></div>
      <div class="cotizador__result-row"><span>${q.tarifaFecha ? `Precio base (${q.tarifaFecha.dia}, ×${factorLabel(q.tarifaFecha.factor)})` : 'Precio base'}</span><span>${fmt(q.precioBase)}</span></div>
      ${discRow}
      <div class="cotizador__result-row"><span>Paradas</span><span>${stopsText}</span></div>
      <div class="cotizador__result-row cotizador__result-row--total"><span>Total estimado</span><span>${fmt(q.total)}</span></div>
      <p class="cotizador__result-note">* Valor referencial, sujeto a confirmación por nuestro equipo.</p>
      <button type="button" class="btn btn--primary btn--lg cotizador__continue" id="cot-continue">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 12l2 2 4-4"/><circle cx="12" cy="12" r="10"/></svg>
        Me interesa — Reservar ahora
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
      </button>`;
    document.getElementById('cot-continue')?.addEventListener('click', continueToReservation);
    resultEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const calculateCotQuote = () => {
    if (cotDistKm === null) return;
    const basePrice = getBasePrice(cotDistKm);
    if (!basePrice) return;

    const freeStops  = getFreeStops(cotDistKm);
    const totalStops = parseInt(document.getElementById('cot-paradas')?.value) || 0;
    const paidStops  = Math.max(0, totalStops - freeStops);
    const stopsCost  = paidStops * STOP_COST;
    const subtotal   = basePrice + stopsCost;
    const rawCode    = document.getElementById('cot-codigo')?.value || '';
    const discPct    = discountPctFor(rawCode);
    const discAmt    = discPct > 0 ? Math.round(subtotal * discPct / 100) : 0;

    cotQuoteData = {
      origen:        originPlace?.formatted_address || originInput.value,
      destino:       destPlace?.formatted_address   || destInput.value,
      distanciaKm:   cotDistKm,
      precioBase:    basePrice,
      paradasGratis: freeStops,
      paradasPagas:  paidStops,
      costoParadas:  stopsCost,
      codigoCupon:   rawCode.trim().toUpperCase(),
      descuentoPct:  discPct,
      descuento:     discAmt,
      total:         subtotal - discAmt,
    };
    // La tarifa depende del día (ej. 1 de enero ×2,2)
    const fecha = document.getElementById('cot-fecha')?.value || '';
    cotQuoteData = { ...applyDateRate(cotQuoteData, fecha), fechaViaje: fecha };
    renderCotResult();
  };

  const runDistanceCalc = () => {
    const originVal = originInput.value.trim();
    const destVal   = destInput.value.trim();
    if (!originVal || !destVal) return;
    const fechaEl = document.getElementById('cot-fecha');
    if (fechaEl && !fechaEl.value) {
      document.getElementById('cot-fecha-error').textContent = 'Elige la fecha del servicio para darte el valor correcto.';
      fechaEl.focus();
      return;
    }

    const origin = originPlace?.place_id       ? { placeId: originPlace.place_id }
      : originPlace?.geometry?.location        ? originPlace.geometry.location
      : originVal;
    const dest = destPlace?.place_id           ? { placeId: destPlace.place_id }
      : destPlace?.geometry?.location          ? destPlace.geometry.location
      : destVal;

    const svc = new google.maps.DirectionsService();
    svc.route({ origin, destination: dest, travelMode: google.maps.TravelMode.DRIVING },
      (response, status) => {
        if (status !== 'OK') {
          resultEl.hidden = false;
          resultEl.innerHTML = `<p class="cotizador__result-note cotizador__result-note--error">No pudimos calcular esa ruta. Intenta con otra dirección o <a href="https://wa.me/56954873548" target="_blank" rel="noopener" style="color:var(--color-gold)">escríbenos por WhatsApp</a>.</p>`;
          return;
        }
        const leg = response.routes[0]?.legs[0];
        if (!leg) return;
        cotDistKm = Math.round(leg.distance.value / 1000);

        const paradaSec = document.getElementById('cot-parada-section');
        const hintEl    = document.getElementById('cot-parada-hint');
        const free      = getFreeStops(cotDistKm);

        // Actualizar labels de paradas ya existentes según la distancia real
        document.querySelectorAll('#cot-paradas-list .parada-item').forEach((item, i) => {
          const lbl = item.querySelector('.parada-item__label');
          if (lbl) lbl.textContent = i < free
            ? `Parada ${i + 1} (gratis)`
            : `Parada ${i + 1} (+$5.000)`;
        });

        if (cotDistKm > 85) {
          if (hintEl) hintEl.textContent = '2 primeras paradas gratis · $5.000 por cada parada adicional';
          if (paradaSec) paradaSec.hidden = false;
          cotQuoteData = {
            sinCobertura: true,
            distanciaKm:  cotDistKm,
            origen:  originPlace?.formatted_address || originVal,
            destino: destPlace?.formatted_address   || destVal,
          };
          resultEl.hidden = false;
          resultEl.innerHTML = `
            <div class="cotizador__result-header">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 8v4l3 3"/></svg>
              Viaje de larga distancia
            </div>
            <p class="cotizador__result-note">Tu viaje es de <strong>${cotDistKm} km</strong>. Nuestro equipo te contactará con una cotización personalizada.</p>
            <button type="button" class="btn btn--primary btn--lg cotizador__continue" id="cot-continue">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 12l2 2 4-4"/><circle cx="12" cy="12" r="10"/></svg>
              Continuar a la reserva
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
            </button>`;
          document.getElementById('cot-continue')?.addEventListener('click', continueToReservation);
          resultEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          return;
        }

        if (hintEl) hintEl.textContent = free === 1
          ? '1ª parada gratis · $5.000 por cada parada adicional'
          : '2 primeras paradas gratis · $5.000 por cada parada adicional';
        if (paradaSec) paradaSec.hidden = false;
        calculateCotQuote();
      });
  };

  originAC.addListener('place_changed', () => {
    originPlace = originAC.getPlace();
  });
  destAC.addListener('place_changed', () => {
    destPlace = destAC.getPlace();
  });

  calcBtn?.addEventListener('click', runDistanceCalc);

  const cotFecha = document.getElementById('cot-fecha');
  if (cotFecha) {
    cotFecha.min = santiagoNow().date;
    cotFecha.addEventListener('change', () => {
      document.getElementById('cot-fecha-error').textContent = '';
      if (cotDistKm !== null && cotQuoteData && !cotQuoteData.sinCobertura) calculateCotQuote();
    });
  }

  document.getElementById('cot-paradas')?.addEventListener('change', () => {
    if (cotDistKm !== null && cotQuoteData && !cotQuoteData.sinCobertura) calculateCotQuote();
  });
  bindCodeField(
    document.getElementById('cot-codigo'),
    document.getElementById('cot-codigo-feedback'),
    () => { if (cotDistKm !== null && cotQuoteData && !cotQuoteData.sinCobertura) calculateCotQuote(); },
    (pct) => `✓ Código válido — ${pct}% de descuento`,
  );

  // ── Continuar a la reserva ────────────────────────────────────────────────
  const continueToReservation = () => {
    if (!cotQuoteData) return;

    // 1. Feedback visual inmediato en el botón y la tarjeta
    const btn  = document.getElementById('cot-continue');
    const card = document.querySelector('#cotizar .cotizador__card');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = `
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
        ¡Listo! Cargando tu reserva…`;
    }
    if (card) card.classList.add('cotizador__card--done');

    // 2. Prefill del formulario
    const origenEl  = document.getElementById('centroEvento');
    const destinoEl = document.getElementById('destino');
    const codigoEl  = document.getElementById('codigoDescuento');
    const cotDataEl = document.getElementById('cotizacion-data');
    const paradasEl = document.getElementById('paradas');

    if (origenEl)  origenEl.value  = cotQuoteData.origen  || '';
    if (destinoEl) destinoEl.value = cotQuoteData.destino || '';
    if (codigoEl)  codigoEl.value  = cotQuoteData.codigoCupon || '';

    // Bloquear origen y destino — el usuario ya los definió en la cotización
    [origenEl, destinoEl].forEach(el => {
      if (!el) return;
      el.setAttribute('readonly', '');
      el.closest('.form-group')?.classList.add('form-group--locked');
      const hint = el.closest('.form-group')?.querySelector('.form-group__hint');
      if (hint) hint.innerHTML =
        '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg> Precargado desde tu cotización';
    });
    // Generar quoteId y guardar cotización para analytics
    const quoteId = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : `q_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    cotQuoteData.quoteId = quoteId;
    fetch('/api/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        quoteId,
        distanciaKm:  cotQuoteData.distanciaKm,
        precioTotal:  cotQuoteData.total,
        precioBase:   cotQuoteData.precioBase,
        descuento:    cotQuoteData.descuento,
        descuentoPct: cotQuoteData.descuentoPct,
        paradasPagas: cotQuoteData.paradasPagas,
        origen:       cotQuoteData.origen,
        destino:      cotQuoteData.destino,
        sinCobertura: !!cotQuoteData.sinCobertura,
      }),
    }).catch(() => {});

    if (cotDataEl) cotDataEl.value = JSON.stringify(cotQuoteData);
    if (cotQuoteData.fechaViaje) selectCalendarDate(cotQuoteData.fechaViaje);

    const paradaSectionForm = document.getElementById('parada-section');
    if (paradaSectionForm && cotQuoteData.distanciaKm) {
      paradaSectionForm.hidden = false;
      const hintEl = document.getElementById('parada-hint');
      if (hintEl) {
        const free = getFreeStops(cotQuoteData.distanciaKm);
        hintEl.textContent = free === 1
          ? '1ª parada gratis · $5.000 por cada parada adicional'
          : '2 primeras paradas gratis · $5.000 por cada parada adicional';
      }
    }

    if (cotParadaCount > 0) {
      const paradaCheck     = document.getElementById('parada-check');
      const paradasContainer = document.getElementById('paradas-container');
      const paradasList     = document.getElementById('paradas-list');
      if (paradaCheck && paradasContainer && paradasList) {
        paradasList.innerHTML = '';
        paradaCount = 0;
        paradaSeq   = 0;
        const addresses = [...document.querySelectorAll('#cot-paradas-list .parada-item input[type="text"]')]
          .map(inp => inp.value.trim());
        paradaCheck.checked = true;
        paradasContainer.hidden = false;
        addresses.forEach(addr => {
          addParada();
          const lastInput = document.querySelector(`#parada-item-${paradaSeq} input[type="text"]`);
          if (lastInput && addr) lastInput.value = addr;
        });
      }
    }
    if (paradasEl) { paradasEl.value = cotParadaCount; paradasEl.dispatchEvent(new Event('change')); }
    codigoEl?.dispatchEvent(new Event('input'));

    // 3. Después de un breve delay, ir al formulario con efecto visual
    setTimeout(() => {
      goToStep(1);
      const reservaEl = document.getElementById('reserva');
      if (reservaEl) {
        window.scrollTo({
          top: reservaEl.getBoundingClientRect().top + window.scrollY - 72,
          behavior: 'smooth',
        });
        // Flash de bienvenida en la sección de reserva
        reservaEl.classList.add('booking--flash');
        setTimeout(() => reservaEl.classList.remove('booking--flash'), 1600);
      }
      // Mostrar aviso de cotización precargada
      const notice = document.getElementById('booking-prefill-notice');
      if (notice) {
        notice.hidden = false;
        setTimeout(() => {
          notice.style.transition = 'opacity .5s ease';
          notice.style.opacity = '0';
          setTimeout(() => { notice.hidden = true; notice.style.opacity = ''; notice.style.transition = ''; }, 520);
        }, 4000);
      }
    }, 650);
  };
};

// Callback invocado por el script de Google Maps una vez cargado.
// El script de Maps es async: si llega antes que este archivo no encuentra el callback,
// así que también se inicializa aquí cuando la API ya está lista. Nunca corre dos veces.
let mapsInitialized = false;
window.initGoogleMaps = () => {
  if (mapsInitialized) return;
  mapsInitialized = true;
  initCotizadorWidget();
  initCotizador();
};
if (window.google?.maps?.places) window.initGoogleMaps();

// ─── INIT ─────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  initNavbar();
  initSmoothScroll();
  initModal();
  initCalendar();
  initHoras();
  initSteps();
  moveBookingGuide(1);
  // Las fuentes cambian el ancho del globo: se vuelve a ubicar cuando la página termina de cargar.
  window.addEventListener('load', () => moveBookingGuide(Number(document.querySelector('.booking-progress__step--active')?.dataset.step) || 1), { once: true });
  window.addEventListener('resize', () => {
    const active = document.querySelector('.booking-progress__step--active');
    moveBookingGuide(Number(active?.dataset.step) || 1);
  }, { passive: true });
  initParadaToggle();
  initForm();
  initReveal();

  initFAQ();
});
