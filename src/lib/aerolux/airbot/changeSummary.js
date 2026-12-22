// src/lib/aerolux/airbot/changeSummary.js

import { diffGraphs, summariseDiffEntries } from './graphDiff.js';
import { t } from '../../../stores/locale.svelte.js';

function show(value) {
    const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
    return text.length > 60 ? `${text.slice(0, 57)}...` : text;
}

export function summarizeCandidates(candidates, liveGraph) {
    return (candidates ?? []).map(c => {
        const diff = diffGraphs(liveGraph, c.graph);
        return {
            variationId: c.variationId,
            label: c.label,
            labelKey: c.labelKey ?? null,
            lines: summariseDiffEntries(diff).map(e => ({ ...e, text: t(e.key, e.params) })),
            paramRows: diff.paramChanges.map(p => ({ nodeId: p.nodeId, key: p.key, from: show(p.from), to: show(p.to) })),
            nodes: (c.graph?.nodeInstances ?? []).map(n => ({
                nodeId: n.nodeId,
                label: n.label ?? null,
                params: Object.entries(n.params ?? {}).map(([key, value]) => ({ key, value: show(value) })),
            })),
        };
    });
}
