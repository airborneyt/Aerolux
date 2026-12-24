// project-thumbnail.js
// generates base64 SVG data URIs for project thumbnails, embedded directly inside .alx files.

import { toHex } from './velocity/palette.js';
import { buildGradient } from './velocity/gradient.js';
import { NODE_DEFS } from './kinetic/nodeRegistry.js';


// builds gradResult fresh from editor state, so it works before the velocity workspace mounts.
export function buildVelocityThumbnail(editorState, width = 320, height = 80) {
  let result;
  try {
    result = buildGradient(
      editorState.stops,
      editorState.palette,
      editorState.algorithm,
      editorState.easing,
      editorState.steps,
      editorState.tint,
      editorState.envelope,
      editorState.antiRepeat,
      editorState.hueShift,
      editorState.hslDir,
    );
  } catch {
    return null; // malformed state: skip thumbnail rather than throw on save
  }

  if (!result?.length) return null;

  const stripY = 26;
  const stripH = 24;
  const segW = width / result.length;
  const rects = result.map(({ velocity }, i) => {
    const c = editorState.palette[velocity] ?? editorState.palette[0];
    const x = (i * segW).toFixed(2);
    const w = (segW + 0.5).toFixed(2); // slight overlap avoids hairline seams
    return `<rect x="${x}" y="${stripY}" width="${w}" height="${stripH}" fill="${toHex(c.r, c.g, c.b)}" />`;
  }).join('');

  const handles = (editorState.stops ?? []).map((s) => {
    const c = editorState.palette[s.ci] ?? editorState.palette[0];
    const hx = ((Number(s.pos) || 0) * width).toFixed(1);
    return `<polygon points="${hx - 5},${stripY - 9} ${Number(hx) + 5},${stripY - 9} ${hx},${stripY - 1}" fill="${toHex(c.r, c.g, c.b)}" stroke="rgba(255,255,255,0.7)" stroke-width="0.8" />`;
  }).join('');

  let ticks = '';
  for (let i = 0; i <= 20; i++) {
    const tx = (i * width / 20).toFixed(1);
    ticks += `<line x1="${tx}" y1="${stripY + stripH + 4}" x2="${tx}" y2="${stripY + stripH + 9}" stroke="rgba(255,255,255,0.45)" stroke-width="1" />`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${rects}${handles}${ticks}</svg>`;
  return svgToDataUri(svg);
}


const KINETIC_CATEGORY_COLOR = {
    generator: 'hsl(270,65%,60%)', shape: 'hsl(270,65%,60%)', transform: 'hsl(210,70%,55%)',
    colour: 'hsl(38,80%,58%)', temporal: 'hsl(190,65%,50%)', utility: 'hsl(220,20%,55%)',
    modifier: 'hsl(220,85%,66%)', simulation: 'hsl(150,55%,50%)',
};

function countKineticNodesByCategory(instances, counts = new Map()) {
    for (const inst of instances) {
        const def = NODE_DEFS[inst.nodeId];
        if (def && !def.internal) counts.set(def.category, (counts.get(def.category) ?? 0) + 1);
        if (inst.subgraph?.nodeInstances) countKineticNodesByCategory(inst.subgraph.nodeInstances, counts);
    }
    return counts;
}

function collectKineticMini(instances, out) {
    for (const inst of instances ?? []) {
        const def = NODE_DEFS[inst.nodeId];
        const x = Number(inst?.position?.x);
        const y = Number(inst?.position?.y);
        if (Number.isFinite(x) && Number.isFinite(y) && def && !def.internal) {
            out.nodes.push({ id: inst.instanceId ?? inst.id, x, y, category: def.category });
        }
    }
}

// Returns null for an empty graph; RecentProjectsList falls back to a type icon.
export function buildKineticThumbnail(kineticState, width = 320, height = 80) {
    try {
        const counts = countKineticNodesByCategory(kineticState?.rootInstances ?? []);
        const total = [...counts.values()].reduce((a, b) => a + b, 0);
        if (!total) return null;

        const mini = { nodes: [], wires: [...(kineticState?.rootWires ?? [])] };
        collectKineticMini(kineticState?.rootInstances ?? [], mini);
        if (!mini.nodes.length) return null;

        const labelH = 14;
        const availH = height - labelH;
        const pad = 8;
        const allX = mini.nodes.map(n => n.x);
        const allY = mini.nodes.map(n => n.y);
        let minX = Math.min(...allX), maxX = Math.max(...allX);
        let minY = Math.min(...allY), maxY = Math.max(...allY);
        if (maxX - minX < 1) { minX -= 0.5; maxX += 0.5; }
        if (maxY - minY < 1) { minY -= 0.5; maxY += 0.5; }
        const sx = (x) => pad + ((x - minX) / (maxX - minX)) * (width - pad * 2);
        const sy = (y) => pad + ((y - minY) / (maxY - minY)) * (availH - pad * 2);

        const byId = new Map(mini.nodes.map(n => [n.id, n]));
        const wires = mini.wires.flatMap(w => {
            const a = byId.get(w.fromId), b = byId.get(w.toId);
            if (!a || !b) return [];
            const x1 = sx(a.x) + 12, y1 = sy(a.y) + 5, x2 = sx(b.x) - 12, y2 = sy(b.y) + 5;
            const mx = (x1 + x2) / 2;
            return [`<path d="M${x1.toFixed(1)},${y1.toFixed(1)} C${mx.toFixed(1)},${y1.toFixed(1)} ${mx.toFixed(1)},${y2.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1" />`];
        }).join('');

        const nodeRects = mini.nodes.map(n => {
            const colour = KINETIC_CATEGORY_COLOR[n.category] ?? 'hsl(220,20%,55%)';
            return `<rect x="${(sx(n.x) - 12).toFixed(1)}" y="${(sy(n.y) - 5).toFixed(1)}" width="24" height="10" rx="2.5" fill="${colour}" />`;
        }).join('');

        const deviceCount = kineticState?.devices?.length ?? 0;
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
            <rect x="0" y="0" width="${width}" height="${height}" fill="#12151d" />
            ${wires}${nodeRects}
            <text x="6" y="${height - 4}" font-family="monospace" font-size="8" fill="rgba(255,255,255,0.55)">${total} node${total === 1 ? '' : 's'} · ${deviceCount} device${deviceCount === 1 ? '' : 's'}</text>
        </svg>`;

        return `data:image/svg+xml;base64,${btoa(svg)}`;
    } catch {
        return null;
    }
}


function svgToDataUri(svg) {
  const base64 = typeof window !== 'undefined' && window.btoa
    ? window.btoa(unescape(encodeURIComponent(svg)))
    : Buffer.from(svg, 'utf-8').toString('base64');
  return `data:image/svg+xml;base64,${base64}`;
}