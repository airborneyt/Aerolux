// src/lib/aerolux/audio/buses.js
// every bus is two cascaded GainNodes:
// volumeGain is where the user's volume setting lives
// attenuationGain is a temporary multiplier

/**
@typedef {{ id: string, gain?: number, children?: BusSpec[] }} BusSpec
*/

export const DEFAULT_BUS_SPEC = Object.freeze({
    id: 'master',
    children: [
        { id: 'ost' },
        { id: 'sfx' },
        { id: 'notifications' },
    ],
});

/**
@typedef {{
    id: string,
    volumeGain: GainNode,
    attenuationGain: GainNode,
    input: GainNode,   // alias for volumeGain (connect sources here)
    parentId: string|null,
}} BusHandle
*/

export function buildBusTree(ctx, spec = DEFAULT_BUS_SPEC) {
    const registry = new Map();
    build(ctx, spec, null, registry);
    return registry;
}

function build(ctx, spec, parentHandle, registry) {
    const volumeGain = ctx.createGain();
    const attenuationGain = ctx.createGain();
    volumeGain.gain.value = spec.gain ?? 1;
    attenuationGain.gain.value = 1;

    volumeGain.connect(attenuationGain);
    attenuationGain.connect(parentHandle ? parentHandle.volumeGain : ctx.destination);

    const handle = {
        id: spec.id,
        volumeGain,
        attenuationGain,
        input: volumeGain,
        parentId: parentHandle?.id ?? null,
    };
    registry.set(spec.id, handle);

    for (const child of spec.children ?? []) {
        build(ctx, child, handle, registry);
    }
}

export function teardownBusTree(registry) {
    for (const handle of registry.values()) {
        try {
            handle.volumeGain.disconnect();
            handle.attenuationGain.disconnect();
        } catch {
        }
    }
    registry.clear();
}