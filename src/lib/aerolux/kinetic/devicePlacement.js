// src/lib/aerolux/kinetic/devicePlacement.js
// MAIN ENGINE FILE
// once a device has a position this is never consulted again for it; StageModal is the only caller
// local grid span (incl. side buttons/corners), canvas units
import { DEVICE_FOOTPRINT, rotatedFootprint, deviceBounds } from './deviceGeometry.js';
export { DEVICE_FOOTPRINT, rotatedFootprint } from './deviceGeometry.js';
export const DEVICE_GAP = 0;

/* wrap to a new row past maxRowWidth; rotated AABB bounds keep packing gapless */
export function computeAutoPosition(existingDevices, opts = {}) {
    const {
        footprint   = DEVICE_FOOTPRINT,
        gap         = DEVICE_GAP,
        maxRowWidth = 44,
        newRotation = 0,
    } = opts;

    if (!existingDevices.length) return { x: 0, y: 0 };

    const bounds = existingDevices.map(d => deviceBounds(d, footprint));
    const minX = Math.min(...bounds.map(b => b.left));
    const minY = Math.min(...bounds.map(b => b.top));
    const maxX = Math.max(...bounds.map(b => b.left + b.width));
    const maxY = Math.max(...bounds.map(b => b.top + b.height));
    const newFp = rotatedFootprint(newRotation, footprint);
    const targetLeft = maxX - minX + newFp.width + gap <= maxRowWidth
        ? maxX + gap
        : minX;
    const targetTop = targetLeft === minX ? maxY + gap : minY;
    return {
        x: targetLeft + (newFp.width - footprint.width) / 2,
        y: targetTop + (newFp.height - footprint.height) / 2,
    };
}
