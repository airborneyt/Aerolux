import { toHSL, rgbToLab, labDist } from '../palette.js';

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const arcDelta = (a, b) => ((b - a + 540) % 360) - 180;
const colourWeight = c => clamp(c.chroma * 2.5);

// analysis ––––––––––––––––––––––––––––––––––––––––––––––––––––––––
export function analyseGradient(result, palette) {
    const samples = result.map(({ velocity }) => {
        const p = palette[velocity] ?? palette[0];
        const { h, s, l } = toHSL(p.r, p.g, p.b);
        return {
            h: h * 360, s, l, rgb: [p.r, p.g, p.b], lab: rgbToLab(p.r, p.g, p.b),
            chroma: s * (1 - Math.abs(2 * l - 1)),
        };
    });
    const n = samples.length;

    let x = 0, y = 0, w = 0;
    for (const c of samples) {
        const r = c.h * Math.PI / 180;
        x += Math.cos(r) * c.chroma; y += Math.sin(r) * c.chroma; w += c.chroma;
    }
    const chromatic = w / n > 0.06;
    const coloured = samples.filter(c => c.chroma > 0.05);
    const hues = coloured.map(c => c.h).sort((a, b) => a - b);
    let span = 0;
    if (hues.length > 1) {
        let gap = hues[0] + 360 - hues[hues.length - 1];
        for (let i = 1; i < hues.length; i++) gap = Math.max(gap, hues[i] - hues[i - 1]);
        span = 360 - gap;
    }
    const ls = samples.map(c => c.l);
    const warm = coloured.length ? coloured.filter(c => c.h < 70 || c.h >= 300).length / coloured.length : 0.5;

    return {
        samples, chromatic, span, warm,
        character: !chromatic ? 'neutral' : span < 25 ? 'monochrome' : span < 100 ? 'analogous' : span < 220 ? 'diverging' : 'spectral',
        lMin: Math.min(...ls), lMax: Math.max(...ls), lTrend: ls[n - 1] - ls[0],
        meanS: samples.reduce((a, c) => a + c.s, 0) / n,
    };
}

export function describeProfile(p) {
    const temp = !p.chromatic ? 'Neutral' : p.warm > 0.65 ? 'Warm' : p.warm < 0.35 ? 'Cool' : 'Mixed';
    const light = p.lTrend > 0.15 ? 'dark → light' : p.lTrend < -0.15 ? 'light → dark' : 'steady lightness';
    const sat = p.meanS > 0.6 ? 'vivid' : p.meanS < 0.3 ? 'muted' : 'balanced';
    return [temp, p.character, p.chromatic ? `${Math.round(p.span)}° span` : null, light, sat].filter(Boolean);
}

// association types –––––––––––––––––––––––––––––––––––––––––––––––
// offsets: acceptable hue relations to the original, per step (null = any hue)
// light:   'match' | 'contrast' | 'invert'
// minSep:  smallest LAB distance the partner should keep from the original
export const ASSOCIATIONS = [
    { id: 'complementary', label: 'Complementary',       desc: 'Directly opposite on the wheel, similar weight.',          offsets: [180],      light: 'match',    minSep: 18 },
    { id: 'opposite',      label: 'Opposite',            desc: 'Opposite hue with lightness inverted, a true negative.',   offsets: [180],      light: 'invert',   minSep: 30 },
    { id: 'split',         label: 'Split-complementary', desc: 'The two hues flanking the complement.',                    offsets: [150, 210], light: 'match',    minSep: 18 },
    { id: 'triadic',       label: 'Triadic',             desc: 'Evenly spaced, 120° either side.',                         offsets: [120, 240], light: 'match',    minSep: 18 },
    { id: 'square',        label: 'Square',              desc: 'A quarter turn either side.',                              offsets: [90, 270],  light: 'match',    minSep: 18 },
    { id: 'analogous',     label: 'Analogous',           desc: 'Close neighbours, separated by lightness.',                offsets: [-30, 30],  light: 'contrast', minSep: 22 },
    { id: 'tonal',         label: 'Tonal',               desc: 'Same hue, clearly lighter or darker.',                     offsets: [0],        light: 'contrast', minSep: 28 },
    { id: 'separation',    label: 'Max separation',      desc: 'Whatever is furthest from the original at each step.',     offsets: null,       light: 'contrast', minSep: 55, hueWeight: 0, sepWeight: 3 },
];

export const ROLES = [
    { id: 'balanced',  label: 'Balanced' },
    { id: 'backdrop',  label: 'Backdrop' },
    { id: 'highlight', label: 'Highlight' },
];

// solver ––––––––––––––––––––––––––––––––––––––––––––––––––––––––––
const W = { hue: 3, light: 1.5, sat: 0.6, sep: 1.5, pace: 1.2 };
const TOP_K = 32;

export function buildCandidates(palette, labs) {
    return palette.filter(c => c.i !== 0).map(c => {
        const { h, s, l } = toHSL(c.r, c.g, c.b);
        return { i: c.i, h: h * 360, s, l, chroma: s * (1 - Math.abs(2 * l - 1)), lab: labs[c.i] };
    });
}

export function fitAssociation(assoc, profile, cands, { offset = 0, role = 'balanced' } = {}) {
    const A = profile.samples, n = A.length;
    const range = Math.max(0.05, profile.lMax - profile.lMin);
    const at = i => A[(i + offset) % n];
    const hueW = assoc.hueWeight ?? W.hue, sepW = assoc.sepWeight ?? W.sep;
    const hueGap = (a, c) => Math.min(...assoc.offsets.map(o => Math.abs(arcDelta(a.h + o, c.h))));

    const target = a => {
        let l = assoc.light === 'invert' ? profile.lMin + profile.lMax - a.l
              : assoc.light === 'contrast' ? (a.l < 0.5 ? a.l + 0.35 : a.l - 0.35) : a.l;
        let s = a.s;
        if (role === 'backdrop')  { l = 0.12 + ((a.l - profile.lMin) / range) * 0.22; s = a.s * 0.55; }
        if (role === 'highlight') { l = 0.58; s = 0.95; }
        return { l: clamp(l), s };
    };

    const nodeCost = (a, c) => {
        const t = target(a);
        let hue = 0;
        if (assoc.offsets) {
            const wA = colourWeight(a), wC = colourWeight(c);
            hue = wA * (wC * Math.min(hueGap(a, c) / 90, 2) + (1 - wC) * 0.7);
        }
        const sep = Math.max(0, (assoc.minSep - labDist(a.lab, c.lab)) / assoc.minSep);
        return hueW * hue
             + W.light * Math.abs(c.l - t.l) / 0.2
             + W.sat * Math.abs(c.s - t.s) / 0.4
             + sepW * sep;
    };

    // keep the best few candidates per step, then find the smoothest cheapest path through them
    const layers = [];
    for (let i = 0; i < n; i++) {
        const a = at(i);
        layers.push(
            cands.map(c => ({ c, cost: nodeCost(a, c), best: 0, from: -1 }))
                 .sort((x, y) => x.cost - y.cost).slice(0, TOP_K)
        );
    }
    for (const node of layers[0]) node.best = node.cost;
    for (let i = 1; i < n; i++) {
        const pace = labDist(at(i - 1).lab, at(i).lab);
        for (const cur of layers[i]) {
            let best = Infinity, from = -1;
            layers[i - 1].forEach((prev, j) => {
                const v = prev.best + W.pace * Math.abs(labDist(prev.c.lab, cur.c.lab) - pace) / 25;
                if (v < best) { best = v; from = j; }
            });
            cur.best = cur.cost + best;
            cur.from = from;
        }
    }
    let k = 0;
    layers[n - 1].forEach((node, j) => { if (node.best < layers[n - 1][k].best) k = j; });
    const path = new Array(n);
    for (let i = n - 1; i >= 0; i--) { path[i] = layers[i][k].c; k = layers[i][k].from; }

    // measured fit
    let err = 0, wSum = 0;
    if (assoc.offsets) {
        path.forEach((c, i) => {
            const w = colourWeight(at(i)) * colourWeight(c);
            if (w > 0.01) { err += w * hueGap(at(i), c); wSum += w; }
        });
    }
    return {
        stops: path.map((c, i) => ({ pos: i / (n - 1), ci: c.i })),
        hueErr: wSum ? err / wSum : null,
        minSep: Math.min(...path.map((c, i) => labDist(at(i).lab, c.lab))),
    };
}