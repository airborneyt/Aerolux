// src/lib/aerolux/kinetic/vlpMetrics.js
// vlp pad geometry metrics

export const GAP = 2.5;           // px between pads
export const FRAME_RATIO = 0.055; // bezel inset, fraction of tile size

// px between adjacent pad centres for a tile of `sz` px (== padW + GAP)
export function padPitch(sz) {
    const face = sz * (1 - 2 * FRAME_RATIO);
    return (face - GAP) / 10;
}