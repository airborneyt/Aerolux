// src/lib/aerolux/kinetic/devicePlacement.js
// ============================================================================
// KINETIC ENGINE: DEVICE AUTO-PLACEMENT
//
// placement heuristic: suggests where a brand-new device should land on
// the stage automatically. once a device has a position (whether
// from this function or from a manual drag in the stage modal) that
// position is just data like any other; this function is never consulted
// again for that device. the stage modal is the only caller.
// ============================================================================

// local grid span (incl. side buttons/corners), canvas units.
export const DEVICE_FOOTPRINT = { width: 10, height: 10 };
export const DEVICE_GAP = 0;

export function rotatedFootprint(rotation, footprint) {
    const rad = (Number(rotation) || 0) * Math.PI / 180;
    const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad));
    return { width: footprint.width * c + footprint.height * s, height: footprint.width * s + footprint.height * c };
}

/**
    packs a new device flush against the current stage bounds, wrapping to a
    new row beneath the arrangement when the next device would exceed
    `maxRowWidth`. rotated axis-aligned bounds are used for gapless placement 
    at arbitrary angles

@param {DeviceInstance[]} existingDevices
@param {{footprint?, gap?, maxRowWidth?, newRotation?}} [opts]
@returns {{x:number, y:number}}
*/
export function computeAutoPosition(existingDevices, opts = {}) {
    const {
        footprint   = DEVICE_FOOTPRINT,
        gap         = DEVICE_GAP,
        maxRowWidth = 44,
        newRotation = 0,
    } = opts;

    if (!existingDevices.length) return { x: 0, y: 0 };

    const bounds = existingDevices.map(d => {
        const fp = rotatedFootprint(d.rotation, footprint);
        const offsetX = (footprint.width - fp.width) / 2;
        const offsetY = (footprint.height - fp.height) / 2;
        return { left: d.position.x + offsetX, top: d.position.y + offsetY, width: fp.width, height: fp.height };
    });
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
