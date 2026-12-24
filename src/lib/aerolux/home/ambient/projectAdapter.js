// src/lib/aerolux/home/ambient/projectAdapter.js

import { readProjectFile, basenameFromPath } from '../../project-io.js';
import { DEFAULT_PALETTE } from '../../velocity/palette.js';
import { buildGradient } from '../../velocity/gradient.js';
import { deserializeVelocityState } from '../../project-velocity.js';
import { NODE_DEFS } from '../../kinetic/nodeRegistry.js';

const cache = new Map();

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function rgb01(triplet) {
  return [
    clamp01((triplet[0] ?? 0) / 63),
    clamp01((triplet[1] ?? 0) / 63),
    clamp01((triplet[2] ?? 0) / 63),
  ];
}

function hueOf([r, g, b]) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d < 1e-4) return 0;
  let h;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return ((h * 60) + 360) % 360;
}

function saturationOf([r, g, b]) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max < 1e-4 ? 0 : (max - min) / max;
}

function toHex([r, g, b]) {
  const c = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

function velocityPalette(data) {
  const rawPalette = Array.isArray(data?.palette) ? data.palette : DEFAULT_PALETTE;
  const palette = rawPalette.map((c, i) => ({
    i,
    r: c[0] ?? 0,
    g: c[1] ?? 0,
    b: c[2] ?? 0,
  }));
  const state = deserializeVelocityState(data);
  state.palette = palette;
  state.paletteLabCache = null;

  let entries = [];
  try {
    const gradient = buildGradient(
      state.stops,
      palette,
      state.algorithm,
      state.easing,
      state.steps,
      state.tint,
      state.envelope,
      state.antiRepeat,
      state.hueShift,
      state.hslDir,
    );
    entries = gradient
      .map((g) => palette.find((c) => c.i === g.velocity))
      .filter(Boolean)
      .map((c) => rgb01([c.r, c.g, c.b]));
  } catch {
    entries = palette.slice(1, 17).map((c) => rgb01([c.r, c.g, c.b]));
  }

  const vivid = entries.filter((c) => Math.max(...c) > 0.12);
  const pool = vivid.length >= 3 ? vivid : entries;
  if (!pool.length) return { colors: [], entries: [], stops: [] };

  const stops = [0.06, 0.23, 0.41, 0.61, 0.8, 0.95];
  const colors = stops.map((t) => {
    const c = pool[Math.min(pool.length - 1, Math.floor(t * pool.length))];
    return c;
  });

  const entryHex = entries.map((c) => toHex(c));
  const sampled = [];
  for (let i = 0; i < 24; i++) {
    const c = entries[Math.min(entries.length - 1, Math.floor((i / 23) * entries.length))];
    if (c) sampled.push(toHex(c));
  }
  const stopMini = (state.stops ?? [])
    .map((s) => {
      const pal = palette[s.ci] ?? palette[0];
      return pal ? { pos: Number(s.pos) || 0, hex: toHex(rgb01([pal.r, pal.g, pal.b])) } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.pos - b.pos);

  return { colors, entries: sampled, stops: stopMini };
}

function collectKinetic(instances, out, depth = 0) {
  for (const inst of instances ?? []) {
    out.nodes.push({ inst, depth });
    if (inst.subgraph?.nodeInstances) {
      collectKinetic(inst.subgraph.nodeInstances, out, depth + 1);
    }
    if (inst.subgraph?.wires) {
      out.wires += inst.subgraph.wires.length;
      out.wireList.push(...inst.subgraph.wires);
    }
  }
}

const MINI_NODE_CAP = 80;

function buildMiniature(kinetic) {
  const nodes = [];
  const byId = new Map();
  for (const inst of kinetic?.rootInstances ?? []) {
    const x = Number(inst?.position?.x);
    const y = Number(inst?.position?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const id = inst?.instanceId ?? inst?.id ?? null;
    const node = {
      id,
      x,
      y,
      category: NODE_DEFS?.[inst.nodeId]?.category ?? 'utility',
    };
    nodes.push(node);
    if (id != null) byId.set(id, node);
    if (nodes.length >= MINI_NODE_CAP) break;
  }

  const wires = (kinetic?.rootWires ?? [])
    .filter((w) => byId.has(w.fromId) && byId.has(w.toId))
    .map((w) => ({ fromId: w.fromId, toId: w.toId }));

  return { nodes, wires };
}

function buildAnchors(kinetic) {
  const collection = { nodes: [], wires: 0, wireList: [...(kinetic?.rootWires ?? [])] };
  collectKinetic(kinetic?.rootInstances, collection);

  const points = [];
  for (const { inst } of collection.nodes) {
    const x = Number(inst?.position?.x);
    const y = Number(inst?.position?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const def = NODE_DEFS?.[inst.nodeId];
    points.push({
      x,
      y,
      id: inst?.id ?? null,
      category: def?.category ?? 'utility',
      kind: 'node',
    });
  }
  for (const d of kinetic?.devices ?? []) {
    const x = Number(d?.position?.x);
    const y = Number(d?.position?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    points.push({ x, y, category: 'device', kind: 'device' });
  }

  const miniature = buildMiniature(kinetic);
  if (!points.length) return { anchors: [], nodes: 0, devices: 0, wires: 0, categories: {}, mini: miniature };

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const w = Math.max(1, maxX - minX);
  const h = Math.max(1, maxY - minY);
  const categories = {};
  const anchors = points.map((p) => {
    categories[p.category] = (categories[p.category] ?? 0) + 1;
    return {
      x: ((p.x - minX) / w) * 2 - 1,
      y: 1 - ((p.y - minY) / h) * 2,
      weight: p.kind === 'device' ? 1.5 : 1,
      category: p.category,
    };
  });

  return {
    anchors,
    nodes: collection.nodes.length,
    devices: kinetic?.devices?.length ?? 0,
    wires: kinetic?.rootWires?.length ?? 0,
    categories,
    mini: miniature,
  };
}

function buildProjectEnvironment(data, path) {
  const vel = velocityPalette(data.velocity);
  const velocityColors = vel.colors;
  const kineticInfo = buildAnchors(data.kinetic);
  const nodeCount = kineticInfo.nodes;
  const deviceCount = kineticInfo.devices;
  const transport = data.kinetic?.transport ?? {};
  const duration = Math.max(1, Number(transport.totalDuration) || 1);
  const bpm = Number(transport.bpm) || 120;
  const eventDensity = clamp01((nodeCount * 5 + kineticInfo.wires * 2) / duration);
  const energy = clamp01(
    0.25 +
    eventDensity * 0.9 +
    (Number(transport.timeDiv) > 96 ? 0.1 : 0) +
    (bpm > 140 ? 0.12 : 0)
  );

  const colors = velocityColors.length >= 3
    ? velocityColors
    : [
        [0.42, 0.76, 1.0],
        [0.55, 0.91, 0.86],
        [0.73, 0.58, 1.0],
        [1.0, 0.72, 0.42],
        [0.95, 0.91, 0.82],
      ];

  return {
    path,
    name: data.name || basenameFromPath(path),
    activeEditor: data.activeEditor ?? 'velocity',
    thumbnail: data.thumbnail ?? null,
    colors,
    swatches: colors.map(toHex),
    miniature: {
      velocity: { stops: vel.stops, entries: vel.entries },
      kinetic: kineticInfo.mini ?? { nodes: [], devices: [], wires: [] },
    },
    anchors: kineticInfo.anchors.slice(0, 64),
    nodeCount,
    deviceCount,
    wireCount: kineticInfo.wires,
    categories: kineticInfo.categories,
    energy,
    density: clamp01(0.18 + nodeCount / 80 + kineticInfo.wires / 160),
    bpm,
    duration,
    saturation: colors.length
      ? colors.reduce((a, c) => a + saturationOf(c), 0) / colors.length
      : 0,
    hue: colors.length ? hueOf(colors[0]) : 210,
  };
}

export async function loadProjectEnvironment(path) {
  if (!path) return null;
  if (cache.has(path)) return cache.get(path);

  const promise = (async () => {
    try {
      const data = await readProjectFile(path);
      if (!data?.aerolux) return null;
      return buildProjectEnvironment(data, path);
    } catch (err) {
      console.warn('[ambient] project preview unavailable:', err);
      return null;
    }
  })();

  cache.set(path, promise);
  return promise;
}

export function clearProjectEnvironmentCache() {
  cache.clear();
}

export const __test = { buildProjectEnvironment, velocityPalette, buildAnchors };
