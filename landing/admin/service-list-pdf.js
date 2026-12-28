/*
  service-list-pdf.js — Genera la planilla PDF de servicios por chofer.
  Es una tabla A4 horizontal cuyo contenido es texto real, para poder seleccionar y
  copiar las direcciones. El PDF se arma a mano con Helvetica, fuente incluida en todo
  lector de PDF, así que no requiere librerías ni descargas.
  Se carga solo al descargar, para no afectar el inicio del panel.
*/

import { REGULAR, BOLD, PdfPage, textWidth, wrapText, assemblePdf } from '/admin/pdf-kit.js';

const PAGE = { width: 842, height: 595, margin: 24 };

const COLORS = {
  band: '#0A1628',
  gold: '#C9A84C',
  goldPale: '#F5DFA0',
  white: '#FFFFFF',
  tableHeader: '#1B3A6B',
  rowAlternate: '#F1F4F9',
  rowUnassigned: '#FFF1DC',
  rowLine: '#D3DBE8',
  text: '#0A1628',
  secondary: '#55617A',
  unassigned: '#B4560A',
  originChip: '#F5DFA0',
  destinationChip: '#BFDBFF',
};

const BAND_HEIGHT = 58;
const TABLE_HEADER_HEIGHT = 24;
const FOOTER_HEIGHT = 24;
const ROW_PADDING = { x: 8, y: 7 };
const CHIP = { height: 16, paddingX: 5, radius: 3 };
const ADDRESS = { size: 10, lineHeight: 14 };
const DETAIL_SIZE = 8.5;

const COLUMNS = [
  { key: 'time', title: 'Hora', width: 50 },
  { key: 'driver', title: 'Chofer', width: 100 },
  { key: 'client', title: 'Cliente y vehículo', width: 150 },
  { key: 'origin', title: 'Inicio', width: 195 },
  { key: 'destination', title: 'Destino', width: 195 },
  { key: 'arrival', title: 'Llegada aprox.', width: 104 },
];

const chipBaseline = (y, size) => y + (CHIP.height + size * 0.72) / 2;

function drawChip(page, { text, size, weight, width, fill, isMissing }, x, y) {
  if (isMissing) {
    page.strokeRoundedRect(x, y, width, CHIP.height, CHIP.radius, COLORS.secondary);
  } else {
    page.fillRoundedRect(x, y, width, CHIP.height, CHIP.radius, fill);
  }
  page.text(text, x + CHIP.paddingX, chipBaseline(y, size), size, weight, isMissing ? COLORS.secondary : COLORS.text);
}

/** Dibuja una dirección con su comuna o, si page es null, solo calcula su altura. */
function layoutPlace(page, stop, fill, missingLabel, x, y, width) {
  const isMissing = !stop.comuna;
  const text = stop.comuna || missingLabel;
  const weight = isMissing ? REGULAR : BOLD;
  const size = isMissing ? DETAIL_SIZE : ADDRESS.size;
  const chip = { text, size, weight, fill, isMissing, width: Math.min(textWidth(text, size, weight) + CHIP.paddingX * 2, width) };

  // La dirección va antes que la comuna para copiarla como "Calle 123, Comuna".
  const streetText = stop.street ? `${stop.street}${isMissing ? '' : ','}` : '';
  const lines = streetText ? wrapText(streetText, width, ADDRESS.size, REGULAR) : [];
  let cursor = y;

  lines.slice(0, -1).forEach((line) => {
    page?.text(line, x, cursor + 10, ADDRESS.size, REGULAR, COLORS.text);
    cursor += ADDRESS.lineHeight;
  });

  const lastLine = lines[lines.length - 1];
  if (!lastLine) {
    if (page) drawChip(page, chip, x, cursor);
    return cursor + CHIP.height - y;
  }

  // El espacio final y la misma línea base hacen que al copiar salga "Calle 123, Comuna" seguido.
  const inlineLine = `${lastLine} `;
  const inlineWidth = textWidth(inlineLine, ADDRESS.size, REGULAR);
  if (!isMissing && inlineWidth + chip.width <= width) {
    page?.text(inlineLine, x, chipBaseline(cursor, ADDRESS.size), ADDRESS.size, REGULAR, COLORS.text);
    if (page) drawChip(page, chip, x + inlineWidth, cursor);
    return cursor + CHIP.height - y;
  }

  page?.text(lastLine, x, cursor + 10, ADDRESS.size, REGULAR, COLORS.text);
  cursor += ADDRESS.lineHeight + 1;
  if (page) drawChip(page, chip, x, cursor);
  return cursor + CHIP.height - y;
}

const columnContentWidth = (column) => column.width - ROW_PADDING.x * 2;

function layoutWrapped(page, text, x, y, width, size, weight, color, lineHeight) {
  const lines = wrapText(text, width, size, weight);
  lines.forEach((line, index) => page?.text(line, x, y + size * 0.85 + index * lineHeight, size, weight, color));
  return lines.length * lineHeight;
}

/** Dibuja una fila o, si page es null, solo calcula su altura. */
function layoutRow(page, service, y, height, isAlternate) {
  const { missingLabel } = service;
  const left = PAGE.margin;
  const tableWidth = PAGE.width - PAGE.margin * 2;
  const top = y + ROW_PADDING.y;

  if (page) {
    if (service.isUnassigned) page.fillRect(left, y, tableWidth, height, COLORS.rowUnassigned);
    else if (isAlternate) page.fillRect(left, y, tableWidth, height, COLORS.rowAlternate);
    page.fillRect(left, y + height - 0.5, tableWidth, 0.5, COLORS.rowLine);
  }

  const cellHeights = [];
  let x = left;
  for (const column of COLUMNS) {
    const cellX = x + ROW_PADDING.x;
    const width = columnContentWidth(column);
    if (column.key === 'time') {
      cellHeights.push(layoutWrapped(page, service.time, cellX, top, width, 13, BOLD, COLORS.text, 16));
    } else if (column.key === 'driver') {
      const color = service.isUnassigned ? COLORS.unassigned : COLORS.text;
      cellHeights.push(layoutWrapped(page, service.driver, cellX, top, width, 11, BOLD, color, 14));
    } else if (column.key === 'client') {
      let clientHeight = layoutWrapped(page, service.client, cellX, top, width, ADDRESS.size, BOLD, COLORS.text, ADDRESS.lineHeight);
      clientHeight += layoutWrapped(page, service.phone, cellX, top + clientHeight, width, DETAIL_SIZE, REGULAR, COLORS.text, 11);
      clientHeight += layoutWrapped(page, service.vehicle, cellX, top + clientHeight, width, DETAIL_SIZE, REGULAR, COLORS.secondary, 11);
      cellHeights.push(clientHeight);
    } else if (column.key === 'origin') {
      cellHeights.push(layoutPlace(page, service.origin, COLORS.originChip, missingLabel, cellX, top, width));
    } else if (column.key === 'destination') {
      cellHeights.push(layoutPlace(page, service.destination, COLORS.destinationChip, missingLabel, cellX, top, width));
    } else {
      let arrivalHeight = 0;
      if (service.arrivalTime) arrivalHeight = layoutWrapped(page, service.arrivalTime, cellX, top, width, 13, BOLD, COLORS.text, 16);
      arrivalHeight += layoutWrapped(page, service.arrivalDetail, cellX, top + arrivalHeight, width, DETAIL_SIZE, REGULAR, COLORS.secondary, 11);
      cellHeights.push(arrivalHeight);
    }
    x += column.width;
  }
  return Math.max(...cellHeights) + ROW_PADDING.y * 2;
}

function paginate(services) {
  const available = PAGE.height - BAND_HEIGHT - TABLE_HEADER_HEIGHT - FOOTER_HEIGHT;
  const pages = [[]];
  let used = 0;
  for (const service of services) {
    const height = layoutRow(null, service, 0, 0, false);
    if (used + height > available && pages[pages.length - 1].length) {
      pages.push([]);
      used = 0;
    }
    pages[pages.length - 1].push({ service, height });
    used += height;
  }
  return pages;
}

function drawBand(page, { dayLabel, total }) {
  const x = PAGE.margin;
  page.fillRect(0, 0, PAGE.width, BAND_HEIGHT, COLORS.band);
  page.fillRect(0, BAND_HEIGHT - 2, PAGE.width, 2, COLORS.gold);
  page.text('TeLlevo', x, 25, 12, BOLD, COLORS.gold);
  page.text(`Servicios del día · ${dayLabel}`, x, 45, 15, BOLD, COLORS.white);
  const count = `${total} ${total === 1 ? 'servicio' : 'servicios'}`;
  page.text(count, PAGE.width - PAGE.margin - textWidth(count, 12, BOLD), 45, 12, BOLD, COLORS.goldPale);
}

function drawTableHeader(page) {
  const left = PAGE.margin;
  page.fillRect(left, BAND_HEIGHT, PAGE.width - PAGE.margin * 2, TABLE_HEADER_HEIGHT, COLORS.tableHeader);
  let x = left;
  for (const column of COLUMNS) {
    page.text(column.title.toUpperCase(), x + ROW_PADDING.x, BAND_HEIGHT + 16, 9, BOLD, COLORS.white);
    x += column.width;
  }
}

function renderPage(rows, details, pageIndex, pageCount) {
  const page = new PdfPage(PAGE.height);
  drawBand(page, details);
  drawTableHeader(page);

  let y = BAND_HEIGHT + TABLE_HEADER_HEIGHT;
  rows.forEach(({ service, height }, index) => {
    layoutRow(page, service, y, height, index % 2 === 1);
    y += height;
  });

  const footer = `Página ${pageIndex + 1} de ${pageCount}`;
  page.text(footer, PAGE.width - PAGE.margin - textWidth(footer, 8.5, REGULAR), PAGE.height - 9, 8.5, REGULAR, COLORS.secondary);
  return page.commands.join('\n');
}

/**
 * Genera la planilla PDF de servicios.
 * @param {{ dayLabel: string, services: Array<{ time: string, driver: string, isUnassigned: boolean,
 *   origin: { street: string, comuna: string }, destination: { street: string, comuna: string },
 *   missingLabel: string, arrivalTime: string, arrivalDetail: string }> }} details
 * @returns {Blob}
 */
export function buildServiceListPdf({ dayLabel, services }) {
  const pages = paginate(services);
  const details = { dayLabel, total: services.length };
  return assemblePdf(pages.map((rows, index) => renderPage(rows, details, index, pages.length)), PAGE);
}
