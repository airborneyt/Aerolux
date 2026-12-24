// src/lib/aerolux/kinetic/field.js
// MAIN ENGINE FILE
// stateless: sample(x,y,t). stateful: advance(dt,ctx) + sample. palette snap only at export, never here

/* always unlit. safe default for unwired inputs. add this to every node that is NOT a generator. this ensures light still passes with no changes */
export const nullField = Object.freeze({
    kind: 'stateless',
    sample() { return null; },
});

export function constantField(rgb63) {
    return {
        kind: 'stateless',
        sample() { return rgb63; },
    };
}

/**
    generic coordinate-space wrapper

@param {Field|null} inputField
@param {(x:number, y:number, t:number) => {x:number, y:number}} remap
@returns {Field}
*/
export function transformField(inputField, remap) {
    if (!inputField) return nullField;
    return {
        kind: 'stateless',
        sample(x, y, t) {
            const p = remap(x, y, t);
            return inputField.sample(p.x, p.y, t);
        },
    };
}

export function rotateField(inputField, degreesOrFn, pivot = { x: 0, y: 0 }) {
    return transformField(inputField, (x, y, t) => {
        const degrees = typeof degreesOrFn === 'function' ? degreesOrFn(t) : degreesOrFn;
        const rad = -degrees * Math.PI / 180;
        const cx = x - pivot.x, cy = y - pivot.y;
        return {
            x: cx * Math.cos(rad) - cy * Math.sin(rad) + pivot.x,
            y: cx * Math.sin(rad) + cy * Math.cos(rad) + pivot.y,
        };
    });
}

export function statefulField(initialState, step, read) {
    const state = initialState;
    return {
        kind: 'stateful',
        advance(dt, context) { step(state, dt, context); },
        sample(x, y) { return read(state, x, y); },
    };
}

export function colourMapField(inputField, mapFn) {
    if (!inputField) return nullField;

    if (inputField.kind === 'stateful') {
        return {
            kind: 'stateful',
            advance(dt, context) { inputField.advance(dt, context); },
            sample(x, y) {
                const rgb = inputField.sample(x, y);
                return rgb ? mapFn(rgb, x, y, undefined) : null;
            },
        };
    }

    return {
        kind: 'stateless',
        sample(x, y, t) {
            const rgb = inputField.sample(x, y, t);
            return rgb ? mapFn(rgb, x, y, t) : null;
        },
    };
}

export function timeMapField(inputField, remapTime) {
    if (!inputField) return nullField;
    if (inputField.kind === 'stateful') return inputField;
    return {
        kind: 'stateless',
        sample(x, y, t) {
            return inputField.sample(x, y, remapTime(t));
        },
    };
}

export function gateField(inputField, startTick = null, endTick = null) {
    if (!inputField) return nullField;
    if (startTick == null && endTick == null) return inputField;

    const inRange = (t) =>
        (startTick == null || t >= startTick) && (endTick == null || t <= endTick);

    if (inputField.kind === 'stateful') {
        return {
            kind: 'stateful',
            advance(dt, context) {
                if (context?.currentTick == null || inRange(context.currentTick)) {
                    inputField.advance(dt, context);
                }
            },
            sample(x, y) { return inputField.sample(x, y); },
        };
    }

    return {
        kind: 'stateless',
        sample(x, y, t) { return inRange(t) ? inputField.sample(x, y, t) : null; },
    };
}

// local clamp helper
function clamp63(v) {
    return Math.max(0, Math.min(63, Math.round(v)));
}

export function colourCycleField(shapeField, resolveColour, mode = 'synced', opts = {}) {
    if (!shapeField) return nullField;
    const { resolution = 40, litThreshold = 0.001, cycleTicks = null, holdMode = 'linked' } = opts;
    const canHold = holdMode === 'full' && cycleTicks != null;

    function applyBrightness(rgb, brightness) {
        return [
            clamp63(rgb[0] * brightness),
            clamp63(rgb[1] * brightness),
            clamp63(rgb[2] * brightness),
        ];
    }

    if (mode !== 'perTrigger') {
        // synced mode has no "trigger" concept at all
        if (shapeField.kind === 'stateful') {
            let lastTick = 0;
            return {
                kind: 'stateful',
                advance(dt, ctx) {
                    lastTick = ctx?.currentTick ?? lastTick;
                    shapeField.advance(dt, ctx);
                },
                sample(x, y) {
                    const brightness = shapeField.sample(x, y);
                    if (brightness == null || brightness <= 0) return null;
                    const rgb = resolveColour(lastTick, null);
                    return rgb ? applyBrightness(rgb, brightness) : null;
                },
            };
        }
        return {
            kind: 'stateless',
            sample(x, y, t) {
                const brightness = shapeField.sample(x, y, t);
                if (brightness == null || brightness <= 0) return null;
                const rgb = resolveColour(t, null);
                return rgb ? applyBrightness(rgb, brightness) : null;
            },
        };
    }

    return statefulField(
        { wasLitRaw: new Map(), triggerTick: new Map(), brightness: new Map(), active: new Map(), lastTick: 0 },
        (state, dt, ctx) => {
            if (shapeField.kind === 'stateful') shapeField.advance(dt, ctx);
            const t = ctx?.currentTick ?? 0;
            state.lastTick = t;

            for (let gy = 0; gy <= resolution; gy++) {
                for (let gx = 0; gx <= resolution; gx++) {
                    const key = `${gx},${gy}`;
                    const rawBrightness = shapeField.kind === 'stateful'
                        ? shapeField.sample(gx, gy)
                        : shapeField.sample(gx, gy, t);
                    const rawLit = rawBrightness != null && rawBrightness > litThreshold;
                    const wasRawLit = state.wasLitRaw.get(key) ?? false;

                    // fresh trigger (or re-trigger during a hold)
                    if (rawLit && !wasRawLit) state.triggerTick.set(key, t);
                    state.wasLitRaw.set(key, rawLit);
                    if (rawLit) state.brightness.set(key, rawBrightness);

                    let active = rawLit;
                    if (!active && canHold) {
                        const triggerTick = state.triggerTick.get(key);
                        if (triggerTick != null) active = (t - triggerTick) < cycleTicks;
                    }
                    state.active.set(key, active);
                }
            }
        },
        (state, x, y) => {
            const key = `${Math.round(x)},${Math.round(y)}`;
            if (!state.active.get(key)) return null;
            const triggerTick = state.triggerTick.get(key) ?? state.lastTick;
            const rgb = resolveColour(state.lastTick, triggerTick);
            if (!rgb) return null;
            const brightness = state.brightness.get(key) ?? 1;
            return applyBrightness(rgb, brightness);
        },
    );
}

// modifier field that dynamically switches between stateless and stateful

import {
    groupKey, rasterizeOwner, sampleUpstream
} from './particlePhysics.js';
import {
    ensureChannelGroups, registerGroupMember, stepGroup, localGridBounds,
} from './channelSimulation.js';

export function ModifierField(nodeType, params, context, inputField, instanceId, buildMember) {
    const { channel = 0, scope = 'type', resolution = 9, maxParticles = 98,
            edgeMode = 'none', restitution = 0.6, startTick = 0,
            wallMinX, wallMaxX, wallMinY, wallMaxY } = params;

    const channelGroups = ensureChannelGroups(context);
    const bounds = (edgeMode !== 'none' && wallMinX != null)
        ? { minX: wallMinX, maxX: wallMaxX, minY: wallMinY, maxY: wallMaxY }
        : null;
    const groupCacheKey = groupKey(channel, scope, nodeType);
    let lastTick = 0;

    return {
        kind: 'stateful',
        advance(dt, ctx) {
            const t = ctx?.currentTick ?? 0;
            lastTick = t;
            if (t < startTick) return;

            const member = buildMember({ ownerId: instanceId, inputField, resolution });
            const group = registerGroupMember(channelGroups, channel, scope, nodeType, member, maxParticles);
            stepGroup(group, dt, ctx?._physicsStep ?? 0, bounds, edgeMode, restitution, t, context.devices);
        },
        sample(x, y) {
            if (lastTick < startTick) return sampleUpstream(inputField, x, y, lastTick);
            const group = channelGroups.get(groupCacheKey);
            if (!group) return null;
            return rasterizeOwner(group.pool, instanceId).get(`${Math.round(x)},${Math.round(y)}`) ?? null;
        },
    };
}

export const modifierSharedParams = {
    channel:      { type: 'int', label: 'Channel', default: 0, min: 0, max: 15,
        hint: 'Nodes sharing a channel and scope affect each other.' },
    scope: {
        type: 'select', label: 'Scope', default: 'type',
        options: [
            { value: 'type', label: 'Same type only' },
            { value: 'global', label: 'Global (any type)' },
        ],
        hint: '"Same type only": this node only interacts with other nodes of the same kind on this channel. "Global": interacts with every global-scope modifier on this channel, regardless of type.',
    },
    resolution:   { type: 'int', label: 'Seed resolution', default: 9, min: 3, max: 20,
        hint: 'Grid density used to detect lit pixels from the input and turn them into particles.' },
    maxParticles: { type: 'int', label: 'Max particles', default: 125, min: 4, max: 250,
        hint: 'Shared pool cap for this channel+scope group.' },
    startTick: {
        type: 'int', label: 'Effect starts at', default: 0, min: 0, max: 1920, unit: 'ticks',
        hint: 'Before this tick, the input passes through completely unaffected. From this tick on, any new input gets affected.',
    },    
};

export const edgeParams = (defaultMode = 'none') => ({
    edgeMode: {
        type: 'select', label: 'Edge behaviour', default: defaultMode,
        options: [
            { value: 'none', label: 'None (unbounded)' },
            { value: 'clamp', label: 'Clamp (settle at wall)' },
            { value: 'bounce', label: 'Bounce' },
        ],
    },
    restitution: { type: 'float', label: 'Bounce energy', default: 0.6, min: 0, max: 1, decimals: 2 },
    wallMinX: { type: 'float', label: 'Wall min X', default: 0, min: -50, max: 50, decimals: 1, hint: 'Only used when Edge behaviour is Clamp/Bounce.' },
    wallMaxX: { type: 'float', label: 'Wall max X', default: 9, min: -50, max: 50, decimals: 1 },
    wallMinY: { type: 'float', label: 'Wall min Y', default: 0, min: -50, max: 50, decimals: 1 },
    wallMaxY: { type: 'float', label: 'Wall max Y', default: 9, min: -50, max: 50, decimals: 1 },
});