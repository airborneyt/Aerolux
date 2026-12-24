// src/lib/aerolux/kinetic/nodes/generators/text.js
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

const GLYPH_HEIGHT = 7;
const LINE_STEP = 9;
const MAX_LINES = 7;
const VIEW_SIZE = 10;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function easeOutCubic(p) {
  return 1 - Math.pow(1 - p, 3);
}

function normaliseText(value) {
  return String(value ?? 'AEROLUX')
    .toUpperCase()
    .replace(/\r\n?/g, '\n')
    .replace(/\|/g, '\n')
    .replace(/[^A-Z0-9 .!?\-\n]/g, '?')
    .replace(/[ \t]+/g, ' ');
}

function wrapWords(text, rowLimit) {
  const words = text.replace(/\n/g, ' ').split(/\s+/).filter(Boolean);
  if (!words.length) return [''];

  const totalChars = words.reduce((sum, word) => sum + word.length, 0) + Math.max(0, words.length - 1);
  const target = Math.max(1, Math.ceil(totalChars / rowLimit));
  const lines = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (current && candidate.length > target && lines.length < rowLimit - 1) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);

  while (lines.length > rowLimit) {
    const last = lines.pop();
    lines[lines.length - 1] = `${lines[lines.length - 1]} ${last}`.trim();
  }
  return lines;
}

function layoutText(params) {
  const requested = params.behaviour ?? 'static';
  const legacyRows = requested === 'rows';
  const layout = legacyRows ? 'wrap' : (params.layout ?? 'single');
  const rowLimit = clamp(Math.round(Number(params.rows) || 2), 1, MAX_LINES);
  const source = normaliseText(params.text);

  let lines;
  if (layout === 'manual') {
    lines = source.split('\n').slice(0, MAX_LINES);
    if (!lines.length) lines = [''];
  } else if (layout === 'wrap') {
    lines = wrapWords(source, rowLimit);
  } else {
    lines = [source.replace(/\n/g, ' ').replace(/\s+/g, ' ').trim()];
  }

  return { lines, behaviour: legacyRows ? 'static' : requested };
}

function buildGlyphs(lines, params) {
  const font = params.font ?? 'sans';
  const letterSpacing = clamp(Number(params.letterSpacing ?? 1), -0.9, 3);
  const italic = !!params.italic;
  const glyphWidth = font === 'mono' ? 7 : 5;
  const advance = glyphWidth + letterSpacing;
  const glyphs = [];
  const lineWidths = [];
  let maxWidth = 0;
  let globalChar = 0;
  let wordIndex = 0;
  let previousWasSpace = true;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const line = lines[lineIndex];
    let cursor = 0;
    // a line break also separates words for the flash-words animation
    if (lineIndex > 0 && !previousWasSpace) wordIndex++;
    previousWasSpace = true;

    for (let charInLine = 0; charInLine < line.length; charInLine++) {
      const ch = line[charInLine];
      if (ch === ' ') {
        if (!previousWasSpace) wordIndex++;
        previousWasSpace = true;
        cursor += advance;
        globalChar++;
        continue;
      }

      previousWasSpace = false;
      const rows = FONT[ch] ?? FONT['?'];
      const addPixel = (col, row) => glyphs.push({
        x: cursor + col,
        y: lineIndex * LINE_STEP + row,
        italicShift: italic ? (6 - row) * 0.18 : 0,
        charIndex: globalChar,
        charInLine,
        lineIndex,
        wordIndex,
      });

      for (let row = 0; row < GLYPH_HEIGHT; row++) {
        for (let col = 0; col < 5; col++) {
          if (rows[row][col] !== '1') continue;
          addPixel(col, row);
          if (font === 'bold') addPixel(col + 0.3, row);
          if (font === 'serif' && (row === 0 || row === GLYPH_HEIGHT - 1)) {
            addPixel(col - 0.25, row);
            addPixel(col + 0.25, row);
          }
        }
      }

      cursor += advance;
      globalChar++;
    }

    lineWidths[lineIndex] = Math.max(0, cursor - letterSpacing);
    maxWidth = Math.max(maxWidth, lineWidths[lineIndex]);
  }

  // centre each line inside the block so a short final line does not hang off the left edge when the block is wider than the canvas
  for (const cell of glyphs) {
    cell.x += (maxWidth - lineWidths[cell.lineIndex]) / 2;
  }

  return { glyphs, maxWidth: Math.max(1, maxWidth), lineCount: lines.length };
}

export function createTextField(params, context) {
  const { lines, behaviour } = layoutText(params);
  const { glyphs, maxWidth, lineCount } = buildGlyphs(lines, params);

  const size = Math.max(0.05, Number(params.size) || 0.22);
  const width = Math.max(0.2, Number(params.width) || 1);
  const height = Math.max(0.2, Number(params.height) || 1);
  const scaleX = size * width;
  const scaleY = size * height;
  const originX = Number(params.originX ?? 4.5);
  const originY = Number(params.originY ?? 4.5);
  const direction = params.direction ?? 'left';

  const speed = Math.max(0.05, Number(params.speed) || 2);
  const flashRate = Math.max(0.1, Number(params.flashRate) || 2);
  const revealRate = Math.max(0.5, Number(params.revealRate) || 12);
  const linePause = Math.max(0, Number(params.linePause ?? 0.35));
  const loopPause = Math.max(0, Number(params.loopPause ?? 0.35));
  const repetitions = Math.max(1, Math.round(params.repetitions ?? 3));
  const infinite = params.infinite !== false;

  const blockWidthPx = maxWidth;
  const blockHeightPx = (lineCount - 1) * LINE_STEP + GLYPH_HEIGHT;
  const blockWidth = blockWidthPx * scaleX;
  const blockHeight = blockHeightPx * scaleY;

  // sequential line timing used by typewriter and line reveal
  const lineDurations = lines.map(line => Math.max(1, line.length) / revealRate);
  const lineStarts = [];
  let cursorTime = 0;
  for (let i = 0; i < lines.length; i++) {
    lineStarts.push(cursorTime);
    cursorTime += lineDurations[i] + linePause;
  }
  const revealCycle = Math.max(0.001, cursorTime);
  const revealTimeByCell = glyphs.map(cell => lineStarts[cell.lineIndex] + cell.charInLine / revealRate);

  const horizontal = direction === 'left' || direction === 'right';
  const gap = Math.max(1.5, (horizontal ? scaleX : scaleY) * 8);
  const travelSpan = horizontal ? blockWidth : blockHeight;
  const travel = travelSpan + VIEW_SIZE + gap;
  const scrollCycle = Math.max(0.001, travel / speed + loopPause);

  const bounceAmplitude = Math.max(0, Math.abs(travelSpan - VIEW_SIZE) / 2);
  const bounceHalf = bounceAmplitude / speed;
  const bounceCycle = Math.max(0.001, 2 * (bounceHalf + loopPause));

  const cycle = behaviour === 'scroll' ? scrollCycle
    : behaviour === 'bounce' ? bounceCycle
      : behaviour === 'typewriter' || behaviour === 'reveal' ? revealCycle
        : behaviour === 'flashLetters' || behaviour === 'flashWords' ? Math.max(0.001, 2 / flashRate)
          : behaviour === 'pulse' || behaviour === 'wave' ? Math.max(0.001, 1 / flashRate)
            : Infinity;

  const halfW = blockWidthPx / 2;
  const halfH = blockHeightPx / 2;
  const toleranceX = scaleX * 0.5;
  const toleranceY = scaleY * 0.5;

  const shape = { kind: 'stateless', sample(x, y, t = 0) {
    const time = Math.max(0, Number(t) || 0) / Math.max(1, context?.timeDiv ?? 96);
    if (!infinite && Number.isFinite(cycle) && time >= cycle * repetitions) return null;

    const loopTime = Number.isFinite(cycle) ? time % cycle : time;
    let offsetX = 0;
    let offsetY = 0;
    let lineOffsets = null;

    if (behaviour === 'scroll') {
      const travelDuration = travel / speed;
      const progress = Math.min(travel, Math.min(loopTime, travelDuration) * speed);
      const start = VIEW_SIZE / 2 + gap / 2 + travelSpan / 2;
      if (horizontal) offsetX = direction === 'left' ? start - progress : -start + progress;
      else offsetY = direction === 'up' ? start - progress : -start + progress;
    } else if (behaviour === 'bounce') {
      let position;
      if (loopTime < bounceHalf) position = -bounceAmplitude + loopTime * speed;
      else if (loopTime < bounceHalf + loopPause) position = bounceAmplitude;
      else if (loopTime < 2 * bounceHalf + loopPause) position = bounceAmplitude - (loopTime - bounceHalf - loopPause) * speed;
      else position = -bounceAmplitude;
      if (horizontal) offsetX = position;
      else offsetY = position;
    } else if (behaviour === 'reveal') {
      const slideDuration = 0.3;
      const slideDistance = 4;
      lineOffsets = lineStarts.map(startTime => {
        const age = loopTime - startTime;
        if (age < 0) return { x: 0, y: 0, visible: false, brightness: 0 };
        const p = easeOutCubic(clamp(age / slideDuration, 0, 1));
        const shift = (1 - p) * slideDistance;
        const x = direction === 'left' ? -shift : direction === 'right' ? shift : 0;
        const y = direction === 'up' ? -shift : direction === 'down' ? shift : 0;
        return { x, y, visible: true, brightness: Math.min(1, 0.35 + age / 0.2) };
      });
    }

    for (let i = 0; i < glyphs.length; i++) {
      const cell = glyphs[i];
      let brightness = 1;
      let lineX = 0;
      let lineY = 0;

      if (behaviour === 'typewriter') {
        if (loopTime < revealTimeByCell[i]) continue;
      } else if (behaviour === 'reveal') {
        const line = lineOffsets?.[cell.lineIndex];
        if (!line?.visible) continue;
        lineX = line.x;
        lineY = line.y;
        brightness = line.brightness;
      } else if (behaviour === 'flashLetters' || behaviour === 'flashWords') {
        const index = behaviour === 'flashWords' ? cell.wordIndex : cell.charIndex;
        if (Math.floor(loopTime * flashRate + index) % 2 !== 0) continue;
      } else if (behaviour === 'pulse') {
        brightness = 0.15 + 0.85 * (0.5 + 0.5 * Math.sin(2 * Math.PI * loopTime * flashRate));
      } else if (behaviour === 'wave') {
        const axis = horizontal ? cell.x / blockWidthPx : cell.y / blockHeightPx;
        const signedAxis = direction === 'right' || direction === 'down' ? 1 - axis : axis;
        const phase = loopTime * flashRate - signedAxis * 1.5;
        brightness = 0.2 + 0.8 * (0.5 + 0.5 * Math.sin(2 * Math.PI * phase));
      }

      const cx = originX + offsetX + lineX + ((cell.x + 0.5 + cell.italicShift) - halfW) * scaleX;
      const cy = originY + offsetY + lineY + ((cell.y + 0.5) - halfH) * scaleY;
      if (Math.abs(x - cx) > toleranceX || Math.abs(y - cy) > toleranceY) continue;
      return brightness > 0 ? brightness : null;
    }
    return null;
  }};

  const colourValue = params.colour;
  return colourCycleField(shape, resolveColourOrGradient(colourValue, context), resolveCycleMode(colourValue), resolveCycleOpts(colourValue));
}
