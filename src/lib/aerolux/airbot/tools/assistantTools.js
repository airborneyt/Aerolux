// src/lib/aerolux/airbot/tools/assistantTools.js
// read-only assistant tools: grounded documentation lookup, live app context and
// non-executing action proposals

import { searchKnowledge, knowledgeVersion } from '../knowledge/retrieval.js';
import { parseActionFromTool } from '../actions.js';
import { buildLiveContext } from '../liveContext.js';

function clampLimit(value) {
    const n = Math.round(Number(value));
    return Number.isFinite(n) ? Math.min(6, Math.max(1, n)) : 4;
}

export function searchDocumentation(args, ctx) {
    const query = typeof args?.query === 'string' ? args.query.trim() : '';
    if (!query) return { ok: false, reason: 'search_documentation requires a non-empty query.' };
    const result = searchKnowledge(query, {
        category: typeof args?.category === 'string' && args.category.trim() ? args.category : null,
        limit: clampLimit(args?.limit),
    });
    if (ctx && result.confident) {
        ctx.docReferences ??= [];
        ctx.docPassages ??= [];
        for (const ref of result.references ?? []) {
            if (!ctx.docReferences.some(r => r.docPath === ref.docPath && (r.heading ?? null) === (ref.heading ?? null))) {
                ctx.docReferences.push(ref);
            }
        }
        for (const passage of result.passages ?? []) {
            if (!ctx.docPassages.some(p => p.docId === passage.docId && p.heading === passage.heading)) {
                ctx.docPassages.push(passage);
            }
        }
    }
    return {
        query: result.query,
        version: result.version ?? knowledgeVersion(),
        confident: result.confident,
        insufficientReason: result.insufficientReason,
        unsupportedNode: result.unsupportedNode,
        passages: (result.passages ?? []).map(p => ({
            n: p.n, docPath: p.docPath, docTitle: p.docTitle, heading: p.heading,
            headingPath: p.headingPath, category: p.category, nodeId: p.nodeId,
            text: p.text, score: p.score,
        })),
        references: result.references,
    };
}

export function getAppContext(args, ctx) {
    if (ctx.liveContext) return ctx.liveContext;
    return buildLiveContext({
        graph: ctx.graph,
        selection: ctx.selection,
        transport: ctx.transport,
        engineContext: ctx.engineContext,
        provider: ctx.provider ?? ctx.capabilities?.provider ?? null,
        capabilities: ctx.capabilities ?? null,
        version: knowledgeVersion(),
    });
}

export function proposeAction(args, ctx) {
    const action = parseActionFromTool(args, { index: ctx.proposedActions?.length ?? 0 });
    if (!action) return { ok: false, reason: 'Unsupported or invalid action proposal. Allowed types: open_docs, open_settings, open_fix_mode.' };
    ctx.proposedActions ??= [];
    if (!ctx.proposedActions.some(a => a.type === action.type && JSON.stringify(a.args) === JSON.stringify(action.args))) {
        ctx.proposedActions.push(action);
    }
    return { proposed: action.type, label: action.label, note: 'Proposed only. The user must explicitly click it before anything happens.' };
}
