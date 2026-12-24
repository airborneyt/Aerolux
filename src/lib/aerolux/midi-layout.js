// src/lib/aerolux/midi-layout.js
// Launchpad coordinate model: pads, edges, and the logo/mode corner
//
// coordinate system:
//   x = 0 (left edge)   → 9 (right edge)
//   y = 0 (bottom edge) → 9 (top edge)
//   main grid occupies x = 1..8, y = 1..8 (bottom-left origin)
//   edges occupy x = 0 or x = 9 or y = 0 or y = 9 (one axis only)

export const ZONE = {
  MAIN:   'main',
  TOP:    'top',
  RIGHT:  'right',
  LEFT:   'left',
  BOTTOM: 'bottom',
  CORNER: 'corner', // non-addressable virtual placeholder (TL/BL/BR)
  LOGO:   'logo',
  SETUP:  'setup',
  MODE:   'mode',
};

const DRUM_RACK_GRID_NOTES = [
  [36, 37, 38, 39, 68, 69, 70, 71],
  [40, 41, 42, 43, 72, 73, 74, 75],
  [44, 45, 46, 47, 76, 77, 78, 79],
  [48, 49, 50, 51, 80, 81, 82, 83],
  [52, 53, 54, 55, 84, 85, 86, 87],
  [56, 57, 58, 59, 88, 89, 90, 91],
  [60, 61, 62, 63, 92, 93, 94, 95],
  [64, 65, 66, 67, 96, 97, 98, 99],
];

// shared logo/mode cell uses note 27. corner placeholders are export-omitted

const EXPORT_NOTES = {
  logoMode: 27,
  setup: 26,
  top:    [28, 29, 30, 31, 32, 33, 34, 35],  
  right:  [107, 106, 105, 104, 103, 102, 101, 100],
  left:   [115, 114, 113, 112, 111, 110, 109, 108],
  bottom: [116, 117, 118, 119, 120, 121, 122, 123],
};

// export notes of the Pro Mk3's second physical bottom row (pads 101..108)
export const LEGACY_EXTRA_ROW_NOTES = [12, 13, 14, 15, 16, 17, 18, 19];

// main grid: (row+1)*10 + (col+1), bottom-left origin. this matches the
// existing indexAt()/buildSysexData() convention

function mainSysexPad(x, y) {
  return y * 10 + x;
}

export const EDGE_SYSEX = {
  logoMode: 99,
  setup: 90,
  top:    [91, 92, 93, 94, 95, 96, 97, 98], 
  right:  [19, 29, 39, 49, 59, 69, 79, 89], 
  left:   [10, 20, 30, 40, 50, 60, 70, 80], 
  bottom: [1, 2, 3, 4, 5, 6, 7, 8],
  bl: 0o0,
  br: 9,
};

const MODE_LIGHT_POSITION = { x: 4.5, y: -1 };
const MODE_PREVIEW_SYSEX_PAD = 100;


// cells: { x, y, zone, sysexPad, exportNote }, plus `realSysexPad` on logo/mode
export function buildLaunchpadGrid() {
  const cells = [];

  for (let y = 1; y <= 8; y++) {
    for (let x = 1; x <= 8; x++) {
      cells.push({
        x, y,
        zone: ZONE.MAIN,
        sysexPad:   mainSysexPad(x, y),
        exportNote: DRUM_RACK_GRID_NOTES[y - 1][x - 1],
      });
    }
  }

  for (let x = 1; x <= 8; x++) {
    cells.push({
      x, y: 9,
      zone: ZONE.TOP,
      sysexPad:   EDGE_SYSEX.top[x - 1],
      exportNote: EXPORT_NOTES.top[x - 1],
    });
  }

  for (let y = 1; y <= 8; y++) {
    cells.push({
      x: 9, y,
      zone: ZONE.RIGHT,
      sysexPad:   EDGE_SYSEX.right[y - 1],
      exportNote: EXPORT_NOTES.right[y - 1],
    });
  }

  for (let y = 1; y <= 8; y++) {
    cells.push({
      x: 0, y,
      zone: ZONE.LEFT,
      sysexPad:   EDGE_SYSEX.left[y - 1],
      exportNote: EXPORT_NOTES.left[y - 1],
    });
  }

  // the single merged bottom row
  // y=-1 now holds only the MODE preview cell below
  for (let x = 1; x <= 8; x++) {
    cells.push({
      x,
      y: 0,
      zone: ZONE.BOTTOM,
      sysexPad: EDGE_SYSEX.bottom[x - 1],
      exportNote: EXPORT_NOTES.bottom[x - 1],
    });
  }

  // BL/BR corners are virtual placeholders (no physical light); they keep the area a clean 10x10
  cells.push({ x: 0, y: 0, zone: ZONE.CORNER, sysexPad: EDGE_SYSEX.bl, exportNote: null });
  cells.push({ x: 9, y: 0, zone: ZONE.CORNER, sysexPad: EDGE_SYSEX.br, exportNote: null });

  cells.push({
    x: 9, y: 9, zone: ZONE.LOGO,
    sysexPad: EDGE_SYSEX.logoMode, exportNote: EXPORT_NOTES.logoMode,
    realSysexPad: EDGE_SYSEX.logoMode,
  });

  cells.push({ 
    x: 0, y: 9, zone: ZONE.SETUP, 
    sysexPad: EDGE_SYSEX.setup, exportNote: EXPORT_NOTES.setup,
    realSysexPad: EDGE_SYSEX.setup
  });

  cells.push({
    x: MODE_LIGHT_POSITION.x, y: MODE_LIGHT_POSITION.y, zone: ZONE.MODE,
    sysexPad: MODE_PREVIEW_SYSEX_PAD, exportNote: EXPORT_NOTES.logoMode,
    realSysexPad: EDGE_SYSEX.logoMode,
  });

  return cells;
}


export function pickLogoOrMode(cells, setting) {
  const zone = setting === 'mode' ? ZONE.MODE : ZONE.LOGO;
  return cells.find(c => c.zone === zone);
}

export function resolveLogoModeForExport(cells, logoOrMode = 'logo') {
  const dropZone = logoOrMode === 'mode' ? ZONE.LOGO : ZONE.MODE;
  return cells.filter(c => c.zone !== dropZone);
}


export function cellAt(cells, x, y) {
  return cells.find(c => c.x === x && c.y === y);
}

// for real logo/mode output, resolve first and read `realSysexPad` instead
export function cellBySysexPad(cells, pad) {
  return cells.find(c => c.sysexPad === pad);
}

// note 27 is shared by logo and mode; disambiguate with logoOrMode
// legacy Mk3 mirror-row notes (12..19) alias onto the merged bottom row
export function cellByExportNote(cells, note, logoOrMode = 'logo') {
  if (note === EXPORT_NOTES.logoMode) return pickLogoOrMode(cells, logoOrMode);
  const direct = cells.find(c => c.exportNote === note);
  if (direct) return direct;
  const legacyCol = LEGACY_EXTRA_ROW_NOTES.indexOf(note);
  return legacyCol === -1 ? undefined : cells.find(c => c.zone === ZONE.BOTTOM && c.x === legacyCol + 1);
}


// pad state for the central hardware-independent Launchpad architecture
export function buildPadState(cells, colourMap, logoOrMode = 'logo') {
  const resolved = resolveLogoModeForExport(cells, logoOrMode);
  const pads = [];
  const seenPads = new Set();

  for (const cell of resolved) {
    if (cell.sysexPad === null) continue;
    const realPad = cell.realSysexPad ?? cell.sysexPad;
    if (seenPads.has(realPad)) continue;

    const rgb = colourMap.get(`${cell.x},${cell.y}`);
    if (!rgb) continue;

    seenPads.add(realPad);
    pads.push({ note: realPad, r: rgb[0], g: rgb[1], b: rgb[2] });
  }

  return pads;
}


export const NOTE_NAMES = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
export function noteName(midi) {
  return NOTE_NAMES[midi % 12] + (Math.floor(midi / 12) - 2);
}


let cachedGrid = null;

export function getCachedGrid() {
  if (!cachedGrid) cachedGrid = buildLaunchpadGrid();
  return cachedGrid;
}

export function noteToGrid(note) {
    const cell = cellByExportNote(getCachedGrid(), note, 'logo');
    return cell ? { x: cell.x, y: cell.y, zone: cell.zone } : null;
}

export function gridToNote({ x, y }) {
  const cell = cellAt(getCachedGrid(), x, y);
  return cell ? cell.exportNote : null;
}

export function noteToCell(note) {
  const cell = cellByExportNote(getCachedGrid(), note);
  if (!cell) return null;

  return {
    zone: cell.zone,
    row: cell.y - 1, 
    col: cell.x - 1,
  };
}

export function cellToSysex(cell) {
  const { zone, row, col } = cell;

  if (zone === ZONE.MAIN) return (row + 1) * 10 + (col + 1);
  if (zone === ZONE.TOP) return EDGE_SYSEX.top[col];
  if (zone === ZONE.RIGHT) return EDGE_SYSEX.right[row];
  if (zone === ZONE.LEFT) return EDGE_SYSEX.left[row];
  if (zone === ZONE.BOTTOM) return EDGE_SYSEX.bottom[col];
  if (zone === ZONE.LOGO || zone === ZONE.MODE) return EDGE_SYSEX.logoMode;

  return null; // corner placeholders: no real address
}

export function noteToSysex(note) {
    const cell = noteToCell(note);
    if (!cell) return null;
    return cellToSysex(cell);
}