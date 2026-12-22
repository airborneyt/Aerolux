// src/lib/aerolux/airbot/shadowGraph.js
// plain in-memory {nodeInstances, wires} state. 
// the real Kinetic store only changes via commitShadowGraph's 
// explicit path.

import { compileGraph } from '../kinetic/compileGraph.js';
import { validateGraph } from './graphValidator.js';
import { applyGraphAction, applyGraphActionBatch } from './graphActionPipeline.js';
import {
    kinetic, currentInstances, currentWires, isGraphPathValid, replaceCurrentLevel, runKineticBatch,
} from '../../../stores/kinetic.svelte.js';

function cloneNodeInstances(nodeInstances) {
    return (nodeInstances ?? []).map(n => ({
        ...n,
        params: { ...n.params },
        position: { ...n.position },
        automation: Object.fromEntries(
            Object.entries(n.automation ?? {}).map(([k, lane]) => [k, lane.map(p => ({ ...p }))])
        ),
        timeRange: n.timeRange ? { ...n.timeRange } : null,
        subgraph: n.subgraph
            ? {
                nodeInstances: cloneNodeInstances(n.subgraph.nodeInstances),
                wires: (n.subgraph.wires ?? []).map(w => ({ ...w })),
                groups: (n.subgraph.groups ?? []).map(g => ({ ...g, nodeIds: [...(g.nodeIds ?? [])] })),
            }
            : null,
    }));
}

function cloneWires(wires) {
    return (wires ?? []).map(w => ({ ...w }));
}


function stableStringify(value) {
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
    if (value && typeof value === 'object') {
        return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
    }
    return JSON.stringify(value);
}

function fnv1a(str) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
        hash ^= str.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16);
}

export function fingerprintGraph(nodeInstances, wires) {
    const nodesPart = (nodeInstances ?? [])
        .map(n => ({
            id: n.instanceId, nodeId: n.nodeId, enabled: n.enabled !== false,
            params: n.params ?? {}, timeRange: n.timeRange ?? null, automation: n.automation ?? {},
            inside: n.subgraph ? fingerprintGraph(n.subgraph.nodeInstances, n.subgraph.wires) : null,
        }))
        .sort((a, b) => a.id.localeCompare(b.id));
    const wiresPart = (wires ?? [])
        .map(w => stableStringify({ fromId: w.fromId, fromPort: w.fromPort, toId: w.toId, toPort: w.toPort }))
        .sort();
    return fnv1a(stableStringify({ nodesPart, wiresPart }));
}

export function createShadowGraph(source) {
    return { nodeInstances: cloneNodeInstances(source?.nodeInstances), wires: cloneWires(source?.wires) };
}

export function cloneShadowGraph(graph) {
    return createShadowGraph(graph);
}

export function snapshotLiveGraph() {
    const graph = createShadowGraph({ nodeInstances: currentInstances(), wires: currentWires() });
    return { graph, fingerprint: liveFingerprint(), path: [...kinetic.graphPath] };
}

export function liveFingerprint() {
    return fnv1a(`${kinetic.graphPath.join('>')}|${fingerprintGraph(currentInstances(), currentWires())}`);
}

export function applyShadowAction(graph, action, opts) {
    return applyGraphAction(graph, action, opts);
}

export function applyShadowActionBatch(graph, actions, opts) {
    return applyGraphActionBatch(graph, actions, opts);
}

export function compileShadowGraph(graph, context, resolveField) {
    return compileGraph(graph.nodeInstances, graph.wires, context, resolveField);
}

export function validateShadowGraph(graph, context, resolveField) {
    return validateGraph(graph.nodeInstances, graph.wires, context, resolveField);
}

export function commitShadowGraph(graph, opts = {}) {
    const { baseFingerprint = null, context = {}, resolveField = null, force = false } = opts;

    if (!isGraphPathValid()) {
        return { ok: false, reason: 'level_missing', message: 'The composite you were working in no longer exists.' };
    }

    if (resolveField) {
        const result = validateGraph(graph.nodeInstances, graph.wires, context, resolveField);
        if (!result.valid) return { ok: false, reason: 'Shadow graph failed validation and cannot be committed.', issues: result.issues };
    }

    if (baseFingerprint != null && !force && liveFingerprint() !== baseFingerprint) {
        return { ok: false, reason: 'diverged', message: 'The graph, or the level you are viewing, changed since this run started. Regenerate or reconcile before committing.' };
    }

    runKineticBatch(() => replaceCurrentLevel(graph.nodeInstances, graph.wires));
    return { ok: true, level: [...kinetic.graphPath] };
}
