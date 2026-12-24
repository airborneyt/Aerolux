// src/lib/aerolux/kinetic/vlpMetrics.js
// vlp pad geometry metrics

export const GAP = 2.5;          
export const FRAME_RATIO = 0.055;

export function padPitch(sz) {
    const face = sz * (1 - 2 * FRAME_RATIO);
    return (face - GAP) / 10;
}