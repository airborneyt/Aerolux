// src/lib/aerolux/kinetic/nodes/generators/heart.js
// a parametric heart shape

import { createShapeField } from './shapes/shapeSDF.js';

function makeHeartPolygon() {
    const points = [];
    for (let i = 0; i < 128; i++) {
        const t = (i / 128) * Math.PI * 2;
        const s = Math.sin(t), c = Math.cos(t);
        const x = 16 * s * s * s;
        const yUp = 13 * c - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        points.push({ x: x / 16, y: -yUp / 17 });
    }
    return points;
}
const HEART = makeHeartPolygon();

function insidePolygon(x, y, shrink = 0) {
    const scale = Math.max(0.05, 1 - shrink * 0.13);
    x /= scale; y /= scale;
    let inside = false;
    for (let i = 0, j = HEART.length - 1; i < HEART.length; j = i++) {
        const a = HEART[i], b = HEART[j];
        if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
}

export function createHeartField(params, context) {
    const { size = 9 } = params;
    return createShapeField(params, context, (x, y, shrink) =>
        insidePolygon(x / Math.max(0.1, size / 2), y / Math.max(0.1, size * 0.46), shrink));
}
