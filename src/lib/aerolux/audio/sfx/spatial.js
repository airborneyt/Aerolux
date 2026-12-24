// src/lib/aerolux/audio/sfx/spatial.js
//
// spatial audio for sfx because it is very cool so why not

// returns pan in -1 (left) .. +1 (right)
export function computePan(x, viewportWidth = window.innerWidth) {
    if (typeof x !== 'number' || !viewportWidth) return 0;
    const normalised = (x / viewportWidth) * 2 - 1;
    return Math.max(-1, Math.min(1, normalised));
}