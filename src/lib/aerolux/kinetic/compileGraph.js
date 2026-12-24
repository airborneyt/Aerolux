// src/lib/aerolux/kinetic/compileGraph.js
// MAIN ENGINE FILE
// caller supplies resolveField. 'canvas' resolves at sample time via device placement; a deviceId target bypasses canvas

import { nullField, gateField } from './field.js';
import { ensureChannelGroups } from './channelSimulation.js';

const OUTPUT_NODE_ID = 'output';

function outputTargetFor(target, context) {
    if (target === 'canvas' || target === 'group') return target;
    const id = String(target ?? 'canvas');
    // keep valid UUID targets exact; route stale IDs to canvas so an otherwise valid composite output still reaches hardware
    return context.devices?.some(device => String(device.id) === id) ? id : 'canvas';
}

export function compileGraph(nodeInstances, wires, context, resolveField) {
    ensureChannelGroups(context);
    const compileDepth = (context._compileDepth ?? 0) + 1;
    context._compileDepth = compileDepth;
    if (compileDepth === 1) {
        context._nestedOutputTargets = new Map();
    }
    const nestedTargets = context._nestedOutputTargets;
    const instances = new Map(nodeInstances.map(n => [n.instanceId, n]));

    const incoming = new Map(); // toId -> Wire[]
    for (const wire of wires) {
        if (!instances.has(wire.fromId) || !instances.has(wire.toId)) continue;
        if (!incoming.has(wire.toId)) incoming.set(wire.toId, []);
        incoming.get(wire.toId).push(wire);
    }

    const cache = new Map();     // instanceId -> Field | null, memoises shared upstream nodes
    const visiting = new Set();  // cycle guard
    const statefulFields = new Set();

    function build(instanceId) {
        if (cache.has(instanceId)) return cache.get(instanceId);

        const instance = instances.get(instanceId);
        if (!instance) {
            cache.set(instanceId, null);
            return null;
        }

        if (visiting.has(instanceId)) {
            // cycle; treat as unlit rather than recursing forever
            return null;
        }
        visiting.add(instanceId);

        const inWires = incoming.get(instanceId) ?? [];
        const wireA = inWires.find(w => w.toPort !== 'inputB');
        const wireB = inWires.find(w => w.toPort === 'inputB');
        const fieldA = wireA ? build(wireA.fromId) : null;

        if (instance.enabled === false) {
            visiting.delete(instanceId);
            cache.set(instanceId, fieldA);
            return fieldA;
        }

        const fieldB = wireB ? build(wireB.fromId) : null;

        visiting.delete(instanceId);

        const field = resolveField(instance, fieldA, fieldB, context) ?? null;
        const gated = gateField(field, instance.timeRange?.start ?? null, instance.timeRange?.end ?? null);
        if (gated && gated.kind === 'stateful') statefulFields.add(gated);

        cache.set(instanceId, gated);
        return gated;
    }

    const outputs = {};
    for (const instance of nodeInstances) {
        if (instance.nodeId !== OUTPUT_NODE_ID || instance.enabled === false) continue;

        const target = outputTargetFor(instance.params?.target ?? 'canvas', context);
        const inWires = incoming.get(instance.instanceId) ?? [];
        const upstream = inWires.find(w => w.toPort !== 'inputB');
        let field = upstream ? build(upstream.fromId) : null;

        // output node bypasses build(), so gate its timeRange here or it never applies
        field = gateField(field, instance.timeRange?.start ?? null, instance.timeRange?.end ?? null);

        const outputField = field ?? nullField;
        outputs[target] = outputField;
    }

    // composites can own independent sink nodes (for example an Output node targeting a device UUID) without exposing a group output to their parent graph
    for (const instance of nodeInstances) {
        if (instance.nodeId === 'composite' && instance.enabled !== false) build(instance.instanceId);
    }

    if (compileDepth === 1) for (const [target, fields] of nestedTargets) {
        const current = outputs[target];
        const combined = [...(current ? [current] : []), ...fields];
        if (combined.length === 1) outputs[target] = combined[0];
        else outputs[target] = {
            kind: 'stateful',
            advance(dt, ctx) { for (const field of combined) if (field.kind === 'stateful') field.advance(dt, ctx); },
            sample(x, y) {
                for (let i = combined.length - 1; i >= 0; i--) {
                    const field = combined[i];
                    const rgb = field.kind === 'stateful' ? field.sample(x, y) : field.sample(x, y, context.currentTick);
                    if (rgb) return rgb;
                }
                return null;
            },
        };
    }

    context._compileDepth = compileDepth - 1;
    return { outputs, statefulFields: [...statefulFields] };
}

// returns true when adding a wire fromId -> toId would close a cycle
export function wouldCreateCycle(wires, fromId, toId) {
    if (!fromId || !toId) return false;
    if (fromId === toId) return true;
    const outgoing = new Map();
    for (const wire of wires ?? []) {
        if (!outgoing.has(wire.fromId)) outgoing.set(wire.fromId, []);
        outgoing.get(wire.fromId).push(wire.toId);
    }
    const seen = new Set();
    const stack = [toId];
    while (stack.length) {
        const id = stack.pop();
        if (id === fromId) return true;
        if (seen.has(id)) continue;
        seen.add(id);
        for (const next of outgoing.get(id) ?? []) stack.push(next);
    }
    return false;
}

export function reachableInstanceIds(nodeInstances, wires, deviceId) {
    const instances = new Map(nodeInstances.map(n => [n.instanceId, n]));

    const incoming = new Map();
    for (const wire of wires) {
        if (!instances.has(wire.fromId) || !instances.has(wire.toId)) continue;
        if (!incoming.has(wire.toId)) incoming.set(wire.toId, []);
        incoming.get(wire.toId).push(wire);
    }

    const reachable = new Set();
    function walkBack(instanceId) {
        if (reachable.has(instanceId)) return;
        reachable.add(instanceId);
        for (const wire of incoming.get(instanceId) ?? []) walkBack(wire.fromId);
    }

    for (const instance of nodeInstances) {
        if (instance.nodeId !== OUTPUT_NODE_ID) continue;
        const target = instance.params?.target ?? 'canvas';
        if (target === 'canvas' || target === deviceId) walkBack(instance.instanceId);
    }

    return reachable;
}
