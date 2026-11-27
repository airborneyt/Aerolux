// src/lib/aerolux/airbot/tools/readOnlyTools.js
// read-only tools that never touch ctx.graph; always return clones

import { NODE_DEFS } from '../../kinetic/nodeRegistry.js';
import { validateGraph } from '../graphValidator.js';
import { buildRefTable, graphForModel, humaniseIds } from '../nodeRefs.js';

function cloneGraph(graph) {
    return {
        nodeInstances: (graph?.nodeInstances ?? []).map(n => ({ ...n, params: { ...n.params }, position: { ...n.position } })),
        wires: (graph?.wires ?? []).map(w => ({ ...w })),
    };
}

// strips createField and keeps the rest of a node descriptor the model actually needs
function sanitiseDef(def) {
    const { createField, ...rest } = def;
    return rest;
}

function refsFor(ctx) {
    if (!ctx.refs) ctx.refs = buildRefTable(ctx.graph);
    return ctx.refs;
}

export function getCurrentGraph(args, ctx) {
    return graphForModel(ctx.graph, refsFor(ctx));
}

let selectionSource = null;
export function setSelectionSource(fn) { selectionSource = fn; }

export function getSelection(args, ctx) {
    const table = refsFor(ctx);
    const selection = (selectionSource ? selectionSource() : ctx.selection) ?? {};
    return {
        selectedNodeRef: table.nodeById.get(selection.selectedInstanceId)?.ref ?? null,
        selectedWireRef: table.wireById.get(selection.selectedWireId)?.ref ?? null,
        multiSelectedRefs: (selection.multiSelectedIds ?? []).map(id => table.nodeById.get(id)?.ref).filter(Boolean),
    };
}

function hex6(v) {
    return Math.round((Math.max(0, Math.min(63, v)) / 63) * 255).toString(16).padStart(2, '0');
}

export function getPalette(args, ctx) {
    const palette = ctx.engineContext?.palette ?? [];
    const colours = palette
        .filter(c => Number.isInteger(c.i) && c.i >= 1 && c.i <= 127)
        .map(c => ({ ci: c.i, hex: `#${hex6(c.r)}${hex6(c.g)}${hex6(c.b)}` }));
    return {
        note: 'Use a ci value from this list for gradient stops. ci 0 is invalid.',
        colours,
    };
}

export function getTransport(args, ctx) {
    return { ...(ctx.transport ?? {}) };
}

function compactDef(def) {
    return {
        nodeId: def.id,
        label: def.label,
        category: def.category,
        role: def.role,
        isSource: !def.hasInput,
        ports: { input: !!def.hasInput, inputB: !!def.isMultiInput },
        hint: def.hint,
    };
}

export function listNodes() {
    return Object.values(NODE_DEFS).filter(d => !d.internal).map(compactDef);
}

export function getNodeSchema(args) {
    const def = NODE_DEFS[args?.nodeId];
    if (!def || def.internal) return { ok: false, reason: `Unknown node type "${args?.nodeId}".` };
    return { ok: true, schema: sanitiseDef(def) };
}

export function runValidator(args, ctx) {
    const table = refsFor(ctx);
    const result = validateGraph(ctx.graph.nodeInstances, ctx.graph.wires, ctx.engineContext ?? {}, ctx.resolveField ?? null);
    return {
        valid: result.valid,
        issues: result.issues.map(i => ({
            severity: i.severity,
            category: i.category,
            message: humaniseIds(i.message, table),
            nodeRefs: (i.instanceIds ?? []).map(id => table.nodeById.get(id)?.ref ?? null).filter(Boolean),
        })),
    };
}