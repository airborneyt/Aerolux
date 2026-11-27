// src/lib/aerolux/airbot/graphDiff.js
// structural diff between two {nodeInstances, wires} graphs

function indexById(list) {
    return new Map((list ?? []).map(item => [item.instanceId, item]));
}

function paramsEqual(a, b) {
    const ak = Object.keys(a ?? {});
    const bk = Object.keys(b ?? {});
    if (ak.length !== bk.length) return JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});
    return ak.every(k => JSON.stringify((a ?? {})[k]) === JSON.stringify((b ?? {})[k]));
}

function automationEqual(a, b) {
    return JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});
}

function wireKey(w) {
    return `${w.fromId}:${w.fromPort}->${w.toId}:${w.toPort}`;
}

/**
    diffs two graphs, matched by instanceId. a node that changed id shows up
    as one removal + one addition: correct for AI-rebuilt nodes, which
    have no stable identity to preserve

@param {{nodeInstances:Array, wires:Array}} before
@param {{nodeInstances:Array, wires:Array}} after
@returns {{nodesAdded:Array, nodesRemoved:Array, wiresAdded:Array, wiresRemoved:Array,
    paramChanges:Array, automationChanges:Array, outputChanges:Array}}
*/
export function diffGraphs(before, after) {
    const diff = diffLevel(before, after);
    const afterById = indexById(after?.nodeInstances);
    for (const [id, node] of afterById) {
        const prior = indexById(before?.nodeInstances).get(id);
        if (!prior?.subgraph || !node.subgraph) continue;
        const nested = diffGraphs(prior.subgraph, node.subgraph);
        for (const key of Object.keys(diff)) {
            for (const item of nested[key]) diff[key].push({ ...item, scope: [id, ...(item.scope ?? [])] });
        }
    }
    return diff;
}

// one graph level; nested levels are handled by diffGraphs
function diffLevel(before, after) {
    const beforeById = indexById(before?.nodeInstances);
    const afterById  = indexById(after?.nodeInstances);

    const nodesAdded = [];
    const nodesRemoved = [];
    const paramChanges = [];
    const automationChanges = [];
    const outputChanges = [];

    for (const [id, node] of afterById) {
        const prior = beforeById.get(id);
        if (!prior) { nodesAdded.push(node); continue; }

        if (!paramsEqual(prior.params, node.params)) {
            const keys = new Set([...Object.keys(prior.params ?? {}), ...Object.keys(node.params ?? {})]);
            for (const key of keys) {
                const from = (prior.params ?? {})[key];
                const to   = (node.params ?? {})[key];
                if (JSON.stringify(from) !== JSON.stringify(to)) {
                    paramChanges.push({ instanceId: id, nodeId: node.nodeId, key, from, to });
                }
            }
        }

        if (!automationEqual(prior.automation, node.automation)) {
            automationChanges.push({ instanceId: id, nodeId: node.nodeId });
        }

        if (node.nodeId === 'output' && (prior.params?.target ?? 'canvas') !== (node.params?.target ?? 'canvas')) {
            outputChanges.push({ instanceId: id, from: prior.params?.target ?? 'canvas', to: node.params?.target ?? 'canvas' });
        }
    }

    for (const [id, node] of beforeById) {
        if (!afterById.has(id)) nodesRemoved.push(node);
    }

    const beforeWires = new Map((before?.wires ?? []).map(w => [wireKey(w), w]));
    const afterWires  = new Map((after?.wires ?? []).map(w => [wireKey(w), w]));

    const wiresAdded   = [...afterWires.entries()].filter(([k]) => !beforeWires.has(k)).map(([, w]) => w);
    const wiresRemoved = [...beforeWires.entries()].filter(([k]) => !afterWires.has(k)).map(([, w]) => w);

    return { nodesAdded, nodesRemoved, wiresAdded, wiresRemoved, paramChanges, automationChanges, outputChanges };
}

/** true if a diff is a no-op: skips a pointless commit/preview */
export function isDiffEmpty(diff) {
    return !diff.nodesAdded.length && !diff.nodesRemoved.length &&
        !diff.wiresAdded.length && !diff.wiresRemoved.length &&
        !diff.paramChanges.length && !diff.automationChanges.length &&
        !diff.outputChanges.length;
}

/** short human-readable summary lines, for fix's repair preview / autonomous's completion summary */
export function summariseDiff(diff) {
    const lines = [];
    if (diff.nodesAdded.length) lines.push(`+${diff.nodesAdded.length} node(s) added`);
    if (diff.nodesRemoved.length) lines.push(`-${diff.nodesRemoved.length} node(s) removed`);
    if (diff.wiresAdded.length) lines.push(`+${diff.wiresAdded.length} wire(s) added`);
    if (diff.wiresRemoved.length) lines.push(`-${diff.wiresRemoved.length} wire(s) removed`);
    if (diff.paramChanges.length) lines.push(`${diff.paramChanges.length} parameter change(s)`);
    if (diff.automationChanges.length) lines.push(`${diff.automationChanges.length} node(s) with automation changes`);
    if (diff.outputChanges.length) lines.push(`${diff.outputChanges.length} Output target change(s)`);
    return lines;
}
