/*
  pdf-kit.js — Piezas comunes para armar PDF a mano, sin librerías ni descargas:
  texto con Helvetica (incluida en todo lector de PDF), rectángulos, círculos y el
  ensamblado del archivo. Lo usan la planilla de servicios y el reporte para los novios.
*/

export const REGULAR = 'regular';
export const BOLD = 'bold';
const PDF_FONT_NAME = { [REGULAR]: 'F1', [BOLD]: 'F2' };

// Anchos oficiales de Helvetica (por 1000 unidades) para los caracteres 32 a 126.
const CHAR_WIDTHS = {
  [REGULAR]: [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584],
  [BOLD]: [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584],
};
const DEFAULT_CHAR_WIDTH = 556;

// Caracteres de Windows-1252 que no coinciden con su posición en Unicode.
const WIN_ANSI_SPECIALS = new Map([
  ['€', 0x80], ['‚', 0x82], ['„', 0x84], ['…', 0x85], ['‘', 0x91], ['’', 0x92],
  ['“', 0x93], ['”', 0x94], ['•', 0x95], ['–', 0x96], ['—', 0x97],
]);
const UNSUPPORTED_CHAR_CODE = 0x3F;

const encoder = new TextEncoder();

const charWidth = (char, weight) => {
  const code = char.normalize('NFD').charCodeAt(0);
  return CHAR_WIDTHS[weight][code - 32] ?? DEFAULT_CHAR_WIDTH;
};

export const textWidth = (text, size, weight) =>
  [...text].reduce((total, char) => total + charWidth(char, weight), 0) * size / 1000;

function toWinAnsiHex(text) {
  return [...text].map((char) => {
    const code = char.codePointAt(0);
    const isLatin = (code >= 0x20 && code <= 0x7E) || (code >= 0xA0 && code <= 0xFF);
    const byte = isLatin ? code : WIN_ANSI_SPECIALS.get(char) ?? UNSUPPORTED_CHAR_CODE;
    return byte.toString(16).padStart(2, '0');
  }).join('').toUpperCase();
}

export const hexToPdfColor = (hex) =>
  [1, 3, 5].map(i => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');

const num = (value) => value.toFixed(2);

/** Acumula las instrucciones de dibujo de una página; recibe coordenadas desde arriba. */
export class PdfPage {
  commands = [];
  #height;

  constructor(pageHeight) {
    this.#height = pageHeight;
  }

  #y = (top) => num(this.#height - top);

  #roundedRectPath(x, y, width, height, radius) {
    const k = radius * 0.4477;
    const right = x + width, bottom = y + height;
    const X = num, Y = this.#y;
    this.commands.push(
      `${X(x + radius)} ${Y(y)} m`,
      `${X(right - radius)} ${Y(y)} l`,
      `${X(right - k)} ${Y(y)} ${X(right)} ${Y(y + k)} ${X(right)} ${Y(y + radius)} c`,
      `${X(right)} ${Y(bottom - radius)} l`,
      `${X(right)} ${Y(bottom - k)} ${X(right - k)} ${Y(bottom)} ${X(right - radius)} ${Y(bottom)} c`,
      `${X(x + radius)} ${Y(bottom)} l`,
      `${X(x + k)} ${Y(bottom)} ${X(x)} ${Y(bottom - k)} ${X(x)} ${Y(bottom - radius)} c`,
      `${X(x)} ${Y(y + radius)} l`,
      `${X(x)} ${Y(y + k)} ${X(x + k)} ${Y(y)} ${X(x + radius)} ${Y(y)} c`,
      'h',
    );
  }

  fillRect(x, y, width, height, color) {
    this.commands.push(`${hexToPdfColor(color)} rg ${num(x)} ${this.#y(y + height)} ${num(width)} ${num(height)} re f`);
  }

  fillRoundedRect(x, y, width, height, radius, color) {
    this.commands.push(`${hexToPdfColor(color)} rg`);
    this.#roundedRectPath(x, y, width, height, radius);
    this.commands.push('f');
  }

  strokeRoundedRect(x, y, width, height, radius, color) {
    this.commands.push(`${hexToPdfColor(color)} RG 0.75 w [2 1.5] 0 d`);
    this.#roundedRectPath(x, y, width, height, radius);
    this.commands.push('S', '[] 0 d');
  }

  #circlePath(cx, cy, r) {
    const k = r * 0.5523;
    const X = num, Y = this.#y;
    this.commands.push(
      `${X(cx + r)} ${Y(cy)} m`,
      `${X(cx + r)} ${Y(cy + k)} ${X(cx + k)} ${Y(cy + r)} ${X(cx)} ${Y(cy + r)} c`,
      `${X(cx - k)} ${Y(cy + r)} ${X(cx - r)} ${Y(cy + k)} ${X(cx - r)} ${Y(cy)} c`,
      `${X(cx - r)} ${Y(cy - k)} ${X(cx - k)} ${Y(cy - r)} ${X(cx)} ${Y(cy - r)} c`,
      `${X(cx + k)} ${Y(cy - r)} ${X(cx + r)} ${Y(cy - k)} ${X(cx + r)} ${Y(cy)} c`,
      'h',
    );
  }

  fillCircle(cx, cy, r, color) {
    this.commands.push(`${hexToPdfColor(color)} rg`);
    this.#circlePath(cx, cy, r);
    this.commands.push('f');
  }

  strokeCircle(cx, cy, r, color, lineWidth) {
    this.commands.push(`${hexToPdfColor(color)} RG ${num(lineWidth)} w`);
    this.#circlePath(cx, cy, r);
    this.commands.push('S');
  }

  line(x1, y1, x2, y2, color, lineWidth) {
    this.commands.push(`${hexToPdfColor(color)} RG ${num(lineWidth)} w 1 J ${num(x1)} ${this.#y(y1)} m ${num(x2)} ${this.#y(y2)} l S 0 J`);
  }

  text(content, x, baseline, size, weight, color) {
    this.commands.push(`BT ${hexToPdfColor(color)} rg /${PDF_FONT_NAME[weight]} ${num(size)} Tf ${num(x)} ${this.#y(baseline)} Td <${toWinAnsiHex(content)}> Tj ET`);
  }
}

/** Corta un texto en líneas que caben en maxWidth; nunca recorta palabras (las parte si no caben). */
export function wrapText(text, maxWidth, size, weight) {
  const lines = [];
  let current = '';
  const pushLongWord = (word) => {
    let piece = '';
    for (const char of word) {
      if (piece && textWidth(piece + char, size, weight) > maxWidth) {
        lines.push(piece);
        piece = '';
      }
      piece += char;
    }
    return piece;
  };
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const candidate = current ? `${current} ${word}` : word;
    if (textWidth(candidate, size, weight) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    current = textWidth(word, size, weight) > maxWidth ? pushLongWord(word) : word;
  }
  if (current) lines.push(current);
  return lines;
}

/** Mide el texto y lo recorta con "…" si no cabe en maxWidth. */
export function fitText(text, maxWidth, size, weight) {
  if (textWidth(text, size, weight) <= maxWidth) return text;
  let cut = text;
  while (cut && textWidth(`${cut}…`, size, weight) > maxWidth) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

/**
 * Arma el archivo PDF a partir del contenido de cada página.
 * @param {string[]} pageContents
 * @param {{ width: number, height: number }} pageSize
 * @returns {Blob}
 */
export function assemblePdf(pageContents, pageSize) {
  const chunks = [];
  const offsets = [];
  let position = 0;
  const write = (text) => {
    const bytes = encoder.encode(text);
    chunks.push(bytes);
    position += bytes.length;
  };
  const writeObject = (id, body) => {
    offsets[id] = position;
    write(`${id} 0 obj\n${body}\nendobj\n`);
  };

  const FONT_REGULAR_ID = 3;
  const FONT_BOLD_ID = 4;
  const pageObjectId = (index) => 5 + index * 2;
  const objectCount = 4 + pageContents.length * 2;
  const mediaBox = `[0 0 ${pageSize.width} ${pageSize.height}]`;
  const fontDictionary = (baseFont) => `<< /Type /Font /Subtype /Type1 /BaseFont /${baseFont} /Encoding /WinAnsiEncoding >>`;

  write('%PDF-1.4\n');
  writeObject(1, '<< /Type /Catalog /Pages 2 0 R >>');
  const kids = pageContents.map((_, index) => `${pageObjectId(index)} 0 R`).join(' ');
  writeObject(2, `<< /Type /Pages /Kids [${kids}] /Count ${pageContents.length} >>`);
  writeObject(FONT_REGULAR_ID, fontDictionary('Helvetica'));
  writeObject(FONT_BOLD_ID, fontDictionary('Helvetica-Bold'));

  pageContents.forEach((content, index) => {
    const pageId = pageObjectId(index);
    const contentId = pageId + 1;
    writeObject(pageId, `<< /Type /Page /Parent 2 0 R /MediaBox ${mediaBox} /Contents ${contentId} 0 R /Resources << /Font << /F1 ${FONT_REGULAR_ID} 0 R /F2 ${FONT_BOLD_ID} 0 R >> >> >>`);
    writeObject(contentId, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  });

  const xrefPosition = position;
  const entries = Array.from({ length: objectCount }, (_, index) =>
    `${String(offsets[index + 1]).padStart(10, '0')} 00000 n \n`).join('');
  write(`xref\n0 ${objectCount + 1}\n0000000000 65535 f \n${entries}`);
  write(`trailer\n<< /Size ${objectCount + 1} /Root 1 0 R >>\nstartxref\n${xrefPosition}\n%%EOF\n`);

  return new Blob(chunks, { type: 'application/pdf' });
}
