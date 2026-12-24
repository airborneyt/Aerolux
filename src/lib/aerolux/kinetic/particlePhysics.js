// src/lib/aerolux/kinetic/particlePhysics.js
// MAIN ENGINE FILE
// global mode: all pools interact. type mode: same-type (+channel) pools only

export const DEFAULT_MAX_PARTICLES = 125; // should be enough for one device i think
export const HARD_MAX_PARTICLES = 250;    // more devices if needed

export function groupKey(channel, scope, nodeType) {
    return `${channel}:${scope === 'global' ? 'global' : nodeType}`;
}

export function createParticlePool(maxParticles = DEFAULT_MAX_PARTICLES) {
    return {
        particles: new Map(), // seedKey -> particle
        maxParticles: Math.max(1, Math.min(HARD_MAX_PARTICLES, Math.round(maxParticles))),
    };
}

// self explanatory
export function sampleUpstream(field, x, y, t) {
    if (!field) return null;
    return field.kind === 'stateful' ? field.sample(x, y) : field.sample(x, y, t);
}

/* attached: re-read origin-cell colour. detached: keeps last colour */
export function refreshAttachedColours(pool, ownerFields, t) {
    for (const p of pool.particles.values()) {
        if (!p.attached) continue;

        const moved = Math.round(p.x) !== p.ox || Math.round(p.y) !== p.oy;
        if (moved) { p.attached = false; continue; }

        const source = ownerFields.get(p.ownerId);
        const field = source?.field;
        if (!field) { p.attached = false; continue; }

        const rgb = field.kind === 'stateful' ? field.sample(p.ox, p.oy) : field.sample(p.ox, p.oy, t);
        if (!rgb) { p.attached = false; continue; }
        p.colour = rgb;
    }
}

export function applyForce(pool, forceFn, dt) {
    for (const p of pool.particles.values()) {
        const { ax, ay } = forceFn(p, dt);
        p.vx += ax * dt;
        p.vy += ay * dt;
    }
}

/* this integrates position from velocity, ages every particle and resolves bounds. clamp holds a particle at the boundary and zeros the velocity */
export function integrate(pool, dt, bounds, edgeMode = 'clamp', restitution = 0.6) {
    for (const p of pool.particles.values()) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.age += dt;

        if (edgeMode === 'none' || !bounds) continue;

        if (p.x < bounds.minX) { p.x = bounds.minX; p.vx = edgeMode === 'bounce' ? -p.vx * restitution : 0; }
        if (p.x > bounds.maxX) { p.x = bounds.maxX; p.vx = edgeMode === 'bounce' ? -p.vx * restitution : 0; }
        if (p.y < bounds.minY) { p.y = bounds.minY; p.vy = edgeMode === 'bounce' ? -p.vy * restitution : 0; }
        if (p.y > bounds.maxY) { p.y = bounds.maxY; p.vy = edgeMode === 'bounce' ? -p.vy * restitution : 0; }
    }
}

/* pairwise collision, O(n^2); hard pool-size limit exists for this */
export function resolveCollisions(pool, radius, restitution = 0.7) {
    const list = [...pool.particles.values()];
    const minDist = radius * 2;

    for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
            const a = list[i], b = list[j];
            const dx = b.x - a.x, dy = b.y - a.y;
            const dist = Math.hypot(dx, dy);
            if (dist <= 0 || dist >= minDist) continue;

            const nx = dx / dist, ny = dy / dist;
            const overlap = minDist - dist;

            // separate half each along the contact normal
            a.x -= nx * overlap * 0.5; a.y -= ny * overlap * 0.5;
            b.x += nx * overlap * 0.5; b.y += ny * overlap * 0.5;

            // exchange the velocity component along the normal (equal-mass elastic approximation) scaled by restitution as mentioned
            const avn = a.vx * nx + a.vy * ny;
            const bvn = b.vx * nx + b.vy * ny;
            const diff = (bvn - avn) * restitution;
            a.vx += diff * nx; a.vy += diff * ny;
            b.vx -= diff * nx; b.vy -= diff * ny;
        }
    }
}

export function retireAged(pool, ownerId, maxAge) {
    for (const [key, p] of pool.particles) {
        if (p.ownerId === ownerId && p.age >= maxAge) pool.particles.delete(key);
    }
}

export function rasterizeOwner(pool, ownerId) {
    const frame = new Map();
    for (const p of pool.particles.values()) {
        if (p.ownerId !== ownerId) continue;
        frame.set(`${Math.round(p.x)},${Math.round(p.y)}`, p.colour);
    }
    return frame;
}


export function constantForce({ accel, directionRad, gust = 0 }) {
    const dirX = Math.cos(directionRad), dirY = Math.sin(directionRad);
    return (particle, dt) => {
        const g = gust > 0 ? 1 + (Math.sin(particle.age * 3.7 + particle.x * 1.3) * gust) : 1;
        return { ax: dirX * accel * g, ay: dirY * accel * g };
    };
}

export function dragForce({ coefficient }) {
    return (particle) => ({ ax: -particle.vx * coefficient, ay: -particle.vy * coefficient });
}

/* tangential force around a centre point positive strength is clockwise */
export function vortexForce({ centerX, centerY, strength }) {
    return (particle) => {
        const dx = particle.x - centerX, dy = particle.y - centerY;
        const dist = Math.max(0.001, Math.hypot(dx, dy));
        // Perpendicular to the radius vector.
        return { ax: (-dy / dist) * strength, ay: (dx / dist) * strength };
    };
}

/* radial force: + attracts, - repels. falloff: linear or inverseSquare */
export function radialForce({ originX, originY, strength, falloff = 'inverseSquare' }) {
    return (particle) => {
        const dx = originX - particle.x, dy = originY - particle.y;
        const dist = Math.max(0.15, Math.hypot(dx, dy));
        const denom = falloff === 'linear' ? dist : dist * dist;
        const mag = strength / denom;
        return { ax: (dx / dist) * mag, ay: (dy / dist) * mag };
    };
}

/* dipole: poles at +-poleGap/2 along poleAngle; net force is sum of both */
export function dipoleForce({ originX, originY, poleAngle, poleGap, strength, falloff = 'inverseSquare' }) {
    const dirX = Math.cos(poleAngle), dirY = Math.sin(poleAngle);
    const half = poleGap / 2;
    const posPole = { x: originX + dirX * half, y: originY + dirY * half };
    const negPole = { x: originX - dirX * half, y: originY - dirY * half };

    const pull = radialForce({ originX: posPole.x, originY: posPole.y, strength: Math.abs(strength), falloff });
    const push = radialForce({ originX: negPole.x, originY: negPole.y, strength: -Math.abs(strength), falloff });

    return (particle, dt) => {
        const a = pull(particle, dt);
        const b = push(particle, dt);
        return { ax: a.ax + b.ax, ay: a.ay + b.ay };
    };
}

export function randomImpulse({ strength, spread = 1, seed = 0 }) {
    return (x, y) => {
        const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
        const angle = (h - Math.floor(h)) * Math.PI * 2;
        const mag = strength * (0.5 + 0.5 * spread * ((Math.sin(h * 2) + 1) / 2));
        return { vx: Math.cos(angle) * mag, vy: Math.sin(angle) * mag };
    };
}

export function computeLiveCap(devices, configuredMax) {
    const enabledCount = Math.max(1, devices?.filter(d => d.enabled).length ?? 1);
    return Math.max(1, Math.min(HARD_MAX_PARTICLES, configuredMax, enabledCount * 98));
}

export function isCanvasPointVisible(x, y, devices) {
    for (const device of devices ?? []) {
        if (!device.enabled) continue;
        const dx = x - device.position.x, dy = y - device.position.y;
        const rad = -(Number(device.rotation) || 0) * Math.PI / 180;
        const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
        const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
        if (lx >= -0.5 && lx <= 9.5 && ly >= -0.5 && ly <= 9.5) return true;
    }
    return false;
}

function stampCanvasPosition(localX, localY, devices) {
    const device = (devices ?? []).find(d => d.enabled) ?? { position: { x: 0, y: 0 }, rotation: 0 };
    const dx = localX - 4.5, dy = localY - 4.5;
    const rad = (Number(device.rotation) || 0) * Math.PI / 180;
    const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
    return { x: rx + 4.5 + device.position.x, y: ry + 4.5 + device.position.y };
}

/* spawn per newly-lit upstream cell this owner has not seeded yet */
export function seedFromField(pool, ownerId, field, resolution, t, devices, liveCap, initialVelocity) {
    if (!field) return 0;
    let spawned = 0;

    for (let y = 0; y <= resolution; y++) {
        for (let x = 0; x <= resolution; x++) {
            const seedKey = `${ownerId}:${x},${y}`;
            if (pool.particles.has(seedKey)) continue;

            const rgb = field.kind === 'stateful' ? field.sample(x, y) : field.sample(x, y, t);
            if (!rgb) continue;

            if (pool.particles.size >= liveCap) {
                const evicted = evictLongestInvisible(pool, devices);
                if (!evicted) continue;
            }

            const canvasPos = stampCanvasPosition(x, y, devices);
            const impulse = initialVelocity ? initialVelocity(x, y) : { vx: 0, vy: 0 };
            pool.particles.set(seedKey, {
                ownerId,
                x: canvasPos.x, y: canvasPos.y,
                vx: impulse.vx, vy: impulse.vy,
                ox: x, oy: y,
                colour: rgb,
                attached: true,
                invisibleSince: null,
                age: 0,
            });
            spawned++;
        }
    }
    return spawned;
}

function evictLongestInvisible(pool, devices) {
    let oldestKey = null, oldestSince = Infinity;
    for (const [key, p] of pool.particles) {
        if (p.invisibleSince != null && p.invisibleSince < oldestSince) {
            oldestSince = p.invisibleSince;
            oldestKey = key;
        }
    }
    if (oldestKey == null) return false;
    pool.particles.delete(oldestKey);
    return true;
}

export function updateVisibility(pool, devices, t) {
    for (const p of pool.particles.values()) {
        const visible = isCanvasPointVisible(p.x, p.y, devices);
        if (visible) {
            p.invisibleSince = null;
        } else if (p.invisibleSince == null) {
            p.invisibleSince = t;
        }
    }
}