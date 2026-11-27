// src/lib/aerolux/airbot/shadowGraph.js
// plain in-memory {nodeInstances, wires} state. 
// the real Kinetic store only changes via commitShadowGraph's 
// explicit path (Invariant A).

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
            ? { nodeInstances: cloneNodeInstances(n.subgraph.nodeInstances), wires: (n.subgraph.wires ?? []).map(w => ({ ...w })) }
            : null,
    }));
}

function cloneWires(wires) {
    return (wires ?? []).map(w => ({ ...w }));
}

// fingerprinting
// ignores cosmetic-only fields (position, label, bake cache) so dragging
// or renaming a node doesn't spuriously block a commit.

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

/**
    structural fingerprint of a graph, stable regardless of array order and
    ignoring cosmetic-only fields. two graphs with the same fingerprint are
    functionally identical for divergence-detection purposes.

@param {Array} nodeInstances
@param {Array} wires
@returns {string}
*/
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

// core primitives

/**
    creates a new shadow graph, deep-cloned from an optional source (e.g.
    the live graph, for Fix/Autonomous). never aliases the source.

@param {{nodeInstances:Array, wires:Array}} [source]
@returns {{nodeInstances:Array, wires:Array}}
*/
export function createShadowGraph(source) {
    return { nodeInstances: cloneNodeInstances(source?.nodeInstances), wires: cloneWires(source?.wires) };
}

/** deep-clones a shadow graph; mutating the clone never affects the original. */
export function cloneShadowGraph(graph) {
    return createShadowGraph(graph);
}

/**
    snapshots the live level the user is viewing into a fresh shadow graph, paired with its
    fingerprint at snapshot time. the `baseFingerprint` a later
    commitShadowGraph call checks the live graph against for divergence.

@returns {{graph:{nodeInstances:Array, wires:Array}, fingerprint:string}}
*/
export function snapshotLiveGraph() {
    const graph = createShadowGraph({ nodeInstances: currentInstances(), wires: currentWires() });
    return { graph, fingerprint: liveFingerprint(), path: [...kinetic.graphPath] };
}

/**
    fingerprint of the level the user is viewing, plus the path to it. a run is bound to
    one level: navigating elsewhere, or editing anything inside it, counts as divergence.
*/
export function liveFingerprint() {
    return fnv1a(`${kinetic.graphPath.join('>')}|${fingerprintGraph(currentInstances(), currentWires())}`);
}

/** runs a single action through the pipeline against this shadow graph. */
export function applyShadowAction(graph, action, opts) {
    return applyGraphAction(graph, action, opts);
}

/** runs a batch of actions through the pipeline against this shadow graph. */
export function applyShadowActionBatch(graph, actions, opts) {
    return applyGraphActionBatch(graph, actions, opts);
}

/**
    compiles a shadow graph through the exact same compileGraph.js path a
    real graph compiles through. throws on cycles/invalid references like a
    live compile would. use validateShadowGraph for a safe boolean check.
*/
export function compileShadowGraph(graph, context, resolveField) {
    return compileGraph(graph.nodeInstances, graph.wires, context, resolveField);
}

/** runs the deterministic validator against a shadow graph. */
export function validateShadowGraph(graph, context, resolveField) {
    return validateGraph(graph.nodeInstances, graph.wires, context, resolveField);
}

/**
    commits a shadow graph to the real Kinetic store as one undo step: 
    revalidates, checks the live level the user is viewing hasn't 
    diverged since `baseFingerprint` was taken, then applies via
    replaceCurrentLevel inside a single runKineticBatch. The level is the
    root graph, or the contents of the composite at kinetic.graphPath.

@param {{nodeInstances:Array, wires:Array}} graph
@param {{baseFingerprint?:string, context?:Object, resolveField?:Function, force?:boolean}} [opts]
@returns {{ok:true} | {ok:false, reason:string, issues?:Array, message?:string}}
*/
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
