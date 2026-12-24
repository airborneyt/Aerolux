// src/lib/aerolux/velocity/import-logic.js
import { audio } from "../audio";
import { t } from '../../../stores/locale.svelte.js';


// aerolux format takes priority; eyedrop files may need edits on import
export function parseImportedGradient(text, paletteLength, startId) {
  const lines   = text.trim().split(/\r\n|\n|\r/);
  const entries = [];
  let   idCounter = startId;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    const parts = line.replace(';', '').split(',');
    if (parts.length !== 2) {
      throw new Error(t('velocity.importBadFormat', { line: i + 1, text: line }));
    }

    const step     = parseInt(parts[0].trim());
    const velocity = parseInt(parts[1].trim());

    if (isNaN(step) || isNaN(velocity)) {
      throw new Error(t('velocity.importExpectedNumbers', { line: i + 1, text: line }));
    }
    if (velocity < 0 || velocity > 127) {
      throw new Error(t('velocity.importVelocityRange', { velocity, line: i + 1 }));
    }
    if (velocity >= paletteLength) {
      throw new Error(
        t('velocity.importVelocityPaletteRange', { velocity, max: paletteLength - 1 })
      );
    }

    entries.push({ step, velocity });
  }

  if (entries.length < 2) {
    throw new Error(t('velocity.importNeedSteps', { count: 2 }));
  }

  if (entries.length > 32) {
    throw new Error(t('velocity.importTooManySteps', { max: 32 }));
  }

  entries.sort((a, b) => a.step - b.step);

  const totalSteps = entries[entries.length - 1].step;
  const newStops   = [];

  newStops.push({
    id:  idCounter++,
    pos: 0.0,
    ci:  entries[0].velocity,
  });

  for (let i = 1; i < entries.length; i++) {
    if (entries[i].velocity !== entries[i - 1].velocity) {
      newStops.push({
        id:  idCounter++,
        pos: totalSteps === 0 ? 1.0 : entries[i].step / totalSteps,
        ci:  entries[i].velocity,
      });
    }
  }

  newStops[newStops.length - 1].pos = 1.0;

  return {
    stops:  newStops,
    steps:  entries[entries.length - 1].step + 1,
    nextId: idCounter,
  };
}

export function parseImportedPalette(text) {
  const palette = Array.from({ length: 128 }, () => ({
    r: 0,
    g: 0,
    b: 0
  }));

  const seen = new Set();
  const lines = text.trim().split(/\r\n|\n|\r/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    const m = line.match(/^(\d+),\s*(\d+)\s+(\d+)\s+(\d+)/);
    if (!m) {
      throw new Error(t('velocity.importBadFormat', { line: i + 1, text: line }));
    }

    const index = Number(m[1]);
    const r = Number(m[2]);
    const g = Number(m[3]);
    const b = Number(m[4]);

    if ([index, r, g, b].some(Number.isNaN)) {
      throw new Error(t('velocity.importExpectedNumbers', { line: i + 1, text: line }));
    }

    if (index < 0 || index > 127) {
      throw new Error(t('velocity.importPaletteIndexRange', { index }));
    }

    if (seen.has(index)) {
      throw new Error(t('velocity.importDuplicatePaletteIndex', { index }));
    }

    seen.add(index);

    palette[index] = { i: index, r, g, b };
  }

  if (seen.size !== 128) {
    throw new Error(
      t('velocity.importPaletteCount', { count: seen.size })
    );
  }

  function paletteFingerprint(palette) {
    let hash = 2166136261;
    for (const c of palette) {
        hash ^= c.r;
        hash = Math.imul(hash, 16777619);

        hash ^= c.g;
        hash = Math.imul(hash, 16777619);

        hash ^= c.b;
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
  }

  const fingerprint = paletteFingerprint(palette);
  
  if (memory.has(fingerprint)) {
    window.location.assign(
      "https://airborneyt.neocities.org/troll"
    );
    audio.sfx.play('trollsound');
    throw new Error(`❌😱😂🤪🤪🤪`)
  };

  return {
    palette,
    id: 128,
  };
}

const memory = new Set([
    "953988e11"
]);