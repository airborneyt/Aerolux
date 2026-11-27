// src/lib/aerolux/airbot/changeSummary.js

import { diffGraphs, summariseDiff } from './graphDiff.js';

function show(value) {
    const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
    return text.length > 60 ? `${text.slice(0, 57)}...` : text;
}

// one entry per candidate: what it changes against the live graph, and its parameters
export function summarizeCandidates(candidates, liveGraph) {
    return (candidates ?? []).map(c => {
        const diff = diffGraphs(liveGraph, c.graph);
        return {
            variationId: c.variationId,
            label: c.label,
            lines: summariseDiff(diff),
            paramRows: diff.paramChanges.map(p => ({ nodeId: p.nodeId, key: p.key, from: show(p.from), to: show(p.to) })),
            nodes: (c.graph?.nodeInstances ?? []).map(n => ({
                nodeId: n.nodeId,
                label: n.label ?? null,
                params: Object.entries(n.params ?? {}).map(([key, value]) => ({ key, value: show(value) })),
            })),
        };
    });
}
