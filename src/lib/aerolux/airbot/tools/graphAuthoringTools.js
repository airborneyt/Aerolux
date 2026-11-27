// src/lib/aerolux/airbot/tools/graphAuthoringTools.js
// graph-authoring tools for airbot. every node and wire is addressed by a ref from get_current_graph
// success advances ctx.graph and the ref table

import { applyGraphAction, ACTION_TYPES } from '../graphActionPipeline.js';
import {
    buildRefTable, syncRefTable, locateRef, locateWire, sameScope, applyInScope, humaniseIds,
} from '../nodeRefs.js';

function ensureRefs(ctx) {
    if (!ctx.refs) ctx.refs = buildRefTable(ctx.graph);
    return ctx.refs;
}

function pipelineOpts(ctx) {
    return { effortLevel: ctx.effortLevel, context: ctx.engineContext ?? {}, resolveField: ctx.resolveField ?? null };
}

export function unknownRefReason(ref, ctx) {
    const table = ensureRefs(ctx);
    const byType = [...table.nodes.values()].filter(e => e.nodeId === ref);
    if (byType.length > 1) {
        return `"${ref}" matches ${byType.length} nodes. Use one of their refs: ${byType.map(e => e.ref).join(', ')}.`;
    }
    const list = [...table.nodes.values()].map(e => `${e.ref} (${e.nodeId})`).join(', ') || 'none';
    return `No node with ref "${ref}". Nodes in the graph: ${list}. Use a ref from get_current_graph or an alias from add_node.`;
}

// the target node and the level it lives on or a reason it can't be found
function nodeTarget(ctx, ref) {
    const entry = locateRef(ensureRefs(ctx), typeof ref === 'string' ? ref.trim() : ref, ctx.aliases);
    return entry ? { entry } : { reason: unknownRefReason(ref, ctx) };
}

// runs one action on the level at `scope`
function runScoped(ctx, scope, action) {
    const table = ensureRefs(ctx);
    const { result, graph } = applyInScope(ctx.graph, scope, flat => applyGraphAction(flat, action, pipelineOpts(ctx)));
    if (result.ok) {
        ctx.graph = graph;
        syncRefTable(table, graph);
        return { ok: true, createdId: result.createdId };
    }
    return { ...result, reason: humaniseIds(result.reason, table) };
}

export function addNode(args, ctx) {
    const table = ensureRefs(ctx);
    let scope = [];
    if (args.parentRef !== undefined) {
        const parent = nodeTarget(ctx, args.parentRef);
        if (parent.reason) return { ok: false, reason: parent.reason };
        if (parent.entry.nodeId !== 'composite') {
            return { ok: false, reason: `"${parent.entry.ref}" is not a composite, so nodes cannot be added inside it.` };
        }
        scope = [...parent.entry.scope, parent.entry.instanceId];
    }
    const result = runScoped(ctx, scope, { type: ACTION_TYPES.ADD_NODE, nodeId: args.nodeId, params: args.params, position: args.position });
    if (!result.ok) return result;
    const ref = table.nodeById.get(result.createdId)?.ref;
    if (args.alias && ctx.aliases) ctx.aliases[args.alias] = result.createdId;
    return { ok: true, instanceRef: ref, nodeId: args.nodeId, ...(args.alias ? { alias: args.alias } : {}) };
}

export function setParam(args, ctx) {
    const t = nodeTarget(ctx, args.instanceRef);
    if (t.reason) return { ok: false, reason: t.reason };
    return runScoped(ctx, t.entry.scope, { type: ACTION_TYPES.SET_PARAM, instanceId: t.entry.instanceId, key: args.key, value: args.value });
}

export function addWire(args, ctx) {
    const from = nodeTarget(ctx, args.fromRef);
    if (from.reason) return { ok: false, reason: from.reason };
    const to = nodeTarget(ctx, args.toRef);
    if (to.reason) return { ok: false, reason: to.reason };
    if (!sameScope(from.entry.scope, to.entry.scope)) {
        return {
            ok: false,
            reason: `"${from.entry.ref}" and "${to.entry.ref}" are on different graph levels. A wire can only join nodes on the same level; to connect across a composite boundary, add the nodes inside that composite.`,
        };
    }
    return runScoped(ctx, from.entry.scope, {
        type: ACTION_TYPES.ADD_WIRE,
        fromId: from.entry.instanceId, fromPort: args.fromPort,
        toId: to.entry.instanceId, toPort: args.toPort,
    });
}

export function removeWire(args, ctx) {
    const wire = locateWire(ensureRefs(ctx), typeof args.wireRef === 'string' ? args.wireRef.trim() : args.wireRef);
    if (!wire) return { ok: false, reason: `No wire with ref "${args.wireRef}". Use a wire ref from get_current_graph.` };
    return runScoped(ctx, wire.scope, { type: ACTION_TYPES.REMOVE_WIRE, wireId: wire.wireId });
}

export function removeNode(args, ctx) {
    const t = nodeTarget(ctx, args.instanceRef);
    if (t.reason) return { ok: false, reason: t.reason };
    return runScoped(ctx, t.entry.scope, { type: ACTION_TYPES.REMOVE_NODE, instanceId: t.entry.instanceId });
}

export function setTimeRange(args, ctx) {
    const t = nodeTarget(ctx, args.instanceRef);
    if (t.reason) return { ok: false, reason: t.reason };
    return runScoped(ctx, t.entry.scope, {
        type: ACTION_TYPES.SET_TIME_RANGE, instanceId: t.entry.instanceId, start: args.start, end: args.end,
    });
}

export function addAutoPoint(args, ctx) {
    const t = nodeTarget(ctx, args.instanceRef);
    if (t.reason) return { ok: false, reason: t.reason };
    return runScoped(ctx, t.entry.scope, {
        type: ACTION_TYPES.ADD_AUTO_POINT, instanceId: t.entry.instanceId,
        key: args.property, tick: args.tick, value: args.value, interp: args.interp,
    });
}