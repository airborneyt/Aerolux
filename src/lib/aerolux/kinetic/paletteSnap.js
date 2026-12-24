// src/lib/aerolux/kinetic/paletteSnap.js
// MAIN ENGINE FILE
// this is THE single place a continuous RGB63 colour gets quantised down to one of the launchpad's ~127 fixed palette entries

export function findNearestPaletteIndex(rgb, palette) {
    if (!palette?.length) return 0;

    let best = 0;
    let bestDist = Infinity;
    for (const entry of palette) {
        if (entry.i === 0) continue;
        const dr = entry.r - rgb[0];
        const dg = entry.g - rgb[1];
        const db = entry.b - rgb[2];
        const dist = dr * dr + dg * dg + db * db;
        if (dist < bestDist) {
            bestDist = dist;
            best = entry.i;
        }
    }
    return best;
}