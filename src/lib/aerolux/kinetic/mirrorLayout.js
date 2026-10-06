// src/lib/aerolux/kinetic/mirrorLayout.js
// layout math shared by MultiDevicePreview, NoteMirror and SplineMirror
import { DEVICE_FOOTPRINT, rotatedFootprint } from './devicePlacement.js';

export const PADDING_PX = 28;
export const MIN_SCALE = 8;
export const MAX_SCALE = 72;

export function computeBounds(devices) {
    if (!devices.length) {
        return { minX: 0, minY: 0, width: DEVICE_FOOTPRINT.width, height: DEVICE_FOOTPRINT.height };
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const d of devices) {
        const fp = rotatedFootprint(d.rotation, DEVICE_FOOTPRINT);
        const offsetX = (DEVICE_FOOTPRINT.width - fp.width) / 2;   // rotation pivots on the footprint's own centre
        const offsetY = (DEVICE_FOOTPRINT.height - fp.height) / 2;
        minX = Math.min(minX, d.position.x + offsetX);
        minY = Math.min(minY, d.position.y + offsetY);
        maxX = Math.max(maxX, d.position.x + offsetX + fp.width);
        maxY = Math.max(maxY, d.position.y + offsetY + fp.height);
    }
    return { minX, minY, width: maxX - minX, height: maxY - minY };
}

export function computeFitScale(containerW, containerH, boundsW, boundsH, opts = {}) {
    const { padding = PADDING_PX, min = MIN_SCALE, max = MAX_SCALE } = opts;
    if (containerW <= 0 || containerH <= 0) return min;
    const availW = Math.max(1, containerW - padding * 2);
    const availH = Math.max(1, containerH - padding * 2);
    const fit = Math.min(availW / Math.max(1, boundsW), availH / Math.max(1, boundsH));
    return Math.max(min, Math.min(max, fit));
}

/**
    maps a point in a css-rotated square (side `size`, clockwise `rotation` degrees) back to the
    unrotated square's coordinates, so pad hit-testing stays correct on rotated tiles.
*/
export function unrotatePoint(x, y, size, rotation) {
    const rad = (rotation * Math.PI) / 180, c = size / 2;
    const dx = x - c, dy = y - c;
    return { x: Math.cos(rad) * dx + Math.sin(rad) * dy + c, y: -Math.sin(rad) * dx + Math.cos(rad) * dy + c };
}