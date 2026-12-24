// src/lib/aerolux/kinetic/sampleDevice.js
// MAIN ENGINE FILE
// canvas space: x right, y down (device.position used as-is for CSS). local device space: x 0..9 right, y 0..9 bottom-to-top; only local->canvas flips y. rotation: clockwise, top-down (90 = +x, 180 = +y)

import { getCachedGrid } from '../midi-layout.js';
import { sampleField } from './graphRunner.js';


const LOCAL_CENTRE = { x: 4.5, y: 4.5 };

export function getDeviceGrid() {
    return getCachedGrid();
}

/* local pad -> canvas (rotation+position); y-down, see header */
export function localToCanvas(local, device) {
    const dx = local.x - LOCAL_CENTRE.x;
    const dy = LOCAL_CENTRE.y - local.y;

    const rad = (Number(device.rotation) || 0) * Math.PI / 180;
    const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ry = dx * Math.sin(rad) + dy * Math.cos(rad);

    return {
        x: rx + LOCAL_CENTRE.x + device.position.x,
        y: ry + LOCAL_CENTRE.y + device.position.y,
    };
}

/* samples a compiled field at every one of a device's local pad cells and returns a sysexPad -> RGB63 Map */
export function sampleDeviceFrame(device, localCells, field, t) {
    const frame = new Map();
    if (!field || !device?.enabled) return frame;

    // rotation trig + centre computed once per call (same math as localToCanvas, inlined per cell)
    const rad = (Number(device.rotation) || 0) * Math.PI / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    const centreX = LOCAL_CENTRE.x + device.position.x;
    const centreY = LOCAL_CENTRE.y + device.position.y;
    const brightness = device.brightness ?? 1;

    for (const cell of localCells) {
        if (cell.sysexPad == null) continue;

        const dx = cell.x - LOCAL_CENTRE.x;
        const dy = LOCAL_CENTRE.y - cell.y;
        const canvasX = dx * cos - dy * sin + centreX;
        const canvasY = dx * sin + dy * cos + centreY;
        const rgb = sampleField(field, canvasX, canvasY, t);
        if (!rgb) continue;

        const scaled = rgb.map(v => Math.max(0, Math.min(63, Math.round(v * brightness))));
        frame.set(cell.sysexPad, scaled);
    }

    return frame;
}