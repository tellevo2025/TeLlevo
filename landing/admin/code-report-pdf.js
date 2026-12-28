/*
  code-report-pdf.js — Reporte "Novios Gratis" para mandar a los novios por WhatsApp.
  A4 vertical con letra grande, para leerlo cómodo en el celular.

  PRIVACIDAD: de cada reserva se toman SOLO el nombre (reducido a nombre e inicial del
  apellido), la fecha y el estado. Teléfonos, correos, direcciones, patentes, precios y
  notas nunca entran al documento. Se carga solo al descargar.
*/

import { REGULAR, BOLD, PdfPage, textWidth, fitText, assemblePdf } from '/admin/pdf-kit.js';
import { guestShortName, serviceState, SERVICE_STATE } from '/admin/discount-code.js';

const PAGE = { width: 595, height: 842, margin: 36 };
const CONTENT_WIDTH = PAGE.width - PAGE.margin * 2;

const COLORS = {
  navy: '#0A1628',
  navyMid: '#1B3A6B',
  gold: '#C9A84C',
  goldBright: '#F0C040',
  goldPale: '#F5DFA0',
  goldText: '#7A5C12',     // dorado oscuro: legible sobre blanco
  cardBg: '#FBF6E8',
  track: '#E4E8F0',
  white: '#FFFFFF',
  text: '#0A1628',
  secondary: '#4E5A70',
  rowAlternate: '#F3F5F9',
  rowLine: '#DCE2EC',
};

const STATE_CHIP = {
  [SERVICE_STATE.done]: { label: 'Realizado', fill: '#D7F2E1', color: '#1E6B3F' },
  [SERVICE_STATE.confirmed]: { label: 'Confirmado', fill: '#DCE9FF', color: '#1D4F9C' },
  [SERVICE_STATE.unconfirmed]: { label: 'Por confirmar', fill: '#FFF0D6', color: '#8A5A00' },
  [SERVICE_STATE.cancelled]: { label: 'Cancelado', fill: '#FBE1E1', color: '#9B2C2C' },
};

const BAND_HEIGHT = 86;
const ROW_HEIGHT = 30;
const TABLE_HEADER_HEIGHT = 28;
const FOOTER_HEIGHT = 34;
const COLUMNS = [
  { key: 'n', title: 'N°', width: 44 },
  { key: 'guest', title: 'Invitado', width: 225 },
  { key: 'date', title: 'Fecha', width: 140 },
  { key: 'state', title: 'Estado', width: CONTENT_WIDTH - 44 - 225 - 140 },
];

/** Logo de TeLlevo (el volante del favicon) dentro de un círculo azul. */
function drawLogo(page, cx, cy, r) {
  const s = r / 50;
  page.fillCircle(cx, cy, r, COLORS.navy);
  page.strokeCircle(cx, cy, 38 * s, COLORS.goldBright, 5 * s);
  page.line(cx, cy, cx - 32 * s, cy - 24 * s, COLORS.gold, 4.5 * s);
  page.line(cx, cy, cx + 32 * s, cy - 24 * s, COLORS.gold, 4.5 * s);
  page.line(cx, cy, cx, cy + 38 * s, COLORS.gold, 4.5 * s);
  page.fillCircle(cx, cy, 7 * s, COLORS.goldBright);
}

function drawBand(page) {
  page.fillRect(0, 0, PAGE.width, BAND_HEIGHT, COLORS.navy);
  page.fillRect(0, BAND_HEIGHT - 3, PAGE.width, 3, COLORS.gold);
  drawLogo(page, PAGE.margin + 24, 42, 25);
  page.text('TeLlevo', PAGE.margin + 60, 40, 22, BOLD, COLORS.gold);
  page.text('Choferes de reemplazo · Santiago', PAGE.margin + 60, 58, 10.5, REGULAR, COLORS.goldPale);
  const right = 'Novios Gratis';
  page.text(right, PAGE.width - PAGE.margin - textWidth(right, 15, BOLD), 47, 15, BOLD, COLORS.white);
}

function drawHeading(page, { codeLabel, eventDateLabel, issuedLabel }) {
  let y = BAND_HEIGHT + 34;
  page.text('Código de matrimonio', PAGE.margin, y, 11, REGULAR, COLORS.secondary);
  y += 26;
  page.text(fitText(codeLabel, CONTENT_WIDTH, 24, BOLD), PAGE.margin, y, 24, BOLD, COLORS.goldText);
  y += 24;
  page.text(`Fecha del evento: ${eventDateLabel || 'por definir'}`, PAGE.margin, y, 12, BOLD, COLORS.text);
  y += 17;
  page.text(`Emitido el ${issuedLabel}`, PAGE.margin, y, 10.5, REGULAR, COLORS.secondary);
  return y + 18;
}

/** Tarjeta con el avance hacia la meta y el resultado. Devuelve dónde termina. */
function drawProgress(page, progress, top, coupleTripLabel) {
  const height = coupleTripLabel ? 152 : 132;
  const x = PAGE.margin;
  page.fillRoundedRect(x, top, CONTENT_WIDTH, height, 10, COLORS.cardBg);
  page.fillRect(x, top, 4, height, COLORS.gold);

  const inner = x + 20;
  const innerWidth = CONTENT_WIDTH - 40;
  const headline = `${progress.counted} de ${progress.goal} servicios`;
  page.text(headline, inner, top + 34, 22, BOLD, COLORS.text);
  const tag = progress.isFinal ? 'Resultado final' : 'Avance provisorio';
  page.text(tag, x + CONTENT_WIDTH - 20 - textWidth(tag, 10.5, BOLD), top + 32, 10.5, BOLD, COLORS.goldText);

  // Barra de progreso: un tramo por servicio necesario
  const barY = top + 48;
  const barHeight = 14;
  page.fillRoundedRect(inner, barY, innerWidth, barHeight, 7, COLORS.track);
  const ratio = Math.min(1, progress.counted / progress.goal);
  if (ratio > 0) page.fillRoundedRect(inner, barY, Math.max(barHeight, innerWidth * ratio), barHeight, 7, COLORS.gold);
  for (let i = 1; i < progress.goal; i++) {
    page.fillRect(inner + (innerWidth * i) / progress.goal - 0.75, barY, 1.5, barHeight, COLORS.cardBg);
  }

  page.text(fitText(progress.message, innerWidth, 14, BOLD), inner, barY + barHeight + 24, 14, BOLD, progress.reached ? '#1E6B3F' : COLORS.text);
  const detail = `Realizados: ${progress.done}   ·   Confirmados por realizar: ${progress.confirmed}`;
  page.text(detail, inner, barY + barHeight + 44, 11, REGULAR, COLORS.secondary);
  const note = progress.isFinal
    ? 'El resultado considera solo los viajes realizados.'
    : 'Antes del evento el avance es provisorio: el resultado final cuenta solo los viajes realizados.';
  page.text(fitText(note, innerWidth, 9.5, REGULAR), inner, barY + barHeight + 60, 9.5, REGULAR, COLORS.secondary);
  if (coupleTripLabel) {
    page.text(fitText(`Viaje de los novios: ${coupleTripLabel}`, innerWidth, 11, BOLD), inner, barY + barHeight + 80, 11, BOLD, COLORS.goldText);
  }
  return top + height + 22;
}

function drawTableHeader(page, y) {
  page.fillRoundedRect(PAGE.margin, y, CONTENT_WIDTH, TABLE_HEADER_HEIGHT, 6, COLORS.navyMid);
  page.fillRect(PAGE.margin, y + TABLE_HEADER_HEIGHT - 6, CONTENT_WIDTH, 6, COLORS.navyMid);
  let x = PAGE.margin;
  for (const column of COLUMNS) {
    page.text(column.title.toUpperCase(), x + 10, y + 18.5, 10, BOLD, COLORS.white);
    x += column.width;
  }
  return y + TABLE_HEADER_HEIGHT;
}

function drawRow(page, row, y, isAlternate) {
  if (isAlternate) page.fillRect(PAGE.margin, y, CONTENT_WIDTH, ROW_HEIGHT, COLORS.rowAlternate);
  page.fillRect(PAGE.margin, y + ROW_HEIGHT - 0.5, CONTENT_WIDTH, 0.5, COLORS.rowLine);
  const baseline = y + 19.5;
  let x = PAGE.margin;
  const [nCol, guestCol, dateCol, stateCol] = COLUMNS;
  page.text(String(row.n), x + 10, baseline, 12, BOLD, COLORS.secondary);
  x += nCol.width;
  page.text(fitText(row.guest, guestCol.width - 20, 12.5, BOLD), x + 10, baseline, 12.5, BOLD, COLORS.text);
  x += guestCol.width;
  page.text(fitText(row.date, dateCol.width - 20, 11.5, REGULAR), x + 10, baseline, 11.5, REGULAR, COLORS.text);
  x += dateCol.width;
  const chip = STATE_CHIP[row.state];
  const chipWidth = textWidth(chip.label, 10.5, BOLD) + 16;
  page.fillRoundedRect(x + 8, y + 6, Math.min(chipWidth, stateCol.width - 16), 18, 9, chip.fill);
  page.text(chip.label, x + 16, y + 18.5, 10.5, BOLD, chip.color);
}

function drawFooter(page, pageIndex, pageCount) {
  const y = PAGE.height - 18;
  page.fillRect(PAGE.margin, PAGE.height - FOOTER_HEIGHT, CONTENT_WIDTH, 0.75, COLORS.gold);
  page.text('TeLlevo · tellevoatucasa.cl · Cada reserva cuenta como 1 servicio', PAGE.margin, y, 9, REGULAR, COLORS.secondary);
  const label = `Página ${pageIndex + 1} de ${pageCount}`;
  page.text(label, PAGE.width - PAGE.margin - textWidth(label, 9, REGULAR), y, 9, REGULAR, COLORS.secondary);
}

/**
 * Genera el PDF para los novios.
 * @param {{
 *   codeLabel: string, eventDateLabel: string, issuedLabel: string,
 *   progress: ReturnType<import('/admin/discount-code.js').noviosProgress> | null, coupleTripLabel?: string,
 *   reservations: Array<object>, formatDate: (fecha: string) => string,
 * }} details  `progress` es null para códigos sin meta (alianzas).
 * @returns {Blob}
 */
export function buildCodeReportPdf({ codeLabel, eventDateLabel, issuedLabel, progress, coupleTripLabel = '', reservations, formatDate }) {
  const duplicateIds = progress?.duplicateIds ?? new Set();
  // Las repetidas no se listan: son la misma persona y no cuentan.
  const rows = reservations
    .map(r => ({ r, state: serviceState(r, duplicateIds) }))
    .filter(({ state }) => state !== SERVICE_STATE.duplicate)
    .sort((a, b) => String(a.r.fecha ?? '').localeCompare(String(b.r.fecha ?? '')) || guestShortName(a.r.nombre).localeCompare(guestShortName(b.r.nombre), 'es'))
    .map(({ r, state }, index) => ({ n: index + 1, guest: guestShortName(r.nombre), date: formatDate(r.fecha), state }));

  const pages = [];
  let page = new PdfPage(PAGE.height);
  drawBand(page);
  let y = drawHeading(page, { codeLabel, eventDateLabel, issuedLabel });
  if (progress) y = drawProgress(page, progress, y, coupleTripLabel);
  y = drawTableHeader(page, y);
  const bottom = PAGE.height - FOOTER_HEIGHT - 8;

  if (!rows.length) {
    page.text('Todavía no hay reservas con este código.', PAGE.margin + 10, y + 26, 12, REGULAR, COLORS.secondary);
  }
  rows.forEach((row, index) => {
    if (y + ROW_HEIGHT > bottom) {
      pages.push(page);
      page = new PdfPage(PAGE.height);
      drawBand(page);
      y = drawTableHeader(page, BAND_HEIGHT + 24);
    }
    drawRow(page, row, y, index % 2 === 1);
    y += ROW_HEIGHT;
  });
  pages.push(page);

  pages.forEach((p, index) => drawFooter(p, index, pages.length));
  return assemblePdf(pages.map(p => p.commands.join('\n')), PAGE);
}
