// src/lib/aerolux/kinetic/deviceGeometry.js
export const DEVICE_FOOTPRINT = { width: 10, height: 10 };
const EPSILON = 1e-9;

export function rotationAxes(rotation = 0) {
    const radians = (Number(rotation) || 0) * Math.PI / 180;
    const clean = n => Math.abs(n) < EPSILON ? 0 : n;
    const c = clean(Math.cos(radians)), s = clean(Math.sin(radians));
    return { u: { x: c, y: s }, v: { x: -s, y: c } };
}

export function rotatedFootprint(rotation, footprint = DEVICE_FOOTPRINT) {
    const { u, v } = rotationAxes(rotation);
    return {
        width: footprint.width * Math.abs(u.x) + footprint.height * Math.abs(v.x),
        height: footprint.width * Math.abs(u.y) + footprint.height * Math.abs(v.y),
    };
}

export function deviceBounds(device, footprint = DEVICE_FOOTPRINT) {
    const size = rotatedFootprint(device.rotation, footprint);
    return {
        left: device.position.x + (footprint.width - size.width) / 2,
        top: device.position.y + (footprint.height - size.height) / 2,
        ...size,
    };
}

export function containsDevicePoint(point, device, footprint = DEVICE_FOOTPRINT) {
    const { u, v } = rotationAxes(device.rotation);
    const x = point.x - device.position.x - footprint.width / 2;
    const y = point.y - device.position.y - footprint.height / 2;
    return Math.abs(x * u.x + y * u.y) <= footprint.width / 2 + EPSILON
        && Math.abs(x * v.x + y * v.y) <= footprint.height / 2 + EPSILON;
}

const dot = (a, b) => a.x * b.x + a.y * b.y;

// Device snaps use fixed positions so the tile stays still while the pointer
// moves within the capture radius. A wider release radius prevents flicker.
export function resolveDeviceSnap(position, rotation, others, {
    threshold = 0.5, releaseThreshold = threshold * 1.75,
    footprint = DEVICE_FOOTPRINT, latch = null,
} = {}) {
    const distanceTo = p => Math.hypot(p.x - position.x, p.y - position.y);
    if (latch && others.some(d => d.id != null && d.id === latch.id)
        && distanceTo(latch.position) <= releaseThreshold) {
        return { position: latch.position, latch };
    }

    const axes = rotationAxes(rotation);
    const extent = (axis, basis) => (Math.abs(dot(axis, basis.u)) * footprint.width
        + Math.abs(dot(axis, basis.v)) * footprint.height) / 2;
    let best = null;
    let distance = threshold + EPSILON;
    for (const other of others) {
        const targetAxes = rotationAxes(other.rotation);
        for (const [normal, tangent] of [[targetAxes.u, targetAxes.v], [targetAxes.v, targetAxes.u]]) {
            const separation = extent(normal, axes) + extent(normal, targetAxes);
            const movingHalf = extent(tangent, axes);
            const targetHalf = extent(tangent, targetAxes);
            for (const sign of [-1, 1]) {
                // Center the faces or align either pair of projected ends.
                for (const along of [0, targetHalf - movingHalf, movingHalf - targetHalf]) {
                    const candidate = {
                        x: other.position.x + normal.x * sign * separation + tangent.x * along,
                        y: other.position.y + normal.y * sign * separation + tangent.y * along,
                    };
                    const d = distanceTo(candidate);
                    if (d < distance - EPSILON) {
                        distance = d;
                        best = { id: other.id, position: candidate };
                    }
                }
            }
        }
    }
    if (best) return { position: best.position, latch: best };
    return { position: { x: Math.round(position.x), y: Math.round(position.y) }, latch: null };
}

export function snapDevicePosition(position, rotation, others, options) {
    return resolveDeviceSnap(position, rotation, others, options).position;
}
