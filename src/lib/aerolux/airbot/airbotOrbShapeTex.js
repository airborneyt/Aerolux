// src/lib/aerolux/airbot/airbotOrbShapeTex.js
// this turns the traced logos into distance textures for the orb to rende
//   R  distance to the silhouette edge  (0.5 = on the edge, below 0.5 = inside)
//   G  distance to the outline region   (below 0.5 = inside the outline strokes)
//   B  left-to-right position across the shape, used to draw the outline on
//   A  255
// distances are encoded over +/- SHAPE_RANGE 
// regions use the even-odd rule
import { STAR_POLYS, CHEVRON_SILHOUETTE, CHEVRON_OUTLINE } from './airbotOrbShapes.js';

export const SHAPE_RANGE = 0.2;
export const SHAPE_SIZE = 192;

// one pass over the edges gives both the distance to the nearest edge and the even-odd inside test
function distAndInside(px, py, polys) {
    let best = Infinity, hit = false;
    for (const poly of polys) {
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
            const ax = poly[j][0], ay = poly[j][1], bx = poly[i][0], by = poly[i][1];
            if ((by > py) !== (ay > py) && px < (ax - bx) * (py - by) / (ay - by) + bx) hit = !hit;
            const dx = bx - ax, dy = by - ay;
            const len2 = dx * dx + dy * dy || 1e-9;
            const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
            const ex = px - (ax + dx * t), ey = py - (ay + dy * t);
            const d2 = ex * ex + ey * ey;
            if (d2 < best) best = d2;
        }
    }
    const d = Math.sqrt(best);
    return hit ? -d : d;
}

function encode(v) {
    return Math.max(0, Math.min(255, Math.round((0.5 + v / (2 * SHAPE_RANGE)) * 255)));
}

// build the texture in row chunks and yield between chunks
function buildChunked(silhouette, outline, data, rowStart, rowEnd) {
    const N = SHAPE_SIZE;
    for (let j = rowStart; j < rowEnd; j++) {
        const py = -1 + (j + 0.5) * 2 / N;
        for (let i = 0; i < N; i++) {
            const px = -1 + (i + 0.5) * 2 / N;
            const k = (j * N + i) * 4;
            data[k] = encode(distAndInside(px, py, silhouette));
            data[k + 1] = encode(distAndInside(px, py, outline));
            data[k + 2] = Math.round(Math.max(0, Math.min(1, (px + 0.9) / 1.8)) * 255);
            data[k + 3] = 255;
        }
    }
}

const ROWS_PER_CHUNK = 6;
let state = { status: 'idle', star: null, chevron: null, waiting: [] };

function startBuild() {
    if (state.status !== 'idle') return;
    state.status = 'building';
    const N = SHAPE_SIZE;
    const star = new Uint8Array(N * N * 4), chevron = new Uint8Array(N * N * 4);
    const jobs = [
        { data: star, sil: STAR_POLYS, out: STAR_POLYS },
        { data: chevron, sil: CHEVRON_SILHOUETTE, out: CHEVRON_OUTLINE },
    ];
    let job = 0, row = 0;
    const step = () => {
        const { data, sil, out } = jobs[job];
        const end = Math.min(N, row + ROWS_PER_CHUNK);
        buildChunked(sil, out, data, row, end);
        row = end;
        if (row >= N) { row = 0; job++; }
        if (job >= jobs.length) {
            state.star = star; state.chevron = chevron; state.status = 'ready';
            for (const cb of state.waiting) cb(textures());
            state.waiting = [];
            return;
        }
        setTimeout(step, 0);
    };
    setTimeout(step, 0);
}

function textures() {
    return { size: SHAPE_SIZE, star: state.star, chevron: state.chevron };
}

// calls back with the textures once they are built 
// building starts on first call and runs in the background so there might be a delay
export function onShapeTextures(cb) {
    if (state.status === 'ready') { cb(textures()); return; }
    state.waiting.push(cb);
    startBuild();
}

// helper functions for tests
export function buildShapeTexturesSync() {
    const N = SHAPE_SIZE;
    const star = new Uint8Array(N * N * 4), chevron = new Uint8Array(N * N * 4);
    buildChunked(STAR_POLYS, STAR_POLYS, star, 0, N);
    buildChunked(CHEVRON_SILHOUETTE, CHEVRON_OUTLINE, chevron, 0, N);
    return { size: N, star, chevron };
}

export function silhouetteInside(shape, x, y) {
    return distAndInside(x, y, shape === 'star' ? STAR_POLYS : CHEVRON_SILHOUETTE) < 0;
}
