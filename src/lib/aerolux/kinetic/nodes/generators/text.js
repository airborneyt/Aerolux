import { resolveColourOrGradient, resolveCycleMode, resolveCycleOpts } from '../../sharedHelpers.js';
import { colourCycleField } from '../../field.js';

// five by seven bitmap glyphs
const FONT = {
  ' ': ['00000','00000','00000','00000','00000','00000','00000'],
  A: ['01110','10001','10001','11111','10001','10001','10001'], B: ['11110','10001','10001','11110','10001','10001','11110'],
  C: ['01111','10000','10000','10000','10000','10000','01111'], D: ['11110','10001','10001','10001','10001','10001','11110'],
  E: ['11111','10000','10000','11110','10000','10000','11111'], F: ['11111','10000','10000','11110','10000','10000','10000'],
  G: ['01111','10000','10000','10111','10001','10001','01111'], H: ['10001','10001','10001','11111','10001','10001','10001'],
  I: ['11111','00100','00100','00100','00100','00100','11111'], J: ['00111','00010','00010','00010','10010','10010','01100'],
  K: ['10001','10010','10100','11000','10100','10010','10001'], L: ['10000','10000','10000','10000','10000','10000','11111'],
  M: ['10001','11011','10101','10101','10001','10001','10001'], N: ['10001','11001','10101','10011','10001','10001','10001'],
  O: ['01110','10001','10001','10001','10001','10001','01110'], P: ['11110','10001','10001','11110','10000','10000','10000'],
  Q: ['01110','10001','10001','10001','10101','10010','01101'], R: ['11110','10001','10001','11110','10100','10010','10001'],
  S: ['01111','10000','10000','01110','00001','00001','11110'], T: ['11111','00100','00100','00100','00100','00100','00100'],
  U: ['10001','10001','10001','10001','10001','10001','01110'], V: ['10001','10001','10001','10001','10001','01010','00100'],
  W: ['10001','10001','10001','10101','10101','10101','01010'], X: ['10001','10001','01010','00100','01010','10001','10001'],
  Y: ['10001','10001','01010','00100','00100','00100','00100'], Z: ['11111','00001','00010','00100','01000','10000','11111'],
  '0': ['01110','10001','10011','10101','11001','10001','01110'], '1': ['00100','01100','00100','00100','00100','00100','01110'],
  '2': ['01110','10001','00001','00010','00100','01000','11111'], '3': ['11110','00001','00001','01110','00001','00001','11110'],
  '4': ['00010','00110','01010','10010','11111','00010','00010'], '5': ['11111','10000','10000','11110','00001','00001','11110'],
  '6': ['01110','10000','10000','11110','10001','10001','01110'], '7': ['11111','00001','00010','00100','01000','01000','01000'],
  '8': ['01110','10001','10001','01110','10001','10001','01110'], '9': ['01110','10001','10001','01111','00001','00001','01110'],
  '.': ['00000','00000','00000','00000','00000','00110','00110'], '-': ['00000','00000','00000','11111','00000','00000','00000'],
  '!': ['00100','00100','00100','00100','00100','00000','00100'], '?': ['01110','10001','00001','00010','00100','00000','00100'],
};

export function createTextField(params, context) {
  const text = String(params.text ?? 'AEROLUX').toUpperCase().replace(/[^A-Z0-9 .!?-]/g, '?').slice(0, 64);
  const font = params.font ?? 'sans';
  const behaviour = params.behaviour ?? 'static';
  const rowCount = Math.max(1, Math.min(7, Math.round(Number(params.rows) || 2)));
  const size = Math.max(0.05, Number(params.size) || 0.22);
  const letterSpacing = Math.max(-0.9, Math.min(3, Number(params.letterSpacing ?? 1)));
  const width = Math.max(0.2, Number(params.width) || 1);
  const height = Math.max(0.2, Number(params.height) || 1);
  const italic = !!params.italic;
  const originX = Number(params.originX ?? 0);
  const originY = Number(params.originY ?? 4.5);
  const chars = [...text];
  const lines = Array.from({ length: rowCount }, () => []);
  if (behaviour === 'rows') {
    const charsPerRow = Math.ceil(chars.length / rowCount);
    chars.forEach((ch, i) => lines[Math.min(rowCount - 1, Math.floor(i / charsPerRow))].push(ch));
  } else lines[0] = chars;

  const glyphs = [];
  let maxWidth = 1;
  for (let rowIndex = 0; rowIndex < lines.length; rowIndex++) {
    let cursor = 0;
    const words = new Map();
    let wordIndex = 0;
    for (let charIndex = 0; charIndex < lines[rowIndex].length; charIndex++) {
      const ch = lines[rowIndex][charIndex];
      if (ch === ' ' && charIndex > 0 && lines[rowIndex][charIndex - 1] !== ' ') wordIndex++;
      const rows = FONT[ch] ?? FONT['?'];
      const glyphWidth = font === 'mono' ? 7 : 5;
      const addPixel = (col, row) => glyphs.push({ x: cursor + col, y: rowIndex * 9 + row, italicShift: italic ? (6 - row) * 0.18 : 0, charIndex, wordIndex, rowIndex });
      for (let row = 0; row < 7; row++) for (let col = 0; col < 5; col++) {
        if (rows[row][col] !== '1') continue;
        addPixel(col, row);
        if (font === 'bold') addPixel(col + 0.3, row);
        if (font === 'serif' && (row === 0 || row === 6)) { addPixel(col - 0.25, row); addPixel(col + 0.25, row); }
      }
      cursor += glyphWidth + letterSpacing;
    }
    maxWidth = Math.max(maxWidth, cursor - letterSpacing);
  }
  const lineCount = Math.max(1, lines.filter(line => line.length).length);
  const scaleX = size * width, scaleY = size * height;
  const shape = { kind: 'stateless', sample(x, y, t = 0) {
    const time = Math.max(0, Number(t) || 0) / Math.max(1, context?.timeDiv ?? 96);
    let shift = 0;
    if (behaviour === 'scroll') shift = (time * (Number(params.speed) || 2)) % (maxWidth * scaleX + 10);
    if (behaviour === 'bounce') shift = Math.sin(time * (Number(params.speed) || 1)) * Math.max(0, (maxWidth * scaleX - 10) / 2);
    const lx = (x - originX - shift) / scaleX + maxWidth / 2;
    const ly = (y - originY) / scaleY + (lineCount * 9 - 2) / 2;
    for (const cell of glyphs) {
      if (Math.abs(lx - (cell.x + 0.5 + cell.italicShift)) > 0.5 || Math.abs(ly - (cell.y + 0.5)) > 0.5) continue;
      const rate = Math.max(0.1, Number(params.flashRate) || 2);
      if (behaviour === 'flashLetters' && (Math.floor(time * rate + cell.charIndex) % 2) !== 0) continue;
      if (behaviour === 'flashWords' && (Math.floor(time * rate + cell.wordIndex) % 2) !== 0) continue;
      return 1;
    }
    return null;
  }};
  const colourValue = params.colour;
  return colourCycleField(shape, resolveColourOrGradient(colourValue, context), resolveCycleMode(colourValue), resolveCycleOpts(colourValue));
}
