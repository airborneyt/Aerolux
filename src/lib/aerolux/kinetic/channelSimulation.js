// src/lib/aerolux/kinetic/channelSimulation.js
// MAIN ENGINE FILE

import {
    createParticlePool, groupKey, seedFromField, applyForce,
    integrate, resolveCollisions, retireAged, refreshAttachedColours,
    computeLiveCap, updateVisibility
} from './particlePhysics.js';

export function ensureChannelGroups(context) {
    if (!context.channelGroups) context.channelGroups = new Map();
    return context.channelGroups;
}

export function registerGroupMember(channelGroups, channel, scope, nodeType, member, maxParticles) {
    const key = groupKey(channel, scope, nodeType);
    let group = channelGroups.get(key);
    if (!group) {
        group = { pool: createParticlePool(maxParticles), members: [] };
        channelGroups.set(key, group);
    }
    group.members = group.members.filter(m => m.ownerId !== member.ownerId);
    group.members.push(member);
    return group;
}

export function resolveBounds(wallBounds) {
    return wallBounds ?? null;
}

/* seed->refresh->force->integrate->track->collide->retire per group per tick; repeat advance() in same tick counts as one */
export function stepGroup(group, dt, stepId, bounds, edgeMode = 'clamp', edgeRestitution = 0.6, t = 0, devices = []) {
    if (group._lastStepRun === stepId) return;
    group._lastStepRun = stepId;

    const liveCap = computeLiveCap(devices, group.pool.maxParticles);

    // 1. seed: every member spawns its own new particles
    for (const m of group.members) {
        seedFromField(group.pool, m.ownerId, m.inputField, m.resolution, t, devices, liveCap, m.initialVelocity);
    }

    // 2. refresh colour for every still-attached particle
    const ownerFields = new Map(group.members.map(m => [m.ownerId, { field: m.inputField }]));
    refreshAttachedColours(group.pool, ownerFields, t);

    // 3. force: every member with a force contributes to the whole pool
    for (const m of group.members) if (m.force) applyForce(group.pool, m.force, dt);

    // 4. integrate
    integrate(group.pool, dt, bounds, edgeMode, edgeRestitution);

    // 5. visbility bookkeeping
    updateVisibility(group.pool, devices, t);

    // 6. collide: only if a member in the group is a collision node
    const collider = group.members.find(m => m.collision);
    if (collider) resolveCollisions(group.pool, collider.collision.radius, collider.collision.restitution);

    // 7. retire: each opted-in member despawns its own particles
    for (const m of group.members) {
        if (m.retireAfter != null) retireAged(group.pool, m.ownerId, m.retireAfter);
    }
}

export function localGridBounds(resolution) {
    return { minX: 0, maxX: resolution, minY: 0, maxY: resolution };
}