// src/lib/aerolux/airbot/nodeRefs.js
// model-facing references for every node and wire in the graph tree, including nodes inside
// composites at any depth. the model sees refs like n4 and w2 rather than generated instance ids
//
// refs are assigned level by level, in tree order, so the same graph always gets the same refs
// when it is summarised. during a run, a new node or wire takes the next free number, and a
// removed ref is never reused, so a stale ref can't silently point at a different node

export function createRefTable() {
    return { nodes: new Map(), wires: new Map(), nodeById: new Map(), wireById: new Map(), next: { n: 1, w: 1 } };
}

// every graph level, root first, then each composite's contents depth-first
export function graphLevels(graph) {
    const out = [];
    const visit = (nodeInstances, wires, scope) => {
        out.push({ scope, nodeInstances: nodeInstances ?? [], wires: wires ?? [] });
        for (const n of nodeInstances ?? []) {
            if (n.subgraph) visit(n.subgraph.nodeInstances, n.subgraph.wires, [...scope, n.instanceId]);
        }
    };
    visit(graph?.nodeInstances, graph?.wires, []);
    return out;
}

// rebuilds the table for the current graph, keeping the refs of nodes and wires that still exist
export function syncRefTable(table, graph) {
    const nodes = new Map(), wires = new Map(), nodeById = new Map(), wireById = new Map();
    for (const level of graphLevels(graph)) {
        for (const n of level.nodeInstances) {
            const ref = table.nodeById.get(n.instanceId)?.ref ?? `n${table.next.n++}`;
            const entry = { ref, instanceId: n.instanceId, nodeId: n.nodeId, scope: level.scope };
            nodes.set(ref, entry);
            nodeById.set(n.instanceId, entry);
        }
        for (const w of level.wires) {
            const ref = table.wireById.get(w.id)?.ref ?? `w${table.next.w++}`;
            const entry = { ref, wireId: w.id, scope: level.scope };
            wires.set(ref, entry);
            wireById.set(w.id, entry);
        }
    }
    Object.assign(table, { nodes, wires, nodeById, wireById });
    return table;
}

export function buildRefTable(graph) {
    return syncRefTable(createRefTable(), graph);
}

// a ref, a previously added alias, a full instance id, or (if unambiguous) a node type
export function locateRef(table, ref, aliases = {}) {
    if (!table || typeof ref !== 'string') return null;
    if (table.nodes.has(ref)) return table.nodes.get(ref);
    const aliased = aliases[ref];
    if (aliased && table.nodeById.has(aliased)) return table.nodeById.get(aliased);
    if (table.nodeById.has(ref)) return table.nodeById.get(ref);
    const byType = [...table.nodes.values()].filter(e => e.nodeId === ref);
    return byType.length === 1 ? byType[0] : null;
}

export function locateWire(table, ref) {
    if (!table || typeof ref !== 'string') return null;
    if (table.wires.has(ref)) return table.wires.get(ref);
    if (table.wireById.has(ref)) return table.wireById.get(ref);
    return null;
}

export function sameScope(a, b) {
    return a.length === b.length && a.every((id, i) => id === b[i]);
}

// runs fn on the graph level at `scope` (an array of composite instance ids, [] for root)
// returns the pipeline result and the whole graph, with the level replaced when the result is ok
// the original graph is never mutated
export function applyInScope(graph, scope, fn) {
    const next = structuredClone({ nodeInstances: graph.nodeInstances, wires: graph.wires });
    let level = next;
    for (const compositeId of scope) {
        const composite = level.nodeInstances.find(n => n.instanceId === compositeId);
        if (!composite?.subgraph) return { result: { ok: false, reason: 'That composite no longer exists.' }, graph };
        level = composite.subgraph;
    }
    const result = fn({ nodeInstances: level.nodeInstances, wires: level.wires });
    if (!result.ok) return { result, graph };
    level.nodeInstances = result.graph.nodeInstances;
    level.wires = result.graph.wires;
    return { result, graph: next };
}

// the graph as the model sees it: refs only, nested contents inside their composite
export function graphForModel(graph, table) {
    const nodeView = n => {
        const entry = table.nodeById.get(n.instanceId);
        const view = {
            ref: entry?.ref ?? null,
            nodeId: n.nodeId,
            label: n.label ?? null,
            enabled: n.enabled !== false,
            params: { ...(n.params ?? {}) },
        };
        if (n.subgraph) view.inside = levelView(n.subgraph);
        return view;
    };
    const levelView = level => ({
        nodes: (level.nodeInstances ?? []).map(nodeView),
        wires: (level.wires ?? []).map(w => wireView(w)),
    });
    const wireView = w => {
        const entry = table.wireById.get(w.id);
        return {
            ref: entry?.ref ?? null,
            from: table.nodeById.get(w.fromId)?.ref ?? null,
            fromPort: w.fromPort,
            to: table.nodeById.get(w.toId)?.ref ?? null,
            toPort: w.toPort,
        };
    };
    return levelView(graph);
}

const SUMMARY_LINE_LIMIT = 80;

// compact text summary for prompts. nested nodes are indented under their composite.
export function renderGraphSummary(graph, table) {
    const lines = [];
    const nodeLine = (n, depth) => {
        const entry = table.nodeById.get(n.instanceId);
        const label = n.label ? ` "${n.label}"` : '';
        const disabled = n.enabled === false ? ' disabled' : '';
        const inside = n.subgraph ? ` (${n.subgraph.nodeInstances.length} inside; use parentRef "${entry?.ref}" to add nodes there)` : '';
        lines.push(`${'  '.repeat(depth)}- ${entry?.ref} ${n.nodeId}${label}${disabled}${inside} params=${JSON.stringify(n.params ?? {})}`);
        if (n.subgraph) for (const child of n.subgraph.nodeInstances) nodeLine(child, depth + 1);
    };
    for (const n of graph.nodeInstances ?? []) nodeLine(n, 0);
    if (!lines.length) lines.push('(no nodes)');
    const nodes = lines.length;
    if (nodes > SUMMARY_LINE_LIMIT) {
        lines.length = SUMMARY_LINE_LIMIT;
        lines.push(`- ...${nodes - SUMMARY_LINE_LIMIT} more lines omitted`);
    }
    const wireLines = [];
    for (const level of graphLevels(graph)) {
        const where = level.scope.length ? ` (inside ${table.nodeById.get(level.scope.at(-1))?.ref})` : '';
        for (const w of level.wires) {
            const e = table.wireById.get(w.id);
            wireLines.push(`- ${e?.ref}: ${table.nodeById.get(w.fromId)?.ref} -> ${table.nodeById.get(w.toId)?.ref}.${w.toPort}${where}`);
        }
    }
    return ['Nodes:', ...lines, 'Wires:', ...(wireLines.length ? wireLines : ['(none)'])].join('\n');
}

// replaces full instance and wire ids in a message with their refs
export function humaniseIds(text, table) {
    if (typeof text !== 'string') return text;
    let out = text;
    for (const [id, entry] of table.nodeById) out = out.split(id).join(entry.ref);
    for (const [id, entry] of table.wireById) out = out.split(id).join(entry.ref);
    return out;
}
